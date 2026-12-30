import { useState } from 'react';
import { Changes } from './Changes';
import { Experience } from './Experience';
import { Profile } from './Profile';
import { Projects } from './Projects';
import { SitePreview } from './SitePreview';
import { Skills } from './Skills';
import { Icon } from './ui';
import { type Status, useEditor } from './useEditor';

const NAV = [
    ['profile', 'Perfil', 'user'],
    ['projects', 'Proyectos', 'grid'],
    ['skills', 'Skills', 'code'],
    ['experience', 'Experiencia', 'time'],
    ['site', 'Mi sitio', 'eye'],
    ['changes', 'Cambios', 'list'],
] as const;

const STATUS: Record<Status, string> = {
    saved: 'Todo guardado en esta computadora.',
    saving: 'Guardando…',
    invalid: 'Hay campos por completar. Lo demás está guardado.',
    conflict: 'Los archivos cambiaron fuera de la app.',
    error: 'No se pudo guardar.',
};

export function App() {
    const editor = useEditor();
    const [screen, setScreen] = useState<(typeof NAV)[number][0]>('projects');
    const { content, status, message } = editor;

    return (
        <div className="app">
            <nav aria-label="Secciones">
                <div className="brand">Mi portafolio</div>
                {NAV.map(([id, label, icon]) => (
                    <button key={id} type="button" aria-current={screen === id ? 'page' : undefined} onClick={() => setScreen(id)}>
                        <Icon name={icon} />
                        {label}
                    </button>
                ))}
                <div className={`status ${status}`}>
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
                    {screen === 'changes' && <Changes editor={editor} />}
                </>
            )}
        </div>
    );
}
