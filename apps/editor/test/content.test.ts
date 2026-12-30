import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { GitBaseline } from '../src/main/changes';
import { ContentStore } from '../src/main/content';
import { findNode, findPortfolio, Settings } from '../src/main/locate';
import { IconLibrary } from '../src/main/icons';
import { updateYaml } from '../src/main/yaml';
import type { Content, Section } from '../src/shared/schema';

const portfolio = resolve(import.meta.dirname, '../../portfolio');
let dir: string;
let store: ContentStore;
let icons: IconLibrary;
const file = (path: string) => readFileSync(join(dir, 'src/content', path), 'utf8');
const save = async <S extends Section>(section: S, value: Content[S]) =>
    store.save(section, value, await store.revision(), icons.has);

// Siempre sobre una copia: los tests no tocan el portafolio real
beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'editor-'));
    for (const path of ['src/content', 'src/assets', 'src/svg', 'public']) cpSync(join(portfolio, path), join(dir, path), { recursive: true });
    symlinkSync(join(portfolio, 'node_modules'), join(dir, 'node_modules'));
    store = new ContentStore(dir);
    icons = new IconLibrary(dir);
    const git = (...args: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]);
    git('init', '-q');
    git('add', 'src');
    git('commit', '-qm', 'base');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test('guardar sin cambios no modifica ningún archivo', async () => {
    const before = await store.revision();
    const content = await store.read();
    for (const section of ['profile', 'projects', 'skills', 'experience'] as const)
        expect(await save(section, content[section])).toMatchObject({ status: 'saved' });
    expect(await store.revision()).toBe(before);
});

test('lo guardado se lee igual, en todas las secciones', async () => {
    const content = await store.read();
    content.profile.tagline = 'con: dos puntos, "comillas" y #numeral';
    content.profile.availability = undefined;
    content.profile.about.paragraphs.push(`<strong>Nuevo</strong> ${'texto largo '.repeat(20)}`.trim());
    content.projects[1].description = 'Línea uno\nLínea dos';
    content.projects[2].highlights = ['Uno', 'Dos'];
    content.projects[0].web = undefined;
    content.skills[0].skills.push({ name: 'Redis', icon: 'simple-icons:redis' });
    content.experience[1].title = 'Otro título';
    for (const section of ['profile', 'projects', 'skills', 'experience'] as const)
        expect(await save(section, content[section])).toMatchObject({ status: 'saved' });
    expect(await store.read()).toEqual(JSON.parse(JSON.stringify(content)));
});

test('agregar, ordenar y eliminar proyectos', async () => {
    const { projects } = await store.read();
    const added = { id: 'nuevo', name: 'Nuevo', description: 'Algo', background: '#000', inProgress: true, technologies: ['React'] };
    await save('projects', [added, projects[2], projects[0]]);
    expect((await store.read()).projects.map((p) => p.id)).toEqual(['nuevo', projects[2].id, projects[0].id]);
    expect(await store.projectFiles()).toHaveLength(3);
    expect(file('projects/nuevo.yaml')).toContain('order: 1');
});

test('conserva los comentarios', () => {
    const source = '# arriba\nname: A # al lado\nlist:\n  # sobre b\n  - b\n  - c\n';
    const out = updateYaml(source, { name: 'Z', list: ['c', 'b'] });
    for (const comment of ['# arriba', '# al lado', '# sobre b']) expect(out).toContain(comment);
});

test('elementos repetidos en una lista no se pierden', () => {
    expect(updateYaml('list: [a, b]\n', { list: ['a', 'a', 'b'] })).toContain('a, a, b');
});

test('rechaza lo que rompería el build del sitio', async () => {
    const before = await store.revision();
    const bad = async (section: Section, change: (c: Content) => void) => {
        const content = await store.read();
        change(content);
        expect(await save(section, content[section])).toMatchObject({ status: 'error' });
    };
    await bad('projects', (c) => (c.projects[0].web = 'javascript:alert(1)'));
    await bad('projects', (c) => (c.projects[0].technologies = ['NoExiste']));
    await bad('projects', (c) => (c.projects[0].image = '../../../package.json'));
    await bad('projects', (c) => (c.projects[0].id = '../fuera'));
    await bad('projects', (c) => (c.projects[1].id = c.projects[0].id));
    await bad('skills', (c) => (c.skills[0].skills = []));
    await bad('skills', (c) => (c.skills[0].skills[0].icon = 'simple-icons:no-existe'));
    await bad('profile', (c) => (c.profile.links.cv = '/../src/content/profile.yaml'));
    await bad('experience', (c) => (c.experience[0].title = ' '));
    expect(await store.revision()).toBe(before);
});

test('no pisa un archivo editado por fuera', async () => {
    const revision = await store.revision();
    const { experience } = await store.read();
    writeFileSync(join(dir, 'src/content/experience.yaml'), `${file('experience.yaml')}\n# editado a mano\n`);
    expect(await store.save('experience', experience.slice(1), revision, icons.has)).toEqual({ status: 'conflict' });
    expect(file('experience.yaml')).toContain('# editado a mano');
});

test('importa imágenes y CV sin pisar archivos con el mismo nombre', async () => {
    const one = join(dir, 'Mi Logo.png');
    writeFileSync(one, 'uno');
    const first = await store.importImage(one, 'project');
    expect(first.path).toBe('../../assets/mi-logo.png');
    expect((await store.importImage(one, 'profile')).path).toBe('../assets/mi-logo.png');
    writeFileSync(one, 'dos');
    expect((await store.importImage(one, 'project')).path).toBe('../../assets/mi-logo-2.png');
    await expect(store.importCv(one)).rejects.toThrow('PDF');
    writeFileSync(join(dir, 'cv.pdf'), '%PDF-1.7 x');
    expect(await store.importCv(join(dir, 'cv.pdf'))).toBe('/cv.pdf');
});

test('lista los cambios contra el último commit y los descarta de a uno', async () => {
    const git = new GitBaseline(store);
    const original = await store.read();
    expect(await git.changes()).toEqual({ status: 'ok', changes: [] });
    const c = await store.read();
    c.profile.role = 'Otro';
    await save('profile', c.profile);
    const [a, b, removed, ...rest] = c.projects;
    await save('projects', [b, { ...a, name: 'Cambiado' }, ...rest, { ...a, id: 'extra' }]);
    const result = await git.changes();
    if (result.status !== 'ok') throw new Error();
    expect(result.changes.map((x) => `${x.kind} ${x.id}`).sort()).toEqual(
        [`added projects/extra`, `modified profile`, `modified projects/${a.id}`, `removed projects/${removed.id}`, `reordered projects/`].sort(),
    );
    for (const change of result.changes) await git.discard(change.id);
    expect(await store.read()).toEqual(original);
    expect(await git.changes()).toEqual({ status: 'ok', changes: [] });
});

test('recuperar un eliminado lo deja en su lugar aunque se haya agregado otro antes', async () => {
    const git = new GitBaseline(store);
    const { projects } = await store.read();
    await save('projects', [{ ...projects[0], id: 'extra' }, ...projects.slice(0, -1)]);
    await git.discard(`projects/${projects.at(-1)!.id}`);
    expect((await store.read()).projects.map((p) => p.id)).toEqual(['extra', ...projects.map((p) => p.id)]);
});

test('avisa cuando no hay commit con el que comparar', async () => {
    rmSync(join(dir, '.git'), { recursive: true });
    expect(await new GitBaseline(store).changes()).toMatchObject({ status: 'unavailable' });
});

test('busca íconos que el sitio puede resolver', () => {
    expect(icons.search('node')[0]).toMatchObject({ id: 'simple-icons:nodedotjs', label: 'Node.js' });
    expect(icons.search('react')[0].id).toBe('local:React');
    expect(icons.search('zzzzzz')).toEqual([]);
    expect(icons.has('fa6-solid:code')).toBe(true);
    expect(icons.has('local:../assets/astro')).toBe(false);
});

test('reconoce la carpeta del repo o la del sitio, y la recuerda', () => {
    expect(findPortfolio(dir)).toBe(dir);
    expect(findPortfolio(resolve(portfolio, '../..'))).toBe(portfolio);
    expect(findPortfolio(tmpdir())).toBeNull();
    const settings = new Settings(join(dir, 'settings.json'));
    expect(settings.folder).toBeNull();
    settings.folder = dir;
    expect(new Settings(join(dir, 'settings.json')).folder).toBe(dir);
});

test('encuentra Node aunque no esté en el PATH', async () => {
    const fake = (path: string) => {
        mkdirSync(join(path, '..'), { recursive: true });
        writeFileSync(path, '');
        chmodSync(path, 0o755);
        return path;
    };
    const env = { PATH: '/nada', SHELL: '/bin/false', HOME: dir };
    expect(await findNode(env, dir)).toBeNull();
    fake(join(dir, '.nvm/versions/node/v9.0.0/bin/node'));
    const newest = fake(join(dir, '.nvm/versions/node/v24.0.0/bin/node'));
    expect(await findNode(env, dir)).toBe(newest);
    const viaShell = fake(join(dir, 'shell/node'));
    writeFileSync(join(dir, '.bash_profile'), `echo ruido; export PATH="${join(dir, 'shell')}"`);
    expect(await findNode({ ...env, SHELL: '/bin/bash' }, dir)).toBe(viaShell);
});
