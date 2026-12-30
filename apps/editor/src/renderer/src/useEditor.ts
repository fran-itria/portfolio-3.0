import { useCallback, useEffect, useRef, useState } from 'react';
import type { DirtyState, Snapshot } from '../../shared/api';
import { type Content, errorsOf, itemSchemas, profileSchema, type Section, uniqueSlug } from '../../shared/schema';

const DELAY = 500;
const DRAFT = 'draft--';
let drafts = 0;
/** Id provisorio: el definitivo sale del nombre, cuando el elemento está completo y se guarda */
export const draftId = () => `${DRAFT}${++drafts}`;

export type Status = 'saved' | 'saving' | 'invalid' | 'conflict' | 'error';
type Item = { id: string; name?: string; title?: string };
const SECTIONS: Section[] = ['profile', 'projects', 'skills', 'experience'];

const isValid = (section: Section, value: unknown) =>
    Object.keys(errorsOf(section === 'profile' ? profileSchema : itemSchemas[section], value)).length === 0;

const sectionValid = (section: Section, content: Content) =>
    section === 'profile' ? isValid(section, content.profile) : content[section].every((item) => isValid(section, item));

export function useEditor() {
    const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
    const [content, setContent] = useState<Content | null>(null);
    const [status, setStatus] = useState<Status>('saved');
    const [message, setMessage] = useState('');
    // Los refs son la fuente de verdad del guardado, que corre fuera del render
    const current = useRef<Content | null>(null);
    const saved = useRef<Content | null>(null);
    const revision = useRef('');
    const dirty = useRef(new Set<Section>());
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const queue = useRef<Promise<void>>(Promise.resolve());
    const blocked = useRef(false);
    // id definitivo -> id provisorio, para que React no remonte lo que se está editando
    const keys = useRef(new Map<string, string>());

    const report = useCallback((next: Status, text = '') => {
        setStatus(next);
        setMessage(text);
        const state: DirtyState = next === 'saved' ? 'clean' : next === 'saving' ? 'pending' : 'invalid';
        window.editor.setDirty(state);
    }, []);

    const load = useCallback(async () => {
        clearTimeout(timer.current);
        await queue.current;
        const next = await window.editor.load();
        current.current = saved.current = next.content;
        revision.current = next.revision;
        dirty.current.clear();
        blocked.current = false;
        setContent(next.content);
        setSnapshot(next);
        report('saved');
    }, [report]);

    const run = useCallback(async () => {
        while (dirty.current.size && !blocked.current) {
            const section = [...dirty.current][0];
            dirty.current.delete(section);
            const now = current.current!;
            let value: unknown;
            if (section === 'profile') {
                if (!isValid(section, now.profile)) continue;
                value = now.profile;
            } else {
                // Un elemento a medio completar no frena al resto: queda como estaba en disco
                const old = saved.current![section] as Item[];
                const taken = [...old, ...(now[section] as Item[])].map((item) => item.id);
                const renamed = (now[section] as Item[]).map((item) => {
                    if (!item.id.startsWith(DRAFT) || !isValid(section, item)) return item;
                    const id = uniqueSlug(item.name ?? item.title ?? '', taken);
                    taken.push(id);
                    keys.current.set(id, item.id);
                    return { ...item, id };
                });
                if (renamed.some((item, i) => item !== (now[section] as Item[])[i])) {
                    current.current = { ...now, [section]: renamed };
                    setContent(current.current);
                }
                value = renamed.flatMap((item) => (isValid(section, item) ? item : (old.find((o) => o.id === item.id) ?? [])));
            }
            const result = await window.editor.save(section, value as never, revision.current).catch((error: Error) => ({
                status: 'error' as const,
                message: error.message,
            }));
            if (result.status === 'saved') {
                revision.current = result.revision;
                saved.current = { ...saved.current!, [section]: value };
            } else {
                dirty.current.add(section);
                blocked.current = true;
                report(result.status, result.status === 'error' ? result.message : '');
                return;
            }
        }
        if (!blocked.current) report(SECTIONS.every((s) => sectionValid(s, current.current!)) ? 'saved' : 'invalid');
    }, [report]);

    const flush = useCallback(() => {
        clearTimeout(timer.current);
        queue.current = queue.current.then(run);
        return queue.current;
    }, [run]);

    const update = useCallback(
        <S extends Section>(section: S, change: (value: Content[S]) => Content[S]) => {
            current.current = { ...current.current!, [section]: change(current.current![section]) };
            setContent(current.current);
            dirty.current.add(section);
            // Después de un error, el próximo cambio vuelve a intentar. Un conflicto espera la decisión del usuario
            setStatus((now) => {
                if (now === 'conflict') return now;
                blocked.current = false;
                setMessage('');
                return 'saving';
            });
            window.editor.setDirty('pending');
            clearTimeout(timer.current);
            timer.current = setTimeout(flush, DELAY);
        },
        [flush],
    );

    useEffect(() => {
        load().catch((error: Error) => report('error', error.message));
        return window.editor.onFlush(flush);
    }, [load, flush, report]);

    // Al volver a la app, tomar lo que se haya editado a mano en los YAML
    useEffect(() => {
        const onFocus = async () => {
            if (status !== 'saved' || dirty.current.size || !revision.current) return;
            const known = revision.current;
            const disk = await window.editor.revision();
            if (disk !== known && known === revision.current && !dirty.current.size) await load();
        };
        window.addEventListener('focus', onFocus);
        return () => window.removeEventListener('focus', onFocus);
    }, [status, load]);

    const addImage = (path: string, dataUrl: string) =>
        setSnapshot((s) => s && { ...s, images: { ...s.images, [path]: dataUrl } });
    const addIcon = (id: string, svg: string) => setSnapshot((s) => s && { ...s, icons: { ...s.icons, [id]: svg } });
    const keyOf = (id: string) => keys.current.get(id) ?? id;

    return { snapshot, content, status, message, update, load, flush, addImage, addIcon, keyOf };
}

export type Editor = ReturnType<typeof useEditor>;
