import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ConnectionState, Resolution } from '../shared/api';
import { GitHub, GitHubError, isRepoName } from './github';
import { Workspace } from './workspace';

/** Lo que ofrece safeStorage de Electron. Aparte para poder probarlo sin Electron */
export interface Cipher {
    available(): boolean;
    encrypt(text: string): Buffer;
    decrypt(data: Buffer): string;
}

interface Saved {
    repo?: string;
    /** Cifrado con la clave del sistema, en base64 */
    encrypted?: string;
    /** Solo si el sistema no tiene dónde guardar una clave, como suele pasar en WSL */
    plain?: string;
}

const DEFAULT_REPO = 'fran-itria/portfolio-3.0';

/** Recuerda el token y abre la copia de trabajo. El token nunca sale de este proceso */
export class Connection {
    workspace: Workspace | null = null;
    private readonly file: string;

    constructor(
        private readonly dir: string,
        private readonly cipher: Cipher,
    ) {
        this.file = join(dir, 'connection.json');
    }

    private get saved(): Saved {
        try {
            return JSON.parse(readFileSync(this.file, 'utf8')) as Saved;
        } catch {
            return {};
        }
    }

    private save(saved: Saved) {
        mkdirSync(this.dir, { recursive: true });
        const temp = `${this.file}.tmp`;
        writeFileSync(temp, JSON.stringify(saved, null, 2), { mode: 0o600 });
        chmodSync(temp, 0o600);
        renameSync(temp, this.file);
    }

    private token(): string | null {
        const { encrypted, plain } = this.saved;
        try {
            return encrypted ? this.cipher.decrypt(Buffer.from(encrypted, 'base64')) : (plain ?? null);
        } catch {
            return null;
        }
    }

    private disconnected(message = ''): ConnectionState {
        this.workspace = null;
        return { status: 'disconnected', repo: this.saved.repo ?? DEFAULT_REPO, encrypted: this.cipher.available(), message };
    }

    private open(repo: string, token: string) {
        return new Workspace(join(this.dir, 'repos', repo.toLowerCase().replace('/', '__')), new GitHub(repo, token));
    }

    /** Al abrir la app: usa el token guardado y trae lo último */
    async start(): Promise<ConnectionState> {
        const token = this.token();
        const { repo } = this.saved;
        if (!token || !repo) return this.disconnected();
        const workspace = this.open(repo, token);
        try {
            const { status } = await workspace.sync();
            this.workspace = workspace;
            return { status: 'connected', repo, offline: false, conflict: status === 'conflict' };
        } catch (error) {
            const problem = error instanceof GitHubError ? error.problem : 'other';
            // Sin internet se puede seguir editando lo último que se descargó
            if ((problem === 'offline' || problem === 'other') && (await workspace.isReady())) {
                this.workspace = workspace;
                return { status: 'connected', repo, offline: true, conflict: false };
            }
            return this.disconnected((error as Error).message);
        }
    }

    async connect(repoInput: string, tokenInput: string): Promise<ConnectionState> {
        const repo = repoInput.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/?$/, '');
        const token = tokenInput.trim();
        if (!isRepoName(repo)) return this.disconnected('Escribí el repositorio como usuario/nombre.');
        if (!/^[\w-]+$/.test(token)) return this.disconnected('Pegá el token completo, sin espacios.');
        const github = new GitHub(repo, token);
        try {
            await github.head();
            await github.checkWrite();
        } catch (error) {
            return this.disconnected((error as Error).message);
        }
        this.save({
            repo,
            ...(this.cipher.available() ? { encrypted: this.cipher.encrypt(token).toString('base64') } : { plain: token }),
        });
        return this.start();
    }

    /** Olvida el token. Los cambios sin subir quedan guardados para la próxima conexión */
    disconnect(): ConnectionState {
        this.save({ repo: this.saved.repo });
        return this.disconnected();
    }

    async resolve(resolution: Resolution): Promise<ConnectionState> {
        await this.workspace!.sync(resolution);
        return { status: 'connected', repo: this.saved.repo!, offline: false, conflict: false };
    }
}
