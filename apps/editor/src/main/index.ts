import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent, safeStorage, shell } from 'electron';
import type { DirtyState, PublishResult, Resolution, Snapshot } from '../shared/api';
import type { Section } from '../shared/schema';
import { Connection } from './connection';
import { IMAGE_TYPES } from './content';
import { GitHubError } from './github';
import { IconLibrary } from './icons';
import { Preview } from './preview';

const here = fileURLToPath(new URL('.', import.meta.url));
const page = join(here, '../renderer/index.html');
const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;

const connection = new Connection(app.getPath('userData'), {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (text) => safeStorage.encryptString(text),
    decrypt: (data) => safeStorage.decryptString(data),
});
let preview: Preview | undefined;
let window: BrowserWindow | null = null;
let dirty: DirtyState = 'clean';

const isOwnPage = (url: string) =>
    devUrl ? new URL(url).origin === new URL(devUrl).origin : url.split(/[?#]/)[0] === pathToFileURL(page).href;

/** Solo la ventana de la app puede llamar a estas funciones, no el sitio que se ve en la vista previa */
function handle(channel: string, fn: (...args: any[]) => unknown) {
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args) => {
        if (event.senderFrame !== window?.webContents.mainFrame || !isOwnPage(event.senderFrame.url))
            throw new Error('Origen no permitido.');
        return fn(...args);
    });
}

function workspace() {
    if (!connection.workspace) throw new Error('La app no está conectada a GitHub.');
    return connection.workspace;
}
const store = () => workspace().store;
const icons = () => new IconLibrary(workspace().site);

async function snapshot(): Promise<Snapshot> {
    const revision = await store().revision();
    const content = await store().read();
    const used = new Set(content.skills.flatMap((c) => c.skills.map((s) => s.icon)));
    return {
        content,
        revision,
        images: await store().images(content),
        icons: Object.fromEntries([...used].map((id) => [id, icons().svg(id) ?? ''])),
        technologies: icons().technologies(),
    };
}

async function pickFile(name: string, extensions: string[]) {
    const result = await dialog.showOpenDialog(window!, { properties: ['openFile'], filters: [{ name, extensions }] });
    return result.canceled ? null : (result.filePaths[0] ?? null);
}

handle('start', () => {
    stopPreview();
    return connection.start();
});
handle('connect', (repo: string, token: string) => {
    stopPreview();
    return connection.connect(String(repo), String(token));
});
handle('disconnect', () => {
    stopPreview();
    return connection.disconnect();
});
handle('resolve', (resolution: Resolution) => connection.resolve(resolution === 'mine' ? 'mine' : 'theirs'));
handle('publish', async (): Promise<PublishResult> => {
    try {
        return await workspace().publish();
    } catch (error) {
        const message = error instanceof GitHubError ? error.message : 'No se pudieron subir los cambios. Siguen guardados en esta computadora.';
        return { status: 'error', message };
    }
});
handle('load', snapshot);
handle('revision', () => store().revision());
handle('save', (section: Section, value, revision: string) => {
    if (!['profile', 'projects', 'skills', 'experience'].includes(section)) throw new Error('Sección desconocida.');
    return store().save(section, value, revision, icons().has);
});
handle('pickImage', async (target: 'profile' | 'project') => {
    const file = await pickFile('Imágenes', Object.keys(IMAGE_TYPES).map((ext) => ext.slice(1)));
    return file && store().importImage(file, target === 'profile' ? 'profile' : 'project');
});
handle('pickCv', async () => {
    const file = await pickFile('PDF', ['pdf']);
    return file && store().importCv(file);
});
handle('searchIcons', (query: string) => icons().search(String(query)));
handle('iconSvg', (id: string) => icons().svg(String(id)) ?? '');
handle('changes', () => workspace().changes());
handle('discard', (id: string) => workspace().discard(String(id)));
handle('startPreview', () => (preview ??= new Preview(workspace().site)).start());
handle('openExternal', (url: string) => openExternal(url));

function stopPreview() {
    preview?.stop();
    preview = undefined;
}

ipcMain.on('dirty', (event, state: DirtyState) => {
    if (event.senderFrame === window?.webContents.mainFrame) dirty = state;
});

function openExternal(url: string) {
    if (/^https?:\/\//.test(url)) return shell.openExternal(url);
}

/** Al cerrar: primero guarda lo pendiente y, si quedó algo incompleto, pregunta */
async function closeSafely(win: BrowserWindow) {
    if (dirty === 'pending') {
        win.webContents.send('flush');
        await Promise.race([
            new Promise<void>((done) => ipcMain.once('flushed', () => done())),
            new Promise<void>((done) => setTimeout(done, 5000)),
        ]);
    }
    if (dirty !== 'clean') {
        const { response } = await dialog.showMessageBox(win, {
            type: 'warning',
            message: 'Hay cambios que no se guardaron',
            detail: 'Tienen algún campo incompleto o con un error. Si cerrás ahora, se pierden.',
            buttons: ['Volver a la app', 'Cerrar igual'],
            defaultId: 0,
            cancelId: 0,
        });
        if (response === 0) return;
    }
    win.destroy();
}

function createWindow() {
    const win = new BrowserWindow({
        width: 1440,
        height: 900,
        minWidth: 900,
        minHeight: 600,
        title: 'Mi portafolio',
        backgroundColor: '#0D0B0C',
        autoHideMenuBar: true,
        webPreferences: { preload: join(here, '../preload/index.cjs'), sandbox: true, contextIsolation: true },
    });
    window = win;
    let closing = false;
    win.on('close', (event) => {
        if (dirty === 'clean') return;
        event.preventDefault();
        if (closing) return;
        closing = true;
        closeSafely(win).finally(() => (closing = false));
    });
    win.on('closed', () => (window = null));
    win.webContents.setWindowOpenHandler(({ url }) => {
        openExternal(url);
        return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (event) => {
        if (!isOwnPage(event.url)) event.preventDefault();
    });
    if (devUrl) win.loadURL(devUrl);
    else win.loadFile(page);
}

// Dos ventanas editando los mismos archivos se pisarían entre sí
if (!app.requestSingleInstanceLock()) app.quit();
else {
    app.on('second-instance', () => {
        if (window?.isMinimized()) window.restore();
        window?.focus();
    });
    app.whenReady().then(createWindow);
}
app.on('window-all-closed', () => app.quit());
app.on('will-quit', stopPreview);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => app.quit());
