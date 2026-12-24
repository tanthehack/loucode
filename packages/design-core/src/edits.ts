// Lou's canvas and inspector gestures as frame ops (step 1). Every helper is pure: it reads the
// frame as it is now and returns the ops for one frame mutation, which the canvas also applies
// locally to preview a gesture before committing it once at the end.
import type { DesignFrameId, DesignStyleTarget } from "@t3tools/contracts/designCanvas";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import {
  SHORTHANDS,
  blockOf,
  expandShorthand,
  inheritedValue,
  resolveProperty,
  shorthandOf,
  type StyleView,
} from "./cascade.ts";
import {
  findElement,
  findParent,
  isFlexOrGrid,
  isSameTarget,
  walkElements,
  type DesignNode,
  type ElementNode,
  type FrameDoc,
} from "./model.ts";
import { applyFrameOps, type DesignOpError, type FrameOp } from "./ops.ts";

/** CSS properties to set (a value) or remove (null) at one target. */
export type StylePatch = Readonly<Record<string, string | null>>;

export class DesignEditError extends Schema.TaggedError<DesignEditError>()("DesignEditError", {
  reason: Schema.Literals(["node-missing", "root-node", "not-absolute", "missing-measurement"]),
  nodeId: Schema.String,
}) {
  override get message(): string {
    return `Can't edit ${this.nodeId}: ${this.reason}.`;
  }
}

type EditResult = Result.Result<ReadonlyArray<FrameOp>, DesignEditError | DesignOpError>;

/** Which gesture a group of mutations belongs to; they undo as one step (see history.ts). */
export type GestureKind = "drag" | "resize" | "scrub" | "picker" | "text";

/** The `groupId` every mutation of one gesture shares, e.g. one per frame of a selection. */
export const gestureGroupId = (kind: GestureKind, sessionId: string) => `${kind}:${sessionId}`;

/** A selection spanning frames becomes one mutation per frame; they share a gesture's groupId. */
export function groupByFrame<
  Ref extends { readonly frameId: DesignFrameId; readonly nodeId: string },
>(refs: ReadonlyArray<Ref>): ReadonlyMap<DesignFrameId, ReadonlyArray<string>> {
  const byFrame = new Map<DesignFrameId, string[]>();
  for (const ref of refs) {
    const ids = byFrame.get(ref.frameId) ?? [];
    if (!ids.includes(ref.nodeId)) ids.push(ref.nodeId);
    byFrame.set(ref.frameId, ids);
  }
  return byFrame;
}

const declarationsAt = (element: ElementNode, target: DesignStyleTarget) => {
  const { breakpoint, state } = blockOf(target);
  return (
    element.style.blocks.find((block) => isSameTarget(block, breakpoint, state))?.declarations ?? []
  );
};

/**
 * The ops that apply a patch on one node at one target, keeping the form the block already
 * uses: a side edit folds into a `padding` shorthand already there, a shorthand edit removes
 * the longhands it replaces, and a longhand is moved after a shorthand it can't fold into, so
 * it still wins. No ops when nothing would change.
 */
function patchOps(
  element: ElementNode,
  target: DesignStyleTarget,
  patch: StylePatch,
): ReadonlyArray<FrameOp> {
  const current = declarationsAt(element, target);
  const last = (property: string) =>
    current.findLast((declaration) => declaration.property === property)?.value;
  const before: Record<string, string | null> = {};
  const main: Record<string, string | null> = {};
  for (const [property, value] of Object.entries(patch)) {
    const spec = SHORTHANDS[property];
    if (spec !== undefined) {
      main[property] = value;
      for (const longhand of spec.longhands) {
        if (last(longhand) !== undefined) main[longhand] = null;
      }
      continue;
    }
    const shorthand = shorthandOf(property);
    const declared = shorthand === undefined ? undefined : (main[shorthand] ?? last(shorthand));
    if (shorthand !== undefined && declared != null && value !== null) {
      const spec = SHORTHANDS[shorthand]!;
      const sides = expandShorthand(shorthand, declared);
      if (sides !== null) {
        main[shorthand] = spec.collapse(
          sides.with(spec.longhands.indexOf(property), value) as ReadonlyArray<string>,
        );
        if (last(property) !== undefined) main[property] = null;
        continue;
      }
      if (last(property) !== undefined) before[property] = null;
    }
    main[property] = value;
  }
  const changes = (property: string, value: string | null) =>
    value === null ? last(property) !== undefined : last(property) !== value;
  const ops: FrameOp[] = [];
  // Removed first so setting it again appends it after the shorthand.
  const removeFirst = Object.keys(before).filter((property) => changes(property, null));
  if (removeFirst.length > 0) {
    const set = Object.fromEntries(removeFirst.map((property) => [property, null]));
    ops.push({ type: "setStyles", nodeId: element.id, target, set });
  }
  const set = Object.fromEntries(
    Object.entries(main).filter(
      ([property, value]) => removeFirst.includes(property) || changes(property, value),
    ),
  );
  if (Object.keys(set).length > 0) {
    ops.push({ type: "setStyles", nodeId: element.id, target, set });
  }
  return ops;
}

function eachNode(
  doc: FrameDoc,
  nodeIds: ReadonlyArray<string>,
  build: (element: ElementNode) => Result.Result<ReadonlyArray<FrameOp>, DesignEditError>,
): EditResult {
  const ops: FrameOp[] = [];
  for (const nodeId of nodeIds) {
    const element = findElement(doc.root, nodeId);
    if (!element) return Result.fail(new DesignEditError({ reason: "node-missing", nodeId }));
    const built = build(element);
    if (Result.isFailure(built)) return built;
    ops.push(...built.success);
  }
  return Result.succeed(ops);
}

/** An inspector or CSS tab edit: the same patch on every selected node in this frame. */
export const styleEdit = (
  doc: FrameDoc,
  nodeIds: ReadonlyArray<string>,
  target: DesignStyleTarget,
  patch: StylePatch,
): EditResult =>
  eachNode(doc, nodeIds, (element) => Result.succeed(patchOps(element, target, patch)));

/** The override marker's reset: removes the properties at the target, so the inherited value shows. */
export const resetEdit = (
  doc: FrameDoc,
  nodeIds: ReadonlyArray<string>,
  target: DesignStyleTarget,
  properties: ReadonlyArray<string>,
): EditResult =>
  styleEdit(
    doc,
    nodeIds,
    target,
    Object.fromEntries(properties.map((property) => [property, null])),
  );

const INITIAL: Readonly<Record<string, string>> = {
  width: "auto",
  height: "auto",
  "align-self": "auto",
  "justify-self": "auto",
  flex: "0 1 auto",
  position: "static",
  inset: "auto",
};

/**
 * How to take a property away at a target: remove it when nothing under the target sets it,
 * else write its initial value, since removing it would bring the inherited value back.
 */
const clearValue = (element: ElementNode, target: DesignStyleTarget, property: string) =>
  inheritedValue(element.style, property, target) === null
    ? null
    : (INITIAL[property] ?? "initial");

export type SizingAxis = "width" | "height";
/** Paper's W and H modes. */
export type SizingMode = "fixed" | "hug" | "fill";
/** How the parent lays out this node along an axis. */
export type LayoutContext = "root" | "flex-main" | "flex-cross" | "grid" | "flow";

const keyword = (value: string | null | undefined) => value?.trim().toLowerCase() ?? null;

function layoutContext(
  doc: FrameDoc,
  nodeId: string,
  axis: SizingAxis,
  view: StyleView,
): LayoutContext {
  const parent = findParent(doc.root, nodeId);
  if (!parent) return "root";
  const display = keyword(resolveProperty(parent.style, "display", view)?.value);
  if (display === "flex" || display === "inline-flex") {
    const direction =
      keyword(resolveProperty(parent.style, "flex-direction", view)?.value) ?? "row";
    return (direction.startsWith("column") ? "height" : "width") === axis
      ? "flex-main"
      : "flex-cross";
  }
  return display === "grid" || display === "inline-grid" ? "grid" : "flow";
}

const selfAlignment = (context: LayoutContext, axis: SizingAxis) =>
  context === "grid" && axis === "width" ? "justify-self" : "align-self";

const INLINE_TAGS = new Set([
  "a",
  "b",
  "button",
  "code",
  "em",
  "i",
  "img",
  "input",
  "label",
  "select",
  "small",
  "span",
  "strong",
  "svg",
  "textarea",
]);
const HUG_VALUES = new Set(["fit-content", "max-content", "min-content"]);
const STRETCH_DEFAULTS = new Set(["normal", "stretch"]);

/** The W or H mode the inspector shows for a node at a view. */
export function sizingMode(
  doc: FrameDoc,
  nodeId: string,
  axis: SizingAxis,
  view: StyleView,
): SizingMode {
  const element = findElement(doc.root, nodeId);
  if (!element) return "fixed";
  const context = layoutContext(doc, nodeId, axis, view);
  if (context === "root") return "fixed";
  const value = (property: string) =>
    keyword(resolveProperty(element.style, property, view)?.value);
  const size = value(axis);
  const unsized = size === null || size === "auto";
  if (context === "flex-main" && Number(value("flex-grow") ?? "0") > 0) return "fill";
  if (context === "flex-cross" || context === "grid") {
    const self = value(selfAlignment(context, axis));
    if (unsized && self === "stretch") return "fill";
    if (unsized && (self === null || self === "auto")) {
      const parent = findParent(doc.root, nodeId)!;
      const items = keyword(
        resolveProperty(
          parent.style,
          context === "grid" && axis === "width" ? "justify-items" : "align-items",
          view,
        )?.value,
      );
      return STRETCH_DEFAULTS.has(items ?? "normal") ? "fill" : "hug";
    }
  }
  if (!unsized) return size === "100%" ? "fill" : HUG_VALUES.has(size) ? "hug" : "fixed";
  if (context === "flow" && axis === "width") return INLINE_TAGS.has(element.tag) ? "hug" : "fill";
  return "hug";
}

function sizingPatch(
  doc: FrameDoc,
  element: ElementNode,
  axis: SizingAxis,
  mode: SizingMode,
  target: DesignStyleTarget,
  view: StyleView,
  pixels: number | undefined,
): Result.Result<StylePatch, DesignEditError> {
  const context = layoutContext(doc, element.id, axis, view);
  if (context === "root") {
    return Result.fail(new DesignEditError({ reason: "root-node", nodeId: element.id }));
  }
  const clear = (property: string) => clearValue(element, target, property);
  const self = selfAlignment(context, axis);
  if (mode === "fill") {
    if (context === "flex-main") return Result.succeed({ flex: "1", [axis]: clear(axis) });
    if (context === "flow") return Result.succeed({ [axis]: "100%" });
    return Result.succeed({ [self]: "stretch", [axis]: clear(axis) });
  }
  if (mode === "fixed" && pixels === undefined) {
    return Result.fail(new DesignEditError({ reason: "missing-measurement", nodeId: element.id }));
  }
  return Result.succeed({
    [axis]: mode === "fixed" ? `${Math.round(pixels!)}px` : "fit-content",
    ...(context === "flex-main" ? { flex: clear("flex") } : {}),
    ...(context === "flex-cross" || context === "grid" ? { [self]: clear(self) } : {}),
  });
}

/**
 * Switching W or H between Fixed, Hug and Fill. Fixed needs each node's measured size, so the
 * size it already has on the canvas is the size it keeps.
 */
export const sizingEdit = (
  doc: FrameDoc,
  nodeIds: ReadonlyArray<string>,
  axis: SizingAxis,
  mode: SizingMode,
  target: DesignStyleTarget,
  view: StyleView,
  measured: Readonly<Record<string, number>> = {},
): EditResult =>
  eachNode(doc, nodeIds, (element) =>
    Result.map(sizingPatch(doc, element, axis, mode, target, view, measured[element.id]), (patch) =>
      patchOps(element, target, patch),
    ),
  );

/** Dragging a resize handle: the new sizes become Fixed. */
export const resizeEdit = (
  doc: FrameDoc,
  sizes: ReadonlyArray<{
    readonly nodeId: string;
    readonly width?: number;
    readonly height?: number;
  }>,
  target: DesignStyleTarget,
  view: StyleView,
): EditResult => {
  const byId = new Map(sizes.map((size) => [size.nodeId, size]));
  return eachNode(doc, [...byId.keys()], (element) => {
    const size = byId.get(element.id)!;
    const patch: Record<string, string | null> = {};
    for (const axis of ["width", "height"] as const) {
      if (size[axis] === undefined) continue;
      const built = sizingPatch(doc, element, axis, "fixed", target, view, size[axis]);
      if (Result.isFailure(built)) return Result.fail(built.failure);
      Object.assign(patch, built.success);
    }
    return Result.succeed(patchOps(element, target, patch));
  });
};

const documentOrder = (doc: FrameDoc, nodeIds: ReadonlySet<string>) => {
  const ordered: string[] = [];
  walkElements(doc.root, (element) => {
    if (nodeIds.has(element.id)) ordered.push(element.id);
  });
  return ordered;
};

const isBlank = (node: DesignNode | undefined): node is DesignNode & { kind: "text" } =>
  node?.kind === "text" && node.value.trim() === "";

const elementOrder = (element: ElementNode | undefined) =>
  element?.children.flatMap((child) => (child.kind === "element" ? [child.id] : [])) ?? [];

/**
 * Reordering in flex or grid, or dropping into another parent: the nodes keep their document
 * order and land together before `beforeId`, or at the end when it's null. Between flex or grid
 * parents, where whitespace doesn't render, each node takes its leading line break along so the
 * file stays one node per line. Moves that change nothing are left out.
 */
export function moveEdit(
  doc: FrameDoc,
  nodeIds: ReadonlyArray<string>,
  destination: { readonly parentId: string; readonly beforeId: string | null },
): EditResult {
  const moving = new Set(nodeIds);
  for (const nodeId of moving) {
    if (nodeId === doc.root.id)
      return Result.fail(new DesignEditError({ reason: "root-node", nodeId }));
    if (!findElement(doc.root, nodeId)) {
      return Result.fail(new DesignEditError({ reason: "node-missing", nodeId }));
    }
  }
  const parent = findElement(doc.root, destination.parentId);
  if (!parent) {
    return Result.fail(
      new DesignEditError({ reason: "node-missing", nodeId: destination.parentId }),
    );
  }
  let anchor: string | null = null;
  if (destination.beforeId !== null) {
    const siblings = elementOrder(parent);
    const start = siblings.indexOf(destination.beforeId);
    if (start === -1) {
      return Result.fail(
        new DesignEditError({ reason: "node-missing", nodeId: destination.beforeId }),
      );
    }
    anchor = siblings.slice(start).find((id) => !moving.has(id)) ?? null;
  }
  let working = doc;
  const ops: FrameOp[] = [];
  const step = (op: FrameOp) => {
    const applied = applyFrameOps(working, [op]);
    if (Result.isSuccess(applied)) {
      working = applied.success.doc!;
      ops.push(op);
    }
    return applied;
  };
  for (const nodeId of documentOrder(doc, moving)) {
    const fromId = findParent(working.root, nodeId)!.id;
    const orders = () =>
      [fromId, destination.parentId].map((id) => elementOrder(findElement(working.root, id)));
    const before = JSON.stringify(orders());
    const start = { working, length: ops.length };
    const from = findElement(working.root, fromId)!;
    const fromIndex = from.children.findIndex(
      (child) => child.kind === "element" && child.id === nodeId,
    );
    const tidy = isFlexOrGrid(from.style) && isFlexOrGrid(parent.style);
    const carried =
      tidy && isBlank(from.children[fromIndex - 1]) ? from.children[fromIndex - 1] : null;
    if (carried) step({ type: "removeNodes", parentId: fromId, index: fromIndex - 1, count: 1 });
    const target = findElement(working.root, destination.parentId)!;
    const remaining =
      fromId === target.id
        ? target.children.filter((child) => !(child.kind === "element" && child.id === nodeId))
        : target.children;
    let index =
      anchor === null
        ? remaining.findLastIndex((child) => child.kind === "element") + 1
        : remaining.findIndex((child) => child.kind === "element" && child.id === anchor);
    if (anchor === null && !tidy) index = remaining.length;
    if (tidy && anchor !== null && isBlank(remaining[index - 1])) index -= 1;
    const moved = step({ type: "moveNode", nodeId, parentId: destination.parentId, index });
    if (Result.isFailure(moved)) return Result.fail(moved.failure);
    if (carried)
      step({ type: "insertNodes", parentId: destination.parentId, index, nodes: [carried] });
    if (fromId === destination.parentId && JSON.stringify(orders()) === before) {
      working = start.working;
      ops.length = start.length;
    }
  }
  return Result.succeed(ops);
}

/** A node's measured box, in px from its containing block's padding edge. */
export interface MeasuredBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

const isPositioned = (value: string | null) => value === "absolute" || value === "fixed";
const isSet = (value: string | null) => value !== null && value !== "auto";

/**
 * Dragging or nudging absolutely positioned nodes. Each axis moves the side it's anchored to:
 * `right` when only `right` is set, else `left` (and the same for top and bottom).
 */
export function moveAbsoluteEdit(
  doc: FrameDoc,
  starts: ReadonlyArray<{ readonly nodeId: string; readonly box: MeasuredBox }>,
  delta: { readonly x: number; readonly y: number },
  target: DesignStyleTarget,
  view: StyleView,
): EditResult {
  const byId = new Map(starts.map((start) => [start.nodeId, start.box]));
  return eachNode(doc, [...byId.keys()], (element) => {
    const box = byId.get(element.id)!;
    const value = (property: string) =>
      keyword(resolveProperty(element.style, property, view)?.value);
    if (!isPositioned(value("position"))) {
      return Result.fail(new DesignEditError({ reason: "not-absolute", nodeId: element.id }));
    }
    const patch: Record<string, string> = {};
    const px = (amount: number) => `${Math.round(amount)}px`;
    if (delta.x !== 0) {
      if (isSet(value("right")) && !isSet(value("left"))) patch["right"] = px(box.right - delta.x);
      else patch["left"] = px(box.left + delta.x);
    }
    if (delta.y !== 0) {
      if (isSet(value("bottom")) && !isSet(value("top")))
        patch["bottom"] = px(box.bottom - delta.y);
      else patch["top"] = px(box.top + delta.y);
    }
    return Result.succeed(patchOps(element, target, patch));
  });
}

/**
 * Absolute position (⌥P), like Figma's "ignore auto layout": the node keeps where it is and its
 * size, and a static parent becomes `position: relative` at Base so it's the containing block.
 */
export function makeAbsoluteEdit(
  doc: FrameDoc,
  boxes: ReadonlyArray<{ readonly nodeId: string; readonly box: MeasuredBox }>,
  target: DesignStyleTarget,
  view: StyleView,
): EditResult {
  const ops: FrameOp[] = [];
  const parents = new Set<string>();
  for (const { nodeId, box } of boxes) {
    const element = findElement(doc.root, nodeId);
    if (!element) return Result.fail(new DesignEditError({ reason: "node-missing", nodeId }));
    const parent = findParent(doc.root, nodeId);
    if (!parent) return Result.fail(new DesignEditError({ reason: "root-node", nodeId }));
    const parentPosition = keyword(resolveProperty(parent.style, "position", view)?.value);
    if ((parentPosition === null || parentPosition === "static") && !parents.has(parent.id)) {
      parents.add(parent.id);
      ops.push(...patchOps(parent, {}, { position: "relative" }));
    }
    const px = (amount: number) => `${Math.round(amount)}px`;
    ops.push(
      ...patchOps(element, target, {
        position: "absolute",
        left: px(box.left),
        top: px(box.top),
        width: px(box.width),
        height: px(box.height),
      }),
    );
  }
  return Result.succeed(ops);
}

/** The way back from absolute: the node rejoins its parent's layout and keeps its size. */
export const makeFlowEdit = (
  doc: FrameDoc,
  nodeIds: ReadonlyArray<string>,
  target: DesignStyleTarget,
): EditResult =>
  eachNode(doc, nodeIds, (element) =>
    Result.succeed(
      patchOps(element, target, {
        position: clearValue(element, target, "position"),
        inset: clearValue(element, target, "inset"),
      }),
    ),
  );
