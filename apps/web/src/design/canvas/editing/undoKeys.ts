// ⌘Z and ⇧⌘Z (Ctrl on Windows and Linux) undo and redo canvas edits while the Design place has
// focus. A focused text field, or the text editor on the canvas, keeps the keys for its own undo.
export type UndoKey = "undo" | "redo" | null;

export function designUndoKey(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">,
  options: { readonly isMac: boolean; readonly inPlace: boolean; readonly editable: boolean },
): UndoKey {
  if (!options.inPlace || options.editable || event.altKey) return null;
  const mod = options.isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!mod) return null;
  const key = event.key.toLowerCase();
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  // Ctrl+Y is redo off the Mac.
  if (key === "y" && !options.isMac && !event.shiftKey) return "redo";
  return null;
}

/**
 * Inside the place, or with nothing focused while it's open (a click on a bare panel leaves
 * focus on the body).
 */
export const isInPlace = (root: Element | null, target: EventTarget | null) =>
  root !== null &&
  (target === root.ownerDocument.body || (target instanceof Node && root.contains(target)));
