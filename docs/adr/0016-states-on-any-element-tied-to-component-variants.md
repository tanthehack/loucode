# 0016. States on any element, tied to component variants

Status: Accepted
Date: 2026-12-16 (grill session Q20)

## Context

Paper has no states; Figma models them only as variants.

## Decision

`:hover`, `:focus-visible`, `:active` and `:disabled` are style overrides on any element, stored alongside breakpoints (state × breakpoint). The inspector can force a state on the selection for editing. Prototype mode gets real states; export writes `hover:` etc. Component variants can bind to states, so a Button's `state=hover` variant is its `:hover` style.

## Consequences

One rule serves the live prototype and the forced preview.
