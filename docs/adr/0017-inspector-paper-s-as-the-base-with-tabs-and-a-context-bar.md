# 0017. Inspector: Paper's as the base, with tabs and a context bar

Status: Accepted
Date: 2026-12-16 (grill session Q21, Q22)

## Context

Lou likes Paper's inspector: Layout (X/Y/rotation, W/H, constraints, Add flex ⇧A, Absolute ⌥P, Clip ⌥C), Radius, Blending, Fill, Outline, Border, Shadow, Inner shadow, Filters, Selection colors (token binding and use counts), Guides, Video, Export. Screenshot: `references/inspector/paper-inspector-frame.png` in the session folder.

## Decision

- Keep Paper's inspector, adding Add grid (with a track editor) next to Add flex. New frames start as a flex column. Absolute position works like Figma's "ignore auto layout".
- Tabs: Design | Prototype | CSS. The CSS tab shows and edits the element's real declarations for anything the controls don't cover.
- A context bar pinned at the top shows where edits land (`Base`, `md · :hover`) and is tinted whenever it's not Base.
- A selected component instance shows its props and variants first in Design, above Layout.

## Consequences

Fast like Figma, with an escape hatch to real CSS.
