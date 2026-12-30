import { type Document, isMap, isScalar, isSeq, parseDocument, type Node, YAMLMap } from 'yaml';
import { isDeepStrictEqual } from 'node:util';

const idOf = (node: unknown) => (isMap(node) ? node.get('id') : undefined);

/** Aplica `value` sobre un nodo existente, así se conservan comentarios, comillas y estilo */
function merge(doc: Document, node: unknown, value: unknown): Node {
    if (isScalar(node) && (typeof value !== 'object' || value === null)) {
        if (node.value !== value) node.value = value;
        return node;
    }
    if (isMap(node) && value && typeof value === 'object' && !Array.isArray(value)) {
        const entries = Object.entries(value).filter(([, v]) => v !== undefined);
        const keys = new Set(entries.map(([key]) => key));
        for (const pair of [...node.items]) {
            const key = String(isScalar(pair.key) ? pair.key.value : pair.key);
            if (!keys.has(key)) node.delete(key);
        }
        for (const [key, v] of entries) node.set(key, merge(doc, node.get(key, true), v));
        return node;
    }
    if (isSeq(node) && Array.isArray(value)) {
        const old = [...node.items];
        node.items = value.map((v, index) => {
            // Las listas con id se reordenan enteras; el resto se compara por contenido o posición
            const id = v && typeof v === 'object' ? (v as { id?: unknown }).id : undefined;
            const same =
                id !== undefined
                    ? old.find((item) => idOf(item) === id)
                    : (old.find((item) => isDeepStrictEqual((item as Node).toJS(doc), v)) ??
                      (old.length === value.length ? old[index] : undefined));
            const used = same && value.slice(0, index).some((prev) => prev === v);
            return merge(doc, used ? undefined : same, v);
        });
        return node;
    }
    const created = doc.createNode(value) as Node;
    if (isScalar(created) && typeof created.value === 'string' && created.value.length > 80) created.type = 'BLOCK_FOLDED';
    if (created instanceof YAMLMap)
        for (const pair of created.items)
            if (isScalar(pair.value) && typeof pair.value.value === 'string' && pair.value.value.length > 80)
                pair.value.type = 'BLOCK_FOLDED';
    return created;
}

/** Devuelve el YAML actualizado. Si el contenido no cambió devuelve el texto original tal cual */
export function updateYaml(source: string, value: unknown): string {
    const doc = parseDocument(source);
    if (doc.errors.length) throw doc.errors[0];
    const clean = JSON.parse(JSON.stringify(value));
    if (isDeepStrictEqual(doc.toJS(), clean)) return source;
    doc.contents = merge(doc, doc.contents, clean) as typeof doc.contents;
    // Las listas largas de una línea ([a, b, c]) quedan como estaban en vez de partirse
    const text = doc.toString({ lineWidth: 100 });
    // Nunca escribir algo que se lea distinto de lo que se quiso guardar
    if (!isDeepStrictEqual(parseDocument(text).toJS(), clean)) throw new Error('No se pudo escribir el archivo YAML.');
    return text;
}
