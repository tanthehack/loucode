# 0022. Build order and agent team

Status: Accepted
Date: 2026-12-16 (grill session Q27, Q28)

## Context

v1 is steps 0–4. The steps depend on each other through the document model.

## Decision

Steps are built in order, each finished fully. The work is done by parallel agents (GPT Astra 6.3, Opus 5.5, Hydrogen) managed by an orchestrator that watches their code.

- Step 0's contracts come first: the `packages/design-core` model, the frame file format (ADR 0020) and the canvas tool signatures. Lou approves them.
- Then the orchestrator hands steps to agents, each on its own branch and worktree, building against the locked contracts.
- Every PR is reviewed by a different model than the one that wrote it.
- The orchestrator runs tests and screenshot checks against this PRD and these ADRs before a PR reaches Lou.
- Lou signs off at step boundaries.

## Consequences

This PRD and the ADRs are the spec the orchestrator checks against, so they must exist before any agent starts.
