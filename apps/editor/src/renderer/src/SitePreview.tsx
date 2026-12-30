import { useCallback, useEffect, useState } from 'react';
import type { PreviewResult } from '../../shared/api';

const ANCHORS = [
    ['inicio', 'Inicio'],
    ['sobre-mi', 'Sobre mí'],
    ['habilidades', 'Habilidades'],
    ['trayectoria', 'Trayectoria'],
    ['proyectos', 'Proyectos'],
    ['contacto', 'Contacto'],
];

export function SitePreview() {
    const [result, setResult] = useState<PreviewResult | null>(null);
    const [anchor, setAnchor] = useState('inicio');
    const [mobile, setMobile] = useState(false);
    const start = useCallback(async () => {
        setResult(null);
        setResult(await window.editor.startPreview());
    }, []);
    useEffect(() => void start(), [start]);

    const url = result?.status === 'ok' ? result.url : null;
    return (
        <main className="screen">
            <header className="screen-header">
                <h1>Mi sitio</h1>
                <div className="row">
                    <select className="input" aria-label="Ir a la sección" value={anchor} onChange={(e) => setAnchor(e.target.value)}>
                        {ANCHORS.map(([id, label]) => (
                            <option key={id} value={id}>
                                {label}
                            </option>
                        ))}
                    </select>
                    <button type="button" className="button choose" aria-pressed={mobile} onClick={() => setMobile(!mobile)}>
                        Tamaño celular
                    </button>
                    {url && (
                        <button type="button" className="button" onClick={() => window.editor.openExternal(url)}>
                            Abrir en el navegador
                        </button>
                    )}
                </div>
            </header>
            {url && <iframe className={mobile ? 'site-frame mobile' : 'site-frame'} title="Mi sitio" src={`${url}/#${anchor}`} />}
            {!result && (
                <p className="empty" role="status">
                    Abriendo tu sitio… La primera vez hay que descargar sus dependencias y puede tardar unos minutos.
                </p>
            )}
            {result?.status === 'error' && (
                <div className="empty">
                    <p role="alert" className="error pre">
                        {result.message}
                    </p>
                    <button type="button" className="button" onClick={start}>
                        Reintentar
                    </button>
                </div>
            )}
        </main>
    );
}
