# 0032. Icons: Solar, Linear style; TuffUI as a component reference

Status: Accepted
Date: 2026-12-23 (design system in Paper)

## Context

The design system needs one icon set. Lou loves the Solar icons. Lou also pointed at TuffUI (tuffui.com) as a source of ideas for agent components: agent status, agent questions, tool calls, a composer with modes, co-editing.

## Decision

loucode uses Solar icons by 480 Design. Linear (1.5px stroke) is the default style. Bold, the filled style, is used often but only where something is active, selected or speaking: active rail and nav items, selected tabs and tools, status marks, agent and provider marks, and destructive confirmations. Idle chrome stays Linear. Solar icons are licensed CC BY 4.0, so loucode credits them in its licence notices.

Agents show which provider is acting. loucode draws monochrome provider marks on Solar's 24px grid, in Linear and Bold: Claude, Anthropic, OpenAI (for Codex), Cursor, Grok, OpenCode, Gemini, Kiro, Antigravity, OpenRouter and Ollama. When the provider isn't known, the generic agent mark is Solar's cpu glyph, not sparkles.

TuffUI (MIT) is a reference for agent components, not a dependency. loucode takes its ideas (the live status line with Stop, the question card with choices, the collapsible tool call, Ask / Plan / Act modes, follow-ups that queue while the agent works) and redraws them with loucode's tokens. TuffUI makes blue its agent colour. loucode keeps violet for agents and blue for selection (ADR 0026), and an agent question waiting on you uses the Asks amber.

## Consequences

The Paper file's Icon component maps loucode's icon names to Solar names and takes a `variant` (linear or bold), so swapping a glyph changes it in one place. In code, the app's existing lucide icon imports resolve to Solar through one alias, so upstream files don't need edits; the lucide-to-Solar table is the one place to review or change a glyph. Icons with no fitting Solar glyph stay lucide. CC BY 4.0 means the credit must ship. Copying TuffUI code later is allowed under MIT, but it would have to be restyled to loucode's tokens.
