# Portafolio

Monorepo con [pnpm workspaces](https://pnpm.io/workspaces):

- [`apps/portfolio`](apps/portfolio): el sitio, hecho con Astro.

El contenido se puede editar con [portfolio-editor](https://github.com/fran-itria/portfolio-editor), una app de escritorio que está en su propio repo.

## Comandos

Desde la raíz, después de `pnpm install`:

| Comando        | Qué hace                                           |
| :------------- | :------------------------------------------------- |
| `pnpm dev`     | Sitio en modo desarrollo, en `localhost:4321`      |
| `pnpm build`   | Compila el sitio en `apps/portfolio/dist`          |
| `pnpm preview` | Muestra el sitio compilado                         |

## Despliegue

El sitio está en `apps/portfolio`: el hosting tiene que usar esa carpeta como raíz del proyecto
(o publicar `apps/portfolio/dist` si compila desde la raíz del repo).
