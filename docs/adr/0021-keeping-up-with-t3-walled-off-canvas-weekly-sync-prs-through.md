# 0021. Keeping up with T3: walled-off canvas, weekly sync PRs through Nightly

Status: Accepted
Date: 2026-12-16 (grill session Q26)

## Context

T3 moves fast (custom frontends 8 Dec; Maria's six stacked redesign PRs #28839 to #28845). loucode's upstream copy is at 9 Nov.

## Decision

- Almost everything new goes in new folders: `packages/design-core`, `toolkits/design`, `apps/web/src/design/`.
- Edits to T3's own files are a few small seams (panel surface registration, thread context, menu entry), each listed in `FORK.md`.
- Upstream is merged weekly. Each sync arrives as a PR on tanthehack/loucode and is tested in a loucode Nightly build (separate app and data folder) before it reaches the stable build Lou works in.
- Lou's own visual changes to T3's UI wait until Maria's redesign lands, then restyle on top of it.

## Consequences

Merges stay small. Two loucode channels to build and install.
