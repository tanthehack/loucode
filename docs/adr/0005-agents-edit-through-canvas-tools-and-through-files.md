# 0005. Agents edit through canvas tools and through files

Status: Accepted
Date: 2026-12-16 (grill session Q5, Q17)

## Context

Agents could edit only through tools (like Paper), only through files, or both. A compact batched-ops API was proposed and rejected by Lou as "a smaller version of A".

## Decision

Two routes, both first-class:

- **Canvas tools:** a full set of fine-grained, Paper-style tools (write HTML, update styles, set text, move, duplicate, tokens, components, prototype links, selection, screenshot, working-on markers and so on), served by `toolkits/design`.
- **Files:** agents may edit `design/*.html` and token files directly with their normal tools. The server notices, checks the file, applies it as one undo step, and flags anything it can't read.

Whatever the route: an edit carries the revision it was based on and is rejected if Lou changed the frame since, and everything an agent does in one turn undoes as one step.

## Consequences

Tools give presence, selection context and screenshots; files keep the repo honest and diffable.
