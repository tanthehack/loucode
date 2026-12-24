# 0006. Assets: hybrid storage with hard limits

Status: Accepted
Date: 2026-12-16 (grill session Q6)

## Context

Images and video are what bloat a repo, not the HTML.

## Decision

- Files up to 500 KB (icons, SVGs, small images) are committed to git.
- 500 KB to 25 MB go through Git LFS.
- Over 25 MB is refused.
- Images are optimised on import.
- loucode warns when a project's `design/assets/` passes 50 MB.
- No video for now.

Thumbnails, screenshots, renders, edit history and explorations never go in git.

## Consequences

Projects with large assets need LFS set up.
