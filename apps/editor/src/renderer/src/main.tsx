import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/600.css';
import '@fontsource/urbanist/400.css';
import '@fontsource/urbanist/500.css';
import '@fontsource/urbanist/600.css';
import { createRoot } from 'react-dom/client';
import type { EditorApi } from '../../shared/api';
import { App } from './App';
import './style.css';

declare global {
    interface Window {
        editor: EditorApi;
    }
}

createRoot(document.getElementById('root')!).render(<App />);
