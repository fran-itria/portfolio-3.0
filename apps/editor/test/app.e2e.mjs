// Abre la app compilada sobre una copia del portafolio y la usa como una persona.
// Correr con: pnpm --filter editor build && pnpm --filter editor e2e
// Con APP_BINARY prueba un ejecutable ya empaquetado, sin el PATH de la terminal, como al abrirlo desde el menú
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';

const editor = resolve(import.meta.dirname, '..');
const portfolio = resolve(editor, '../portfolio');
const temp = mkdtempSync(join(tmpdir(), 'editor-e2e-'));
const root = join(temp, 'apps/portfolio');
const shots = process.env.SHOTS_DIR;
mkdirSync(root, { recursive: true });
for (const path of ['src', 'public', 'astro.config.mjs', 'package.json', 'tsconfig.json']) cpSync(join(portfolio, path), join(root, path), { recursive: true });
symlinkSync(join(portfolio, 'node_modules'), join(root, 'node_modules'));
const git = (...args) => execFileSync('git', ['-C', temp, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]);
git('init', '-q');
git('add', 'apps/portfolio/src');
git('commit', '-qm', 'base');
const yaml = (path) => readFileSync(join(root, 'src/content', path), 'utf8');

const binary = process.env.APP_BINARY;
const user = join(temp, 'user');
mkdirSync(user);
const { PORTFOLIO_DIR: _, ...env } = process.env;
if (binary) {
    // Como si ya se hubiera elegido la carpeta del repo la primera vez
    writeFileSync(join(user, 'settings.json'), JSON.stringify({ folder: temp }));
    env.PATH = '/usr/bin:/bin';
} else env.PORTFOLIO_DIR = root;
const app = await _electron.launch({
    executablePath: binary ?? createRequire(import.meta.url)('electron'),
    args: ['--ozone-platform=headless', '--ozone-override-screen-size=1600,1000', `--user-data-dir=${user}`, ...(binary ? [] : [editor])],
    env,
});
let step = '';
try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(8000);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900));
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => m.type() === 'error' && page.url() && problems.push(m.text()));
    const button = (name, options) => page.getByRole('button', { name, exact: true, ...options });
    const go = (name) => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
    const saved = () => page.getByText('Todo guardado en esta computadora.').waitFor();
    const shot = async (name) => shots && page.screenshot({ path: join(shots, `${name}.png`) });
    const pick = (file) => app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, file);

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
    const from = await button('Mover Café & Té').boundingBox();
    const to = await button('Mover Mates Paraná').boundingBox();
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
    await go('Cambios');
    await page.getByRole('heading', { name: /cambios nuevos/ }).waitFor();
    await shot('cambios');
    await page.getByRole('article').filter({ hasText: 'Smart Store' }).getByRole('button', { name: 'Descartar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Descartar' }).click();
    await page.getByRole('article').filter({ hasText: 'Smart Store' }).waitFor({ state: 'detached' });
    assert(existsSync(join(root, 'src/content/projects/smart-store.yaml')));

    step = 'sitio real';
    await go('Mi sitio');
    const frame = page.frameLocator('iframe');
    await frame.getByText('Café & Té').first().waitFor({ state: 'attached', timeout: 40000 });
    await frame.getByText('MongoDB').first().waitFor({ state: 'attached' });
    await page.waitForTimeout(3500);
    await shot('sitio');
    // Lo que guarda la app tiene que servir para el build de producción
    execFileSync('node', [join(root, 'node_modules/astro/bin/astro.mjs'), 'build'], { cwd: root, stdio: 'pipe' });
    assert.match(readFileSync(join(root, 'dist/index.html'), 'utf8'), /<strong>detallista<\/strong>/);

    step = 'edición por fuera';
    await go('Experiencia');
    writeFileSync(join(root, 'src/content/experience.yaml'), `${yaml('experience.yaml')}# a mano\n`);
    await page.getByLabel('Título').fill('No debería guardarse');
    await page.getByText('Los archivos cambiaron fuera de la app.').waitFor();
    assert.doesNotMatch(yaml('experience.yaml'), /No debería/);
    await button('Recargar').click();
    await saved();

    step = 'cerrar justo después de escribir';
    await page.getByLabel('Título').fill('Guardado al cerrar');
    await Promise.all([app.waitForEvent('close'), app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())]);
    assert.match(yaml('experience.yaml'), /Guardado al cerrar/);

    assert.deepEqual(problems.filter((p) => !p.includes('localhost')), []);
    console.log('OK');
} catch (error) {
    console.error(`Falló en: ${step}\n`, error);
    process.exitCode = 1;
    if (shots) await app.windows()[0]?.screenshot({ path: join(shots, 'falla.png') }).catch(() => {});
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.destroy()).catch(() => {});
} finally {
    await app.close().catch(() => {});
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
