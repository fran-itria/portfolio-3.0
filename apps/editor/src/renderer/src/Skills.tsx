import { useEffect, useState } from 'react';
import type { IconOption } from '../../shared/api';
import { errorsOf, type SkillCategory, skillCategorySchema } from '../../shared/schema';
import { AddButton, Confirm, Field, Icon, IconButton, move, Screen, Sortable, TechIcon } from './ui';
import { draftId, type Editor } from './useEditor';

const GENERIC = 'fa6-solid:code';
const name = (c?: SkillCategory) => c?.title.trim() || 'la categoría sin nombre';

export function Skills({ editor }: { editor: Editor }) {
    const categories = editor.content!.skills;
    const { icons } = editor.snapshot!;
    const [target, setTarget] = useState<string | null>(null);
    const [asking, setAsking] = useState<SkillCategory | null>(null);
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<IconOption[]>([]);
    const current = categories.find((c) => editor.keyOf(c.id) === target) ?? categories[0];

    useEffect(() => {
        let stale = false;
        const timer = setTimeout(async () => {
            const found = await window.editor.searchIcons(query);
            if (!stale) setResults(found);
        }, 120);
        return () => {
            stale = true;
            clearTimeout(timer);
        };
    }, [query]);

    const set = (change: (list: SkillCategory[]) => SkillCategory[]) => editor.update('skills', change);
    const patch = (id: string, change: (c: SkillCategory) => SkillCategory) => set((list) => list.map((c) => (c.id === id ? change(c) : c)));
    const addSkill = (option: IconOption) => {
        if (!current) return;
        editor.addIcon(option.id, option.svg);
        patch(current.id, (c) => ({ ...c, skills: [...c.skills, { name: option.label, icon: option.id }] }));
    };
    const addGeneric = async () => {
        const text = query.trim();
        setQuery('');
        addSkill({ id: GENERIC, label: text, svg: await window.editor.iconSvg(GENERIC) });
    };
    const create = () => {
        const id = draftId();
        set((list) => [...list, { id, title: 'Nueva categoría', skills: [] }]);
        setTarget(id);
    };

    return (
        <Screen title="Skills" action={<AddButton onClick={create}>Nueva categoría</AddButton>}>
            <section className="form categories" aria-label="Categorías">
                {!categories.length && <p className="muted">Todavía no hay categorías. Agregá la primera con “Nueva categoría”.</p>}
                {categories.map((c, index) => {
                    const errors = errorsOf(skillCategorySchema, c);
                    const listError = errors.skills ?? Object.entries(errors).find(([path]) => path.startsWith('skills.'))?.[1];
                    return (
                        <div className="category" key={editor.keyOf(c.id)}>
                            <div className="row">
                                <Field
                                    hideLabel
                                    label="Nombre de la categoría"
                                    value={c.title}
                                    error={errors.title}
                                    onChange={(title) => patch(c.id, (x) => ({ ...x, title }))}
                                />
                                <button type="button" className="button choose" aria-pressed={c === current} onClick={() => setTarget(editor.keyOf(c.id))}>
                                    <Icon name="plus" />
                                    Agregar acá
                                </button>
                                <span className="spacer" />
                                <IconButton label={`Subir ${name(c)}`} icon="up" disabled={index === 0} onClick={() => set((l) => move(l, index, index - 1))} />
                                <IconButton
                                    label={`Bajar ${name(c)}`}
                                    icon="down"
                                    disabled={index === categories.length - 1}
                                    onClick={() => set((l) => move(l, index, index + 1))}
                                />
                                <IconButton label={`Eliminar ${name(c)}`} icon="trash" onClick={() => setAsking(c)} />
                            </div>
                            <Sortable
                                layout="wrap"
                                className="chips"
                                itemClassName={() => 'chip'}
                                items={c.skills.map((skill, i) => ({ ...skill, i }))}
                                keyOf={(s) => `${s.icon}#${c.skills.slice(0, s.i).filter((x) => x.icon === s.icon).length}`}
                                nameOf={(s) => s.name}
                                onMove={(from, to) => patch(c.id, (x) => ({ ...x, skills: move(x.skills, from, to) }))}
                            >
                                {(s) => (
                                    <>
                                        <TechIcon svg={icons[s.icon]} />
                                        <input
                                            className="chip-name"
                                            aria-label={`Nombre de ${s.name || 'la skill'}`}
                                            value={s.name}
                                            onChange={(e) => {
                                                const value = e.target.value;
                                                patch(c.id, (x) => ({ ...x, skills: x.skills.map((y, j) => (j === s.i ? { ...y, name: value } : y)) }));
                                            }}
                                        />
                                        <IconButton
                                            label={`Quitar ${s.name}`}
                                            icon="x"
                                            onClick={() => patch(c.id, (x) => ({ ...x, skills: x.skills.filter((_, j) => j !== s.i) }))}
                                        />
                                    </>
                                )}
                            </Sortable>
                            {listError && <p className="error">{listError}</p>}
                        </div>
                    );
                })}
                {asking && (
                    <Confirm
                        message={`¿Eliminar “${name(asking)}” con sus ${asking.skills.length} skills?`}
                        action="Eliminar"
                        onCancel={() => setAsking(null)}
                        onConfirm={() => {
                            set((list) => list.filter((c) => c.id !== asking.id));
                            setAsking(null);
                        }}
                    />
                )}
            </section>
            <section className="preview picker" aria-label="Agregar skill">
                <h2>{current ? `Agregar a ${name(current)}` : 'Primero creá una categoría'}</h2>
                <Field label="Buscar tecnología" placeholder="Por ejemplo, MongoDB" value={query} onChange={setQuery} />
                <div className="icon-grid">
                    {results.map((option) => {
                        const has = !!current?.skills.some((s) => s.icon === option.id);
                        return (
                            <button key={option.id} type="button" disabled={has || !current} onClick={() => addSkill(option)}>
                                <TechIcon svg={option.svg} size={24} />
                                <span>{option.label}</span>
                                {has && <span className="small">Ya está</span>}
                            </button>
                        );
                    })}
                </div>
                {query.trim() && current && (
                    <div className="stack">
                        <p className="muted">¿No está el ícono que buscás?</p>
                        <AddButton onClick={addGeneric}>Agregar “{query.trim()}” con un ícono genérico</AddButton>
                    </div>
                )}
            </section>
        </Screen>
    );
}
