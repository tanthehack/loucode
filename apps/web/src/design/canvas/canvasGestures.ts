// Pointer gestures on the canvas (step 1): moving nodes, resizing them, moving and resizing
// frames, and drag-selecting. While a gesture runs it only writes to the live DOM (translate,
// a size) and previews the would-be frame through the host; on release it commits one edit.
// Boxes are measured when the gesture starts, never per pointermove.
import type { DesignFrameId, DesignStyleTarget } from "@t3tools/contracts/designCanvas";
import type { StyleView } from "@t3tools/design-core/cascade";
import {
  gestureGroupId,
  moveAbsoluteEdit,
  moveEdit,
  resizeEdit,
  type MeasuredBox,
} from "@t3tools/design-core/edits";
import { findElement, type FrameDoc } from "@t3tools/design-core/model";
import { applyFrameOps, type FrameOp } from "@t3tools/design-core/ops";
import type { PageFrame } from "@t3tools/design-core/pageFile";
import * as Result from "effect/Result";

import type { Point, Rect } from "./camera";
import { dropTargetAt, type DropIndicator, type DropTarget, type LayoutBox } from "./dropTarget";
import { findNodeElement } from "./frameDom";
import { randomUUID } from "../../lib/utils";
import { cssSize, measuredBox } from "./measure";
import { isAbsolute } from "./nudge";
import { resizeBox, type ResizeHandle } from "./resizeMath";
import type { CanvasSelection } from "./selection";
import { topLevelNodes } from "./selectionRules";

export interface Modifiers {
  readonly shift: boolean;
  readonly alt: boolean;
}

export interface Gesture {
  readonly move: (world: Point, modifiers: Modifiers) => void;
  readonly end: () => void;
  readonly cancel: () => void;
}

/** A frame-level change for page.json; the place turns it into a page mutation. */
export interface DesignFrameEdit {
  readonly frameId: DesignFrameId;
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
}

/** What gestures need from the canvas controller. */
export interface GestureHost {
  readonly zoom: () => number;
  readonly frameDoc: (frameId: DesignFrameId) => FrameDoc | null;
  readonly pageFrame: (frameId: DesignFrameId) => PageFrame | undefined;
  /** The shadow root of the view Lou is working in for this frame. */
  readonly viewRoot: (frameId: DesignFrameId) => ShadowRoot | null;
  /** Every host and label of a frame, which move together. */
  readonly frameChrome: (frameId: DesignFrameId) => ReadonlyArray<HTMLElement>;
  /** Views of the frame drawn to its right, which shift when its width changes. */
  readonly viewsRightOf: (frameId: DesignFrameId) => ReadonlyArray<HTMLElement>;
  readonly primaryHost: (frameId: DesignFrameId) => HTMLElement | null;
  readonly worldRect: (element: Element) => Rect;
  readonly layoutBox: (
    element: Element,
    frameId: DesignFrameId,
    nodeId: string,
  ) => LayoutBox | null;
  readonly editContext: (frameId: DesignFrameId) => {
    readonly target: DesignStyleTarget;
    readonly view: StyleView;
  };
  readonly getSelection: () => ReadonlyArray<CanvasSelection>;
  readonly setSelection: (selection: ReadonlyArray<CanvasSelection>) => void;
  /** Draws the selection box where the gesture has it, with its size badge; null hands it back. */
  readonly showBox: (rect: Rect | null) => void;
  readonly showIndicator: (indicator: DropIndicator | null) => void;
  readonly showMarquee: (rect: Rect | null) => void;
  readonly preview: (frameId: DesignFrameId, doc: FrameDoc | null) => void;
  readonly edit: (frameId: DesignFrameId, ops: ReadonlyArray<FrameOp>, groupId: string) => void;
  readonly frameEdit: (edit: DesignFrameEdit) => void;
  /**
   * Keeps a frame's preview until page.json catches up (then `settle` drops what React doesn't
   * redraw), or undoes it with `restore` if the page never changes.
   */
  readonly holdFramePreview: (
    frameId: DesignFrameId,
    settle: () => void,
    restore: () => void,
  ) => void;
}

export const newSessionId = () => randomUUID().slice(0, 8);

// Inline overrides the gesture puts on live elements, with what was there before.
const saved = new WeakMap<HTMLElement | SVGElement, Map<string, [string, string]>>();

type StyledElement = HTMLElement | SVGElement;

function setInline(element: StyledElement, property: string, value: string) {
  let entries = saved.get(element);
  if (!entries) {
    entries = new Map();
    saved.set(element, entries);
  }
  if (!entries.has(property)) {
    entries.set(property, [
      element.style.getPropertyValue(property),
      element.style.getPropertyPriority(property),
    ]);
  }
  element.style.setProperty(property, value, "important");
}

/** Puts back what was there before the gesture: every property, or only the ones named. */
function restoreInline(element: StyledElement, only?: ReadonlyArray<string>) {
  const entries = saved.get(element);
  if (!entries) return;
  for (const [property, [value, priority]] of entries) {
    if (only && !only.includes(property)) continue;
    element.style.removeProperty(property);
    if (value !== "") element.style.setProperty(property, value, priority);
  }
  saved.delete(element);
}

const asStyled = (element: Element | null): StyledElement | null =>
  element instanceof HTMLElement || element instanceof SVGElement ? element : null;

const translate = (element: StyledElement, dx: number, dy: number) =>
  setInline(element, "translate", `${dx}px ${dy}px`);

const offset = (rect: Rect, dx: number, dy: number): Rect => ({
  ...rect,
  x: rect.x + dx,
  y: rect.y + dy,
});

const union = (rects: ReadonlyArray<Rect>): Rect => {
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
};

const previewDoc = (doc: FrameDoc, ops: ReadonlyArray<FrameOp>) => {
  const applied = applyFrameOps(doc, ops);
  return Result.isSuccess(applied) ? applied.success.doc : null;
};

const opsOf = (result: Result.Result<ReadonlyArray<FrameOp>, unknown>) =>
  Result.isSuccess(result) ? result.success : [];

/** ⇧ while moving keeps to the axis moved along most. */
const constrain = (delta: Point, shift: boolean): Point =>
  !shift
    ? delta
    : Math.abs(delta.x) >= Math.abs(delta.y)
      ? { x: delta.x, y: 0 }
      : { x: 0, y: delta.y };

/**
 * Ends a node gesture: drops the preview, commits the ops if there are any, and takes the
 * gesture's inline styles off. After a commit that waits a frame, by when the committed frame
 * has redrawn, so the nodes don't flash back to where they started.
 */
function settle(
  host: GestureHost,
  frameId: DesignFrameId,
  ops: ReadonlyArray<FrameOp>,
  groupId: string,
  restore: () => void,
) {
  host.preview(frameId, null);
  const done = () => {
    restore();
    host.showBox(null);
  };
  if (ops.length === 0) return done();
  host.edit(frameId, ops, groupId);
  requestAnimationFrame(done);
}

/** Distance from a container's edge, in screen px, where a drop goes beside it rather than in. */
const DROP_EDGE_PX = 12;

/**
 * Dragging the selected nodes of one frame. Absolute nodes move by `left`/`top`; nodes in a
 * layout follow the pointer while a blue line shows where they'll land, and drop with
 * `moveEdit` (reorder, or into another container in the same frame).
 */
export function startMove(
  host: GestureHost,
  frameId: DesignFrameId,
  startWorld: Point,
): Gesture | null {
  const doc = host.frameDoc(frameId);
  const root = host.viewRoot(frameId);
  if (!doc || !root) return null;
  const selected = host
    .getSelection()
    .filter((entry) => entry.frameId === frameId && entry.nodeId !== null)
    .map((entry) => entry.nodeId!);
  const nodeIds = topLevelNodes(doc, selected);
  const elements = nodeIds.map((id) => asStyled(findNodeElement(root, id)));
  if (nodeIds.length === 0 || elements.some((element) => element === null)) return null;
  const live = elements as StyledElement[];
  const { target, view } = host.editContext(frameId);
  const box = union(live.map((element) => host.worldRect(element)));
  const groupId = gestureGroupId("drag", newSessionId());
  const absolute = nodeIds.every((id) => isAbsolute(findElement(doc.root, id)!, view));
  const starts = absolute
    ? nodeIds.map((nodeId, index) => ({ nodeId, box: measuredBox(live[index]!, host.zoom()) }))
    : [];
  const dragged = new Set(nodeIds);
  const boxes = new Map<string, LayoutBox | null>();
  const source = {
    box: (nodeId: string) => {
      if (!boxes.has(nodeId)) {
        const element = findNodeElement(root, nodeId);
        boxes.set(nodeId, element ? host.layoutBox(element, frameId, nodeId) : null);
      }
      return boxes.get(nodeId)!;
    },
    children: (nodeId: string) =>
      (findElement(doc.root, nodeId)?.children ?? []).flatMap((child) =>
        child.kind === "element" && !dragged.has(child.id) ? [child.id] : [],
      ),
  };
  let ops: ReadonlyArray<FrameOp> = [];
  let drop: DropTarget | null = null;
  let lastDelta: Point = { x: 0, y: 0 };

  const setOps = (next: ReadonlyArray<FrameOp>) => {
    if (JSON.stringify(next) === JSON.stringify(ops)) return;
    ops = next;
    host.preview(frameId, ops.length === 0 ? null : previewDoc(doc, ops));
  };

  return {
    move: (world, modifiers) => {
      const raw = constrain(
        { x: world.x - startWorld.x, y: world.y - startWorld.y },
        modifiers.shift,
      );
      if (absolute) {
        const delta = { x: Math.round(raw.x), y: Math.round(raw.y) };
        if (delta.x === lastDelta.x && delta.y === lastDelta.y) return;
        lastDelta = delta;
        for (const element of live) translate(element, delta.x, delta.y);
        host.showBox(offset(box, delta.x, delta.y));
        setOps(
          delta.x === 0 && delta.y === 0
            ? []
            : opsOf(moveAbsoluteEdit(doc, starts, delta, target, view)),
        );
        return;
      }
      for (const element of live) translate(element, raw.x, raw.y);
      host.showBox(offset(box, raw.x, raw.y));
      const next = dropTargetAt(source, doc.root.id, world, DROP_EDGE_PX / host.zoom());
      if (next?.parentId === drop?.parentId && next?.beforeId === drop?.beforeId) return;
      drop = next;
      const moved = drop
        ? opsOf(moveEdit(doc, nodeIds, { parentId: drop.parentId, beforeId: drop.beforeId }))
        : [];
      host.showIndicator(moved.length > 0 && drop ? drop.indicator : null);
      setOps(moved);
    },
    end: () => {
      host.showIndicator(null);
      settle(host, frameId, ops, groupId, () => live.forEach((element) => restoreInline(element)));
    },
    cancel: () => {
      host.showIndicator(null);
      settle(host, frameId, [], groupId, () => live.forEach((element) => restoreInline(element)));
    },
  };
}

/**
 * A resize handle on one selected node: the changed axes become Fixed in whole px (resizeEdit),
 * and an absolute node dragged by its left or top edge also moves (moveAbsoluteEdit).
 */
export function startNodeResize(
  host: GestureHost,
  selection: CanvasSelection & { readonly nodeId: string },
  handle: ResizeHandle,
  startWorld: Point,
): Gesture | null {
  const { frameId, nodeId } = selection;
  const doc = host.frameDoc(frameId);
  const node = doc ? findElement(doc.root, nodeId) : undefined;
  const element = asStyled(
    host.viewRoot(frameId) ? findNodeElement(host.viewRoot(frameId)!, nodeId) : null,
  );
  if (!doc || !node || !element) return null;
  const { target, view } = host.editContext(frameId);
  const start = cssSize(element);
  const rect = host.worldRect(element);
  const absolute = isAbsolute(node, view);
  const startBox: MeasuredBox | null = absolute ? measuredBox(element, host.zoom()) : null;
  const groupId = gestureGroupId("resize", newSessionId());
  let ops: ReadonlyArray<FrameOp> = [];

  return {
    move: (world, modifiers) => {
      const result = resizeBox(
        start,
        handle,
        { x: world.x - startWorld.x, y: world.y - startWorld.y },
        { keepRatio: modifiers.shift, fromCentre: modifiers.alt },
      );
      if (result.axes.width) setInline(element, "width", `${result.width}px`);
      if (result.axes.height) setInline(element, "height", `${result.height}px`);
      const moves = absolute && (result.dx !== 0 || result.dy !== 0);
      if (moves) translate(element, result.dx, result.dy);
      host.showBox({
        x: rect.x + (absolute ? result.dx : 0),
        y: rect.y + (absolute ? result.dy : 0),
        width: rect.width + (result.axes.width ? result.width - start.width : 0),
        height: rect.height + (result.axes.height ? result.height - start.height : 0),
      });
      const size = {
        nodeId,
        ...(result.axes.width ? { width: result.width } : {}),
        ...(result.axes.height ? { height: result.height } : {}),
      };
      const next = [
        ...opsOf(resizeEdit(doc, [size], target, view)),
        ...(moves && startBox
          ? opsOf(
              moveAbsoluteEdit(
                doc,
                [{ nodeId, box: startBox }],
                { x: result.dx, y: result.dy },
                target,
                view,
              ),
            )
          : []),
      ];
      if (JSON.stringify(next) === JSON.stringify(ops)) return;
      ops = next;
      host.preview(frameId, ops.length === 0 ? null : previewDoc(doc, ops));
    },
    end: () => settle(host, frameId, ops, groupId, () => restoreInline(element)),
    cancel: () => settle(host, frameId, [], groupId, () => restoreInline(element)),
  };
}

const MAX_FRAME_WIDTH = 8192;
const MAX_FRAME_HEIGHT = 32768;
const clamp = (value: number, max: number) => Math.min(max, Math.max(1, value));

/** Dragging a frame by its label: it and its live widths move together (page.json x/y). */
export function startFrameMove(
  host: GestureHost,
  frameId: DesignFrameId,
  startWorld: Point,
): Gesture | null {
  const frame = host.pageFrame(frameId);
  if (!frame) return null;
  const chrome = host.frameChrome(frameId);
  const primary = host.primaryHost(frameId);
  const box = primary ? host.worldRect(primary) : null;
  let delta: Point = { x: 0, y: 0 };
  const restore = () => chrome.forEach((element) => restoreInline(element));
  return {
    move: (world, modifiers) => {
      const raw = constrain(
        { x: world.x - startWorld.x, y: world.y - startWorld.y },
        modifiers.shift,
      );
      delta = { x: Math.round(raw.x), y: Math.round(raw.y) };
      for (const element of chrome) translate(element, delta.x, delta.y);
      if (box) host.showBox(offset(box, delta.x, delta.y));
    },
    end: () => {
      host.showBox(null);
      if (delta.x === 0 && delta.y === 0) return restore();
      host.holdFramePreview(frameId, restore, restore);
      host.frameEdit({ frameId, x: frame.x + delta.x, y: frame.y + delta.y });
    },
    cancel: () => {
      restore();
      host.showBox(null);
    },
  };
}

/** A handle or edge of a selected frame: its page.json size, and place for the left and top edges. */
export function startFrameResize(
  host: GestureHost,
  frameId: DesignFrameId,
  handle: ResizeHandle,
  startWorld: Point,
): Gesture | null {
  const frame = host.pageFrame(frameId);
  const primary = host.primaryHost(frameId);
  if (!frame || !primary) return null;
  const rect = host.worldRect(primary);
  const start = {
    width: frame.width,
    height: frame.height === "auto" ? Math.round(rect.height) : frame.height,
  };
  const chrome = host.frameChrome(frameId);
  const right = host.viewsRightOf(frameId);
  let result: ReturnType<typeof resizeBox> | null = null;
  const restore = () => {
    chrome.forEach((element) => restoreInline(element));
    right.forEach((element) => restoreInline(element));
  };
  return {
    move: (world, modifiers) => {
      const next = resizeBox(
        start,
        handle,
        { x: world.x - startWorld.x, y: world.y - startWorld.y },
        { keepRatio: modifiers.shift, fromCentre: modifiers.alt },
      );
      result = {
        ...next,
        width: clamp(next.width, MAX_FRAME_WIDTH),
        height: clamp(next.height, MAX_FRAME_HEIGHT),
      };
      if (result.axes.width) setInline(primary, "width", `${result.width}px`);
      if (result.axes.height) setInline(primary, "height", `${result.height}px`);
      for (const element of chrome) translate(element, result.dx, result.dy);
      const grown = result.axes.width ? result.width - start.width : 0;
      for (const element of right) translate(element, result.dx + grown, result.dy);
      host.showBox({
        x: rect.x + result.dx,
        y: rect.y + result.dy,
        width: result.axes.width ? result.width : rect.width,
        height: result.axes.height ? result.height : rect.height,
      });
    },
    end: () => {
      host.showBox(null);
      const changed = result;
      if (!changed) return restore();
      const edit: DesignFrameEdit = {
        frameId,
        ...(changed.axes.width && changed.width !== frame.width ? { width: changed.width } : {}),
        ...(changed.axes.height && changed.height !== frame.height
          ? { height: changed.height }
          : {}),
        ...(changed.dx !== 0 ? { x: frame.x + changed.dx } : {}),
        ...(changed.dy !== 0 ? { y: frame.y + changed.dy } : {}),
      };
      if (Object.keys(edit).length === 1) return restore();
      // React has written the new size by then; only the translate is the canvas's own.
      const settle = () => {
        chrome.forEach((element) => restoreInline(element, ["translate"]));
        right.forEach((element) => restoreInline(element, ["translate"]));
      };
      host.holdFramePreview(frameId, settle, restore);
      host.frameEdit(edit);
    },
    cancel: () => {
      restore();
      host.showBox(null);
    },
  };
}

const intersects = (a: Rect, b: Rect) =>
  a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

/**
 * Drag-selecting from a frame's background (its top-level children) or from the empty canvas
 * (frames). ⇧ adds to what was selected.
 */
export function startMarquee(
  host: GestureHost,
  candidates: ReadonlyArray<{ readonly selection: CanvasSelection; readonly rect: Rect }>,
  startWorld: Point,
  additive: boolean,
): Gesture {
  const base = additive ? host.getSelection() : [];
  let hits = "";
  return {
    move: (world) => {
      const rect = {
        x: Math.min(world.x, startWorld.x),
        y: Math.min(world.y, startWorld.y),
        width: Math.abs(world.x - startWorld.x),
        height: Math.abs(world.y - startWorld.y),
      };
      host.showMarquee(rect);
      const inside = candidates.filter((candidate) => intersects(candidate.rect, rect));
      const key = inside
        .map((candidate) => `${candidate.selection.frameId}/${candidate.selection.nodeId}`)
        .join(" ");
      if (key === hits) return;
      hits = key;
      const fresh = inside
        .map((candidate) => candidate.selection)
        .filter(
          (entry) =>
            !base.some((kept) => kept.frameId === entry.frameId && kept.nodeId === entry.nodeId),
        );
      host.setSelection([...base, ...fresh]);
    },
    end: () => host.showMarquee(null),
    cancel: () => {
      host.showMarquee(null);
      host.setSelection(base);
    },
  };
}
