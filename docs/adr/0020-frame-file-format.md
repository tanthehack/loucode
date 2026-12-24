# 0020. Frame file format

Status: Accepted
Date: 2026-12-16 (grill session Q25)

## Context

Agents edit frame files directly (ADR 0005), so the format must be easy to read, write and diff.

## Decision

Each frame is a plain HTML file. Every node has a stable `data-id`. One `<style>` block in the file holds one rule per node, with states and breakpoints nested (`&:hover {…}`, `@container (min-width: 768px) {…}`) and tokens as `var(--…)`. Frame metadata (name, size, canvas position, prototype links) lives in a `page.json` per page folder, so moving a frame doesn't touch its HTML. Tailwind is an export format only (Onlook's Tailwind round-trip lost information).

## Consequences

Files open in any browser and agents already know the format.
