import { type ChildProcess, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';
import type { PreviewResult } from '../shared/api';
import { findNode } from './locate';

const TIMEOUT = 60_000;
const INSTALL_TIMEOUT = 5 * 60_000;

/** Levanta el sitio real con `astro dev` sobre la copia de trabajo, mientras la app está abierta */
export class Preview {
    private child: ChildProcess | null = null;
    private starting: Promise<PreviewResult> | null = null;

    constructor(private readonly root: string) {}

    start(): Promise<PreviewResult> {
        this.starting ??= this.launch().then((result) => {
            if (result.status === 'error') this.stop();
            return result;
        });
        return this.starting;
    }

    stop() {
        this.child?.kill();
        this.child = null;
        this.starting = null;
    }

    private env(node: string) {
        return { ...process.env, PATH: [dirname(node), process.env.PATH].join(delimiter), NO_COLOR: '1', FORCE_COLOR: '0', ASTRO_DEV_BACKGROUND: '1' };
    }

    /** Descarga las dependencias del sitio la primera vez, o cuando cambia su package.json */
    private async install(node: string): Promise<string | null> {
        const stamp = join(this.root, 'node_modules/.editor-install');
        const wanted = createHash('sha256').update(await readFile(join(this.root, 'package.json'))).digest('hex');
        if (existsSync(stamp) && (await readFile(stamp, 'utf8')) === wanted) return null;
        const code = await new Promise<number | null>((resolve) => {
            const args = ['install', '--no-audit', '--no-fund', '--no-package-lock', '--loglevel=error'];
            const child = spawn(join(dirname(node), 'npm'), args, { cwd: this.root, env: this.env(node), stdio: 'ignore', timeout: INSTALL_TIMEOUT });
            this.child = child;
            child.on('error', () => resolve(null));
            child.on('exit', resolve);
        });
        this.child = null;
        if (code !== 0) return 'No se pudieron descargar las dependencias del sitio. Revisá tu conexión a internet y probá de nuevo.';
        await writeFile(stamp, wanted);
        return null;
    }

    private async launch(): Promise<PreviewResult> {
        const node = await findNode();
        if (!node) return { status: 'error', message: 'No se encontró Node.js, que hace falta para abrir el sitio. El resto de la app funciona igual.' };
        // npm viene con Node, así que no hace falta instalar pnpm
        const problem = await this.install(node);
        if (problem) return { status: 'error', message: problem };
        return new Promise<PreviewResult>((resolve) => {
            const astro = join(this.root, 'node_modules/astro/bin/astro.mjs');
            const child = spawn(node, [astro, 'dev', '--ignore-lock', '--port', '4390'], {
                cwd: this.root,
                env: this.env(node),
                stdio: ['ignore', 'pipe', 'pipe'],
            });
            this.child = child;
            let output = '';
            const fail = (message: string) => {
                clearTimeout(timer);
                resolve({ status: 'error', message });
            };
            const timer = setTimeout(() => fail('El sitio tardó demasiado en iniciar.'), TIMEOUT);
            const onData = (chunk: Buffer) => {
                output = (output + chunk).slice(-4000);
                // Solo la línea \"Local\": Astro también nombra la URL del otro servidor si hay uno abierto
                const url = output.match(/Local\s+(http:\/\/(?:localhost|127\.0\.0\.1):\d+)/);
                if (!url) return;
                clearTimeout(timer);
                resolve({ status: 'ok', url: url[1] });
            };
            child.stdout.on('data', onData);
            child.stderr.on('data', onData);
            child.on('error', () => fail('No se pudo ejecutar Node para abrir el sitio.'));
            child.on('exit', () => {
                fail(`El sitio no pudo iniciar.\n${output.trim().slice(-600)}`);
                // Si se cae más tarde, el próximo intento lo vuelve a levantar
                if (this.child === child) this.stop();
            });
        });
    }
}
