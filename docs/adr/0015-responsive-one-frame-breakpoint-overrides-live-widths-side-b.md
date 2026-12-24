# 0015. Responsive: one frame, breakpoint overrides, live widths side by side

Status: Accepted
Date: 2026-12-16 (grill session Q19)

## Context

Paper and Figma use one frame per size; Webflow and Webstudio use breakpoints.

## Decision

A frame has base styles plus per-breakpoint overrides. The canvas shows the same frame at several widths side by side, all live; editing a view writes to that view's breakpoint. Overridden values show a marker with reset. Breakpoints come from the project's theme, else Tailwind's defaults. Each view is another shadow root using `@container` queries. Export maps to `md:` / `lg:`.

## Consequences

No copies drifting apart.
