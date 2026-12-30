import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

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
