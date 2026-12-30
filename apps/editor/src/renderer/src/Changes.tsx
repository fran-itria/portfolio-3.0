import { useCallback, useEffect, useState } from 'react';
import type { Change, PublishResult } from '../../shared/api';
import { Confirm, Icon, Screen } from './ui';
import type { Editor } from './useEditor';

const SECTION = { profile: 'Perfil', projects: 'Proyectos', skills: 'Skills', experience: 'Experiencia' };
const KIND = { added: 'Agregado', removed: 'Eliminado', modified: 'Modificado', reordered: 'Cambió el orden' };

export function Changes({ editor, repo, onConflict }: { editor: Editor; repo: string; onConflict: () => void }) {
    const { flush, load, status } = editor;
    const [changes, setChanges] = useState<Change[] | null>(null);
    const [asking, setAsking] = useState<Change | null>(null);
    const [problem, setProblem] = useState('');
    const [busy, setBusy] = useState(false);
    const [published, setPublished] = useState<Extract<PublishResult, { status: 'published' }> | null>(null);

    const refresh = useCallback(async () => {
        await flush();
        setChanges(await window.editor.changes());
    }, [flush]);
    useEffect(() => {
        refresh().catch(() => setProblem('No se pudieron leer los cambios.'));
    }, [refresh]);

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

    const publish = async () => {
        setBusy(true);
        setProblem('');
        try {
            await flush();
            const result = await window.editor.publish();
            if (result.status === 'conflict') return onConflict();
            if (result.status === 'error') setProblem(result.message);
            if (result.status === 'published') setPublished(result);
            // Al subir también se trae lo nuevo que hubiera en GitHub
            await load();
            await refresh();
        } catch {
            setProblem('No se pudieron subir los cambios. Siguen guardados en esta computadora.');
        } finally {
            setBusy(false);
        }
    };

    const list = changes ?? [];
    const incomplete = status !== 'saved';
    return (
        <Screen title="Subir cambios">
            <section className="form changes" aria-label="Cambios">
                {changes && (
                    <h2>{!list.length ? 'No hay cambios para subir' : list.length === 1 ? '1 cambio para subir' : `${list.length} cambios para subir`}</h2>
                )}
                {changes && !list.length && <p className="muted">Cuando edites algo, lo vas a ver acá antes de subirlo.</p>}
                {list.map((change) => (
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
                        <button type="button" className="button" disabled={incomplete || busy} onClick={() => setAsking(change)}>
                            Descartar
                        </button>
                    </article>
                ))}
                {asking && (
                    <Confirm
                        message={`¿Volver “${asking.title}” a como está en GitHub?`}
                        action="Descartar"
                        onCancel={() => setAsking(null)}
                        onConfirm={() => discard(asking)}
                    />
                )}
            </section>
            <section className="preview publish" aria-label="Subir a GitHub">
                <h2>{busy ? 'Subiendo…' : published && !list.length ? 'Cambios subidos' : 'Subir a GitHub'}</h2>
                <p className="muted" role="status">
                    {published && !list.length
                        ? 'Ya están en tu repositorio. Tu sitio se actualiza cuando termine el despliegue.'
                        : `Se suben todos juntos a ${repo}, en un solo commit, y tu sitio se vuelve a publicar.`}
                </p>
                {incomplete && list.length > 0 && <p className="error">Hay campos incompletos o sin guardar. Completalos antes de subir.</p>}
                {problem && (
                    <p className="error" role="alert">
                        {problem}
                    </p>
                )}
                <button type="button" className="button primary" disabled={busy || incomplete || !list.length} onClick={publish}>
                    <Icon name="up" />
                    {busy ? 'Subiendo…' : 'Subir cambios'}
                </button>
                {published && !list.length && (
                    <button type="button" className="button" onClick={() => window.editor.openExternal(published.url)}>
                        Ver el commit en GitHub
                    </button>
                )}
            </section>
        </Screen>
    );
}
