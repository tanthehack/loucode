# 0034. The canvas is a place per checkout; its threads share it

Status: Accepted
Date: 2026-12-24

## Context

The PRD left open how you reach the canvas and which thread its Thread tab shows. Options were: the canvas lives inside a thread; the canvas is a project place with a thread switcher; or that plus several threads open at once.

## Decision

The canvas is a project-level place, reached from a "Design" entry in the rail. It belongs to one checkout, a worktree on a branch, because its frames are files in that checkout's `design/` folder (ADR 0003).

- Every thread working in that checkout sees and edits the same frames. The Thread tab has a switcher listing those threads.
- A thread on another worktree or branch sees that branch's copy of the design, as it already sees that branch's code.
- Frames have no owning thread. When several agents work at once, the working-on markers and locks from ADR 0004 keep them apart, and revision checks (ADR 0005) reject stale edits.

## Consequences

ADR 0001's "right-panel surface" becomes a place of its own. Design work branches, merges and reviews with the code. Switching checkout switches the canvas.
