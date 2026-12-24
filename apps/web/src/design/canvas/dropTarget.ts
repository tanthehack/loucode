// Where a dragged node lands: the container under the pointer and the sibling it goes before,
// from boxes measured once when the drag starts. Pure, in world units.
import type { Point, Rect } from "./camera";

/** How a container lays out its children: the main axis, and whether lines wrap (grid does). */
export interface Flow {
  readonly axis: "row" | "column";
  readonly wrap: boolean;
  /** `row-reverse` / `column-reverse`: later children come first along the axis. */
  readonly reverse: boolean;
}

export interface LayoutBox {
  readonly rect: Rect;
  /** Null when dropped nodes can't go inside it (text, inline, a void or opaque element). */
  readonly flow: Flow | null;
  /** False for an absolutely positioned child, which takes no place among its siblings. */
  readonly inFlow: boolean;
}

/** The frame's boxes, measured on demand. `children` leaves out the nodes being dragged. */
export interface LayoutSource {
  readonly box: (nodeId: string) => LayoutBox | null;
  readonly children: (nodeId: string) => ReadonlyArray<string>;
}

export type DropIndicator =
  | { readonly kind: "line"; readonly from: Point; readonly to: Point }
  | { readonly kind: "box"; readonly rect: Rect };

export interface DropTarget {
  readonly parentId: string;
  /** The sibling the nodes go before; null for the end. */
  readonly beforeId: string | null;
  readonly indicator: DropIndicator;
}

const contains = (rect: Rect, point: Point) =>
  point.x >= rect.x &&
  point.x <= rect.x + rect.width &&
  point.y >= rect.y &&
  point.y <= rect.y + rect.height;

const inset = (rect: Rect, amount: number): Rect => ({
  x: rect.x + amount,
  y: rect.y + amount,
  width: rect.width - amount * 2,
  height: rect.height - amount * 2,
});

interface Child {
  readonly id: string;
  readonly rect: Rect;
}

const start = (rect: Rect, axis: Flow["axis"]) => (axis === "row" ? rect.x : rect.y);
const end = (rect: Rect, axis: Flow["axis"]) =>
  axis === "row" ? rect.x + rect.width : rect.y + rect.height;
const centre = (rect: Rect, axis: Flow["axis"]) => (start(rect, axis) + end(rect, axis)) / 2;
const cross = (axis: Flow["axis"]): Flow["axis"] => (axis === "row" ? "column" : "row");

/** Children split into lines: a wrapped line starts back before the previous child. */
function linesOf(children: ReadonlyArray<Child>, flow: Flow): ReadonlyArray<ReadonlyArray<Child>> {
  if (!flow.wrap) return children.length === 0 ? [] : [children];
  const lines: Child[][] = [];
  let previous: Child | null = null;
  for (const child of children) {
    const wrapped =
      previous !== null &&
      (flow.reverse
        ? start(child.rect, flow.axis) > start(previous.rect, flow.axis)
        : start(child.rect, flow.axis) < start(previous.rect, flow.axis));
    if (previous === null || wrapped) lines.push([]);
    lines.at(-1)!.push(child);
    previous = child;
  }
  return lines;
}

/** The point between two neighbours along the axis, or the outer edge at either end. */
function boundary(before: Child | undefined, after: Child | undefined, flow: Flow): number {
  const { axis, reverse } = flow;
  const leading = (child: Child) => (reverse ? end(child.rect, axis) : start(child.rect, axis));
  const trailing = (child: Child) => (reverse ? start(child.rect, axis) : end(child.rect, axis));
  if (before && after) return (trailing(before) + leading(after)) / 2;
  return before ? trailing(before) : leading(after!);
}

function lineIndicator(line: ReadonlyArray<Child>, at: number, axis: Flow["axis"]): DropIndicator {
  const across = cross(axis);
  const from = Math.min(...line.map((child) => start(child.rect, across)));
  const to = Math.max(...line.map((child) => end(child.rect, across)));
  return axis === "row"
    ? { kind: "line", from: { x: at, y: from }, to: { x: at, y: to } }
    : { kind: "line", from: { x: from, y: at }, to: { x: to, y: at } };
}

/**
 * Where among a container's in-flow children a point inserts: before the first child of the
 * nearest line whose middle is past the point, else at the end of that line.
 */
export function insertionPoint(
  children: ReadonlyArray<Child>,
  flow: Flow,
  container: Rect,
  point: Point,
): Pick<DropTarget, "beforeId" | "indicator"> {
  const lines = linesOf(children, flow);
  if (lines.length === 0) return { beforeId: null, indicator: { kind: "box", rect: container } };
  const across = cross(flow.axis);
  const along = flow.axis === "row" ? point.x : point.y;
  const offAxis = flow.axis === "row" ? point.y : point.x;
  const distance = (line: ReadonlyArray<Child>) => {
    const top = Math.min(...line.map((child) => start(child.rect, across)));
    const bottom = Math.max(...line.map((child) => end(child.rect, across)));
    return offAxis < top ? top - offAxis : offAxis > bottom ? offAxis - bottom : 0;
  };
  let lineIndex = 0;
  for (let index = 1; index < lines.length; index += 1) {
    if (distance(lines[index]!) < distance(lines[lineIndex]!)) lineIndex = index;
  }
  const line = lines[lineIndex]!;
  const past = (child: Child) =>
    flow.reverse ? centre(child.rect, flow.axis) < along : centre(child.rect, flow.axis) > along;
  const position = line.findIndex(past);
  if (position !== -1) {
    return {
      beforeId: line[position]!.id,
      indicator: lineIndicator(line, boundary(line[position - 1], line[position], flow), flow.axis),
    };
  }
  return {
    beforeId: lines[lineIndex + 1]?.[0]?.id ?? null,
    indicator: lineIndicator(line, boundary(line.at(-1), undefined, flow), flow.axis),
  };
}

/**
 * The container a drop at `point` goes into: from the root down, into a child container when the
 * point is inside it past an edge band (`edge` world units, at most a quarter of its size), so
 * near a child's edge the drop goes beside it instead. Null outside the root.
 */
export function dropTargetAt(
  source: LayoutSource,
  rootId: string,
  point: Point,
  edge: number,
): DropTarget | null {
  const root = source.box(rootId);
  if (!root || !root.flow || !contains(root.rect, point)) return null;
  let parentId = rootId;
  let parent = root;
  for (;;) {
    const into = source.children(parentId).find((id) => {
      const box = source.box(id);
      if (!box?.flow) return false;
      const band = Math.min(edge, box.rect.width / 4, box.rect.height / 4);
      return contains(inset(box.rect, band), point);
    });
    if (into === undefined) break;
    parentId = into;
    parent = source.box(into)!;
  }
  const children = source.children(parentId).flatMap((id) => {
    const box = source.box(id);
    return box?.inFlow ? [{ id, rect: box.rect }] : [];
  });
  return { parentId, ...insertionPoint(children, parent.flow!, parent.rect, point) };
}
