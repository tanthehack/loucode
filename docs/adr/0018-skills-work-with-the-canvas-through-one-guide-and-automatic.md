# 0018. Skills work with the canvas through one guide and automatic context

Status: Accepted
Date: 2026-12-16 (grill session Q23)

## Context

Lou's skills already target Paper (`/tweak paper`, code-to-design, design-to-code).

## Decision

- One canvas guide served by `toolkits/design`, like Paper's `get_guide`.
- loucode attaches the selection, current frame, edit context and open pinned comments to the thread every turn.
- Skills that target Paper get a short canvas hook: `/tweak canvas`; code-to-design and design-to-code target `design/`; impeccable verifies with canvas screenshots.

## Consequences

The how-to lives in one place; skills change by a few lines each.
