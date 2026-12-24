# 0008. Tokens: the project's theme CSS is the source of truth

Status: Accepted
Date: 2026-12-16 (grill session Q9)

## Context

Lou wants Figma-style token collections with modes, which Paper only partly has.

## Decision

The canvas reads and edits the project's own theme CSS in place. Collections are sets of custom properties; modes (light/dark, brand, density) are scopes that redefine them. Inside frames tokens get a namespace so the app's own theme can't leak in.

## Consequences

No separate token store to keep in sync. Token edits are code changes reviewed in PRs.
