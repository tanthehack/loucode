# 0011. Prototype mode

Status: Accepted
Date: 2026-12-16 (grill session Q12)

## Context

Prototype mode is a must-have. Paper has none; Paper Mirror is a preview only.

## Decision

Frame links (click, hover, press, delay → navigate, overlay, back, scroll) with transitions; interactive components and variables with conditions; real HTML behaviour (typing, scrolling, sticky, focus, video). No custom JavaScript. Interactions are stored as data. Morph transitions use View Transitions keyed by node ID. Plays in a sandboxed iframe inside a device frame.

## Consequences

Prototypes stay data, so agents can read and write them and export can carry them.
