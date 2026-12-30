import { DATE_SEPARATOR, type Experience as Item } from '../../shared/schema';
import { useItems } from './ItemList';
import { AddButton, Check, Field, Screen } from './ui';
import { draftId, type Editor } from './useEditor';

const NOW = 'Actualidad';
const title = (e: Item) => e.title.trim() || 'Experiencia sin título';

export function Experience({ editor }: { editor: Editor }) {
    const { item: e, items, patch, add, list, header, errors } = useItems(editor, 'experience', title);
    const action = (
        <AddButton onClick={() => add({ id: draftId(), date: '', title: '', role: '', description: '' })}>Nueva experiencia</AddButton>
    );
    if (!e)
        return (
            <Screen title="Experiencia" action={action}>
                <p className="empty">Todavía no hay experiencia cargada. Agregá la primera con “Nueva experiencia”.</p>
            </Screen>
        );

    const [from, to = ''] = e.date.split(DATE_SEPARATOR);
    const setDate = (start: string, end: string) => patch({ date: end ? start + DATE_SEPARATOR + end : start });

    return (
        <Screen title="Experiencia" action={action}>
            {list('Arrastrá para ordenar. Se muestra en este mismo orden.', (x) => x.date)}
            <section className="form" aria-label="Editar experiencia" key={editor.keyOf(e.id)}>
                {header}
                <Field label="Título" value={e.title} onChange={(t) => patch({ title: t })} error={errors.title} />
                <Field label="Rol o institución" value={e.role} onChange={(role) => patch({ role })} error={errors.role} />
                <div className="two">
                    <Field label="Desde" placeholder="Enero 2026" value={from} onChange={(v) => setDate(v, to)} error={errors.date} />
                    <Field label="Hasta (opcional)" placeholder="Diciembre 2026" value={to} onChange={(v) => setDate(from, v)} />
                </div>
                <Check label="Sigo en esto actualmente" checked={to === NOW} onChange={(on) => setDate(from, on ? NOW : '')} />
                <Field label="Descripción" rows={8} value={e.description} onChange={(description) => patch({ description })} error={errors.description} />
            </section>
            <section className="preview" aria-label="Vista previa">
                <h2 className="preview-title">Así se ve en tu sitio</h2>
                <ol className="timeline site">
                    {items.map((x) => (
                        <li key={editor.keyOf(x.id)} className={x === e ? 'current' : ''}>
                            <span className="date">{x.date}</span>
                            <h3>{title(x)}</h3>
                            <em>{x.role}</em>
                            <p>{x.description}</p>
                        </li>
                    ))}
                </ol>
            </section>
        </Screen>
    );
}
