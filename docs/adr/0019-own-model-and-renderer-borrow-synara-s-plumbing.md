# 0019. Own model and renderer; borrow Synara's plumbing

Status: Accepted
Date: 2026-12-16 (grill session Q24)

## Context

Synara Design (MIT, about 70k lines, same app layout as T3) has a canvas, but its import drops `:hover` and `@media`, which ADRs 0015 and 0016 need.

## Decision

loucode is the app. The canvas is new code inside it: a panel in `apps/web` (`apps/web/src/design/`), tools in `apps/server/src/mcp/toolkits/design`, and a shared `packages/design-core` for the model and renderer. Borrow about 4k lines of Synara's plumbing, with MIT credit: the op format with `mutationId` and `expectedRevision`, inverse-op undo, `FontFace` registration, CSS scoping (`--x` → namespaced) and `vh` → `cqh`, and tool shapes. The rest of Synara is reference only.

## Consequences

We own the style model, which is where we differ.
