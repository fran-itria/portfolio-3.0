# Portafolio

Monorepo con [pnpm workspaces](https://pnpm.io/workspaces):

- [`apps/portfolio`](apps/portfolio): el sitio, hecho con Astro.
- [`apps/editor`](apps/editor): app de escritorio para editar su contenido y subirlo a GitHub.

## Comandos

Desde la raíz, después de `pnpm install`:

| Comando            | Qué hace                                                           |
| :----------------- | :----------------------------------------------------------------- |
| `pnpm dev`         | Sitio en modo desarrollo, en `localhost:4321`                      |
| `pnpm build`       | Compila el sitio en `apps/portfolio/dist`                          |
| `pnpm preview`     | Muestra el sitio compilado                                         |
| `pnpm editor`      | Abre la app de escritorio                                          |
| `pnpm editor:dist` | Genera el [instalador](apps/editor/README.md#instalar) de la app |

Para usar `pnpm editor` en Linux o WSL la app necesita GTK 3: `sudo apt install libgtk-3-0` (`libgtk-3-0t64` desde Ubuntu 24.04).
El instalador ya la incluye como dependencia.

## Despliegue

El sitio está en `apps/portfolio`: el hosting tiene que usar esa carpeta como raíz del proyecto
(o publicar `apps/portfolio/dist` si compila desde la raíz del repo).
