# loucode fork notes

## Seams in T3 files

Edits to existing T3 files that the design canvas needs (ADR 0021). One line each: file, why.

- `apps/web/package.json`: depends on `@t3tools/design-core` for the canvas renderer.
- `apps/web/src/components/design-system/DesignSystemPage.tsx`: renders the dev-only design canvas showcase section.
- `apps/web/src/components/design-system/DesignSystemSidebarNav.tsx`: links the showcase section.
