import type {
  DesignFrameId,
  DesignGetSelectionResult,
  DesignNodeId,
  DesignPageId,
  DesignStyleState,
  DesignStyleTarget,
} from "@t3tools/contracts/designCanvas";
import {
  TAILWIND_BREAKPOINTS,
  targetForWidth,
  type Breakpoint,
} from "@t3tools/design-core/breakpoints";
import type { StyleView } from "@t3tools/design-core/cascade";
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
  /**
   * Where edits land (the inspector's context bar). Base when empty. It follows the width of the
   * view Lou edits in unless a breakpoint is pinned, and carries the forced state.
   */
  readonly target: DesignStyleTarget;
  /** The width of the view Lou is editing in, as the canvas reports it. */
  readonly viewWidth: number | null;
  /** The selected frame's page.json width, used while the canvas hasn't reported a view. */
  readonly frameWidth: number | null;
  /** A breakpoint Lou picked in the context bar (null breakpoint is Base); null follows the view. */
  readonly pin: { readonly breakpoint: number | null } | null;
  /** Forced on the selection's render, and where edits land (ADR 0036). */
  readonly forcedState: DesignStyleState | null;
  readonly breakpoints: ReadonlyArray<Breakpoint>;
  readonly setViewWidth: (width: number | null) => void;
  readonly pinBreakpoint: (breakpoint: number | null | "follow") => void;
  readonly forceState: (state: DesignStyleState | null) => void;
  /** Kept current by `followEditContext` (editing/editTarget.ts). */
  readonly setEditContext: (context: {
    readonly breakpoints?: ReadonlyArray<Breakpoint>;
    readonly frameWidth?: number | null;
  }) => void;
  /** Replaces the selection; `additive` toggles `node` in and out of it instead (shift-click). */
  readonly select: (
    pageId: DesignPageId,
    node: DesignNodeRef,
    options?: { additive?: boolean },
  ) => void;
  readonly setNodes: (pageId: DesignPageId, nodes: ReadonlyArray<DesignNodeRef>) => void;
  readonly clear: () => void;
  /** Pins the target's breakpoint and forces its state. */
  readonly setTarget: (target: DesignStyleTarget) => void;
  /** Opening another checkout, or another page, starts with nothing selected. */
  readonly enter: (checkoutKey: string, pageId: DesignPageId | null) => void;
}

const EMPTY_NODES: ReadonlyArray<DesignNodeRef> = [];

type EditContext = Pick<
  DesignSelectionState,
  "viewWidth" | "frameWidth" | "pin" | "forcedState" | "breakpoints"
>;

/** The width edits are judged at: the reported view, else the frame, else the pinned breakpoint. */
const viewWidthOf = (context: EditContext) =>
  context.viewWidth ?? context.frameWidth ?? context.pin?.breakpoint ?? 0;

export function resolveEditTarget(context: EditContext): DesignStyleTarget {
  const breakpoint = context.pin
    ? context.pin.breakpoint
    : (targetForWidth(context.breakpoints, viewWidthOf(context)).breakpoint ?? null);
  return {
    ...(breakpoint === null ? {} : { breakpoint }),
    ...(context.forcedState === null ? {} : { state: context.forcedState }),
  };
}

/** What the inspector resolves values at: the view's width with the forced state. */
export const editViewOf = (context: EditContext): StyleView => ({
  width: viewWidthOf(context),
  state: context.forcedState,
});

const withTarget = (current: EditContext, next: Partial<EditContext>) => {
  const context = { ...current, ...next };
  return { ...next, target: resolveEditTarget(context) };
};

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
  viewWidth: null,
  frameWidth: null,
  pin: null,
  forcedState: null,
  breakpoints: TAILWIND_BREAKPOINTS,
  setViewWidth: (viewWidth) => set((state) => withTarget(state, { viewWidth })),
  pinBreakpoint: (breakpoint) =>
    set((state) => withTarget(state, { pin: breakpoint === "follow" ? null : { breakpoint } })),
  forceState: (forcedState) => set((state) => withTarget(state, { forcedState })),
  setEditContext: (context) => set((state) => withTarget(state, context)),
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
  setTarget: (target) =>
    set((state) =>
      withTarget(state, {
        pin: { breakpoint: target.breakpoint ?? null },
        forcedState: target.state ?? null,
      }),
    ),
  enter: (checkoutKey, pageId) => {
    const state = get();
    if (state.checkoutKey === checkoutKey && state.pageId === pageId) return;
    set({
      checkoutKey,
      pageId,
      nodes: EMPTY_NODES,
      ...withTarget(state, { pin: null, forcedState: null }),
    });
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
