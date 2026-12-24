# 0014. Text editing: ProseMirror on the real element

Status: Accepted
Date: 2026-12-16 (grill session Q18)

## Context

Options were plain `contenteditable` (messy HTML), Paper's invisible overlay with a drawn caret (heavy), or ProseMirror mounted on the element.

## Decision

While a text node is being edited, ProseMirror is mounted on the real element inside the frame's shadow root, with a strict schema: text, styled spans, links and line breaks. On exit it writes clean HTML back. Selection inside shadow roots uses `getComposedRanges({shadowRoots})`, which the benchmark confirmed works.

## Consequences

No overlay to keep aligned with zoom. Output stays diffable.
