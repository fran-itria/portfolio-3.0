// Abre la app compilada y la usa como una persona, contra un GitHub simulado.
// Correr con: pnpm --filter editor build && pnpm --filter editor e2e
// Con APP_BINARY prueba un ejecutable ya empaquetado, sin el PATH de la terminal, como al abrirlo desde el menú
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';
import { test } from 'vitest';
import { FakeGitHub, REPO, TOKEN } from './fake-github';

const editor = resolve(import.meta.dirname, '..');
const shots = process.env.SHOTS_DIR;
const binary = process.env.APP_BINARY;

test('la app completa', async () => {
    const temp = mkdtempSync(join(tmpdir(), 'editor-e2e-'));
    const user = join(temp, 'user');
    const root = join(user, 'repos', REPO.replace('/', '__'), 'site');
    const github = new FakeGitHub();
    github.pushFolder(resolve(editor, '../portfolio'), 'apps/portfolio/', ['src', 'public', 'astro.config.mjs', 'package.json', 'tsconfig.json']);
    const yaml = (path: string) => readFileSync(join(root, 'src/content', path), 'utf8');
    const env = { ...process.env, EDITOR_GITHUB_API: await github.listen(), ...(binary && { PATH: '/usr/bin:/bin' }) } as Record<string, string>;
    // Astro cambia de comportamiento si cree que corre dentro de Vitest
    for (const name of Object.keys(env)) if (/^(VITEST|NODE_ENV|TEST$|MODE$|DEV$|PROD$)/.test(name)) delete env[name];
    const launch = () =>
        _electron.launch({
            executablePath: binary ?? (createRequire(import.meta.url)('electron') as string),
            args: ['--ozone-platform=headless', '--ozone-override-screen-size=1600,1000', `--user-data-dir=${user}`, ...(binary ? [] : [editor])],
            env,
        });
    let app = await launch();
    let step = '';
    try {
        const page = await app.firstWindow();
        page.setDefaultTimeout(8000);
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900));
        const problems: string[] = [];
        page.on('pageerror', (e) => problems.push(e.message));
        page.on('console', (m) => m.type() === 'error' && page.url() && problems.push(m.text()));
        const button = (name: string) => page.getByRole('button', { name, exact: true });
        const go = (name: string) => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
        const saved = () => page.getByText('Todo guardado en esta computadora.').waitFor();
        const shot = async (name: string) => shots && page.screenshot({ path: join(shots, `${name}.png`) });
        const pick = (file: string) =>
            app.evaluate(({ dialog }, f) => {
                dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
            }, file);

        step = 'conectar';
        await page.getByLabel('Token de acceso').fill('github_pat_malo');
        await button('Conectar').click();
        await page.getByText('GitHub no reconoce el token').waitFor();
        await shot('token');
        await page.getByLabel('Repositorio', { exact: true }).fill(REPO);
        await page.getByLabel('Token de acceso').fill(TOKEN);
        await button('Conectar').click();

        step = 'editar un proyecto';
        await page.getByLabel('Descripción').fill('Descripción nueva: con dos puntos');
        await saved();
        assert.match(yaml('projects/mates-parana.yaml'), /Descripción nueva: con dos puntos/);
        await shot('proyectos');

        step = 'crear un proyecto';
        await button('Nuevo proyecto').click();
        await page.getByLabel('Nombre', { exact: true }).fill('Café & Té');
        await page.getByText('Hay campos por completar').waitFor();
        assert(!existsSync(join(root, 'src/content/projects/cafe-te.yaml')));
        await page.getByLabel('Sitio web (opcional)').fill('sin-https');
        await page.getByLabel('Descripción').fill('Una tienda.');
        await page.getByText('Escribí el link completo, con https://').waitFor();
        await shot('proyecto-incompleto');
        await page.getByLabel('Sitio web (opcional)').fill('https://cafe.example.com');
        await saved();
        await page.getByLabel('Descripción').pressSequentially(' Más texto.');
        await button('React').click();
        writeFileSync(join(temp, 'Mi logo.png'), readFileSync(join(root, 'public/icons-web.png')));
        await pick(join(temp, 'Mi logo.png'));
        await button('Subir imagen').click();
        await button('Cambiar imagen').waitFor();
        await saved();
        assert.match(yaml('projects/cafe-te.yaml'), /Una tienda\. Más texto\.[\s\S]*mi-logo\.png|mi-logo\.png[\s\S]*Una tienda\. Más texto\./);

        step = 'ordenar arrastrando';
        const from = (await button('Mover Café & Té').boundingBox())!;
        const to = (await button('Mover Mates Paraná').boundingBox())!;
        await page.mouse.move(from.x + 8, from.y + 30);
        await page.mouse.down();
        await page.mouse.move(to.x + 8, to.y + 60, { steps: 8 });
        await page.mouse.move(to.x + 8, to.y + 20, { steps: 4 });
        await page.mouse.up();
        await page.waitForTimeout(700);
        await saved();
        assert.match(yaml('projects/cafe-te.yaml'), /order: 1\n/);
        assert.match(yaml('projects/mates-parana.yaml'), /order: 2\n/);

        step = 'eliminar un proyecto';
        await page.getByRole('button', { name: /^Smart Store/ }).click();
        await button('Eliminar').click();
        await page.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click();
        await page.waitForTimeout(700);
        await saved();
        assert(!existsSync(join(root, 'src/content/projects/smart-store.yaml')));

        step = 'perfil';
        await go('Perfil');
        await page.getByLabel('Párrafo 1', { exact: true }).fill('Soy **detallista** y curioso.');
        await page.getByLabel('Nueva habilidad').fill('Paciencia');
        await page.keyboard.press('Enter');
        await page.getByLabel('Mostrar cartel de disponibilidad').uncheck();
        await page.waitForTimeout(700);
        await saved();
        assert.match(yaml('profile.yaml'), /<strong>detallista<\/strong>/);
        assert.match(yaml('profile.yaml'), /- Paciencia/);
        assert.doesNotMatch(yaml('profile.yaml'), /availability/);
        await shot('perfil');

        step = 'skills';
        await go('Skills');
        await button('Nueva categoría').click();
        await page.getByLabel('Buscar tecnología').fill('mongo');
        await button('MongoDB').click();
        await page.getByLabel('Buscar tecnología').fill('Cosa rara');
        await button('Agregar “Cosa rara” con un ícono genérico').click();
        await page.getByLabel('Nombre de Cosa rara').waitFor();
        await saved();
        assert.match(yaml('skills.yaml'), /MongoDB[\s\S]*simple-icons:mongodb[\s\S]*Cosa rara[\s\S]*fa6-solid:code/);
        await shot('skills');

        step = 'experiencia';
        await go('Experiencia');
        await page.getByLabel('Sigo en esto actualmente').check();
        await page.waitForTimeout(700);
        await saved();
        assert.match(yaml('experience.yaml'), /date: Enero 2026 — Actualidad/);
        await shot('experiencia');

        step = 'cambios';
        await go('Revisar y subir');
        await page.getByRole('heading', { name: /cambios para subir/ }).waitFor();
        await shot('cambios');
        await page.getByRole('article').filter({ hasText: 'Smart Store' }).getByRole('button', { name: 'Descartar' }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Descartar' }).click();
        await page.getByRole('article').filter({ hasText: 'Smart Store' }).waitFor({ state: 'detached' });
        assert(existsSync(join(root, 'src/content/projects/smart-store.yaml')));

        step = 'sitio real';
        await go('Mi sitio');
        const frame = page.frameLocator('iframe');
        await frame.getByText('Café & Té').first().waitFor({ state: 'attached', timeout: 45000 });
        await frame.getByText('MongoDB').first().waitFor({ state: 'attached' });
        await page.waitForTimeout(3500);
        await shot('sitio');
        // Lo que guarda la app tiene que servir para el build de producción
        execFileSync('node', [join(root, 'node_modules/astro/bin/astro.mjs'), 'build'], { cwd: root, stdio: 'pipe', env: { ...env, PATH: process.env.PATH! } });
        assert.match(readFileSync(join(root, 'dist/index.html'), 'utf8'), /<strong>detallista<\/strong>/);

        step = 'edición por fuera';
        await go('Experiencia');
        writeFileSync(join(root, 'src/content/experience.yaml'), `${yaml('experience.yaml')}# a mano\n`);
        await page.getByLabel('Título').fill('No debería guardarse');
        await page.getByText('Los archivos cambiaron fuera de la app.').waitFor();
        assert.doesNotMatch(yaml('experience.yaml'), /No debería/);
        await button('Recargar').click();
        await saved();

        step = 'subir';
        await go('Revisar y subir');
        const commits = github.commits.size;
        await button('Subir cambios').click();
        await page.getByRole('heading', { name: 'Cambios subidos' }).waitFor();
        await page.getByRole('heading', { name: 'No hay cambios para subir' }).waitFor();
        await shot('subido');
        assert.equal(github.commits.size, commits + 1);
        assert.match(github.text('apps/portfolio/src/content/projects/cafe-te.yaml')!, /Una tienda\. Más texto\./);
        assert(github.files['apps/portfolio/src/assets/mi-logo.png']);

        step = 'cerrar justo después de escribir';
        await go('Experiencia');
        await page.getByLabel('Título').fill('Guardado al cerrar');
        await Promise.all([app.waitForEvent('close'), app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())]);
        assert.match(yaml('experience.yaml'), /Guardado al cerrar/);

        step = 'volver a abrir sin pedir el token';
        github.push({
            'apps/portfolio/src/content/profile.yaml': github
                .text('apps/portfolio/src/content/profile.yaml')!
                .replace(/role: .*/, 'role: Desde GitHub'),
        });
        app = await launch();
        const again = await app.firstWindow();
        again.setDefaultTimeout(8000);
        await again.getByRole('button', { name: 'Perfil', exact: true }).click();
        assert.equal(await again.getByLabel('Rol', { exact: true }).inputValue(), 'Desde GitHub');
        await again.getByRole('button', { name: 'Revisar y subir' }).click();
        await again.getByRole('heading', { name: '1 cambio para subir' }).waitFor();

        step = 'elegir versión cuando hay conflicto';
        github.push({
            'apps/portfolio/src/content/experience.yaml': github
                .text('apps/portfolio/src/content/experience.yaml')!
                .replace(/title: .*/, 'title: De otra computadora'),
        });
        await again.getByRole('button', { name: 'Subir cambios', exact: true }).click();
        if (shots)
            await again
                .getByText('Hay dos versiones')
                .waitFor()
                .then(() => again.screenshot({ path: join(shots, 'conflicto.png') }));
        await again.getByRole('button', { name: 'Usar la versión de GitHub' }).click();
        await again.getByRole('button', { name: 'Experiencia', exact: true }).click();
        assert.equal(await again.getByLabel('Título').inputValue(), 'De otra computadora');

        step = 'olvidar el token';
        await again.getByRole('button', { name: 'Cambiar token' }).click();
        await again.getByRole('button', { name: 'Olvidar token' }).click();
        await again.getByLabel('Token de acceso').waitFor();

        assert.deepEqual(
            problems.filter((p) => !p.includes('localhost')),
            [],
        );
    } catch (error) {
        console.error(`Falló en: ${step}\n`, error);
        if (shots)
            await app
                .windows()[0]
                ?.screenshot({ path: join(shots, 'falla.png') })
                .catch(() => {});
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.destroy()).catch(() => {});
        throw error;
    } finally {
        github.close();
        await app.close().catch(() => {});
        rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
});
