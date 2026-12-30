import { useState } from 'react';
import type { Project } from '../../shared/schema';
import { useItems } from './ItemList';
import { AddButton, Check, Field, Icon, IconButton, Screen, TechIcon } from './ui';
import { draftId, type Editor } from './useEditor';

const title = (p: Project) => p.name.trim() || 'Proyecto sin nombre';

// Colores del tema oscuro del sitio, para mostrar los fondos que usan variables
const SITE_COLORS: Record<string, string> = { 'var(--primary)': '#e85d75' };

/** Los dos colores de un "linear-gradient(135deg, A, B)", o null si el fondo es otra cosa */
function gradient(background: string): [string, string] | null {
    const match = background.match(/^linear-gradient\(135deg,\s*(#[\da-f]{6}|var\(--[\w-]+\)),\s*(#[\da-f]{6}|var\(--[\w-]+\))\)$/i);
    return match && [match[1], match[2]];
}

export function Projects({ editor }: { editor: Editor }) {
    const { item: p, index, patch, add, list, header, errors } = useItems(editor, 'projects', title);
    const [problem, setProblem] = useState('');
    const { images, technologies } = editor.snapshot!;

    const create = () =>
        add({
            id: draftId(),
            name: '',
            description: '',
            background: 'linear-gradient(135deg, #e85d75, #5a1a28)',
            inProgress: false,
            technologies: [],
        });

    const pickImage = async () => {
        setProblem('');
        try {
            const file = await window.editor.pickImage('project');
            if (!file) return;
            editor.addImage(file.path, file.dataUrl);
            patch({ image: file.path });
        } catch {
            setProblem('No se pudo usar esa imagen. Probá con un PNG, JPG, WebP o SVG.');
        }
    };

    const action = <AddButton onClick={create}>Nuevo proyecto</AddButton>;
    if (!p)
        return (
            <Screen title="Proyectos" action={action}>
                <p className="empty">Todavía no hay proyectos. Agregá el primero con “Nuevo proyecto”.</p>
            </Screen>
        );

    const colors = gradient(p.background) ?? ['#e85d75', '#5a1a28'];
    const setColor = (i: number, value: string) => {
        const next = [...colors];
        next[i] = value;
        patch({ background: `linear-gradient(135deg, ${next[0]}, ${next[1]})` });
    };
    const highlights = p.highlights ?? [];
    const setHighlights = (next: string[]) => patch({ highlights: next.length ? next : undefined });
    const used = p.technologies.map((name) => technologies.find((t) => t.label === name) ?? { id: name, label: name, svg: '' });

    return (
        <Screen title="Proyectos" action={action}>
            {list('Arrastrá para ordenar. El primero es el destacado.', (x, i) =>
                i === 0 ? 'Destacado' : x.inProgress ? 'En desarrollo' : x.web ? 'Con sitio web' : 'Solo código',
            )}
            <section className="form" aria-label="Editar proyecto" key={editor.keyOf(p.id)}>
                {header}
                <Field label="Nombre" value={p.name} onChange={(name) => patch({ name })} error={errors.name} />
                <Field label="Descripción" rows={7} value={p.description} onChange={(description) => patch({ description })} error={errors.description} />
                <div role="group" aria-label="Imagen y fondo">
                    <span className="label">Imagen y fondo</span>
                    <div className="row">
                        <button type="button" className="button" onClick={pickImage}>
                            <Icon name="image" />
                            {p.image ? 'Cambiar imagen' : 'Subir imagen'}
                        </button>
                        {p.image && (
                            <button type="button" className="button" onClick={() => patch({ image: undefined })}>
                                Quitar
                            </button>
                        )}
                        {colors.map((color, i) => (
                            <input
                                key={i}
                                type="color"
                                className="color"
                                aria-label={i ? 'Color final del fondo' : 'Color inicial del fondo'}
                                value={SITE_COLORS[color] ?? (color.startsWith('#') ? color : '#000000')}
                                onChange={(e) => setColor(i, e.target.value)}
                            />
                        ))}
                    </div>
                    {problem && <p className="error" role="alert">{problem}</p>}
                </div>
                <div role="group" aria-label="Tecnologías">
                    <span className="label">Tecnologías</span>
                    <div className="row tight">
                        {technologies.map((t) => {
                            const on = p.technologies.includes(t.label);
                            return (
                                <button
                                    key={t.id}
                                    type="button"
                                    className="toggle"
                                    aria-pressed={on}
                                    onClick={() => patch({ technologies: on ? p.technologies.filter((n) => n !== t.label) : [...p.technologies, t.label] })}
                                >
                                    <TechIcon svg={t.svg} />
                                    {t.label}
                                </button>
                            );
                        })}
                    </div>
                </div>
                <div role="group" aria-label="Puntos destacados">
                    <span className="label">Puntos destacados</span>
                    <div className="stack">
                        {highlights.map((text, i) => (
                            <div className="with-action" key={i}>
                                <Field
                                    hideLabel
                                    label={`Punto ${i + 1}`}
                                    value={text}
                                    error={errors[`highlights.${i}`]}
                                    onChange={(value) => setHighlights(highlights.map((h, j) => (j === i ? value : h)))}
                                />
                                <IconButton label="Quitar punto" icon="x" onClick={() => setHighlights(highlights.filter((_, j) => j !== i))} />
                            </div>
                        ))}
                        <AddButton onClick={() => setHighlights([...highlights, ''])}>Agregar punto</AddButton>
                    </div>
                </div>
                <div className="two">
                    <Field label="Sitio web (opcional)" value={p.web ?? ''} onChange={(web) => patch({ web: web || undefined })} error={errors.web} />
                    <Field label="Repositorio (opcional)" value={p.code ?? ''} onChange={(code) => patch({ code: code || undefined })} error={errors.code} />
                </div>
                <Check label="Mostrar como “En desarrollo”" checked={p.inProgress} onChange={(inProgress) => patch({ inProgress })} />
            </section>
            <section className="preview" aria-label="Vista previa">
                <h2 className="preview-title">Así se ve en tu sitio</h2>
                <article className="card site">
                    <div className="media" style={{ background: p.background }}>
                        {p.image ? <img src={images[p.image]} alt={`Logo de ${title(p)}`} /> : <span>{title(p)}</span>}
                    </div>
                    <div className="card-body">
                        {(index === 0 || p.inProgress) && (
                            <div className="row tight">
                                {index === 0 && <span className="badge featured">Proyecto destacado</span>}
                                {p.inProgress && <span className="badge">En desarrollo</span>}
                            </div>
                        )}
                        <h3>{title(p)}</h3>
                        <p>{p.description}</p>
                        {highlights.length > 0 && (
                            <ul className="stars">
                                {highlights.map((h, i) => (
                                    <li key={i}>{h}</li>
                                ))}
                            </ul>
                        )}
                        <div className="row tight">
                            {used.map((t) => (
                                <span className="pill" key={t.id}>
                                    <TechIcon svg={t.svg} size={16} />
                                    {t.label}
                                </span>
                            ))}
                        </div>
                        <div className="row">
                            {p.web && <span className="site-button">Web</span>}
                            {p.code && <span className="site-button">Código</span>}
                        </div>
                    </div>
                </article>
            </section>
        </Screen>
    );
}
