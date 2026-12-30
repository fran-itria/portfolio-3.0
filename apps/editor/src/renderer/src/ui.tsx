import {
    closestCenter,
    DndContext,
    type DragEndEvent,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
} from '@dnd-kit/core';
import {
    arrayMove,
    rectSortingStrategy,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

const PATHS = {
    user: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8M4 21c0-4 3.5-6 8-6s8 2 8 6',
    grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    code: 'M8 7l-5 5l5 5M16 7l5 5l-5 5M14 4l-4 16',
    time: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18M12 7v5l3 2',
    eye: 'M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6',
    list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
    plus: 'M12 5v14M5 12h14',
    x: 'M6 6l12 12M18 6L6 18',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
    grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
    image: 'M4 5h16v14H4zM4 16l5-5l4 4l3-3l4 4',
    up: 'M12 19V5M6 11l6-6l6 6',
    down: 'M12 5v14M6 13l6 6l6-6',
};

export const Icon = ({ name, size = 18 }: { name: keyof typeof PATHS; size?: number }) => (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path d={PATHS[name]} />
    </svg>
);

/** Ícono de una tecnología. Va como máscara para que tome el color del texto y no se inserte como HTML */
export const TechIcon = ({ svg = '', size = 18 }: { svg?: string; size?: number }) => {
    const mask = `url("data:image/svg+xml,${encodeURIComponent(svg)}") center / contain no-repeat`;
    return <span className="tech-icon" aria-hidden="true" style={{ width: size, height: size, mask }} />;
};

export function Field(props: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    error?: string;
    rows?: number;
    placeholder?: string;
    hideLabel?: boolean;
    type?: 'text' | 'password';
}) {
    const id = useId();
    // El error aparece al salir del campo, no mientras se escribe por primera vez
    const [touched, setTouched] = useState(false);
    const error = touched ? props.error : undefined;
    const common = {
        id,
        value: props.value,
        placeholder: props.placeholder,
        className: 'input',
        'aria-invalid': !!error,
        'aria-describedby': error ? `${id}-error` : undefined,
        onBlur: () => setTouched(true),
        onChange: (e: { target: { value: string } }) => props.onChange(e.target.value),
    };
    return (
        <div className="field">
            <label htmlFor={id} className={props.hideLabel ? 'sr-only' : 'label'}>
                {props.label}
            </label>
            {props.rows ? <textarea rows={props.rows} {...common} /> : <input type={props.type ?? 'text'} autoComplete="off" spellCheck={props.type !== 'password'} {...common} />}
            {error && (
                <p id={`${id}-error`} className="error" role="alert">
                    {error}
                </p>
            )}
        </div>
    );
}

export const Check = (props: { label: string; checked: boolean; onChange: (checked: boolean) => void }) => (
    <label className="check">
        <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
        {props.label}
    </label>
);

export const IconButton = (props: { label: string; icon: keyof typeof PATHS; onClick: () => void; disabled?: boolean }) => (
    <button type="button" className="icon-button" aria-label={props.label} title={props.label} onClick={props.onClick} disabled={props.disabled}>
        <Icon name={props.icon} />
    </button>
);

export const AddButton = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
    <button type="button" className="button" onClick={onClick}>
        <Icon name="plus" />
        {children}
    </button>
);

export const Screen = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
    <main className="screen">
        <header className="screen-header">
            <h1>{title}</h1>
            {action}
        </header>
        <div className="columns">{children}</div>
    </main>
);

export function Confirm(props: { message: string; action: string; onConfirm: () => void; onCancel: () => void }) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => ref.current?.showModal(), []);
    return (
        <dialog ref={ref} className="dialog" aria-label={props.message} onClose={props.onCancel}>
            <p>{props.message}</p>
            <div className="row end">
                <button type="button" className="button" onClick={() => ref.current?.close()}>
                    Cancelar
                </button>
                <button type="button" className="button danger" onClick={props.onConfirm}>
                    {props.action}
                </button>
            </div>
        </dialog>
    );
}

export const move = arrayMove;

/** Lista que se ordena arrastrando o con el teclado (Espacio y flechas sobre la manija) */
export function Sortable<T>(props: {
    items: T[];
    keyOf: (item: T) => string;
    nameOf: (item: T) => string;
    onMove: (from: number, to: number) => void;
    layout?: 'list' | 'wrap';
    className?: string;
    itemClassName?: (item: T) => string;
    children: (item: T, index: number) => ReactNode;
}) {
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );
    const ids = props.items.map(props.keyOf);
    const position = (id: unknown) => ids.indexOf(String(id)) + 1;
    const onDragEnd = ({ active, over }: DragEndEvent) => {
        if (over && over.id !== active.id) props.onMove(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    };
    return (
        <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={onDragEnd}
            accessibility={{
                screenReaderInstructions: { draggable: 'Presioná Espacio para levantar, flechas para mover y Espacio para soltar.' },
                announcements: {
                    onDragStart: () => 'Elemento levantado.',
                    onDragOver: ({ over }) => (over ? `Posición ${position(over.id)} de ${ids.length}.` : ''),
                    onDragEnd: ({ over }) => (over ? `Quedó en la posición ${position(over.id)}.` : ''),
                    onDragCancel: () => 'Movimiento cancelado.',
                },
            }}
        >
            <SortableContext items={ids} strategy={props.layout === 'wrap' ? rectSortingStrategy : verticalListSortingStrategy}>
                <ul className={props.className}>
                    {props.items.map((item, index) => (
                        <SortableItem key={ids[index]} id={ids[index]} name={props.nameOf(item)} className={props.itemClassName?.(item)}>
                            {props.children(item, index)}
                        </SortableItem>
                    ))}
                </ul>
            </SortableContext>
        </DndContext>
    );
}

function SortableItem({ id, name, className, children }: { id: string; name: string; className?: string; children: ReactNode }) {
    const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
    return (
        <li
            ref={setNodeRef}
            className={`${className ?? ''}${isDragging ? ' dragging' : ''}`}
            style={{ transform: CSS.Translate.toString(transform), transition }}
        >
            <button type="button" className="grip" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Mover ${name}`}>
                <Icon name="grip" size={16} />
            </button>
            {children}
        </li>
    );
}
