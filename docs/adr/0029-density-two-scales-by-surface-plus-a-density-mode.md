# 0029. Density: two scales by surface, plus a density mode

Status: Accepted
Date: 2026-12-16 (design system and layout grill, Q7)

## Context

Round shapes (ADR 0028) take room, and the inspector is the densest surface. Paper's inspector runs at about 11–12px text and 28px rows; Maria's thread and sidebar at about 14px and 32–36px. ADR 0008 already lists density as a token mode.

## Decision

- Canvas tools (inspector, layers, toolbars) are compact by default: 12px text, 28px rows.
- Reading surfaces (thread, chat, sidebar, Asks) are comfortable by default: 14px text, 32–36px rows.
- loucode's tokens carry a Compact/Comfortable density mode that shifts both scales one step.

## Consequences

Each surface gets the density its job needs. A control used on both kinds of surface has a size for each. Every component is checked in both density modes. loucode's own theme is the first real use of token modes, so it tests the canvas's mode system on loucode itself.
