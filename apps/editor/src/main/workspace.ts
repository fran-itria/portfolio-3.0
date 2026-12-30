import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'yaml';
import type { PublishResult, Resolution, SyncResult } from '../shared/api';
import type { Content, Section } from '../shared/schema';
import { diff, revert } from './changes';
import { ContentStore, parseContent } from './content';
import { type GitHub, GitHubError, type TreeEntry } from './github';

/** Último commit descargado. Las rutas son relativas a la carpeta del sitio dentro del repo */
interface Base {
    branch: string;
    commit: string;
    tree: string;
    /** Dónde está el sitio en el repo: "" o "apps/portfolio/" */
    prefix: string;
    files: Record<string, string>;
}

const PROFILE = 'src/content/profile.yaml';
const EDITABLE = ['src/content/', 'src/assets/', 'public/'];
const isContent = (path: string) => path.startsWith('src/content/') && path.endsWith('.yaml');
const isEditable = (path: string) => EDITABLE.some((dir) => path.startsWith(dir));

/** El mismo hash que usa Git, para saber qué cambió sin volver a descargarlo */
export const blobSha = (data: Buffer) => createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');

/**
 * Copia de trabajo del sitio, descargada de GitHub. En `site` están los archivos con los cambios del
 * usuario y en `base` el contenido tal como estaba en el último commit descargado.
 */
export class Workspace {
    readonly site: string;
    readonly store: ContentStore;
    private readonly baseDir: string;
    private readonly baseFile: string;
    private base: Base | null = null;

    constructor(
        dir: string,
        private readonly github: GitHub,
    ) {
        this.site = join(dir, 'site');
        this.baseDir = join(dir, 'base');
        this.baseFile = join(dir, 'base.json');
        this.store = new ContentStore(this.site);
    }

    /** Hay una descarga completa, así que se puede editar aunque no haya internet */
    async isReady(): Promise<boolean> {
        try {
            this.base = JSON.parse(await readFile(this.baseFile, 'utf8'));
            return true;
        } catch {
            return false;
        }
    }

    /** Trae lo último de GitHub conservando lo que el usuario todavía no subió */
    async sync(resolution?: Resolution): Promise<SyncResult> {
        await this.isReady();
        const head = await this.github.head();
        if (this.base?.commit === head.commit && this.base.branch === head.branch) return { status: 'ok' };

        const { sha: tree, entries } = await this.github.tree(head.commit);
        const profile = entries
            .map((e) => e.path)
            .filter((path) => path === PROFILE || path.endsWith(`/${PROFILE}`))
            .sort((a, b) => a.length - b.length)[0];
        if (profile === undefined) throw new GitHubError('repo', 'Ese repositorio no tiene el contenido del portafolio (src/content/profile.yaml).');
        const prefix = profile.slice(0, -PROFILE.length);
        // Los enlaces simbólicos (120000) no se descargan: podrían apuntar fuera de la carpeta
        const remote = Object.fromEntries(
            entries
                .filter((e) => e.type === 'blob' && e.mode !== '120000' && e.path.startsWith(prefix) && e.sha)
                .map((e) => [e.path.slice(prefix.length), e.sha!]),
        );

        const old = this.base?.files ?? {};
        const changed = [...new Set([...Object.keys(old), ...Object.keys(remote)])].filter((path) => old[path] !== remote[path]);
        const data = new Map<string, Buffer>();
        const pending = changed.filter((path) => remote[path]);
        const worker = async () => {
            for (let path = pending.pop(); path; path = pending.pop()) data.set(path, await this.github.blob(remote[path]));
        };
        await Promise.all(Array.from({ length: 8 }, worker));

        // Recién acá se tocan los archivos: si la descarga falla, queda todo como estaba
        return this.store.exclusive(async () => {
            const mine = this.base ? await this.localChanges() : new Map<string, string | null>();
            const overlap = changed.filter((path) => mine.has(path) && mine.get(path) !== (remote[path] ?? null));
            if (overlap.length && !resolution) return { status: 'conflict' };
            for (const path of changed) {
                const file = data.get(path);
                if (isContent(path)) await this.put(this.baseDir, path, file);
                if (resolution === 'mine' && overlap.includes(path)) continue;
                await this.put(this.site, path, file);
            }
            await this.setBase({ branch: head.branch, commit: head.commit, tree, prefix, files: remote });
            return { status: 'ok' };
        });
    }

    async baseline(): Promise<Content> {
        const dir = join(this.baseDir, 'src/content');
        const files = (await readdir(join(dir, 'projects')).catch(() => [])).filter((f) => f.endsWith('.yaml'));
        return parseContent(files, (file) => readFile(join(dir, file), 'utf8'));
    }

    async changes() {
        return diff(await this.baseline(), await this.store.read());
    }

    async discard(id: string) {
        const [section, item = ''] = id.split('/') as [Section, string?];
        const before = await this.baseline();
        if (!(section in before)) throw new Error('Cambio desconocido.');
        await this.store.restore(section, (now) => revert(section, item, before[section], now));
    }

    /** Sube todos los cambios en un único commit */
    async publish(resolution?: Resolution): Promise<PublishResult> {
        const synced = await this.sync(resolution);
        if (synced.status === 'conflict') return synced;
        const base = this.base!;
        // Se lee todo junto para subir exactamente lo que se revisó, aunque se siga editando
        const { changes, files } = await this.store.exclusive(async () => {
            const content = await this.store.read();
            const used = this.referenced(content);
            const files: { path: string; data: Buffer | null }[] = [];
            for (const [path, sha] of await this.localChanges()) {
                // Imágenes que se eligieron y después se cambiaron: no hace falta subirlas
                if (!isContent(path) && !used.has(path)) continue;
                files.push({ path, data: sha ? await readFile(join(this.site, path)) : null });
            }
            return { changes: diff(await this.baseline(), content), files };
        });
        if (!files.length) return { status: 'nothing' };

        const entries: TreeEntry[] = [];
        for (const { path, data } of files)
            entries.push({ path: base.prefix + path, mode: '100644', type: 'blob', sha: data && (await this.github.createBlob(data)) });
        const lines = changes.map((c) => `- ${c.section}: ${c.title} (${c.kind})`);
        const commit = await this.github
            .commit(base.branch, base.commit, base.tree, entries, ['Update portfolio content', lines.join('\n')].filter(Boolean).join('\n\n'))
            .catch((error) => {
                // Alguien subió algo justo en el medio. No se perdió nada: al reintentar se vuelve a comparar
                if (error instanceof GitHubError && error.problem === 'outdated')
                    throw new GitHubError('outdated', 'El repositorio cambió mientras se subía. No se modificó nada: probá de nuevo.');
                throw error;
            });

        const next = { ...base, commit: commit.sha, tree: commit.tree, files: { ...base.files } };
        for (const { path, data } of files) {
            if (isContent(path)) await this.put(this.baseDir, path, data ?? undefined);
            if (data) next.files[path] = blobSha(data);
            else delete next.files[path];
        }
        await this.setBase(next);
        return { status: 'published', url: commit.url };
    }

    private async setBase(base: Base) {
        this.base = base;
        const temp = `${this.baseFile}.tmp`;
        await writeFile(temp, JSON.stringify(base));
        await rename(temp, this.baseFile);
    }

    private async put(root: string, path: string, data: Buffer | undefined) {
        const file = resolve(root, path);
        if (!file.startsWith(root + sep)) throw new Error('Ruta no permitida.');
        if (!data) return rm(file, { force: true });
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, data);
    }

    /** Archivos distintos a los del último commit: ruta -> hash, o null si se eliminó */
    private async localChanges(): Promise<Map<string, string | null>> {
        const known = this.base!.files;
        const changes = new Map<string, string | null>();
        for (const dir of EDITABLE) {
            const entries = await readdir(join(this.site, dir), { recursive: true, withFileTypes: true }).catch(() => []);
            for (const entry of entries) {
                if (!entry.isFile() || entry.name.endsWith('.tmp')) continue;
                const file = join(entry.parentPath, entry.name);
                const path = file.slice(this.site.length + 1).split(sep).join('/');
                const data = await readFile(file);
                const sha = blobSha(data);
                if (sha !== known[path] && !(await this.sameContent(path, data))) changes.set(path, sha);
            }
        }
        for (const path of Object.keys(known)) if (isEditable(path) && !existsSync(join(this.site, path))) changes.set(path, null);
        return changes;
    }

    /** Un YAML que solo cambió de formato, por ejemplo después de descartar, no es un cambio */
    private async sameContent(path: string, data: Buffer) {
        const base = join(this.baseDir, path);
        if (!isContent(path) || !existsSync(base)) return false;
        return isDeepStrictEqual(parse(data.toString()), parse(await readFile(base, 'utf8')));
    }

    private referenced(content: Content): Set<string> {
        const at = (from: string, path: string) => resolve(this.site, from, path).slice(this.site.length + 1).split(sep).join('/');
        return new Set([
            at('src/content', content.profile.photo),
            at('public', `.${content.profile.links.cv}`),
            ...content.projects.flatMap((p) => (p.image ? [at('src/content/projects', p.image)] : [])),
        ]);
    }
}
