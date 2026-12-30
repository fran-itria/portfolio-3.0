import { getCollection, getEntry } from "astro:content";

// getCollection no garantiza el orden, así que se ordena siempre por "order"
const byOrder = (a: { data: { order: number } }, b: { data: { order: number } }) => a.data.order - b.data.order;

export async function getProfile() {
    const entry = await getEntry("profile", "profile");
    if (!entry) throw new Error("Falta src/content/profile.yaml");
    return entry.data;
}

export async function getProjects() {
    return (await getCollection("projects")).sort(byOrder).map(({ data }) => data);
}

export async function getSkills() {
    return (await getCollection("skills")).sort(byOrder).map(({ data }) => data);
}

export async function getExperience() {
    return (await getCollection("experience")).sort(byOrder).map(({ data }) => data);
}
