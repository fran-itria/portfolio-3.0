import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { Connection } from '../src/main/connection';
import { apiUrl, isRepoName } from '../src/main/github';
import type { Workspace } from '../src/main/workspace';
import type { Content, Section } from '../src/shared/schema';
import { FakeGitHub, REPO, TOKEN } from './fake-github';

const PREFIX = 'apps/portfolio/';
const CONTENT = `${PREFIX}src/content/`;
const portfolio = resolve(import.meta.dirname, '../../portfolio');
const plain = { available: () => false, encrypt: () => Buffer.alloc(0), decrypt: () => '' };
let dir: string;
let github: FakeGitHub;
let connection: Connection;
const space = () => connection.workspace as Workspace;
const save = async <S extends Section>(section: S, change: (value: Content[S]) => Content[S]) => {
    const { store } = space();
    const value = change((await store.read())[section]);
    expect(await store.save(section, value, await store.revision(), () => true)).toMatchObject({ status: 'saved' });
};
const names = async () => (await space().store.read()).projects.map((p) => p.name);

beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'editor-gh-'));
    github = new FakeGitHub();
    github.pushFolder(portfolio, PREFIX, ['src', 'public', 'package.json']);
    github.push({ 'README.md': 'raíz' });
    process.env.EDITOR_GITHUB_API = await github.listen();
    connection = new Connection(dir, plain);
    expect(await connection.connect(REPO, ` ${TOKEN}\n`)).toMatchObject({ status: 'connected', conflict: false });
});
afterEach(() => {
    github.close();
    delete process.env.EDITOR_GITHUB_API;
    rmSync(dir, { recursive: true, force: true });
});

test('baja solo el sitio, y al volver a abrir no pide el token', async () => {
    expect(await names()).toContain('Mates Paraná');
    expect(existsSync(join(space().site, 'README.md'))).toBe(false);
    expect(existsSync(join(space().site, 'enlace'))).toBe(false);
    expect(statSync(join(dir, 'connection.json')).mode & 0o777).toBe(0o600);
    expect(await new Connection(dir, plain).start()).toMatchObject({ status: 'connected', repo: REPO });
});

test('sirve también con el sitio en la raíz del repo', async () => {
    const files = Object.fromEntries(Object.entries(github.files).map(([p, d]) => [p.replace(PREFIX, ''), d]));
    github.push({ ...Object.fromEntries(Object.keys(github.files).map((p) => [p, null])), ...files });
    await connection.start();
    await save('profile', (p) => ({ ...p, role: 'Otro' }));
    expect(await space().publish()).toMatchObject({ status: 'published' });
    expect(github.text('src/content/profile.yaml')).toContain('role: Otro');
});

test('cifra el token cuando el sistema puede', async () => {
    const cipher = { available: () => true, encrypt: (t: string) => Buffer.from([...t].reverse().join('')), decrypt: (b: Buffer) => [...b.toString()].reverse().join('') };
    await new Connection(dir, cipher).connect(REPO, TOKEN);
    expect(readFileSync(join(dir, 'connection.json'), 'utf8')).not.toContain(TOKEN);
    expect(await new Connection(dir, cipher).start()).toMatchObject({ status: 'connected' });
});

test('explica los problemas del token y del repositorio', async () => {
    const fail = async (repo: string, token: string, text: string) =>
        expect(await connection.connect(repo, token)).toMatchObject({ status: 'disconnected', message: expect.stringContaining(text) });
    await fail(REPO, 'malo', 'no reconoce el token');
    await fail(REPO, 'con espacio', 'token completo');
    await fail('alguien/otro', TOKEN, 'No se encontró');
    await fail('../../user', TOKEN, 'usuario/nombre');
    github.canWrite = false;
    await fail(REPO, TOKEN, 'no tiene permiso');
    expect(isRepoName('a/..')).toBe(false);
    expect(apiUrl('https://malo.example.com')).toBe('https://api.github.com');
});

test('sube todo en un solo commit y no toca lo demás', async () => {
    const before = github.commits.size;
    const image = join(dir, 'Logo.png');
    writeFileSync(image, 'primera');
    await space().store.importImage(image, 'project'); // elegida y descartada
    writeFileSync(image, 'segunda');
    const { path } = await space().store.importImage(image, 'project');
    await save('projects', (list) => [...list.slice(1), { ...list[1], id: 'nuevo', name: 'Nuevo', image: path }]);
    await save('profile', (p) => ({ ...p, role: 'Ingeniero' }));
    expect(await space().changes()).toHaveLength(3);
    expect(await space().publish()).toMatchObject({ status: 'published', url: expect.stringContaining('/commit/') });
    expect(github.commits.size).toBe(before + 1);
    expect(github.text(`${CONTENT}profile.yaml`)).toContain('role: Ingeniero');
    expect(github.text(`${CONTENT}projects/nuevo.yaml`)).toContain('logo-2.png');
    expect(github.files[`${CONTENT}projects/mates-parana.yaml`]).toBeUndefined();
    expect(github.text(`${PREFIX}src/assets/logo-2.png`)).toBe('segunda');
    expect(github.files[`${PREFIX}src/assets/logo.png`]).toBeUndefined();
    expect(github.text('README.md')).toBe('raíz');
    expect(github.message).toMatch(/^Update portfolio content\n\n- .*Nuevo \(added\)/s);
    expect(await space().changes()).toEqual([]);
    expect(await space().publish()).toEqual({ status: 'nothing' });
    // Otra computadora ve lo mismo
    await connection.start();
    expect(await names()).toContain('Nuevo');
});

test('descartar todo deja sin nada para subir', async () => {
    await save('experience', (list) => list.map((x) => ({ ...x, title: `${x.title} 2` })));
    for (const change of await space().changes()) await space().discard(change.id);
    expect(await space().changes()).toEqual([]);
    expect(await space().publish()).toEqual({ status: 'nothing' });
});

test('junta cambios hechos en lugares distintos', async () => {
    await save('profile', (p) => ({ ...p, role: 'Mío' }));
    github.push({ [`${CONTENT}projects/smart-store.yaml`]: github.text(`${CONTENT}projects/smart-store.yaml`)!.replace('Smart Store', 'De otro') });
    expect(await space().publish()).toMatchObject({ status: 'published' });
    expect(github.text(`${CONTENT}profile.yaml`)).toContain('role: Mío');
    expect(github.text(`${CONTENT}projects/smart-store.yaml`)).toContain('De otro');
    expect(await names()).toContain('De otro');
});

test.each(['mine', 'theirs'] as const)('si los dos cambiaron lo mismo pregunta, y respeta "%s"', async (choice) => {
    await save('profile', (p) => ({ ...p, role: 'Mío' }));
    await save('experience', (list) => list.slice(1));
    github.push({ [`${CONTENT}profile.yaml`]: github.text(`${CONTENT}profile.yaml`)!.replace(/role: .*/, 'role: Ajeno') });
    const head = github.head;
    expect(await space().publish()).toEqual({ status: 'conflict' });
    expect(github.head).toBe(head);
    expect(await connection.start()).toMatchObject({ status: 'connected', conflict: true });
    await connection.resolve(choice);
    const changes = await space().changes();
    expect(changes.some((c) => c.section === 'experience')).toBe(true);
    expect(changes.find((c) => c.section === 'profile')?.fields).toEqual(choice === 'mine' ? [{ label: 'Rol', before: 'Ajeno', after: 'Mío' }] : undefined);
    expect(await space().publish()).toMatchObject({ status: 'published' });
    expect(github.text(`${CONTENT}profile.yaml`)).toContain(choice === 'mine' ? 'role: Mío' : 'role: Ajeno');
});

test('no pisa un commit que entra justo durante la subida', async () => {
    await save('profile', (p) => ({ ...p, role: 'Mío' }));
    github.beforePush = () => github.push({ 'README.md': 'nuevo' });
    await expect(space().publish()).rejects.toThrow('probá de nuevo');
    expect(github.text('README.md')).toBe('nuevo');
    expect(await space().publish()).toMatchObject({ status: 'published' });
    expect(github.text('README.md')).toBe('nuevo');
    expect(github.text(`${CONTENT}profile.yaml`)).toContain('role: Mío');
});

test('sin internet se sigue editando, y los cambios esperan', async () => {
    await save('profile', (p) => ({ ...p, role: 'Offline' }));
    github.close();
    const again = new Connection(dir, plain);
    expect(await again.start()).toMatchObject({ status: 'connected', offline: true });
    expect((await again.workspace!.store.read()).profile.role).toBe('Offline');
    expect(await again.workspace!.changes()).toHaveLength(1);
});

test('olvidar el token conserva lo que no se subió', async () => {
    await save('profile', (p) => ({ ...p, role: 'Pendiente' }));
    expect(connection.disconnect()).toMatchObject({ status: 'disconnected', repo: REPO });
    expect(readFileSync(join(dir, 'connection.json'), 'utf8')).not.toContain(TOKEN);
    expect(await connection.start()).toMatchObject({ status: 'disconnected' });
    await connection.connect(REPO, TOKEN);
    expect((await space().store.read()).profile.role).toBe('Pendiente');
});
