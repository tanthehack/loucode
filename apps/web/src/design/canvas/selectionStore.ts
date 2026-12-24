import type {
  DesignFrameId,
  DesignGetSelectionResult,
  DesignNodeId,
  DesignPageId,
  DesignStyleTarget,
} from "@t3tools/contracts/designCanvas";
import { findElement, type ElementNode, type FrameDoc } from "@t3tools/design-core/model";
import { create } from "zustand";

import type { CanvasSelection } from "./selection";

export interface DesignNodeRef {
  readonly frameId: DesignFrameId;
  readonly nodeId: DesignNodeId;
}

export const nodeRefKey = (ref: DesignNodeRef) => `${ref.frameId}/${ref.nodeId}`;

/**
 * What Lou has selected on the open canvas. The layer tree and the renderer both read and write
 * it, and the inspector follows it. One place is open at a time, so it is one store.
 */
export interface DesignSelectionState {
  readonly checkoutKey: string | null;
  readonly pageId: DesignPageId | null;
  readonly nodes: ReadonlyArray<DesignNodeRef>;
  /** Where edits land (the inspector's context bar). Base when empty. */
  readonly target: DesignStyleTarget;
  /** Replaces the selection; `additive` toggles `node` in and out of it instead (shift-click). */
  readonly select: (
    pageId: DesignPageId,
    node: DesignNodeRef,
    options?: { additive?: boolean },
  ) => void;
  readonly setNodes: (pageId: DesignPageId, nodes: ReadonlyArray<DesignNodeRef>) => void;
  readonly clear: () => void;
  readonly setTarget: (target: DesignStyleTarget) => void;
  /** Opening another checkout, or another page, starts with nothing selected. */
  readonly enter: (checkoutKey: string, pageId: DesignPageId | null) => void;
}

const EMPTY_NODES: ReadonlyArray<DesignNodeRef> = [];

export function nextSelection(
  current: ReadonlyArray<DesignNodeRef>,
  node: DesignNodeRef,
  additive: boolean,
): ReadonlyArray<DesignNodeRef> {
  if (!additive) {
    return current.length === 1 && nodeRefKey(current[0]!) === nodeRefKey(node) ? current : [node];
  }
  const key = nodeRefKey(node);
  return current.some((entry) => nodeRefKey(entry) === key)
    ? current.filter((entry) => nodeRefKey(entry) !== key)
    : [...current, node];
}

export const useDesignSelectionStore = create<DesignSelectionState>()((set, get) => ({
  checkoutKey: null,
  pageId: null,
  nodes: EMPTY_NODES,
  target: {},
  select: (pageId, node, options) =>
    set((state) => ({
      pageId,
      nodes: nextSelection(
        state.pageId === pageId ? state.nodes : EMPTY_NODES,
        node,
        options?.additive === true,
      ),
    })),
  setNodes: (pageId, nodes) => set({ pageId, nodes }),
  clear: () => set({ nodes: EMPTY_NODES }),
  setTarget: (target) => set({ target }),
  enter: (checkoutKey, pageId) => {
    const state = get();
    if (state.checkoutKey === checkoutKey && state.pageId === pageId) return;
    set({ checkoutKey, pageId, nodes: EMPTY_NODES, target: {} });
  },
}));

const textOf = (element: ElementNode): string | undefined => {
  const text = element.children
    .map((child) => (child.kind === "text" ? child.value : ""))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, 200) : undefined;
};

/**
 * The selection as `design_get_selection` reports it. Nodes whose frame isn't loaded, or that no
 * longer exist, are left out rather than reported stale.
 */
export function selectionForAgent(
  selection: Pick<DesignSelectionState, "pageId" | "nodes" | "target">,
  docs: (frameId: DesignFrameId) => FrameDoc | null,
): DesignGetSelectionResult {
  const nodes: Array<DesignGetSelectionResult["nodes"][number]> = [];
  for (const ref of selection.nodes) {
    const element = docs(ref.frameId)?.root;
    const found = element ? findElement(element, ref.nodeId) : undefined;
    if (!found) continue;
    const text = textOf(found);
    nodes.push({
      frameId: ref.frameId,
      nodeId: ref.nodeId,
      tag: found.tag,
      ...(text ? { text } : {}),
    });
  }
  return { pageId: selection.pageId, nodes, target: selection.target };
}

type FrameDocs = (frameId: DesignFrameId) => FrameDoc | null;

/**
 * The one node the canvas outlines for the selection: the last one picked. A frame's root is
 * the frame, as the layer tree shows it.
 */
export function canvasSelectionFor(
  nodes: ReadonlyArray<DesignNodeRef>,
  docs: FrameDocs,
): CanvasSelection | null {
  const last = nodes.at(-1);
  if (!last) return null;
  const root = docs(last.frameId)?.root.id;
  return { frameId: last.frameId, nodeId: last.nodeId === root ? null : last.nodeId };
}

/** What a click on the canvas selects: a node, or a frame as its root element. */
export function nodeRefFromCanvas(
  selection: CanvasSelection,
  docs: FrameDocs,
): DesignNodeRef | null {
  const nodeId = selection.nodeId ?? docs(selection.frameId)?.root.id;
  return nodeId === undefined ? null : { frameId: selection.frameId, nodeId };
}
