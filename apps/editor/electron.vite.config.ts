import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

// Solo en la versión compilada: el modo desarrollo de Vite necesita scripts en línea
const csp = {
    name: 'csp',
    apply: 'build' as const,
    transformIndexHtml: (html: string) =>
        html.replace(
            '<!-- csp -->',
            `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-src http://localhost:* http://127.0.0.1:*" />`,
        ),
};

export default defineConfig({
    // yaml y zod van dentro del código compilado: así el instalador no necesita node_modules
    main: { build: { externalizeDeps: false } },
    preload: {
        build: {
            // Con sandbox activado el preload tiene que ser CommonJS
            rollupOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } },
        },
    },
    renderer: { plugins: [react(), csp] },
});
