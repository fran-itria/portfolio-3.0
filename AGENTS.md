## Structure

pnpm monorepo with a single app: `apps/portfolio` (Astro site).

Its content is also edited by a desktop app that lives in another repo, https://github.com/fran-itria/portfolio-editor. When changing a field in `apps/portfolio/src/content.config.ts`, `src/shared/schema.ts` there needs the same change.

## Development

Run Astro commands from `apps/portfolio`. When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
