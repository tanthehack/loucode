# loucode design canvas: PRD

Status: agreed in a grill session, 2026-12-05 to 2026-12-16. Nothing is built yet.
Decisions are recorded one per ADR in [`docs/adr/`](../adr/). This PRD is the overview; when they disagree, the ADR wins.

## Problem

Lou designs in Paper (paper.design) and builds with agents in T3 Code. Paper is closed source, has no plugin or agent API beyond its MCP server, and lacks things Lou relies on from Figma: token collections with modes, hover and other states, breakpoints, components, real vector editing, and a prototype mode. Designs live in Paper's cloud, away from the code they describe.

## Goal

A design canvas built into loucode (Lou's T3 Code fork) that is better than Paper for one person working with agents:

- Claude, Codex and the other agents, and Lou's skills (lou-mode and the rest), work inside the design tool the same way they work in T3 threads.
- Designs are real HTML/CSS files in the project's repo, versioned, branched and reviewed with the code.
- Tokens are the project's real theme CSS, with Figma-style collections and modes.
- Prototype mode is a must-have.

## Users

Lou alone, plus agents running in parallel. No teammates editing live, no hosted service, no share links. Teammates see designs through the repo (branches, PRs and a static design preview).

## v1 scope (steps 0–4)

0. **Agent canvas.** Frames render on an infinite canvas; agents create and edit them through canvas tools and by editing files; screenshots come back to the agent.
1. **Direct editing.** Selection, a Paper-style inspector, text editing, layout (flex, grid, absolute), responsive breakpoints and states.
2. **Tokens with modes.** Read and edit the project's theme CSS in place; collections, modes and a library flow.
3. **Prototype mode.** Links, transitions, variables, real HTML behaviour, morph transitions.
4. **Components.** Canvas-native components with props, variants and slots, optionally linked to code components.

After v1: vector editing (pen tool, path editing, boolean operations on SVG nodes).

## Feature summary

| Area | Decision | ADR |
|---|---|---|
| Where it lives | A full loucode Electron build with its own server and data folder; the canvas is a place per checkout. Not a T3 custom frontend. Editing is desktop-only; web and mobile get read-only views. | 0001 |
| Document model | HTML/CSS is the source of truth | 0002 |
| Storage | Repo-first `design/` folder plus a personal scratch library | 0003 |
| Users | Solo: Lou plus agents, with per-frame "working on" markers and locks | 0004 |
| Agent editing | Full Paper-style tool set plus direct file edits, with revision checks and one undo step per agent turn | 0005 |
| Assets | Under 500 KB in git; 500 KB to 25 MB through Git LFS; larger files refused; optimised on import | 0006 |
| Rendering | One open shadow root per frame, `content-visibility:auto`, one shared CSS emitter | 0007 |
| Tokens | The project's theme CSS is the source of truth; collections with modes | 0008 |
| Design system location | Varies per project; full library flow in the initial plan | 0009 |
| Components | Canvas-native, with an optional link to a code component | 0010 |
| Prototype mode | Links, transitions, variables, real HTML behaviour, no custom JS | 0011 |
| Directing agents | Chat with the selection, pinned comments as tasks, ⌘K variants | 0012 |
| Design and code over time | Capture screens from the running app, link frames, detect drift; no automatic sync | 0013 |
| Text editing | ProseMirror mounted on the real element while editing | 0014 |
| Responsive | One frame, breakpoint overrides, several live widths side by side | 0015 |
| States | `:hover` and the like on any element, tied to component variants | 0016 |
| Inspector | Paper's inspector as the base; tabs Design, Prototype and CSS; pinned context bar | 0017 |
| Skills | One canvas guide, automatic context each turn, small hooks in existing skills | 0018 |
| Code base | Own model and renderer; borrow about 4k lines of plumbing from Synara (MIT) | 0019 |
| Frame files | HTML plus one `<style>` block, nested states and breakpoints; `page.json` per page | 0020 |
| Upstream sync | Canvas walled off; weekly upstream merge as a PR, tested in a Nightly build first | 0021 |
| Build process | Steps in order; contracts first; parallel agents with an orchestrator and cross-review | 0022 |
| Step 0 file and tool rules | Fragment frame files, pixel breakpoints, svg as one node, never drop content silently, user locks, `pages.json` order, canvas guide tool | 0035 |
| Step 1 editing rules | Mobile first, target follows the view width, one undo step per gesture, text saves on close and when idle, agent-edited dot | 0036 |
| Step 2 token rules | Tokens view in the canvas area, automatic collections, modes per frame and per element as real classes, value-only edits, library flow last | 0037 |
| Step 2 library flow | Publish prepares a release (version from token changes, changelog, commit and tag); updates checked on open and on demand; breaking updates map removed tokens first and hand code fixes to an agent | 0038 |
| Getting to the canvas | A project place per checkout, reached from the rail; threads in that checkout share it, with a thread switcher in the Thread tab | 0034 |

Extra: a static build of `design/` gives every branch a design preview through the project's existing preview deploys.

## Not decided yet

Agents must not fill these in with a guess. Ask Lou.

- **loucode's own design system and visual identity.** Lou wants a new one, separate from T3's. Being worked on now in the "loucode: design system and layout" thread. Decided so far: keep the structure of Maria's redesign with an entirely different visual style, carried in tokens (ADR 0023). Character: a quiet dark pro tool (ADR 0024). Surfaces: neutral charcoal, no pure black (ADR 0025). Accent: monochrome chrome, blue only for selection, violet for agents (ADR 0026). UI type: the system font (ADR 0027). Shape: round, squircle corners (ADR 0028). Density: compact canvas tools, comfortable reading surfaces, plus a density mode (ADR 0029). Icons: Solar, Linear style; TuffUI as a reference for agent components (ADR 0032). Borderless layers and one signal per element (ADR 0033). The tokens and components are being drawn in the Paper file "loucode", on the "Design system" page.
- **loucode's app layout.** Where the canvas, thread, layers, inspector and the rest sit. Being worked on in the "loucode: design system and layout" thread. Decided so far: sidebar to a rail, Layers|Thread on the left, canvas in the middle, inspector on the right (ADR 0030); panels are tabs you drag between two docks (ADR 0031). This replaces the site-first toggle's arrangement.
- **One view or a separate place.** Step 0 built the canvas as its own page (ADR 0034). Lou found it too different from the thread view; the alternative is the canvas as a tab in the same workspace as threads, with layers and the inspector as docks. Revisit once the v1 steps are done; ADR 0034 stands until then.
- **Fonts.** Where they come from: project fonts, Google Fonts, local files.
- **Vector editing details.** After v1.
- **How an ask gets closed** in the Asks feature. That belongs to the separate Asks work, not this spec.

## References

- Rendering research and benchmark: [`research/rendering.md`](research/rendering.md)
- Session references (screenshots, benchmark files, Paper bundle notes): `/Users/tanyalouise/.t3/scratch/2026-12-04-i-know-paper-isnt-open-6b6f8126/references/`
- Synara Design: github.com/Emanuele-web04/synara, PR #2345 (MIT)
- Paper Mirror: p-mirror.com, github.com/maybepratikk/paper-mirror (MIT)
