# loucode design canvas: rendering research

2026-12-05. Four parallel tracks: Paper's shipped bundle, Synara's source, prior art (Webstudio, Plasmic, Onlook, Penpot, Loora), and browser limits plus a benchmark.

**Chosen direction (option E):** styles stored per node, plus a generated state layer per frame. Each frame renders in its own open shadow root. Prototype or play mode renders one frame at a time in a sandboxed iframe.

## How others do it

| | Paper | Synara | Webstudio | Plasmic | Loora |
|---|---|---|---|---|---|
| Rendering | light DOM, inline style per node, one camera div with `matrix3d` | open shadow root per frame, patched by layer ID | canvas iframe, generated CSS | iframe per frame, class per rule set | DOM |
| Style storage | `styles` + `styleMeta` per node | inline `style` string per layer | flat rows `(source, breakpoint, state, property)` | `VariantSetting[]` per node | base + `responsive[bp]` + `visualStates[state]` |
| States (hover etc.) | none | dropped on import | `state` field + a preview sheet | style variants | hover/pressed/focus patches |
| Breakpoints | presets for artboard width only | none (`@media` resolved once) | breakpoint entity, iframe width | global screen variant | min-width |
| Tokens and modes | non-inheriting `@property` + `[data-token-id]` rules in an adopted sheet; tokens have modes | none on purpose; custom properties renamed `--x` → `--sc-x` | CSS variables + condition breakpoints | global variants; tokens with values per variant | token `modes` + themes |
| Components | none | none | none | component variant groups | instance overrides keyed by node ID |
| Sync and history | JSON-patch ops over WebSocket, server is authoritative, no CRDT | revision + `mutationId`, delta broadcast, client-side inverse-op undo, snapshots per agent turn | n/a | n/a | n/a |

Paper's performance tricks: culling per artboard with `visibility:hidden` and the DOM kept mounted, hysteresis margins, a restyle budget per tick, LOD greeking of small text below 0.4×, effects turned off while zooming. Text editing is ProseMirror behind an invisible overlay, with the caret drawn on a HUD canvas.

Synara's ~4k-line core ports almost verbatim: `lib/designCanvas.ts`, `shared/designCanvasLayers|Text|Svg|Code.ts`, `server/designCanvasInline.ts`, `designCanvasLayers.ts`. Upstream t3code already has `apps/server/src/mcp/McpGateway.ts` toolkits for the agent tools and `htmlRender/` headless Chrome for screenshots.

## Benchmark (headless Chrome 158, M5, 386 elements per frame)

| mode | N | render ms | main-thread ms per frame during pan/zoom |
|---|---|---|---|
| light DOM | 150 | 506 | 3.9 |
| shadow root per frame | 150 | 278 | 4.2 |
| iframe (srcdoc) | 150 | 793 | 9.4 |
| sandboxed iframe | 150 | 2585 | janks at 67 ms per frame |
| shadow + `content-visibility:auto` | 150 | **97** | 1.9 |

Files: `canvas-bench/` (bench.html, run.mjs, probes, screenshots). `will-change: transform` left on blurs text at 2× (`canvas-bench/shots/light-willchange-1to2.0.png`). Animating CSS `zoom` costs 97–613 ms per frame.

## Engineering decisions this implies

1. **Scoping:** one open shadow root per frame. `:host { all: initial; container-type: inline-size; contain: …; content-visibility: auto }`, with a shared base sheet plus a state sheet per frame via `adoptedStyleSheets`. Tokens get a namespace (for example `--lc-*`), because `all: initial` does not reset custom properties and the app's own theme would leak into frames.
2. **Style storage:** flat canonical rows `{node, prop, breakpoint?, state?, variant?} → value`, like Webstudio. Agents and the inspector see a nested projection `{base, hover:{…}, "@md":{…}}`, like Loora. Mode is not part of the key: a token holds its own value per mode.
3. **Emit everything into the frame sheet** keyed by `[data-node-id]`, not inline styles. That way state rules don't need `!important`. Live drags set a CSS variable or a temporary inline value, then commit (Webstudio's `var(--x, value)` trick).
4. **One CSS emitter** shared by canvas, prototype and export. Breakpoints compile to `@container frame (…)` on the canvas and to `@media` in play mode and export. `vw`/`vh` compile to `cqw` or `--frame-w`/`--frame-h`. Color scheme and pointer queries become `[data-*]` attributes on the host.
5. **Forced states:** emit `X:hover, X.\:hover` twins and toggle the class from the inspector. One rule serves the live prototype and the pinned preview.
6. **Frame vs document:** a frame holds `{width, mode, pinnedStates, targetBp/targetState}` (Plasmic's ArenaFrame). What a frame shows is separate from where edits are recorded.
7. **Fonts:** a registry at document level using `new FontFace()` + `document.fonts.add`. Never `@font-face` inside frames (ignored in Chrome 158). Await `document.fonts.load()` before measuring.
8. **Zoom:** CSS transform on one camera element. Add `will-change` only during a gesture and drop it about 150 ms after. Below roughly 0.2×, cached snapshots and LOD greeking.
9. **Hit-testing and editing:** host via `document.elementFromPoint`, then `host.shadowRoot.elementFromPoint` → `data-node-id`. Overlays live in a separate light-DOM or canvas layer. Text uses `contenteditable` inside the root with `getComposedRanges({shadowRoots})`, or ProseMirror on an overlay like Paper.
10. **Components:** overrides keyed by stable source-node-ID paths, tracked per property. Variants are a dimension of the style key. "Edit main vs edit this instance" is an explicit mode.
11. **Sync:** JSON ops with revision + `mutationId`, delta broadcast, client-side inverse undo, snapshots per agent turn. No CRDT is needed for a single human plus agents.

## Risks

- Safari in a normal browser: `@font-face`, shadow-DOM selection and `content-visibility` all behave differently.
- Real `vh`, media queries and `position: fixed` against the viewport only exist in play mode, not in the editor.
- Rich text: no multi-range selection inside shadow roots.
- Frames whose height hugs their content can't use `container-type: size`, so `cqh` doesn't work there.
- Avoid Onlook v1's lossy round-trip through Tailwind, Webstudio's unclear precedence between tokens and local styles, and leaking an iframe per frame (Plasmic).
