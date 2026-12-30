import { type ReactNode, useState } from 'react';
import { type Content, errorsOf, itemSchemas } from '../../shared/schema';
import { Confirm, IconButton, move, Sortable } from './ui';
import type { Editor } from './useEditor';

type ListSection = 'projects' | 'experience';

/** Lo que comparten Proyectos y Experiencia: elegir, ordenar, agregar y eliminar elementos */
export function useItems<S extends ListSection>(editor: Editor, section: S, title: (item: Content[S][number]) => string) {
    type T = Content[S][number];
    const items = editor.content![section] as T[];
    const [selected, setSelected] = useState<string | null>(null);
    const [asking, setAsking] = useState(false);
    const found = items.findIndex((item) => editor.keyOf(item.id) === selected);
    const index = Math.max(0, found);
    const item = items[index] as T | undefined;
    const set = (change: (list: T[]) => T[]) => editor.update(section, (list) => change(list as T[]) as Content[S]);

    const patch = (change: Partial<T>) => set((list) => list.map((x) => (x.id === item?.id ? { ...x, ...change } : x)));
    const add = (created: T) => {
        set((list) => [...list, created]);
        setSelected(created.id);
    };
    const onMove = (from: number, to: number) => {
        // Sin selección explícita se muestra el primero: hay que fijarlo antes de que cambie el orden
        if (item) setSelected(editor.keyOf(item.id));
        set((list) => move(list, from, to));
    };

    const list = (hint: string, subtitle: (item: T, index: number) => string): ReactNode => (
        <section className="list" aria-label="Lista">
            <p className="hint">{hint}</p>
            <Sortable
                items={items}
                keyOf={(x) => editor.keyOf(x.id)}
                nameOf={title}
                onMove={onMove}
                className="rows"
                itemClassName={(x) => (x === item ? 'list-row selected' : 'list-row')}
            >
                {(x, i) => (
                    <button type="button" className="pick" aria-pressed={x === item} onClick={() => setSelected(editor.keyOf(x.id))}>
                        <span className="pick-title">{title(x)}</span>
                        <span className="muted small">
                            {Object.keys(errorsOf(itemSchemas[section], x)).length ? 'Incompleto, sin guardar' : subtitle(x, i)}
                        </span>
                    </button>
                )}
            </Sortable>
        </section>
    );

    const header = item && (
        <div className="item-header">
            <h2>{title(item)}</h2>
            <IconButton label="Mover arriba" icon="up" disabled={index === 0} onClick={() => onMove(index, index - 1)} />
            <IconButton label="Mover abajo" icon="down" disabled={index === items.length - 1} onClick={() => onMove(index, index + 1)} />
            <IconButton label="Eliminar" icon="trash" onClick={() => setAsking(true)} />
            {asking && (
                <Confirm
                    message={`¿Eliminar “${title(item)}” de tu portafolio?`}
                    action="Eliminar"
                    onCancel={() => setAsking(false)}
                    onConfirm={() => {
                        setAsking(false);
                        const next = items[index + 1] ?? items[index - 1];
                        setSelected(next ? editor.keyOf(next.id) : null);
                        set((l) => l.filter((x) => x.id !== item.id));
                    }}
                />
            )}
        </div>
    );

    return { item, index, items, patch, add, list, header, errors: item ? errorsOf(itemSchemas[section], item) : {} };
}
