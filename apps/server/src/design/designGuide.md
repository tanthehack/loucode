# Design canvas guide

The design canvas is plain files in this checkout's `design/` folder. Lou sees them as frames on a canvas, and every thread in the checkout shares them. Read this once per thread before you edit. Topics: files, styles, revisions, tools, tokens, markers, direct-edits, never-drop. Pass one as `topic` to read only that section.

## files

- `design/pages.json` lists the page ids in order: `{"version":1,"pages":["home","settings"]}`.
- Each page is a folder, `design/<pageId>/`. Its `page.json` holds the page name and every frame's name, position and size: `{"version":1,"name":"Home","frames":[{"id":"hero","name":"Hero","x":0,"y":0,"width":1440,"height":"auto"}]}`.
- Each frame is `design/<pageId>/<frameId>.html`: one `<style>` block, then one root element. A frame file that page.json doesn't list isn't on the canvas.
- Every element has a `data-id`, unique within its frame. Tools name nodes by it. The canvas adds ids that are missing; keep the ids that are there.
- An `<svg>` is one node. What's inside it is kept as written and needs no ids.

## styles

- Styles live in the frame's `<style>` block, one rule per node: `[data-id="title"] { font-size: 32px; }`. An inline `style` attribute moves into that rule.
- States nest inside the node's rule: `&:hover`, `&:focus-visible`, `&:active`, `&:disabled`.
- Breakpoints are container queries on the frame's width, nested the same way: `@container (min-width: 768px) { … }`. Media queries become container queries.
- Use the design system's tokens, `var(--surface)` or `var(--space-4)`, rather than raw colours and sizes when one fits.
- `design_update_styles` takes a `target` (`breakpoint`, `state`) for where an edit lands; omit it for the base style. A value of null removes that property.

## revisions

- Every frame, every page.json and pages.json has a revision. It goes up by one with each applied change, whoever made it.
- Every edit names the revision it read: `expectedRevision` for a frame, `expectedPageRevision` for page.json, `expectedPagesRevision` for pages.json. If the file changed since, the edit fails with `stale_revision` and the current revision. Read again, then redo the edit on what's there now.
- `mutationId` is optional. Send the same id to retry a call whose answer you didn't get: it is applied once.
- Everything one turn changes undoes as one step for Lou.

## tools

- Start with `design_list_pages`: pages in order, their frames with revisions, and who is working on what.
- `design_read_frame` returns the file text (`mode: "html"`) or a compact node tree (`mode: "outline"`). Pass `nodeId` to read one subtree.
- New content: `design_create_frame` with initial `html`, then `design_write_html` to add or replace a subtree.
- Small changes: `design_update_styles`, `design_set_text`, `design_move_nodes`, `design_duplicate_nodes`, `design_delete_nodes`. They are cheaper and safer than rewriting HTML.
- A frame's name, size or position: `design_update_frame`. Pages: `design_create_page`, `design_rename_page`, `design_reorder_pages`, `design_delete_page`.
- `design_screenshot` shows a frame as the canvas renders it; pass `width` to see a breakpoint. `design_get_selection` returns what Lou has selected and needs the canvas open.

## tokens

- Tokens are the custom properties in the project's theme CSS (`:root`, `@theme`, `.dark`, `[data-theme="brand"]`). The theme file is the truth; frames use them as `var(--name)`.
- `design_list_tokens` gives each token's value per mode, the collections, the modes and the theme revision. One revision covers every theme file and `design/design.json`; `design_edit_tokens` takes it as `expectedRevision`.
- A rename also rewrites frames and `design.json`, then returns `codeFiles` that still use the old name: fix those in code. Deleting a token frames use fails with `token_in_use` unless you pass `replaceWith`.
- Tokens from an installed package are `read_only`. `setValue` with `override: true` writes the value into the project's own theme instead.
- Dark mode or a brand theme on a frame or element is the theme's class or attribute on that node: use `design_set_modes`. Children inherit it.

## markers

- Before a longer edit, call `design_set_working_on` with the frames you're changing so Lou and other threads see it. `lock: true` refuses other threads' edits to them.
- Markers clear when your turn ends. `design_clear_working_on` clears them sooner.
- Lou can lock a frame. Every agent edit to it then fails with `locked`. Leave it alone and say what you would change.

## direct-edits

You can edit the files with your own tools too. The canvas reads each change as one edit by your turn and bumps the revisions.

- Keep page.json listing every frame file, or the frame won't show.
- Indexes in tools (`index` in `design_write_html`, `design_move_nodes`) count element children only, not text.
- If a file can't be read cleanly, the canvas keeps it exactly as written and reports `unreadable_file` with its issues until you fix it.
- An edit to a frame Lou has locked is undone.

## never-drop

Never lose Lou's content. Each issue has a kind: `normalised` (rewritten to the canonical form, renders the same), `kept` (kept verbatim, the canvas can't edit it with its controls) or `dropped` (rewriting would lose it). The canvas never rewrites a file with `dropped` issues and refuses tool edits to it with `unreadable_file`. Fix those issues in the file first; don't delete content to make the error go away.
