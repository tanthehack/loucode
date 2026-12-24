# 0036. Step 1 editing rules

Status: Accepted
Date: 2026-12-24

## Context

Step 1 lets Lou edit frames directly. The editing model (`packages/design-core` edits, cascade, breakpoints, text edit, inspector) raised questions the earlier ADRs didn't settle. Lou approved these answers.

## Decision

- **Mobile first.** Base is the narrowest view; breakpoints are min-widths. A 390px view edits Base and a 1280px view edits `xl`.
- **Breakpoint names** come from the theme's `--breakpoint-*` tokens and replace Tailwind's defaults when present. Widths a file already uses still show.
- **Edit target** follows the width of the view being edited, and can be pinned in the context bar. Forcing `:hover` on the selection is the same control and also sets where edits land.
- **Edits keep the file's form.** A side edit folds into an existing shorthand; a new value is written as a single property.
- **Undo:** one step per gesture (drag, resize, scrub, picker, text session). Each arrow-key nudge is its own step.
- **Text editing** (ADR 0014) saves when the editor closes and after 2 seconds idle, as one undo step. ⌘B and ⌘I write `<strong>` and `<em>`; colour or size on part of the text writes a `<span>` with its own rule. Text containing an HTML comment can't be edited in place.
- **Sizing:** Fill writes `flex: 1` along a flex row, `align-self: stretch` across, `width: 100%` in flow; Hug writes `fit-content`; Fixed writes whole pixels.
- **Absolute (⌥P)** keeps the node's place and size; a parent without position gets `position: relative` at Base.
- **Grid drag** reorders children; pinning to cells comes later.
- **Fills:** one fill colour in step 1; stacked fills come with token work in step 2.
- **Agent-edited dot:** the violet dot marks fields the latest agent turn changed on that node, and clears when Lou changes the field or undoes the turn.

## Consequences

Every gesture is built from step 0's ops, so the server and file format don't change for step 1.
