# 0037. Step 2 token rules

Status: Accepted
Date: 2026-12-27

## Context

Step 2 reads and edits the project's theme CSS (ADR 0008) and adds the library flow (ADR 0009). Real theme files mix `:root` blocks, Tailwind `@theme` and `@theme inline`, class and attribute scopes such as `.dark`, `prefers-color-scheme` media and `@custom-variant`. Lou chose the first four answers below; the rest are the recommended defaults Lou accepted with them.

## Decision

- **Tokens view** takes the canvas area. A "Tokens" entry above Pages opens a full-width table: collections on the side, tokens as rows, modes as columns.
- **Collections** are automatic, by name (`--color-*`, `--space-*`, `--radius-*`, Tailwind's namespaces first). Lou can regroup; regrouping is saved in `design/design.json` and the theme CSS is not touched.
- **Modes** can be set per frame and per element. A mode is the theme's own scope (a class like `.dark` or an attribute like `[data-theme="brand"]`), and setting it on an element writes that class or attribute on the element. A frame's mode is the same on its root element. Frame files stay plain HTML.
- **Library flow** comes last in step 2, after reading, editing and modes are merged.
- **Theme files** are found automatically and confirmed once; their paths are saved in `design/design.json`.
- **Edits change only the value text** in the theme file. A new token goes at the end of its collection's block; a new mode adds a scope block beside the others.
- **Aliases** (a token whose value is another token) show as alias chips and stay aliases when edited.
- **Token types** come from the Tailwind namespace first, then from the value: colour, length, number, font, shadow, other. Pickers only offer matching types.
- **Rename** updates the theme file and every design frame, and lists code files still using the old name so an agent can fix them. **Delete** is blocked while frames use the token and offers "Replace with".
- **Inspector:** fields accept tokens through a picker, show a token chip, can detach to the raw value, and can create a token from the current value.
- **External design systems** (an installed package) are read-only, with "Override here" (writes an override into the project's theme) and "Edit in design system" (opens it when it lives in the workspace).
- **Agent tools:** `design_list_tokens`, `design_edit_tokens`, `design_set_modes`.

## Consequences

Mode switches are ordinary HTML edits, so undo, revisions and agent edits work as in steps 0 and 1. The renderer must turn the theme's mode selectors into rules that work inside each frame's shadow root.
