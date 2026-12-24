# 0001. Build the design canvas into a full loucode build

Status: Accepted
Date: 2026-12-16 (grill session Q1, Q16)

## Context

Lou wants Claude and their skills inside a design tool. Options were injecting a panel into Paper Desktop, a separate app, or building into loucode (Lou's T3 Code fork). T3 also shipped custom frontends (8 Dec), which swap only `apps/web` and keep the installed T3 server.

## Decision

The canvas is a new place in loucode, one per checkout (ADR 0034). loucode ships as a full Electron build with its own server, so the canvas's server-side code (file access, watching, screenshots, agent tools) lives in `apps/server/src/mcp/toolkits/design`. Custom frontends are not used for loucode; Lou uses them only in T3 Code.

loucode uses its own data folder and never shares the installed T3's threads database. Canvas editing is desktop-only (loucode runs Chromium); web and mobile clients get read-only views.

## Consequences

loucode must be installed and updated as its own app (see ADR 0021). Server-side tools work, which a custom frontend could not give.
