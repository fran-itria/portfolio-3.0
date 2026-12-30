import { useEffect, useState } from 'react';
import type { ConnectionState } from '../../shared/api';
import { Changes } from './Changes';
import { Conflict } from './Conflict';
import { Connect } from './Connect';
import { Experience } from './Experience';
import { Profile } from './Profile';
import { Projects } from './Projects';
import { SitePreview } from './SitePreview';
import { Skills } from './Skills';
import { Confirm, Icon } from './ui';
import { type Status, useEditor } from './useEditor';

const NAV = [
    ['profile', 'Perfil', 'user'],
    ['projects', 'Proyectos', 'grid'],
    ['skills', 'Skills', 'code'],
    ['experience', 'Experiencia', 'time'],
    ['site', 'Mi sitio', 'eye'],
] as const;
type ScreenName = (typeof NAV)[number][0] | 'changes';

const STATUS: Record<Status, string> = {
    saved: 'Todo guardado en esta computadora.',
    saving: 'Guardando…',
    invalid: 'Hay campos por completar. Lo demás está guardado.',
    conflict: 'Los archivos cambiaron fuera de la app.',
    error: 'No se pudo guardar.',
};

export function App() {
    const [connection, setConnection] = useState<ConnectionState | null>(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        window.editor.start().then(setConnection, () => setFailed(true));
    }, []);

    if (failed) return <main className="empty">No se pudo iniciar la app. Cerrala y volvé a abrirla.</main>;
    if (!connection)
        return (
            <main className="empty" role="status">
                Trayendo tu portafolio…
            </main>
        );
    if (connection.status === 'disconnected') return <Connect state={connection} onChange={setConnection} />;
    if (connection.conflict) return <Conflict onResolved={setConnection} />;
    return <Workspace connection={connection} onChange={setConnection} />;
}

type Connected = Extract<ConnectionState, { status: 'connected' }>;

function Workspace({ connection, onChange }: { connection: Connected; onChange: (state: ConnectionState) => void }) {
    const editor = useEditor();
    const [screen, setScreen] = useState<ScreenName>('projects');
    const [leaving, setLeaving] = useState(false);
    const { content, status, message } = editor;

    return (
        <div className="app">
            <nav aria-label="Secciones">
                <div className="brand">Mi portafolio</div>
                {NAV.map(([id, label, icon]) => (
                    <button key={id} type="button" className="nav-item" aria-current={screen === id ? 'page' : undefined} onClick={() => setScreen(id)}>
                        <Icon name={icon} />
                        {label}
                    </button>
                ))}
                <div className={`status ${status}`}>
                    {connection.offline && <p className="error">Sin conexión con GitHub. Ves lo último que se descargó.</p>}
                    <p role="status">{STATUS[status]}</p>
                    {message && <p className="pre">{message}</p>}
                    {status === 'conflict' && (
                        <>
                            <p>Al recargar se pierde lo último que escribiste acá.</p>
                            <button type="button" className="button" onClick={editor.load}>
                                Recargar
                            </button>
                        </>
                    )}
                    <button type="button" className="button primary" aria-current={screen === 'changes' ? 'page' : undefined} onClick={() => setScreen('changes')}>
                        <Icon name="up" />
                        Revisar y subir
                    </button>
                    <button type="button" className="link" onClick={() => setLeaving(true)}>
                        Cambiar token
                    </button>
                </div>
            </nav>
            {!content ? (
                <main className="empty">{status === 'error' ? 'No se pudo leer el contenido del portafolio.' : 'Cargando…'}</main>
            ) : (
                <>
                    {screen === 'profile' && <Profile editor={editor} />}
                    {screen === 'projects' && <Projects editor={editor} />}
                    {screen === 'skills' && <Skills editor={editor} />}
                    {screen === 'experience' && <Experience editor={editor} />}
                    {screen === 'site' && <SitePreview />}
                    {screen === 'changes' && (
                        <Changes editor={editor} repo={connection.repo} onConflict={() => onChange({ ...connection, conflict: true })} />
                    )}
                </>
            )}
            {leaving && (
                <Confirm
                    message="¿Olvidar el token de esta computadora? Lo que no subiste queda guardado y vuelve a aparecer cuando te conectes al mismo repositorio."
                    action="Olvidar token"
                    onCancel={() => setLeaving(false)}
                    onConfirm={async () => {
                        await editor.flush();
                        onChange(await window.editor.disconnect());
                    }}
                />
            )}
        </div>
    );
}
