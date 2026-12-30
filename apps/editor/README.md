# Editor del portafolio

App de escritorio (Electron + React) para editar el contenido de `apps/portfolio` sin tocar los YAML.
Guarda sola, directo en `apps/portfolio/src/content`. Las imágenes van a `src/assets` y el CV a `public`.

## Estructura

- `src/main`: lee y escribe los archivos, busca íconos, compara con Git y levanta el sitio.
- `src/preload`: las únicas funciones que la interfaz puede pedirle a `main`.
- `src/renderer`: la interfaz.
- `src/shared/schema.ts`: reglas de los campos. **Copia las de `apps/portfolio/src/content.config.ts`**:
  si cambia un campo en una, hay que cambiarlo en la otra.

## Instalador

Desde la raíz del repo:

```bash
pnpm editor:dist
sudo apt install --reinstall ./apps/editor/release/mi-portafolio.deb
```

Es para Ubuntu y Debian, también dentro de WSL. Para actualizar la app instalada se repiten los dos comandos.
Para sacarla: `sudo apt remove mi-portafolio`.

La primera vez pide la carpeta del repo y la guarda en `~/.config/mi-portafolio/settings.json`. Para elegir otra
hay que borrar ese archivo. La app edita el repo, no una copia: necesita que siga ahí, con `pnpm install` hecho.

## Pruebas

```bash
pnpm --filter editor typecheck
pnpm --filter editor test
pnpm --filter editor build && pnpm --filter editor e2e
```

Las pruebas trabajan sobre una copia temporal, nunca sobre el portafolio real.

## Pendiente

- Publicar (commit y push) desde la app. Falta definir cómo dar acceso a GitHub.
