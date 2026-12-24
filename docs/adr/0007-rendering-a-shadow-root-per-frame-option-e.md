# 0007. Rendering: a shadow root per frame (option E)

Status: Accepted
Date: 2026-12-16 (grill session Q8)

## Context

Benchmarked in headless Chrome 158 on an M5 with 150 frames: shadow root per frame plus `content-visibility:auto` rendered in 97 ms with 1.9 ms main-thread per frame during pan and zoom; light DOM 506 ms; `srcdoc` iframes 793 ms; sandboxed iframes 2585 ms and janky. Details in `docs/design-canvas/research/rendering.md`.

## Decision

Each frame renders in its own open shadow root with `content-visibility:auto`. Styles are stored per node and emitted into a per-frame sheet keyed by `data-id`, by one CSS emitter shared by the canvas, prototype mode and export. Breakpoints compile to `@container` on the canvas and `@media` in play mode and export. Fonts are registered at document level with `FontFace` (never `@font-face` inside a frame; Chrome ignores it). `will-change` only during a gesture. Edits are JSON ops with revision and `mutationId`, client-side inverse-op undo, snapshots per agent turn. Prototype mode plays one frame at a time in a sandboxed iframe.

## Consequences

Real `vh`, viewport media queries and `position: fixed` only exist in play mode. Safari differs; loucode is Chromium so it's fine for editing.
