# 0004. One person plus agents

Status: Accepted
Date: 2026-12-16 (grill session Q4)

## Context

Multiplayer would need a hosted sync service.

## Decision

loucode's canvas is for Lou and their agents only. No hosted service, share links or live teammates. Teammates see designs through the repo. Because agents run in parallel, the canvas has per-frame "agent is working on this" markers and per-frame locks.

## Consequences

No CRDT or sync server. Server-authoritative ops with revisions are enough (ADR 0007).
