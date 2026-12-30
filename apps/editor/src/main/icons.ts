import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IconOption } from '../shared/api';

interface IconSet {
    icons: Record<string, { body: string; width?: number; height?: number }>;
    aliases?: Record<string, { parent: string }>;
    width?: number;
    height?: number;
}

// Marcas cuyo nombre no sale bien de convertir el identificador
const LABELS: Record<string, string> = {
    html5: 'HTML', css: 'CSS', javascript: 'JavaScript', typescript: 'TypeScript', mysql: 'MySQL', postgresql: 'PostgreSQL',
    mongodb: 'MongoDB', graphql: 'GraphQL', nestjs: 'Nest.js', php: 'PHP', github: 'GitHub', gitlab: 'GitLab',
    githubactions: 'GitHub Actions', tailwindcss: 'Tailwind', socketdotio: 'Socket.IO', typeorm: 'TypeORM', jsonwebtokens: 'JWT',
    sqlite: 'SQLite', fastapi: 'FastAPI', reactquery: 'React Query', reactrouter: 'React Router', pnpm: 'pnpm', npm: 'npm',
    // Archivos de src/svg
    Html: 'HTML', Css: 'CSS', Javascript: 'JavaScript', Typescript: 'TypeScript', 'Nest.Js': 'Nest.js', 'Next.Js': 'Next.js',
    PostgreSql: 'PostgreSQL', TailwindCSS: 'Tailwind', TypeOrm: 'TypeORM', Mercadopago: 'Mercado Pago',
};
const LIMIT = 60;
const label = (name: string) =>
    LABELS[name] ?? name.replace(/dotjs$/, '.js').replace(/dotio$/, '.io').replace(/^./, (c) => c.toUpperCase());
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Los mismos íconos que resuelve astro-icon: src/svg ("local:") y los sets de iconify instalados */
export class IconLibrary {
    private sets = new Map<string, IconSet>();

    constructor(private readonly root: string) {}

    private set(prefix: string): IconSet | null {
        if (!/^[a-z0-9-]+$/.test(prefix)) return null;
        const cached = this.sets.get(prefix);
        if (cached) return cached;
        const file = join(this.root, 'node_modules/@iconify-json', prefix, 'icons.json');
        if (!existsSync(file)) return null;
        const set = JSON.parse(readFileSync(file, 'utf8')) as IconSet;
        this.sets.set(prefix, set);
        return set;
    }

    private localNames() {
        return readdirSync(join(this.root, 'src/svg')).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)).sort();
    }

    svg(id: string): string | null {
        const colon = id.indexOf(':');
        const prefix = id.slice(0, colon);
        const name = id.slice(colon + 1);
        if (prefix === 'local')
            return this.localNames().includes(name) ? readFileSync(join(this.root, 'src/svg', `${name}.svg`), 'utf8') : null;
        const set = this.set(prefix);
        const icon = set?.icons[name] ?? set?.icons[set.aliases?.[name]?.parent ?? ''];
        if (!set || !icon) return null;
        const [w, h] = [icon.width ?? set.width ?? 16, icon.height ?? set.height ?? 16];
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${icon.body}</svg>`;
    }

    has = (id: string) => this.svg(id) !== null;

    technologies(): IconOption[] {
        // La etiqueta es el nombre del archivo porque es lo que muestra el sitio en los proyectos
        return this.localNames().map((name) => ({ id: `local:${name}`, label: name, svg: this.svg(`local:${name}`)! }));
    }

    search(query: string): IconOption[] {
        const q = plain(query);
        const option = (id: string, name: string): IconOption => ({ id, label: label(name), svg: this.svg(id)! });
        const local = this.localNames().map((name) => ({ id: `local:${name}`, name }));
        const known = new Set(local.map(({ name }) => plain(label(name))));
        const brands = Object.keys(this.set('simple-icons')?.icons ?? {})
            .filter((name) => !known.has(plain(label(name))))
            .map((name) => ({ id: `simple-icons:${name}`, name }));
        const suggested = 'nodedotjs express python git github docker figma mongodb mysql redis graphql astro vuedotjs vite jest postman prisma supabase vercel netlify'.split(' ');
        if (!q) return [...local, ...suggested.map((s) => brands.find((b) => b.name === s)).filter((b) => !!b)].map((i) => option(i.id, i.name));
        const score = (name: string) => {
            // "node" tiene que encontrar nodedotjs antes que otras marcas que empiezan igual
            const keys = [plain(label(name)), plain(name), plain(name.replace(/(dot)?js$/i, ''))];
            return keys.includes(q) ? 0 : keys.some((k) => k.startsWith(q)) ? 1 : keys.some((k) => k.includes(q)) ? 2 : 3;
        };
        return [...local, ...brands]
            .map((icon) => ({ ...icon, score: score(icon.name) }))
            .filter((icon) => icon.score < 3)
            .sort((a, b) => a.score - b.score || a.name.length - b.name.length)
            .slice(0, LIMIT)
            .map((icon) => option(icon.id, icon.name));
    }
}
