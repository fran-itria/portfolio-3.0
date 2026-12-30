import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Acepta la carpeta del repo o directamente la del sitio */
export function findPortfolio(folder: string): string | null {
    return [folder, join(folder, 'apps/portfolio')].find((dir) => existsSync(join(dir, 'src/content/profile.yaml'))) ?? null;
}

/** La app instalada no sabe dónde está el repo: recuerda la carpeta que se eligió la primera vez */
export class Settings {
    constructor(private readonly file: string) {}

    get folder(): string | null {
        try {
            const { folder } = JSON.parse(readFileSync(this.file, 'utf8'));
            return typeof folder === 'string' ? folder : null;
        } catch {
            return null;
        }
    }

    set folder(folder: string) {
        writeFileSync(this.file, JSON.stringify({ folder }, null, 2));
    }
}

/**
 * Busca el Node del usuario. Abierta desde el menú, la app no recibe el PATH de la terminal, y nvm
 * recién lo agrega en un shell interactivo. El Node que trae Electron no sirve: choca con sharp.
 */
export async function findNode(env: NodeJS.ProcessEnv = process.env, home = homedir()): Promise<string | null> {
    for (const dir of (env.PATH ?? '').split(':')) if (dir && existsSync(join(dir, 'node'))) return join(dir, 'node');
    try {
        const { stdout } = await run(env.SHELL || '/bin/bash', ['-ilc', 'echo "node=$(command -v node)"'], { env, timeout: 8000 });
        const path = stdout.match(/^node=(\/.+)$/m)?.[1];
        if (path && existsSync(path)) return path;
    } catch {
        // Un .bashrc con errores no tiene que impedir el siguiente intento
    }
    const versions = join(home, '.nvm/versions/node');
    if (!existsSync(versions)) return null;
    const newest = readdirSync(versions).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    return newest.map((version) => join(versions, version, 'bin/node')).find((path) => existsSync(path)) ?? null;
}
