// Arrow keys on the selection: absolute nodes move 1px (⇧ 10px); nodes in a layout swap places
// with their neighbour along the parent's axis. Each press is its own undo step (ADR 0036).
import { resolveProperty, type StyleView } from "@t3tools/design-core/cascade";
import {
  findElement,
  findParent,
  type ElementNode,
  type FrameDoc,
} from "@t3tools/design-core/model";

import type { Point } from "./camera";
import type { Flow } from "./dropTarget";

export type ArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

export const isArrowKey = (key: string): key is ArrowKey =>
  key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight";

export type NudgePlan =
  | { readonly kind: "absolute"; readonly delta: Point }
  | { readonly kind: "reorder"; readonly parentId: string; readonly beforeId: string | null };

const keyword = (element: ElementNode, property: string, view: StyleView) =>
  resolveProperty(element.style, property, view)?.value?.trim().toLowerCase() ?? null;

export const isAbsolute = (element: ElementNode, view: StyleView) => {
  const position = keyword(element, "position", view);
  return position === "absolute" || position === "fixed";
};

/** How a parent lays its children out at a view, from the model (block flow reads as a column). */
export function flowOf(element: ElementNode, view: StyleView): Flow & { readonly grid: boolean } {
  const display = keyword(element, "display", view);
  if (display === "grid" || display === "inline-grid") {
    return { axis: "row", wrap: true, reverse: false, grid: true };
  }
  if (display === "flex" || display === "inline-flex") {
    const direction = keyword(element, "flex-direction", view) ?? "row";
    const wrap = keyword(element, "flex-wrap", view);
    return {
      axis: direction.startsWith("column") ? "column" : "row",
      wrap: wrap !== null && wrap !== "nowrap",
      reverse: direction.endsWith("-reverse"),
      grid: false,
    };
  }
  return { axis: "column", wrap: false, reverse: false, grid: false };
}

/** -1 for earlier in the file, +1 for later, null for a key across the parent's axis. */
function stepFor(key: ArrowKey, flow: Flow & { readonly grid: boolean }): -1 | 1 | null {
  const vertical = key === "ArrowUp" || key === "ArrowDown";
  const both = flow.grid || flow.wrap;
  if (!both && vertical !== (flow.axis === "column")) return null;
  const forward = key === "ArrowDown" || key === "ArrowRight";
  return (forward !== flow.reverse ? 1 : -1) as -1 | 1;
}

/**
 * What one arrow press does to the selected nodes of a frame (top-level, not the root). Null
 * when it does nothing: mixed absolute and flow nodes, different parents, a key across the
 * parent's axis, or already at the end.
 */
export function nudgePlan(
  doc: FrameDoc,
  nodeIds: ReadonlyArray<string>,
  key: ArrowKey,
  large: boolean,
  view: StyleView,
): NudgePlan | null {
  const elements = nodeIds.flatMap((id) => {
    const element = findElement(doc.root, id);
    return element && element.id !== doc.root.id ? [element] : [];
  });
  if (elements.length === 0) return null;
  const absolute = elements.filter((element) => isAbsolute(element, view));
  if (absolute.length === elements.length) {
    const step = large ? 10 : 1;
    const x = key === "ArrowLeft" ? -step : key === "ArrowRight" ? step : 0;
    const y = key === "ArrowUp" ? -step : key === "ArrowDown" ? step : 0;
    return { kind: "absolute", delta: { x, y } };
  }
  if (absolute.length > 0) return null;
  const parent = findParent(doc.root, elements[0]!.id)!;
  if (elements.some((element) => findParent(doc.root, element.id)?.id !== parent.id)) return null;
  const step = stepFor(key, flowOf(parent, view));
  if (step === null) return null;
  const siblings = parent.children.flatMap((child) =>
    child.kind === "element" && !isAbsolute(child, view) ? [child.id] : [],
  );
  const selected = new Set(nodeIds);
  const indices = siblings.flatMap((id, index) => (selected.has(id) ? [index] : []));
  if (step === -1) {
    const previous = siblings.slice(0, indices[0]).findLast((id) => !selected.has(id));
    return previous === undefined
      ? null
      : { kind: "reorder", parentId: parent.id, beforeId: previous };
  }
  const nextIndex = siblings.findIndex((id, index) => index > indices.at(-1)! && !selected.has(id));
  if (nextIndex === -1) return null;
  return { kind: "reorder", parentId: parent.id, beforeId: siblings[nextIndex + 1] ?? null };
}
