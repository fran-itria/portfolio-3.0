# Editor del portafolio

App de escritorio (Electron + React) para editar el contenido del portafolio y subirlo a GitHub.
Para usarla no hace falta clonar el repo ni tener Git o pnpm: solo instalarla y pegar un token.

## Instalar

En Ubuntu o Debian, también dentro de WSL:

```bash
sudo apt install ./mi-portafolio.deb
```

El instalador se genera desde la raíz del repo con `pnpm editor:dist` y queda en `apps/editor/release`.
Para actualizar, se instala la versión nueva encima. Para sacarla: `sudo apt remove mi-portafolio`.

## Conectar con GitHub

La primera vez la app pide un token de acceso. El botón **Crear token en GitHub** abre la página con todo elegido, salvo el repositorio:

1. En _Repository access_, elegir _Only select repositories_ y marcar el del portafolio.
2. Comprobar que en _Permissions_ esté **Contents: Read and write**.
3. Generar el token, copiarlo y pegarlo en la app.

El token se guarda en esta computadora: cifrado si el sistema lo permite y, si no (lo habitual en WSL), en un archivo que solo
puede leer el usuario. Da acceso de escritura a todo ese repositorio. Si se filtra, se borra desde GitHub en _Settings > Developer settings_.

## Cómo trabaja

- **Al abrir** trae lo último de la rama principal, sin tocar lo que todavía no se subió. Sin internet, muestra lo último que bajó.
- **Al editar** guarda solo, en una copia dentro de `~/.config/mi-portafolio/repos`. No usa ni modifica un repo clonado.
- **Revisar y subir** muestra cada cambio y los sube en un único commit a la rama principal, lo que vuelve a publicar el sitio.
- Si en GitHub cambiaron los mismos archivos, pregunta con qué versión seguir. Nunca fuerza la subida.
- **Mi sitio** ejecuta el sitio real en la computadora. Es lo único que necesita [Node](https://nodejs.org) 22.12 o superior; la primera vez
  descarga las dependencias del sitio.

## Desarrollo

`pnpm editor`, desde la raíz del repo, abre la app en modo desarrollo. En Linux necesita GTK 3 (`sudo apt install libgtk-3-0`).

- `src/main`: conexión con GitHub, copia de trabajo, lectura y escritura de los YAML, íconos y vista previa del sitio.
- `src/preload`: las únicas funciones que la interfaz puede pedirle a `main`.
- `src/renderer`: la interfaz.
- `src/shared/schema.ts`: reglas de los campos. **Copia las de `apps/portfolio/src/content.config.ts`**: si cambia un campo en una,
  hay que cambiarlo en la otra.

```bash
pnpm --filter editor typecheck
pnpm --filter editor test
pnpm --filter editor build && pnpm --filter editor e2e
```

Las pruebas usan un GitHub simulado (`test/fake-github.ts`): no necesitan token ni tocan el repo real.
