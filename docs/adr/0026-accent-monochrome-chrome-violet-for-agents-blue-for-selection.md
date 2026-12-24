# 0026. Accent: monochrome chrome, violet for agents, blue for selection

Status: Accepted
Date: 2026-12-16 (design system and layout grill, Q4)

## Context

Canvas selection, focus, primary actions, links and agent activity all need a signal. Options were one blue for everything (Figma), monochrome chrome with blue only on the canvas, monochrome plus a signature colour for agents, or a brand colour for everything including selection.

## Decision

- The chrome is monochrome: primary buttons are white on charcoal, links are underlined text.
- Blue means selection, and only selection: selected layers, the selection box, focus rings and snapping guides.
- Agents get a signature colour in the purple/violet family. It marks everything an agent is doing or did: working-on markers on frames, pinned agent comments, the ⌘K prompt, streaming states and agent cursors.

## Consequences

"What I did" and "what an agent is doing" are told apart by colour at a glance. Violet and blue sit next to each other on the colour wheel, so the exact violet is chosen for clear distance from the selection blue, and both are checked against the Asks amber ("on you") and the done green. The colour step picks the final values.
