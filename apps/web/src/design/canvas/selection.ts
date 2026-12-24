import type {
  DesignFrameId,
  DesignGetSelectionResult,
  DesignNodeId,
  DesignPageId,
} from "@t3tools/contracts/designCanvas";
import { findElement, type ElementNode, type FrameDoc } from "@t3tools/design-core/model";

/** A node in a frame, or the frame itself when `nodeId` is null. Read-only in step 0. */
export interface CanvasSelection {
  readonly frameId: DesignFrameId;
  readonly nodeId: DesignNodeId | null;
}

// The attributes DesignCanvas puts on its viewport, frame hosts and frame labels.
const FRAME_HOST_ATTRIBUTE = "data-canvas-frame";
const FRAME_LABEL_ATTRIBUTE = "data-canvas-frame-label";
const VIEWPORT_ATTRIBUTE = "data-canvas-viewport";

interface PathEntry {
  readonly getAttribute?: (name: string) => string | null;
}

/**
 * What a pointer event landed on, from its `composedPath()`: the nearest `data-id` inside a
 * frame's shadow root, or the frame when it hit the frame's label. Null off the frames.
 */
export function hitFromPath(path: ReadonlyArray<PathEntry>): CanvasSelection | null {
  let nodeId: string | null = null;
  for (const entry of path) {
    const attribute = (name: string) => entry.getAttribute?.(name) ?? null;
    const label = attribute(FRAME_LABEL_ATTRIBUTE);
    if (label !== null) return { frameId: label, nodeId: null };
    const frameId = attribute(FRAME_HOST_ATTRIBUTE);
    if (frameId !== null) return { frameId, nodeId };
    if (attribute(VIEWPORT_ATTRIBUTE) !== null) return null;
    nodeId ??= attribute("data-id");
  }
  return null;
}

export const isSameSelection = (a: CanvasSelection | null, b: CanvasSelection | null) =>
  a === b || (a !== null && b !== null && a.frameId === b.frameId && a.nodeId === b.nodeId);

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

/**
 * The answer to `design_get_selection`. A selected frame reports its root node. Step 0 has no
 * inspector, so edits always land on Base.
 */
export function describeSelection(
  selection: CanvasSelection | null,
  pageId: DesignPageId | null,
  docs: ReadonlyMap<string, FrameDoc | null>,
): DesignGetSelectionResult {
  const doc = selection ? docs.get(selection.frameId) : undefined;
  const element =
    selection && doc
      ? selection.nodeId === null
        ? doc.root
        : findElement(doc.root, selection.nodeId)
      : undefined;
  if (!selection || !element) return { pageId, nodes: [], target: {} };
  const text = textOf(element);
  return {
    pageId,
    nodes: [
      {
        frameId: selection.frameId,
        nodeId: element.id,
        tag: element.tag,
        ...(text ? { text } : {}),
      },
    ],
    target: {},
  };
}
