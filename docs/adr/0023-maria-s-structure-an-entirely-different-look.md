# 0023. Maria's structure, an entirely different look

Status: Accepted
Date: 2026-12-16 (design system and layout grill, Q1)

## Context

Lou wants a design system for loucode that is separate from T3's. T3's look is about to change with Maria's six stacked redesign PRs (#28839–#28845): a near-black ground, the work area as an inset rounded surface, the thread title as a tab on its top edge, and several panels sharing one surface split by hairlines. ADR 0021 keeps edits to T3's files to a few small seams. The options were to adopt Maria's redesign as it is, keep her structure with loucode's own look, or design a new shell.

## Decision

loucode keeps the structure of Maria's redesign: the shell, the inset surface, the sidebar, the tab strip and the panel splits. The visual style is entirely different from hers: colour, type, density, radius, texture and component look are loucode's own.

The look lives in tokens (one theme file) wherever possible, so loucode's own canvas can edit it (ADR 0008). The canvas surfaces (layers, inspector, prototype) are new code and fully loucode.

## Consequences

loucode gets its own identity without replacing T3's shell, so weekly merges mostly don't touch the look. Wherever Maria's components hard-code a style instead of reading a token, loucode needs a small seam, listed in `FORK.md`. Implementation still waits until her PRs land (ADR 0021); the design work starts now.
