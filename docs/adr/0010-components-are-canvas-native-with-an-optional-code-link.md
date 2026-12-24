# 0010. Components are canvas-native with an optional code link

Status: Accepted
Date: 2026-12-16 (grill session Q11)

## Context

Components could be canvas-only, or always generated from code.

## Decision

Components are defined on the canvas with props, variants, slots and per-property instance overrides keyed by stable source-node IDs. Each can optionally link to a code component (import path plus prop mapping), like a built-in Code Connect. "Edit main" vs "edit this instance" is an explicit mode.

## Consequences

Works for projects with and without a component library.
