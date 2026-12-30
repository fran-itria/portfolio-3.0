import { useCallback, useEffect, useState } from 'react';
import type { Change, ChangesResult } from '../../shared/api';
import { Confirm, Screen } from './ui';
import type { Editor } from './useEditor';

const SECTION = { profile: 'Perfil', projects: 'Proyectos', skills: 'Skills', experience: 'Experiencia' };
const KIND = { added: 'Agregado', removed: 'Eliminado', modified: 'Modificado', reordered: 'Cambió el orden' };

export function Changes({ editor }: { editor: Editor }) {
    const { flush, load, status } = editor;
    const [result, setResult] = useState<ChangesResult | null>(null);
    const [asking, setAsking] = useState<Change | null>(null);
    const [problem, setProblem] = useState('');
    const refresh = useCallback(async () => {
        await flush();
        setResult(await window.editor.changes());
    }, [flush]);
    useEffect(() => void refresh(), [refresh]);

    const discard = async (change: Change) => {
        setAsking(null);
        setProblem('');
        try {
            await window.editor.discard(change.id);
            await load();
        } catch {
            setProblem('No se pudo descartar ese cambio.');
        }
        await refresh();
    };

    const changes = result?.status === 'ok' ? result.changes : [];
    const incomplete = status !== 'saved';
    return (
        <Screen title="Cambios">
            <section className="form changes" aria-label="Cambios">
                {result?.status === 'unavailable' && <p className="muted">{result.message}</p>}
                {result?.status === 'ok' && (
                    <h2>
                        {!changes.length ? 'No hay cambios nuevos' : changes.length === 1 ? '1 cambio nuevo' : `${changes.length} cambios nuevos`}
                    </h2>
                )}
                {result?.status === 'ok' && !changes.length && <p className="muted">Tu contenido está igual que en el último commit.</p>}
                {incomplete && <p className="error">Hay campos incompletos o sin guardar. Completalos antes de descartar cambios.</p>}
                {problem && <p className="error" role="alert">{problem}</p>}
                {changes.map((change) => (
                    <article key={change.id}>
                        <div className="change-text">
                            <h3>{change.title}</h3>
                            <p className="muted">
                                {SECTION[change.section]}. {KIND[change.kind]}.
                            </p>
                            {change.fields.map((field) => (
                                <dl key={field.label}>
                                    {change.kind !== 'reordered' && <div className="field-name">{field.label}</div>}
                                    <dt>Antes</dt>
                                    <dd>{field.before}</dd>
                                    <dt className="now">Ahora</dt>
                                    <dd className="now">{field.after}</dd>
                                </dl>
                            ))}
                        </div>
                        <button type="button" className="button" disabled={incomplete} onClick={() => setAsking(change)}>
                            Descartar
                        </button>
                    </article>
                ))}
                {asking && (
                    <Confirm
                        message={`¿Volver “${asking.title}” a como estaba en el último commit?`}
                        action="Descartar"
                        onCancel={() => setAsking(null)}
                        onConfirm={() => discard(asking)}
                    />
                )}
            </section>
            <section className="preview" aria-label="Publicación">
                <h2>Publicar</h2>
                <p className="muted">
                    Tus cambios ya están guardados en los archivos del portafolio, en esta computadora. Todavía no se pueden publicar desde la app:
                    por ahora hacé el commit y el push como siempre.
                </p>
            </section>
        </Screen>
    );
}
