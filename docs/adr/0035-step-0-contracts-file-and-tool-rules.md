# 0035. Step 0 contracts: file and tool rules

Status: Accepted
Date: 2026-12-24

## Context

The step 0 contracts (`packages/design-core` and the canvas tool schemas) raised questions the earlier ADRs didn't settle. Lou approved these answers.

## Decision

- **Frame files** are a fragment: one `<style>` block, then one root element. Node ids are unique per frame. A `style=""` attribute moves into the node's rule.
- **Breakpoints** are stored as pixel widths (`min-width: 768px`), because CSS can't put a token name in a breakpoint. Other forms are kept as written but can't be edited.
- **Editable states** are the four from ADR 0016: hover, focus-visible, active, disabled. Other states are kept, not editable.
- **An `<svg>` is one node** until vector editing arrives after v1. Elements inside it have no required ids.
- **Nothing is lost silently.** Each thing the reader finds is normalised, kept verbatim, or reported as dropped. When a direct file edit would drop something, the server leaves the file alone and tells the agent what to fix.
- **Tidying** HTML that tools insert onto indented lines happens only inside flex and grid containers, where whitespace doesn't render.
- **Locks:** a thread can lock a frame against other threads, and Lou can lock a frame against every agent.
- **Page order** lives in `design/pages.json`. There are tools to create, rename, delete and reorder pages.
- **Undo:** one step per agent turn. If Lou edits during a turn, that turn splits into two steps.
- **Side-by-side frame widths** (ADR 0015) are app state, not saved in git.
- **Step 0 tools** include the canvas guide (ADR 0018). Tokens, components, comments and capture come in their own steps.

## Consequences

Files stay plain CSS that opens anywhere; renaming a theme breakpoint does not move existing frames.
