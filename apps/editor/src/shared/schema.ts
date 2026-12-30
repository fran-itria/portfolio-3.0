import { z } from 'zod';

// Copia de las reglas de apps/portfolio/src/content.config.ts, con mensajes para mostrar
// en los formularios. Aquel archivo usa image(), que solo existe dentro de Astro: acá las
// imágenes son la ruta escrita en el YAML y main comprueba que el archivo exista.
// Si cambia un campo en content.config.ts hay que cambiarlo también acá.

const required = (message: string) => z.string().refine((value) => value.trim() !== '', message);
const link = z.string().refine((value) => {
    if (/\s/.test(value)) return false;
    try {
        const url = new URL(value);
        return /^https?:$/.test(url.protocol) && url.hostname.includes('.');
    } catch {
        return false;
    }
}, 'Escribí el link completo, con https://');

export const profileSchema = z.object({
    name: required('Poné tu nombre.'),
    role: required('Poné tu rol.'),
    tagline: required('Escribí la frase que va debajo del rol.'),
    availability: required('Escribí el texto del cartel o desactivalo.').optional(),
    photo: required('Elegí una foto.'),
    links: z.object({
        github: link,
        linkedin: link,
        email: z.email('Revisá el correo, parece incompleto.'),
        cv: z.string().startsWith('/', 'Elegí el PDF de tu CV.'),
    }),
    about: z.object({
        paragraphs: z.array(required('Escribí algo o quitá el párrafo.')).min(1, 'Agregá al menos un párrafo.'),
        softSkills: z.array(required('Escribí la habilidad.')),
    }),
});

export const projectSchema = z.object({
    // Nombre del archivo YAML, sin extensión
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    name: required('Poné un nombre para el proyecto.'),
    description: required('Contá en pocas líneas de qué se trata.'),
    image: z.string().optional(),
    background: required('Elegí un fondo.'),
    highlights: z.array(required('Escribí el punto o quitalo.')).optional(),
    inProgress: z.boolean(),
    technologies: z.array(z.string()),
    web: link.optional(),
    code: link.optional(),
});

export const skillCategorySchema = z.object({
    id: z.string().min(1),
    title: required('Poné un nombre a la categoría.'),
    skills: z
        .array(z.object({ name: required('Poné un nombre a cada skill.'), icon: z.string().min(1) }))
        .min(1, 'Agregá al menos una skill o eliminá la categoría.'),
});

export const DATE_SEPARATOR = ' — ';

export const experienceSchema = z.object({
    id: z.string().min(1),
    // "Desde — Hasta", o solo "Desde"
    date: z.string().refine((value) => value.split(DATE_SEPARATOR)[0].trim() !== '', 'Indicá cuándo empezó.'),
    title: required('Poné un título.'),
    role: required('Poné el rol o la institución.'),
    description: required('Contá brevemente qué hiciste.'),
});

export type Profile = z.infer<typeof profileSchema>;
export type Project = z.infer<typeof projectSchema>;
export type SkillCategory = z.infer<typeof skillCategorySchema>;
export type Experience = z.infer<typeof experienceSchema>;

export interface Content {
    profile: Profile;
    projects: Project[];
    skills: SkillCategory[];
    experience: Experience[];
}
export type Section = keyof Content;

export type Errors = Record<string, string>;

/** Errores por campo, con la ruta unida por puntos: { "links.github": "Escribí…" } */
export function errorsOf(schema: z.ZodType, value: unknown): Errors {
    const result = schema.safeParse(value);
    if (result.success) return {};
    const errors: Errors = {};
    for (const issue of result.error.issues) errors[issue.path.join('.')] ??= issue.message;
    return errors;
}

export const itemSchemas = {
    projects: projectSchema,
    skills: skillCategorySchema,
    experience: experienceSchema,
} as const;

export function slugify(text: string): string {
    const slug = text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return slug || 'item';
}

export function uniqueSlug(text: string, taken: string[]): string {
    const base = slugify(text);
    let slug = base;
    for (let n = 2; taken.includes(slug); n++) slug = `${base}-${n}`;
    return slug;
}
