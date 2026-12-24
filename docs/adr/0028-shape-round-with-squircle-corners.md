# 0028. Shape: round, with squircle corners

Status: Accepted
Date: 2026-12-16 (design system and layout grill, Q6)

## Context

With the system font (ADR 0027), shape carries much of loucode's identity. Maria's redesign is soft (about 12px on the inset surface, 16px on the composer, pill-like buttons). Options were sharp (4/6/8px), moderate (6/8/12px, Paper and Figma UI3) and round (pills, 10px controls, 16–20px surfaces). Lou chose round, "like Twitter's new UI, squircle-y".

## Decision

loucode is round: pill buttons, about 10px on controls, 16–20px on panels and surfaces. Corners are squircles (continuous, superellipse corners) rather than plain circular arcs, using CSS `corner-shape: squircle` with `border-radius` setting the size.

## Consequences

The squircle curve, not the radius size, is what separates loucode's roundness from Maria's. Electron 44's Chromium supports `corner-shape`; browsers without it fall back to ordinary rounded corners, which is acceptable for the read-only web views. Radii live in tokens (a small scale shared by controls, cards and surfaces). Dense surfaces such as the inspector need enough padding that round fields don't crowd their contents.
