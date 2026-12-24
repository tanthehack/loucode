# 0030. Canvas layout: Layers|Thread on the left, inspector on the right

Status: Accepted
Date: 2026-12-16 (design system and layout grill, Q8)

## Context

With the canvas open, five things want room: the thread sidebar (about 256px), layers (about 240), the canvas, the inspector (about 270) and the chat (340–460). On a 14" MacBook (1512px) showing all five leaves the canvas about 350px. The site-first toggle (canvas middle, chat docked right) was a quick experiment; options were five columns, a Layers|Thread left panel with the inspector right, chat as a fourth inspector tab, or floating layers and inspector cards with chat docked right.

## Decision

The default canvas layout:

- The thread sidebar shrinks to an icon rail while the canvas is open.
- The left panel switches between Layers and Thread (the chat for this canvas).
- The canvas fills the middle.
- The inspector (Design | Prototype | CSS, ADR 0017) is on the right.

Panels can be moved; how far is decided in ADR 0031.

## Consequences

About 850px of canvas on a laptop. The inspector and the chat are visible together, so Lou can watch an agent's edits land in the inspector (ADR 0012). Layers and chat are not visible together by default; the chat gets the selection attached, so the layer tree is rarely needed while talking. This replaces the site-first toggle's arrangement.
