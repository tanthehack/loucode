# 0033. Borderless layers, one signal per element

Status: Accepted
Date: 2026-12-23 (design system in Paper, Lou's review)

## Context

The first pass of the components gave many elements a tinted fill, a coloured border and coloured text at once. Lou: "i dont like this style of design where everything has borders and colored at the same time". Lou also asked for more kinds of controls ("you cant use tabs for everything"), for badges with icons, and for an agent's question to attach to the composer.

## Decision

- Surfaces separate by fill steps (ground, canvas, surface, field, raised, thumb), not outlines. A hairline only divides big regions, such as a dock edge.
- Each element shows its state with one signal: a fill step, a focus ring, or a small coloured mark. A selected row is a neutral fill, not a blue tint. Focus is a ring only.
- Colour lives on small marks: icons, dots, cursors, one word. Badges carry an icon in the tone colour on a neutral fill.
- Dock tabs (Layers | Thread | Assets) and inspector tabs (Design | Prototype | CSS) are segmented tabs; Lou prefers them there. Text tabs are for tabs inside content. Other choices use menus, selects, switches and checkboxes rather than more tabs.
- Agent and status marks that stand alone, such as running agents in the rail, use solid fills with a white or dark glyph, not tints.
- An agent's question, an approval request, its status line and queued notes dock onto the top of the composer as one surface. Typing in the composer answers what's docked.

## Consequences

ADR 0026's colour roles stand; this narrows where colour may appear. The Paper file's Foundations page holds the recipes (selected fill, focus ring, elevation) so screens are drawn the same way. Hover and selected fills are close (5% and 8% white); text weight separates them, and the selected fill may need to rise.
