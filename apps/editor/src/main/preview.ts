import { type ChildProcess, spawn } from 'node:child_process';
import { delimiter, dirname, join } from 'node:path';
import type { PreviewResult } from '../shared/api';
import { findNode } from './locate';

const TIMEOUT = 60_000;

/** Levanta el sitio real con `astro dev` mientras la app está abierta */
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

    private async launch(): Promise<PreviewResult> {
        const node = await findNode();
        if (!node) return { status: 'error', message: 'No se encontró Node.js, que hace falta para abrir el sitio.' };
        return new Promise<PreviewResult>((resolve) => {
            const astro = join(this.root, 'node_modules/astro/bin/astro.mjs');
            // --ignore-lock: convive con un `astro dev` que ya tengas abierto en la terminal
            const child = spawn(node, [astro, 'dev', '--ignore-lock', '--port', '4390'], {
                cwd: this.root,
                env: { ...process.env, PATH: [dirname(node), process.env.PATH].join(delimiter), NO_COLOR: '1', FORCE_COLOR: '0', ASTRO_DEV_BACKGROUND: '1' },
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
