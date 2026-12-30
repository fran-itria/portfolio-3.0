export type GitHubProblem = 'token' | 'repo' | 'permission' | 'offline' | 'outdated' | 'other';

export class GitHubError extends Error {
    constructor(
        readonly problem: GitHubProblem,
        message: string,
    ) {
        super(message);
    }
}

export interface TreeEntry {
    path: string;
    mode: string;
    type: string;
    sha: string | null;
}

const PUBLIC_API = 'https://api.github.com';
const TIMEOUT = 30_000;

/** Las pruebas usan un servidor propio. Solo se acepta uno local, para no mandar el token a otro lado */
export const apiUrl = (override = process.env.EDITOR_GITHUB_API) =>
    override && /^http:\/\/127\.0\.0\.1:\d+$/.test(override) ? override : PUBLIC_API;

export const isRepoName = (name: string) => /^[\w.-]+\/[\w.-]+$/.test(name) && !/(^|\/)\.{1,2}(\/|$)/.test(name);

/** Las operaciones de la API de GitHub que usa la app, sobre un único repositorio */
export class GitHub {
    constructor(
        readonly repo: string,
        private readonly token: string,
        private readonly api = apiUrl(),
    ) {}

    private async request(method: string, path: string, body?: unknown, raw = false): Promise<Response> {
        let response: Response;
        try {
            response = await fetch(`${this.api}/repos/${this.repo}${path}`, {
                method,
                headers: {
                    Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
                    'X-GitHub-Api-Version': '2022-11-28',
                    'User-Agent': 'portfolio-editor',
                    ...(this.token && { Authorization: `Bearer ${this.token}` }),
                },
                body: body === undefined ? undefined : JSON.stringify(body),
                signal: AbortSignal.timeout(TIMEOUT),
            });
        } catch {
            throw new GitHubError('offline', 'No se pudo conectar con GitHub. Revisá tu conexión a internet.');
        }
        if (response.ok) return response;
        const { status } = response;
        if (status === 401) throw new GitHubError('token', 'GitHub no reconoce el token. Puede estar mal copiado, vencido o borrado.');
        if (status === 429 || (status === 403 && response.headers.get('x-ratelimit-remaining') === '0'))
            throw new GitHubError('other', 'GitHub recibió demasiados pedidos seguidos. Probá de nuevo en un rato.');
        if (status === 403) throw new GitHubError('permission', 'El token no tiene permiso para modificar el repositorio. Necesita “Contents: Read and write”.');
        if (status === 404) throw new GitHubError('repo', `No se encontró ${this.repo}, o el token no tiene acceso a ese repositorio.`);
        if (status === 409 || status === 422) throw new GitHubError('outdated', 'GitHub rechazó el cambio.');
        throw new GitHubError('other', `GitHub respondió con un error (${status}). Probá de nuevo en un rato.`);
    }

    private async json<T>(method: string, path: string, body?: unknown): Promise<T> {
        return (await this.request(method, path, body)).json() as Promise<T>;
    }

    /** Falla si el token no puede escribir. Crea un blob suelto: no aparece en ningún commit */
    async checkWrite() {
        await this.createBlob(Buffer.from('portfolio-editor'));
    }

    async head() {
        const { default_branch: branch } = await this.json<{ default_branch: string }>('GET', '');
        const ref = await this.json<{ object: { sha: string } }>('GET', `/git/ref/heads/${encodeURI(branch)}`);
        return { branch, commit: ref.object.sha };
    }

    async tree(commit: string) {
        const { tree } = await this.json<{ tree: { sha: string } }>('GET', `/git/commits/${commit}`);
        const { tree: entries, truncated } = await this.json<{ tree: TreeEntry[]; truncated: boolean }>('GET', `/git/trees/${tree.sha}?recursive=1`);
        if (truncated) throw new GitHubError('other', 'El repositorio es demasiado grande para la app.');
        return { sha: tree.sha, entries };
    }

    async blob(sha: string): Promise<Buffer> {
        return Buffer.from(await (await this.request('GET', `/git/blobs/${sha}`, undefined, true)).arrayBuffer());
    }

    async createBlob(data: Buffer): Promise<string> {
        return (await this.json<{ sha: string }>('POST', '/git/blobs', { content: data.toString('base64'), encoding: 'base64' })).sha;
    }

    /** Un solo commit con todos los archivos. Nunca fuerza: si la rama avanzó, GitHub lo rechaza */
    async commit(branch: string, parent: string, baseTree: string, entries: TreeEntry[], message: string) {
        const tree = await this.json<{ sha: string }>('POST', '/git/trees', { base_tree: baseTree, tree: entries });
        const commit = await this.json<{ sha: string; html_url: string }>('POST', '/git/commits', { message, tree: tree.sha, parents: [parent] });
        await this.json('PATCH', `/git/refs/heads/${encodeURI(branch)}`, { sha: commit.sha, force: false });
        return { sha: commit.sha, tree: tree.sha, url: commit.html_url };
    }
}
