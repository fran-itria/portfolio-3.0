import { useState } from 'react';
import type { ConnectionState, Resolution } from '../../shared/api';

/** El usuario y GitHub cambiaron los mismos archivos: no se elige por él */
export function Conflict({ onResolved }: { onResolved: (state: ConnectionState) => void }) {
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState('');
    const choose = async (resolution: Resolution) => {
        setBusy(true);
        setProblem('');
        try {
            onResolved(await window.editor.resolve(resolution));
        } catch {
            setProblem('No se pudo conectar con GitHub. Probá de nuevo.');
            setBusy(false);
        }
    };
    return (
        <main className="connect">
            <div className="conflict">
                <h1>Hay dos versiones de lo mismo</h1>
                <p className="muted">
                    El repositorio cambió en las mismas partes que editaste acá y todavía no subiste. Elegí con cuál seguir. El resto de tus cambios
                    se conserva en los dos casos.
                </p>
                {problem && (
                    <p className="error" role="alert">
                        {problem}
                    </p>
                )}
                <button type="button" className="button" disabled={busy} onClick={() => choose('mine')}>
                    Seguir con lo que edité acá
                </button>
                <button type="button" className="button" disabled={busy} onClick={() => choose('theirs')}>
                    Usar la versión de GitHub
                </button>
                <p className="muted small">Si seguís con lo tuyo, vas a poder revisarlo antes de subirlo.</p>
            </div>
        </main>
    );
}
