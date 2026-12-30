import { defineCollection } from "astro:content";
import { file, glob } from "astro/loaders";
import { z } from "astro/zod";

// Todo el contenido del sitio vive en src/content y se valida al compilar:
// si falta un campo o un link es inválido, el build falla.

// Datos personales, contacto y "Sobre mí" (un único archivo)
const profile = defineCollection({
    loader: glob({ base: "./src/content", pattern: "profile.yaml" }),
    schema: ({ image }) =>
        z.object({
            name: z.string(),
            role: z.string(),
            tagline: z.string(),
            // Sin availability no se muestra el cartel de disponibilidad
            availability: z.string().optional(),
            photo: image(),
            links: z.object({
                github: z.url(),
                linkedin: z.url(),
                email: z.email(),
                // Ruta de un archivo dentro de /public
                cv: z.string().startsWith("/"),
            }),
            about: z.object({
                // Cada párrafo admite HTML en línea, por ejemplo <strong>
                paragraphs: z.array(z.string()).min(1),
                softSkills: z.array(z.string()),
            }),
        }),
});

// Un archivo por proyecto. El de menor "order" es el destacado
const projects = defineCollection({
    loader: glob({ base: "./src/content/projects", pattern: "*.yaml" }),
    schema: ({ image }) =>
        z.object({
            order: z.number(),
            name: z.string(),
            description: z.string(),
            // Sin image se muestra el nombre del proyecto
            image: image().optional(),
            // Fondo detrás del logo (los logos son claros o de color, necesitan contraste propio)
            background: z.string(),
            highlights: z.array(z.string()).optional(),
            inProgress: z.boolean().default(false),
            // Nombres de archivos de src/svg, sin la extensión
            technologies: z.array(z.string()),
            web: z.url().optional(),
            // Sin code si el repositorio es privado
            code: z.url().optional(),
        }),
});

const skills = defineCollection({
    loader: file("./src/content/skills.yaml"),
    schema: z.object({
        order: z.number(),
        title: z.string(),
        // Los íconos "local:" salen de src/svg, el resto de los sets de iconify instalados
        skills: z.array(z.object({ name: z.string(), icon: z.string() })).min(1),
    }),
});

const experience = defineCollection({
    loader: file("./src/content/experience.yaml"),
    schema: z.object({
        order: z.number(),
        date: z.string(),
        title: z.string(),
        role: z.string(),
        description: z.string(),
    }),
});

export const collections = { profile, projects, skills, experience };
