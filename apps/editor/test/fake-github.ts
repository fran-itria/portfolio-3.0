import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { blobSha } from '../src/main/workspace';

export const TOKEN = 'github_pat_prueba';
export const REPO = 'alguien/portafolio';
type Files = Record<string, Buffer>;

/** Imita la parte de la API de GitHub que usa la app, con el repo en memoria */
export class FakeGitHub {
    commits = new Map<string, { files: Files; message: string; parents: string[] }>();
    head = '';
    canWrite = true;
    /** Se ejecuta justo antes de mover la rama, para simular que otro sube algo en el medio */
    beforePush?: () => void;
    blobs = new Map<string, Buffer>();
    private trees = new Map<string, Files>();
    private count = 0;
    private server = createServer((req, res) => {
        this.handle(req).then(
            ([status, body]) => {
                res.writeHead(status);
                res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body ?? {}));
            },
            (error) => res.writeHead(500).end(String(error)),
        );
    });

    async listen() {
        await new Promise<void>((done) => this.server.listen(0, '127.0.0.1', done));
        return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    }
    close() {
        this.server.closeAllConnections();
        this.server.close();
    }

    get files() {
        return this.commits.get(this.head)!.files;
    }
    get message() {
        return this.commits.get(this.head)!.message;
    }
    text = (path: string) => this.files[path]?.toString();

    /** Un commit hecho por fuera de la app */
    push(change: Record<string, string | Buffer | null>, message = 'otro') {
        const files = { ...(this.head ? this.files : {}) };
        for (const [path, data] of Object.entries(change)) {
            if (data === null) delete files[path];
            else files[path] = Buffer.from(data);
        }
        this.head = this.commit(files, message, this.head ? [this.head] : []);
    }
    pushFolder(root: string, prefix: string, paths: string[]) {
        const files: Files = {};
        for (const path of paths) {
            const full = join(root, path);
            const entries = path.includes('.') ? [path] : readdirSync(full, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(root.length + 1));
            for (const entry of entries) files[prefix + entry] = readFileSync(join(root, entry));
        }
        this.push(files);
    }

    private commit(files: Files, message: string, parents: string[]) {
        for (const data of Object.values(files)) this.blobs.set(blobSha(data), data);
        const sha = `c${++this.count}`;
        this.commits.set(sha, { files, message, parents });
        this.trees.set(`t-${sha}`, files);
        return sha;
    }

    private async handle(req: IncomingMessage): Promise<[number, unknown?]> {
        if (req.headers.authorization !== `Bearer ${TOKEN}`) return [401];
        const prefix = `/repos/${REPO}`;
        if (!req.url!.startsWith(prefix)) return [404];
        const path = req.url!.slice(prefix.length);
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
        const last = path.split('/').at(-1)!.split('?')[0];
        if (req.method !== 'GET' && !this.canWrite) return [403];
        if (req.method === 'GET') {
            if (path === '') return [200, { default_branch: 'master' }];
            if (path === '/git/ref/heads/master') return [200, { object: { sha: this.head } }];
            if (path.startsWith('/git/commits/')) return [200, { tree: { sha: `t-${last}` } }];
            if (path.startsWith('/git/blobs/')) return this.blobs.has(last) ? [200, this.blobs.get(last)] : [404];
            if (path.startsWith('/git/trees/')) {
                const files = this.trees.get(last)!;
                const tree = Object.entries(files).map(([p, data]) => ({ path: p, mode: '100644', type: 'blob', sha: blobSha(data) }));
                return [200, { truncated: false, tree: [...tree, { path: 'enlace', mode: '120000', type: 'blob', sha: 'x' }] }];
            }
        }
        if (path === '/git/blobs') {
            const data = Buffer.from(body.content, 'base64');
            this.blobs.set(blobSha(data), data);
            return [201, { sha: blobSha(data) }];
        }
        if (path === '/git/trees') {
            const files = { ...this.trees.get(body.base_tree)! };
            for (const entry of body.tree) {
                if (entry.sha === null) {
                    // GitHub también rechaza borrar algo que no existe
                    if (!files[entry.path]) return [422];
                    delete files[entry.path];
                } else files[entry.path] = this.blobs.get(entry.sha)!;
            }
            const sha = `t${++this.count}`;
            this.trees.set(sha, files);
            return [201, { sha }];
        }
        if (path === '/git/commits') {
            const sha = this.commit(this.trees.get(body.tree)!, body.message, body.parents);
            return [201, { sha, html_url: `https://github.com/${REPO}/commit/${sha}` }];
        }
        if (path === '/git/refs/heads/master' && req.method === 'PATCH') {
            this.beforePush?.();
            this.beforePush = undefined;
            if (body.force || !this.commits.get(body.sha)!.parents.includes(this.head)) return [422];
            this.head = body.sha;
            return [200];
        }
        return [404];
    }
}
