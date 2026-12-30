import type { Content, Section } from './schema';

export interface IconOption {
    /** Nombre como lo usa el sitio: "local:React" o "simple-icons:redis" */
    id: string;
    /** Nombre sugerido para mostrar */
    label: string;
    svg: string;
}

export interface Snapshot {
    content: Content;
    /** Identifica lo que hay en disco, para no pisar cambios hechos por fuera */
    revision: string;
    /** Ruta del YAML -> data URL */
    images: Record<string, string>;
    /** Íconos que el contenido ya usa */
    icons: Record<string, string>;
    /** Tecnologías disponibles para los proyectos (archivos de src/svg) */
    technologies: IconOption[];
}

export type SaveResult =
    | { status: 'saved'; revision: string }
    /** Alguien modificó los archivos por fuera de la app */
    | { status: 'conflict' }
    | { status: 'error'; message: string };

export interface PickedFile {
    path: string;
    dataUrl: string;
}

export interface Change {
    id: string;
    section: Section;
    title: string;
    kind: 'added' | 'removed' | 'modified' | 'reordered';
    fields: { label: string; before: string; after: string }[];
}

/** Qué hacer si GitHub y el usuario cambiaron los mismos archivos */
export type Resolution = 'mine' | 'theirs';
export type SyncResult = { status: 'ok' } | { status: 'conflict' };
export type PublishResult =
    | { status: 'published'; url: string }
    | { status: 'nothing' }
    | { status: 'conflict' }
    | { status: 'error'; message: string };

export type ConnectionState =
    | { status: 'connected'; repo: string; offline: boolean; conflict: boolean }
    /** encrypted: si esta computadora puede guardar el token cifrado */
    | { status: 'disconnected'; repo: string; encrypted: boolean; message: string };

export type PreviewResult = { status: 'ok'; url: string } | { status: 'error'; message: string };

/** Lo que falta guardar: 'pending' se guarda solo, 'invalid' necesita que el usuario complete algo */
export type DirtyState = 'clean' | 'pending' | 'invalid';

export interface EditorApi {
    /** Conecta con el token guardado y trae lo último de GitHub */
    start(): Promise<ConnectionState>;
    connect(repo: string, token: string): Promise<ConnectionState>;
    disconnect(): Promise<ConnectionState>;
    resolve(resolution: Resolution): Promise<ConnectionState>;
    publish(): Promise<PublishResult>;
    load(): Promise<Snapshot>;
    revision(): Promise<string>;
    save<S extends Section>(section: S, value: Content[S], revision: string): Promise<SaveResult>;
    pickImage(target: 'profile' | 'project'): Promise<PickedFile | null>;
    pickCv(): Promise<string | null>;
    searchIcons(query: string): Promise<IconOption[]>;
    iconSvg(id: string): Promise<string>;
    changes(): Promise<Change[]>;
    discard(id: string): Promise<void>;
    startPreview(): Promise<PreviewResult>;
    openExternal(url: string): Promise<void>;
    setDirty(state: DirtyState): void;
    /** main avisa que la ventana se quiere cerrar y espera a que se guarde lo pendiente */
    onFlush(callback: () => Promise<void>): () => void;
}
