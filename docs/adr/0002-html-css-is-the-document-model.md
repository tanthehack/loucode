# 0002. HTML/CSS is the document model

Status: Accepted
Date: 2026-12-16 (grill session Q2)

## Context

The canvas needs one source of truth that agents, the renderer, prototype mode and code export all share.

## Decision

Designs are a normalised HTML/CSS tree drawn as real DOM. Prototype mode is the same frame made interactive. Token collections with modes are CSS custom properties, one scope per mode (`[data-mode="dark"] { --surface: … }`). Vector editing (after v1) works on SVG nodes inside the same tree, as a sub-editor over `<path d>` data.

## Consequences

What you design is what the browser renders. Agents already know the format. Export is close to a copy.
