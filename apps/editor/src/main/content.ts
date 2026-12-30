import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { parse } from 'yaml';
import type { z } from 'zod';
import type { SaveResult } from '../shared/api';
import {
    type Content,
    errorsOf,
    experienceSchema,
    itemSchemas,
    type Profile,
    profileSchema,
    projectSchema,
    type Section,
    skillCategorySchema,
    uniqueSlug,
} from '../shared/schema';
import { updateYaml } from './yaml';

type Read = (file: string) => Promise<string>;
const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;

export const IMAGE_TYPES: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
};

/** Rutas relativas a src/content */
export const sectionFiles = (section: Exclude<Section, 'projects'>) => `${section}.yaml`;

const pick = <T extends z.ZodObject>(schema: T, value: Record<string, unknown>) =>
    Object.fromEntries(
        Object.keys(schema.shape)
            .filter((key) => value[key] !== undefined)
            .map((key) => [key, value[key]]),
    ) as z.infer<T>;

/** Arma el contenido a partir de los YAML. `read` puede leer del disco o de una versión de Git */
export async function parseContent(projectFiles: string[], read: Read): Promise<Content> {
    const yaml = async (file: string) => parse(await read(file));
    const projects = await Promise.all(
        projectFiles.map(async (file) => ({ ...(await yaml(`projects/${file}`)), id: file.replace(/\.yaml$/, '') })),
    );
    return {
        profile: pick(profileSchema, await yaml('profile.yaml')),
        projects: projects.sort(byOrder).map((p) => pick(projectSchema, { inProgress: false, technologies: [], ...p })),
        skills: ((await yaml('skills.yaml')) ?? []).sort(byOrder).map((c: never) => pick(skillCategorySchema, c)),
        experience: ((await yaml('experience.yaml')) ?? []).sort(byOrder).map((e: never) => pick(experienceSchema, e)),
    };
}

async function writeAtomic(file: string, text: string | Uint8Array) {
    await mkdir(dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    await writeFile(temp, text);
    await rename(temp, file);
}

export class ContentStore {
    readonly contentDir: string;
    readonly assetsDir: string;
    readonly publicDir: string;
    readonly svgDir: string;
    private queue: Promise<unknown> = Promise.resolve();

    constructor(readonly root: string) {
        this.contentDir = join(root, 'src/content');
        this.assetsDir = join(root, 'src/assets');
        this.publicDir = join(root, 'public');
        this.svgDir = join(root, 'src/svg');
    }

    /** Las escrituras van de a una para que dos guardados seguidos no se pisen */
    private exclusive<T>(task: () => Promise<T>): Promise<T> {
        const run = this.queue.then(task, task);
        this.queue = run.catch(() => {});
        return run;
    }

    async projectFiles() {
        return (await readdir(join(this.contentDir, 'projects'))).filter((f) => f.endsWith('.yaml')).sort();
    }

    async read(): Promise<Content> {
        return parseContent(await this.projectFiles(), (file) => readFile(join(this.contentDir, file), 'utf8'));
    }

    async revision(): Promise<string> {
        const hash = createHash('sha256');
        const projects = (await this.projectFiles()).map((f) => `projects/${f}`);
        for (const file of ['profile.yaml', 'skills.yaml', 'experience.yaml', ...projects])
            hash.update(file).update('\0').update(await readFile(join(this.contentDir, file))).update('\0');
        return hash.digest('hex');
    }

    /** Ruta absoluta de una imagen del YAML, o null si se sale de src/assets */
    private imageFile(section: 'profile' | 'projects', path: string): string | null {
        const file = resolve(this.contentDir, section === 'projects' ? 'projects' : '.', path);
        return file.startsWith(this.assetsDir + sep) ? file : null;
    }

    async images(content: Content): Promise<Record<string, string>> {
        const refs: ['profile' | 'projects', string | undefined][] = [
            ['profile', content.profile.photo],
            ...content.projects.map((p): ['projects', string | undefined] => ['projects', p.image]),
        ];
        const images: Record<string, string> = {};
        for (const [section, path] of refs) {
            const file = path && this.imageFile(section, path);
            if (path && file && existsSync(file)) images[path] = await dataUrl(file);
        }
        return images;
    }

    save<S extends Section>(section: S, value: Content[S], revision: string, iconExists: (id: string) => boolean): Promise<SaveResult> {
        return this.exclusive(async () => {
            if ((await this.revision()) !== revision) return { status: 'conflict' };
            const problem = this.validate(section, value, iconExists);
            if (problem) return { status: 'error', message: problem };
            await this.write(section, value);
            return { status: 'saved', revision: await this.revision() };
        });
    }

    /** Escribe sin comprobar la revisión: lo usa "Descartar" */
    restore<S extends Section>(section: S, update: (current: Content[S]) => Content[S]) {
        return this.exclusive(async () => this.write(section, update((await this.read())[section])));
    }

    private validate(section: Section, value: unknown, iconExists: (id: string) => boolean): string | null {
        const items = section === 'profile' ? [value] : (value as unknown[]);
        const schema = section === 'profile' ? profileSchema : itemSchemas[section];
        for (const item of items) {
            const [first] = Object.values(errorsOf(schema, item));
            if (first) return first;
        }
        if (section !== 'profile') {
            const ids = (value as { id: string }[]).map((item) => item.id);
            if (new Set(ids).size !== ids.length) return 'Hay dos elementos con el mismo identificador.';
        }
        // Lo que el build del sitio también exige: que existan las imágenes y los íconos
        if (section === 'profile') {
            const profile = value as Profile;
            const photo = this.imageFile('profile', profile.photo);
            if (!photo || !existsSync(photo)) return 'No se encuentra la foto en src/assets.';
            const cv = resolve(this.publicDir, `.${profile.links.cv}`);
            if (!cv.startsWith(this.publicDir + sep) || !existsSync(cv)) return 'No se encuentra el CV en public.';
        }
        if (section === 'projects')
            for (const project of value as Content['projects']) {
                const image = project.image && this.imageFile('projects', project.image);
                if (project.image && (!image || !existsSync(image))) return `No se encuentra la imagen de ${project.name}.`;
                const missing = project.technologies.find((t) => !iconExists(`local:${t}`));
                if (missing) return `No hay un ícono para ${missing}.`;
            }
        if (section === 'skills')
            for (const skill of (value as Content['skills']).flatMap((c) => c.skills))
                if (!iconExists(skill.icon)) return `No existe el ícono de ${skill.name}.`;
        return null;
    }

    private async write(section: Section, value: unknown) {
        if (section !== 'projects') {
            const data = section === 'profile' ? value : (value as object[]).map((item, i) => withOrder(item, i + 1));
            await this.writeYaml(join(this.contentDir, sectionFiles(section)), data);
            return;
        }
        const projects = value as Content['projects'];
        const dir = join(this.contentDir, 'projects');
        for (const [index, { id, ...project }] of projects.entries()) {
            const data: Record<string, unknown> = { order: index + 1, ...project };
            // Los campos opcionales vacíos no se escriben
            if (!project.inProgress) delete data.inProgress;
            if (!project.highlights?.length) delete data.highlights;
            await this.writeYaml(join(dir, `${id}.yaml`), data);
        }
        const keep = new Set(projects.map((p) => `${p.id}.yaml`));
        for (const file of await this.projectFiles()) if (!keep.has(file)) await rm(join(dir, file));
    }

    private async writeYaml(file: string, data: unknown) {
        const source = existsSync(file) ? await readFile(file, 'utf8') : '';
        const text = updateYaml(source, data);
        if (text !== source) await writeAtomic(file, text);
    }

    /** Copia un archivo elegido por el usuario sin pisar otro distinto que se llame igual */
    private async copyInto(dir: string, source: string, ext: string): Promise<string> {
        const data = await readFile(source);
        const name = source.slice(source.lastIndexOf(sep) + 1, -extname(source).length || undefined);
        const taken: string[] = [];
        for (;;) {
            const slug = uniqueSlug(name, taken);
            const file = join(dir, slug + ext);
            if (!existsSync(file)) {
                await writeAtomic(file, data);
                return file;
            }
            if (data.equals(await readFile(file))) return file;
            taken.push(slug);
        }
    }

    async importImage(source: string, target: 'profile' | 'project') {
        const ext = extname(source).toLowerCase();
        if (!IMAGE_TYPES[ext]) throw new Error('Ese formato de imagen no se puede usar.');
        const file = await this.copyInto(this.assetsDir, source, ext);
        const from = target === 'profile' ? this.contentDir : join(this.contentDir, 'projects');
        return { path: relative(from, file).split(sep).join('/'), dataUrl: await dataUrl(file) };
    }

    async importCv(source: string) {
        if (!(await readFile(source)).subarray(0, 1024).includes('%PDF-')) throw new Error('Ese archivo no es un PDF.');
        const file = await this.copyInto(this.publicDir, source, '.pdf');
        return `/${relative(this.publicDir, file)}`;
    }
}

function withOrder(item: object, order: number) {
    const { id, ...rest } = item as { id: string };
    return { id, order, ...rest };
}

async function dataUrl(file: string) {
    return `data:${IMAGE_TYPES[extname(file).toLowerCase()] ?? 'image/png'};base64,${(await readFile(file)).toString('base64')}`;
}
