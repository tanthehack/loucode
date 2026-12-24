# 0012. Directing agents from the canvas

Status: Accepted
Date: 2026-12-16 (grill session Q13)

## Context

This is the reason the project exists: Claude inside the design tool.

## Decision

Three inputs, all going to the same thread:

- Chat beside the canvas, with the current selection attached automatically.
- Pinned comments on layers become agent tasks; the agent edits, replies and resolves them.
- ⌘K on any element for a scoped prompt; "3 variants" puts variants side by side to pick from.

Comments are stored locally per project, not in git.

## Consequences

Replaces `/tweak paper`, Agentation notes and lou-mode's arena workflow with built-in equivalents.
