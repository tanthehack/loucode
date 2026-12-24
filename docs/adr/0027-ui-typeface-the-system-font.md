# 0027. UI typeface: the system font

Status: Accepted
Date: 2026-12-16 (design system and layout grill, Q5)

## Context

T3 uses the system font (SF Pro on macOS, Inter as fallback) and `ui-monospace` for code. Options were the system font, Inter, Geist with Geist Mono, or a paid display grotesk.

## Decision

loucode's UI uses the system font stack: SF Pro on macOS, with `ui-monospace` (SF Mono) for code, the CSS tab and values. Settings → Appearance can still override it.

## Consequences

Native and crisp at small sizes, nothing to bundle or license, and no font seam against T3's files. Type gives no difference from Maria, so loucode's identity comes from surfaces (ADR 0025), the agent colour (ADR 0026), shape and density. Inspector numbers use tabular figures (`font-variant-numeric: tabular-nums`). This is the UI font only; fonts inside designs are a separate open question.
