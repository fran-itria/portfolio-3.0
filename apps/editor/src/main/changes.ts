import { execFile } from 'node:child_process';
import { join, relative, sep } from 'node:path';
import { isDeepStrictEqual, promisify } from 'node:util';
import type { Change, ChangesResult } from '../shared/api';
import type { Content, Section } from '../shared/schema';
import { type ContentStore, parseContent } from './content';

const run = promisify(execFile);
const LIST_SECTIONS = ['projects', 'skills', 'experience'] as const;

const LABELS: Record<string, string> = {
    name: 'Nombre', role: 'Rol', tagline: 'Frase', availability: 'Cartel de disponibilidad', photo: 'Foto', github: 'GitHub',
    linkedin: 'LinkedIn', email: 'Correo', cv: 'CV', paragraphs: 'Sobre mí', softSkills: 'Habilidades blandas',
    description: 'Descripción', image: 'Imagen', background: 'Fondo', highlights: 'Puntos destacados', inProgress: 'En desarrollo',
    technologies: 'Tecnologías', web: 'Sitio web', code: 'Repositorio', title: 'Título', skills: 'Skills', date: 'Fecha',
};

function show(value: unknown): string {
    if (value === undefined || value === '' || (Array.isArray(value) && !value.length)) return 'Vacío';
    if (typeof value === 'boolean') return value ? 'Sí' : 'No';
    if (Array.isArray(value)) {
        const texts = value.map((v) => (typeof v === 'object' ? v.name : String(v)));
        return texts.join(texts.some((t) => t.length > 60) ? '\n\n' : ', ');
    }
    return String(value).replace(/<\/?strong>/g, '**');
}

function fields(before: object, after: object): Change['fields'] {
    const a = before as Record<string, unknown>;
    const b = after as Record<string, unknown>;
    return [...new Set([...Object.keys(a), ...Object.keys(b)])]
        .filter((key) => key !== 'id' && !isDeepStrictEqual(a[key], b[key]))
        .map((key) => {
            const [x, y] = [show(a[key]), show(b[key])];
            // Mismos nombres pero otro ícono: sin esto se vería "antes" igual que "ahora"
            return { label: LABELS[key] ?? key, before: x, after: x === y ? `${y} (cambió el ícono)` : y };
        });
}

export function diff(before: Content, after: Content): Change[] {
    const changes: Change[] = [];
    const flat = ({ links, about, ...rest }: Content['profile']) => ({ ...rest, ...links, ...about });
    const profile = fields(flat(before.profile), flat(after.profile));
    if (profile.length) changes.push({ id: 'profile', section: 'profile', title: 'Perfil', kind: 'modified', fields: profile });

    for (const section of LIST_SECTIONS) {
        type Item = Content[typeof section][number];
        const old = before[section] as Item[];
        const now = after[section] as Item[];
        const title = (item: Item) => ('name' in item ? item.name : item.title);
        for (const item of now) {
            const prev = old.find((o) => o.id === item.id);
            const id = `${section}/${item.id}`;
            if (!prev) changes.push({ id, section, title: title(item), kind: 'added', fields: [] });
            else {
                const list = fields(prev, item);
                if (list.length) changes.push({ id, section, title: title(item), kind: 'modified', fields: list });
            }
        }
        for (const item of old)
            if (!now.some((n) => n.id === item.id))
                changes.push({ id: `${section}/${item.id}`, section, title: title(item), kind: 'removed', fields: [] });
        const common = (list: Item[], other: Item[]) => list.filter((x) => other.some((y) => y.id === x.id));
        const [a, b] = [common(old, now), common(now, old)];
        if (!isDeepStrictEqual(a.map((x) => x.id), b.map((x) => x.id)))
            changes.push({
                id: `${section}/`,
                section,
                title: 'Orden',
                kind: 'reordered',
                fields: [{ label: 'Orden', before: a.map(title).join(', '), after: b.map(title).join(', ') }],
            });
    }
    return changes;
}

/** Vuelve una sola diferencia a como estaba, sin tocar el resto de los cambios */
export function revert<S extends Section>(section: S, itemId: string, before: Content[S], now: Content[S]): Content[S] {
    if (section === 'profile') return before;
    type Item = { id: string };
    const old = before as unknown as Item[];
    const list = now as unknown as Item[];
    let result: Item[];
    if (itemId === '') {
        const rank = (x: Item) => old.findIndex((o) => o.id === x.id);
        // Los agregados quedan en su lugar; el resto vuelve al orden anterior
        const sorted = list.filter((x) => rank(x) >= 0).sort((a, b) => rank(a) - rank(b));
        result = list.map((x) => (rank(x) >= 0 ? sorted.shift()! : x));
    } else {
        const prev = old.find((o) => o.id === itemId);
        if (!prev) result = list.filter((x) => x.id !== itemId);
        else if (list.some((x) => x.id === itemId)) result = list.map((x) => (x.id === itemId ? prev : x));
        else {
            result = [...list];
            // Vuelve justo después del vecino que tenía antes, si todavía está
            const neighbors = old.slice(0, old.indexOf(prev)).reverse();
            const neighbor = neighbors.find((o) => list.some((x) => x.id === o.id));
            result.splice(neighbor ? list.findIndex((x) => x.id === neighbor.id) + 1 : 0, 0, prev);
        }
    }
    return result as unknown as Content[S];
}

/** Contenido del último commit. Solo lee el Git local: no usa la red ni credenciales */
export class GitBaseline {
    constructor(private readonly store: ContentStore) {}

    private async git(...args: string[]) {
        return (await run('git', ['-C', this.store.root, ...args], { maxBuffer: 16 * 1024 * 1024 })).stdout;
    }

    async read(): Promise<Content> {
        const top = (await this.git('rev-parse', '--show-toplevel')).trim();
        const dir = relative(top, this.store.contentDir).split(sep).join('/');
        const list = await this.git('ls-tree', '--full-tree', '--name-only', 'HEAD', `${dir}/`, `${dir}/projects/`);
        const files = list.split('\n').filter((f) => f.startsWith(`${dir}/projects/`) && f.endsWith('.yaml'));
        if (!files.length) throw new Error('missing');
        return parseContent(files.map((f) => f.slice(dir.length + '/projects/'.length)), (file) => this.git('show', `HEAD:${dir}/${file}`));
    }

    async changes(): Promise<ChangesResult> {
        let before: Content;
        try {
            before = await this.read();
        } catch {
            return {
                status: 'unavailable',
                message: `No hay una versión anterior con la que comparar. Hacé un commit que incluya ${join('apps/portfolio/src/content')} y volvé a esta pantalla.`,
            };
        }
        return { status: 'ok', changes: diff(before, await this.store.read()) };
    }

    async discard(id: string) {
        const [section, item = ''] = id.split('/') as [Section, string?];
        const before = await this.read();
        if (!(section in before)) throw new Error('Cambio desconocido.');
        await this.store.restore(section, (now) => revert(section, item, before[section], now));
    }
}
