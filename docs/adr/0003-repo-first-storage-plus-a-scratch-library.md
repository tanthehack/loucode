# 0003. Repo-first storage plus a scratch library

Status: Accepted
Date: 2026-12-16 (grill session Q3)

## Context

Designs can live in the project repo or in an app-managed library like Paper's.

## Decision

Each project has a `design/` folder in its repo: frames, tokens and assets as files, versioned with git and changed on branches and PRs alongside code. A personal scratch library in loucode's app data holds explorations that belong to no repo; anything there can be promoted into a repo.

A static build of `design/` gives each branch a design preview through the project's existing preview deploys.

## Consequences

Tokens can be the real theme. Design history follows code history. Explorations, thumbnails and edit history stay out of git.
