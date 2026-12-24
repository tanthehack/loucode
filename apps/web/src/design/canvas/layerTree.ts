import type { DesignFrameId, DesignNodeId } from "@t3tools/contracts/designCanvas";
import { isFlexOrGrid, type ElementNode, type FrameDoc } from "@t3tools/design-core/model";

import { nodeRefKey, type DesignNodeRef } from "./selectionStore";

/** Picks the row's icon. */
export type LayerKind = "frame" | "stack" | "box" | "text" | "image" | "vector";

export interface LayerRow {
  /** `frameId/nodeId`, the same key the selection uses. */
  readonly key: string;
  readonly frameId: DesignFrameId;
  readonly nodeId: DesignNodeId;
  readonly depth: number;
  readonly label: string;
  readonly kind: LayerKind;
  readonly hasChildren: boolean;
  readonly expanded: boolean;
  readonly selected: boolean;
}

export interface LayerTreeFrame {
  readonly frameId: DesignFrameId;
  readonly name: string;
  /** Null while it loads or when its file can't be read: the frame shows as one row. */
  readonly doc: FrameDoc | null;
}

/** Explicit opens and closes; anything else follows `isOpenByDefault`. */
export type LayerOpenState = Readonly<Record<string, boolean>>;

const IMAGE_TAGS = new Set(["img", "picture", "video", "canvas", "iframe"]);
const GENERATED_ID = /^n[0-9a-z]+$/;

const childElements = (element: ElementNode) =>
  element.children.filter((child): child is ElementNode => child.kind === "element");

const directText = (element: ElementNode) =>
  element.children
    .map((child) => (child.kind === "text" ? child.value : ""))
    .join("")
    .replace(/\s+/g, " ")
    .trim();

function layerKind(element: ElementNode): LayerKind {
  if (element.tag === "svg") return "vector";
  if (IMAGE_TAGS.has(element.tag)) return "image";
  if (childElements(element).length === 0 && directText(element) !== "") return "text";
  return isFlexOrGrid(element.style) ? "stack" : "box";
}

const humanize = (id: string) => {
  const words = id.replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** A hand-picked id reads best ("feature-card" → "Feature card"); generated ids fall back to text or tag. */
function layerLabel(element: ElementNode): string {
  if (!GENERATED_ID.test(element.id)) return humanize(element.id);
  const text = directText(element);
  return text ? text.slice(0, 60) : element.tag;
}

/** Keys of every element above `nodeId` in the frame, outermost first. */
function ancestorKeys(
  frameId: DesignFrameId,
  root: ElementNode,
  nodeId: DesignNodeId,
): ReadonlyArray<string> {
  const path: ElementNode[] = [];
  const visit = (element: ElementNode): boolean => {
    if (element.id === nodeId) return true;
    path.push(element);
    for (const child of childElements(element)) {
      if (visit(child)) return true;
    }
    path.pop();
    return false;
  };
  return visit(root) ? path.map((element) => nodeRefKey({ frameId, nodeId: element.id })) : [];
}

/**
 * The rows the Layers tab shows, top to bottom. A frame's row stands for its root element, so
 * the root's children sit one level in. Frames start open; deeper layers start closed unless
 * they hold a selected node, so selecting on the canvas reveals the layer.
 */
export function buildLayerRows(input: {
  readonly frames: ReadonlyArray<LayerTreeFrame>;
  readonly selection: ReadonlyArray<DesignNodeRef>;
  readonly open: LayerOpenState;
}): ReadonlyArray<LayerRow> {
  const selected = new Set(input.selection.map(nodeRefKey));
  const revealed = new Set<string>();
  for (const frame of input.frames) {
    if (!frame.doc) continue;
    for (const ref of input.selection) {
      if (ref.frameId !== frame.frameId) continue;
      for (const key of ancestorKeys(frame.frameId, frame.doc.root, ref.nodeId)) revealed.add(key);
    }
  }
  const isOpen = (key: string, depth: number) =>
    input.open[key] ?? (depth === 0 || revealed.has(key));

  const rows: LayerRow[] = [];
  const pushElement = (frameId: DesignFrameId, element: ElementNode, depth: number) => {
    const key = nodeRefKey({ frameId, nodeId: element.id });
    const children = element.markup === undefined ? childElements(element) : [];
    const expanded = children.length > 0 && isOpen(key, depth);
    rows.push({
      key,
      frameId,
      nodeId: element.id,
      depth,
      label: layerLabel(element),
      kind: layerKind(element),
      hasChildren: children.length > 0,
      expanded,
      selected: selected.has(key),
    });
    if (expanded) for (const child of children) pushElement(frameId, child, depth + 1);
  };

  for (const frame of input.frames) {
    if (!frame.doc) {
      rows.push({
        key: `${frame.frameId}/`,
        frameId: frame.frameId,
        nodeId: "",
        depth: 0,
        label: frame.name,
        kind: "frame",
        hasChildren: false,
        expanded: false,
        selected: false,
      });
      continue;
    }
    const start = rows.length;
    pushElement(frame.frameId, frame.doc.root, 0);
    rows[start] = { ...rows[start]!, label: frame.name, kind: "frame" };
  }
  return rows;
}
