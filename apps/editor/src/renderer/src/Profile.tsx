import { type FormEvent, useState } from 'react';
import { errorsOf, profileSchema, type Profile as Data } from '../../shared/schema';
import { AddButton, Check, Field, Icon, IconButton, Screen } from './ui';
import type { Editor } from './useEditor';

// En el YAML los resaltados son <strong>; acá se escriben **así**
const toText = (html: string) => html.replace(/<\/?strong>/g, '**');
const toHtml = (text: string) => text.replace(/\*\*(.+?)\*\*/gs, '<strong>$1</strong>');

export function Profile({ editor }: { editor: Editor }) {
    const p = editor.content!.profile;
    const errors = errorsOf(profileSchema, p);
    const [skill, setSkill] = useState('');
    const [problem, setProblem] = useState('');
    // Recuerda el texto si el cartel se apaga y se vuelve a prender
    const [notice, setNotice] = useState(p.availability ?? 'Disponible para nuevos proyectos');

    const patch = (change: Partial<Data>) => editor.update('profile', (x) => ({ ...x, ...change }));
    const about = (change: Partial<Data['about']>) => editor.update('profile', (x) => ({ ...x, about: { ...x.about, ...change } }));
    const links = (change: Partial<Data['links']>) => editor.update('profile', (x) => ({ ...x, links: { ...x.links, ...change } }));
    const { paragraphs, softSkills } = p.about;

    const pick = async (task: () => Promise<void>, message: string) => {
        setProblem('');
        try {
            await task();
        } catch {
            setProblem(message);
        }
    };
    const pickPhoto = () =>
        pick(async () => {
            const file = await window.editor.pickImage('profile');
            if (!file) return;
            editor.addImage(file.path, file.dataUrl);
            patch({ photo: file.path });
        }, 'No se pudo usar esa foto. Probá con un JPG, PNG o WebP.');
    const pickCv = () =>
        pick(async () => {
            const cv = await window.editor.pickCv();
            if (cv) links({ cv });
        }, 'Ese archivo no es un PDF válido.');
    const addSkill = (e: FormEvent) => {
        e.preventDefault();
        const text = skill.trim();
        if (text && !softSkills.includes(text)) about({ softSkills: [...softSkills, text] });
        setSkill('');
    };
    const photo = editor.snapshot!.images[p.photo];

    return (
        <Screen title="Perfil">
            <section className="form" aria-label="Editar perfil">
                <h2>Presentación</h2>
                <div className="row">
                    <img className="avatar" src={photo} alt="Foto de perfil" />
                    <button type="button" className="button" onClick={pickPhoto}>
                        <Icon name="image" />
                        Cambiar foto
                    </button>
                </div>
                {problem && <p className="error" role="alert">{problem}</p>}
                <div className="two">
                    <Field label="Nombre" value={p.name} onChange={(name) => patch({ name })} error={errors.name} />
                    <Field label="Rol" value={p.role} onChange={(role) => patch({ role })} error={errors.role} />
                </div>
                <Field label="Frase debajo del rol" rows={2} value={p.tagline} onChange={(tagline) => patch({ tagline })} error={errors.tagline} />
                <div>
                    <Check
                        label="Mostrar cartel de disponibilidad"
                        checked={p.availability !== undefined}
                        onChange={(on) => patch({ availability: on ? notice : undefined })}
                    />
                    {p.availability !== undefined && (
                        <Field
                            hideLabel
                            label="Texto del cartel"
                            value={p.availability}
                            error={errors.availability}
                            onChange={(availability) => {
                                setNotice(availability);
                                patch({ availability });
                            }}
                        />
                    )}
                </div>
                <h2 className="divided">Sobre mí</h2>
                {paragraphs.map((text, i) => (
                    <div className="with-action" key={i}>
                        <Field
                            hideLabel
                            rows={6}
                            label={`Párrafo ${i + 1}`}
                            value={toText(text)}
                            error={errors[`about.paragraphs.${i}`]}
                            onChange={(value) => about({ paragraphs: paragraphs.map((x, j) => (j === i ? toHtml(value) : x)) })}
                        />
                        <IconButton label={`Quitar párrafo ${i + 1}`} icon="x" onClick={() => about({ paragraphs: paragraphs.filter((_, j) => j !== i) })} />
                    </div>
                ))}
                {errors['about.paragraphs'] && <p className="error">{errors['about.paragraphs']}</p>}
                <div className="row">
                    <AddButton onClick={() => about({ paragraphs: [...paragraphs, ''] })}>Agregar párrafo</AddButton>
                    <span className="muted small">Para resaltar, escribí **así**.</span>
                </div>
                <div role="group" aria-label="Habilidades blandas">
                    <span className="label">Habilidades blandas</span>
                    <ul className="chips">
                        {softSkills.map((text, i) => (
                            <li className="chip plain" key={text}>
                                {text}
                                <IconButton label={`Quitar ${text}`} icon="x" onClick={() => about({ softSkills: softSkills.filter((_, j) => j !== i) })} />
                            </li>
                        ))}
                    </ul>
                    <form className="with-action" onSubmit={addSkill}>
                        <Field hideLabel label="Nueva habilidad" placeholder="Nueva habilidad" value={skill} onChange={setSkill} />
                        <button type="submit" className="button">
                            Agregar
                        </button>
                    </form>
                </div>
                <h2 className="divided">Contacto y CV</h2>
                <div className="two">
                    <Field label="Correo" value={p.links.email} onChange={(email) => links({ email })} error={errors['links.email']} />
                    <Field label="GitHub" value={p.links.github} onChange={(github) => links({ github })} error={errors['links.github']} />
                    <Field label="LinkedIn" value={p.links.linkedin} onChange={(linkedin) => links({ linkedin })} error={errors['links.linkedin']} />
                    <div role="group" aria-label="CV en PDF">
                        <span className="label">CV en PDF</span>
                        <button type="button" className="button cv" onClick={pickCv}>
                            <span>{p.links.cv.slice(1)}</span>
                            <strong>Cambiar</strong>
                        </button>
                    </div>
                </div>
            </section>
            <section className="preview" aria-label="Vista previa">
                <h2 className="preview-title">Así se ve en tu sitio</h2>
                <div className="hero site">
                    <img src={photo} alt="" />
                    {p.availability !== undefined && <span className="availability">{p.availability}</span>}
                    <p className="hello">
                        Hola, soy <span>{p.name}</span>
                    </p>
                    <p className="role">{p.role}</p>
                    <p className="tagline">{p.tagline}</p>
                </div>
                <div className="about site">
                    <h3>Sobre mí</h3>
                    {paragraphs.map((text, i) => (
                        <p key={i}>
                            {toText(text)
                                .split('**')
                                .map((part, j) => (j % 2 ? <strong key={j}>{part}</strong> : part))}
                        </p>
                    ))}
                    <div className="row tight">
                        {softSkills.map((text) => (
                            <span className="pill" key={text}>
                                {text}
                            </span>
                        ))}
                    </div>
                </div>
            </section>
        </Screen>
    );
}
