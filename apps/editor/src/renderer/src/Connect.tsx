import { type FormEvent, useState } from 'react';
import type { ConnectionState } from '../../shared/api';
import { Field } from './ui';

type Disconnected = Extract<ConnectionState, { status: 'disconnected' }>;

/** Página de GitHub para crear el token, con el nombre y los permisos ya elegidos */
const tokenPage = (repo: string) => {
    const params = new URLSearchParams({ name: 'Mi portafolio', target_name: repo.split('/')[0], expires_in: 'none', contents: 'write' });
    return `https://github.com/settings/personal-access-tokens/new?${params}`;
};

export function Connect({ state, onChange }: { state: Disconnected; onChange: (state: ConnectionState) => void }) {
    const [repo, setRepo] = useState(state.repo);
    const [token, setToken] = useState('');
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState(state.message);

    const submit = async (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setProblem('');
        const next = await window.editor.connect(repo, token).catch((): null => null);
        setBusy(false);
        if (next?.status === 'connected') return onChange(next);
        setProblem(next?.message || 'No se pudo conectar. Probá de nuevo.');
    };

    return (
        <main className="connect">
            <form onSubmit={submit}>
                <div className="brand">Mi portafolio</div>
                <h1>Conectá la app con GitHub</h1>
                <p className="muted">Con un token, la app trae el contenido de tu portafolio y sube los cambios que hagas.</p>
                <Field label="Repositorio" value={repo} onChange={setRepo} />
                <Field label="Token de acceso" type="password" placeholder="github_pat_…" value={token} onChange={setToken} />
                {problem && (
                    <p className="error" role="alert">
                        {problem}
                    </p>
                )}
                <button type="submit" className="button primary" disabled={busy || !token.trim() || !repo.trim()}>
                    {busy ? 'Conectando…' : 'Conectar'}
                </button>
                <div className="help">
                    <h2>¿No tenés un token?</h2>
                    <ol>
                        <li>Abrí la página de GitHub. El nombre, el permiso y “sin vencimiento” ya vienen elegidos.</li>
                        <li>En “Repository access” elegí “Only select repositories” y marcá el de tu portafolio.</li>
                        <li>Tocá “Generate token”, copialo y pegalo acá.</li>
                    </ol>
                    <button type="button" className="button" onClick={() => window.editor.openExternal(tokenPage(repo.trim()))}>
                        Crear token en GitHub
                    </button>
                </div>
                <p className="muted small">
                    {state.encrypted
                        ? 'El token se guarda cifrado en esta computadora.'
                        : 'Este sistema no permite cifrar el token: se guarda en un archivo que solo puede leer tu usuario.'}
                </p>
            </form>
        </main>
    );
}
