import type {
  DesignFrameId,
  DesignGetSelectionResult,
  DesignNodeId,
  DesignPageId,
} from "@t3tools/contracts/designCanvas";
import { findElement, type ElementNode, type FrameDoc } from "@t3tools/design-core/model";

import { isResizeHandle, type ResizeHandle } from "./resizeMath";

/** A node in a frame, or the frame itself when `nodeId` is null. */
export interface CanvasSelection {
  readonly frameId: DesignFrameId;
  readonly nodeId: DesignNodeId | null;
}

// The attributes DesignCanvas puts on its viewport, frame hosts, frame labels and overlays.
const FRAME_HOST_ATTRIBUTE = "data-canvas-frame";
const FRAME_LABEL_ATTRIBUTE = "data-canvas-frame-label";
/** On an extra live-width view's host and label: its width. The frame's own view has none. */
const VIEW_ATTRIBUTE = "data-canvas-view";
const HANDLE_ATTRIBUTE = "data-canvas-handle";
/** Buttons and menus on the canvas chrome, which handle their own pointer input. */
const CONTROL_ATTRIBUTE = "data-canvas-control";
const VIEWPORT_ATTRIBUTE = "data-canvas-viewport";

interface PathEntry {
  readonly getAttribute?: (name: string) => string | null;
}

/** What a pointer event landed on. `view` is the live width it was in, null for the frame's own. */
export type PointerTarget =
  | { readonly kind: "control" }
  | { readonly kind: "handle"; readonly handle: ResizeHandle }
  | { readonly kind: "label"; readonly frameId: DesignFrameId; readonly view: number | null }
  | {
      readonly kind: "node";
      readonly frameId: DesignFrameId;
      readonly view: number | null;
      /** The nearest `data-id` inside the frame's shadow root; null on its empty host. */
      readonly nodeId: DesignNodeId | null;
    };

const viewOf = (value: string | null) => (value === null ? null : Number(value));

/** The target of a pointer event, from its `composedPath()`. Null off the frames. */
export function pointerTarget(path: ReadonlyArray<PathEntry>): PointerTarget | null {
  let nodeId: string | null = null;
  for (const entry of path) {
    const attribute = (name: string) => entry.getAttribute?.(name) ?? null;
    if (attribute(CONTROL_ATTRIBUTE) !== null) return { kind: "control" };
    const handle = attribute(HANDLE_ATTRIBUTE);
    if (isResizeHandle(handle)) return { kind: "handle", handle };
    const label = attribute(FRAME_LABEL_ATTRIBUTE);
    if (label !== null)
      return { kind: "label", frameId: label, view: viewOf(attribute(VIEW_ATTRIBUTE)) };
    const frameId = attribute(FRAME_HOST_ATTRIBUTE);
    if (frameId !== null) {
      return { kind: "node", frameId, view: viewOf(attribute(VIEW_ATTRIBUTE)), nodeId };
    }
    if (attribute(VIEWPORT_ATTRIBUTE) !== null) return null;
    nodeId ??= attribute("data-id");
  }
  return null;
}

export const isSameSelection = (a: CanvasSelection | null, b: CanvasSelection | null) =>
  a === b || (a !== null && b !== null && a.frameId === b.frameId && a.nodeId === b.nodeId);

export const isSameSelectionList = (
  a: ReadonlyArray<CanvasSelection>,
  b: ReadonlyArray<CanvasSelection>,
) =>
  a === b ||
  (a.length === b.length && a.every((entry, index) => isSameSelection(entry, b[index]!)));

/** The selection if it still exists after the frames changed, else null. */
export function pruneSelection(
  selection: CanvasSelection | null,
  docs: ReadonlyMap<string, FrameDoc | null>,
): CanvasSelection | null {
  if (selection === null || !docs.has(selection.frameId)) return null;
  if (selection.nodeId === null) return selection;
  const doc = docs.get(selection.frameId);
  return doc && findElement(doc.root, selection.nodeId) ? selection : null;
}

const MAX_TEXT = 200;

function textOf(element: ElementNode): string {
  const parts: string[] = [];
  const visit = (node: ElementNode) => {
    for (const child of node.children) {
      if (child.kind === "text") parts.push(child.value);
      else if (child.kind === "element") visit(child);
    }
  };
  visit(element);
  return parts.join("").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
}

/** The selection without the entries that no longer exist, or the same array when all do. */
export function pruneSelectionList(
  selection: ReadonlyArray<CanvasSelection>,
  docs: ReadonlyMap<string, FrameDoc | null>,
): ReadonlyArray<CanvasSelection> {
  const kept = selection.filter((entry) => pruneSelection(entry, docs) !== null);
  return kept.length === selection.length ? selection : kept;
}

/**
 * The answer to `design_get_selection` for the canvas alone (the place answers from its store).
 * A selected frame reports its root node.
 */
export function describeSelection(
  selection: ReadonlyArray<CanvasSelection>,
  pageId: DesignPageId | null,
  docs: ReadonlyMap<string, FrameDoc | null>,
): DesignGetSelectionResult {
  const nodes = selection.flatMap((entry) => {
    const doc = docs.get(entry.frameId);
    const element = doc
      ? entry.nodeId === null
        ? doc.root
        : findElement(doc.root, entry.nodeId)
      : undefined;
    if (!element) return [];
    const text = textOf(element);
    return [
      { frameId: entry.frameId, nodeId: element.id, tag: element.tag, ...(text ? { text } : {}) },
    ];
  });
  return { pageId, nodes, target: {} };
}
