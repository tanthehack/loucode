# 0013. Design and code: capture, link, detect drift, never auto-sync

Status: Accepted
Date: 2026-12-16 (grill session Q15)

## Context

Repo-first puts design and code side by side, but they still drift.

## Decision

- Capture existing screens: point loucode at a route in the running dev server and it captures editable frames, maps computed styles to tokens and recognises known components.
- Frames can be linked to a route or component.
- loucode screenshots both sides and flags drift with a pixel diff.
- Fixing drift is always a deliberate action (re-capture, or ask the agent to update the code). No automatic two-way sync.

## Consequences

Useful on day one for existing projects. Avoids the sync trap Onlook fell into.
