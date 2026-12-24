# 0031. Panels are tabs in two docks

Status: Accepted
Date: 2026-12-16 (design system and layout grill, Q9)

## Context

Lou wants the panels from ADR 0030 movable. Options ranged from a mirror switch, through tabs in two docks, to full docking with floating and torn-off windows, and pop-out windows.

## Decision

Each canvas panel (Layers, Thread, Inspector, and later Asks, Components and Assets) is a tab. Tabs can be dragged between a left dock and a right dock, and onto the top or bottom half of a dock to split it. Each dock can collapse. "Reset layout" returns to the ADR 0030 default. The arrangement is saved per device.

## Consequences

Covers the real cases (layers and chat together, chat on the right, inspector over Asks) without a docking engine. Saved arrangements are a possible later addition. Lou also likes full docking (any splits, floating panels, tear-off windows); it is not in scope now and would be its own decision later. Read-only web and mobile views ignore the dock layout.
