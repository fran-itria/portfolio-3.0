import { contextBridge, ipcRenderer } from 'electron';
import type { EditorApi } from '../shared/api';

const call =
    (channel: string) =>
    (...args: unknown[]) =>
        ipcRenderer.invoke(channel, ...args);

const api: EditorApi = {
    start: call('start'),
    connect: call('connect'),
    disconnect: call('disconnect'),
    resolve: call('resolve'),
    publish: call('publish'),
    load: call('load'),
    revision: call('revision'),
    save: call('save') as EditorApi['save'],
    pickImage: call('pickImage'),
    pickCv: call('pickCv'),
    searchIcons: call('searchIcons'),
    iconSvg: call('iconSvg'),
    changes: call('changes'),
    discard: call('discard'),
    startPreview: call('startPreview'),
    openExternal: call('openExternal'),
    setDirty: (state) => ipcRenderer.send('dirty', state),
    onFlush: (callback) => {
        const listener = () => callback().finally(() => ipcRenderer.send('flushed'));
        ipcRenderer.on('flush', listener);
        return () => ipcRenderer.off('flush', listener);
    },
};

contextBridge.exposeInMainWorld('editor', api);
