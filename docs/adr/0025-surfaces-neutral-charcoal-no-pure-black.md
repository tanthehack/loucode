# 0025. Surfaces: neutral charcoal, no pure black

Status: Accepted
Date: 2026-12-16 (design system and layout grill, Q3)

## Context

Maria's redesign is a pure-black ground with a near-black inset surface (`#000` / `#111`). Options were a black ground with charcoal cards (FLORA), neutral charcoal throughout (Air, Luma), or a tinted dark (cool blue-grey or warm stone).

## Decision

loucode's surfaces are neutral charcoal greys, roughly `#1c1c1c` to `#2a2a2a`, with no pure black and no hue tint. Each layer (canvas, panel, field, raised element) is one small step lighter than the layer behind it.

## Consequences

loucode reads as different from Maria at a glance. Neutral greys keep colour judgement on the canvas honest. Because hierarchy rests on small tone steps, the step values are tuned as a set and kept in tokens, not chosen per component.
