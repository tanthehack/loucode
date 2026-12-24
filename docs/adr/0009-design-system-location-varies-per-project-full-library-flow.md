# 0009. Design system location varies per project; full library flow from the start

Status: Accepted
Date: 2026-12-16 (grill session Q10)

## Context

A project's design system can be in the repo, in a monorepo package, or an external package.

## Decision

loucode handles all three. External design systems are read-only, with "Override here" and "Edit in design system" actions. A full Figma-style library flow is in the initial plan, not deferred: publishing is a package release and accepting updates is a dependency upgrade. Lou: "do everything in the initial plan".

## Consequences

More work up front in step 2.
