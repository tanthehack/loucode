// Reading boxes off the live frame DOM for a gesture. Everything here forces layout, so a
// gesture calls it once when it starts (or lazily, once per element), never per pointermove.
import type { MeasuredBox } from "@t3tools/design-core/edits";
import { holdsNodes, type ElementNode } from "@t3tools/design-core/model";

import type { Camera, Rect } from "./camera";
import type { Flow, LayoutBox } from "./dropTarget";

/** An element's border box in world units (CSS px of the frame), whatever the zoom. */
export function worldRect(element: Element, viewport: Element, camera: Camera): Rect {
  const box = element.getBoundingClientRect();
  const origin = viewport.getBoundingClientRect();
  return {
    x: (box.left - origin.left - camera.x) / camera.zoom,
    y: (box.top - origin.top - camera.y) / camera.zoom,
    width: box.width / camera.zoom,
    height: box.height / camera.zoom,
  };
}

const px = (value: string) => {
  const number = Number.parseFloat(value);
  return Number.isFinite(number) ? number : 0;
};

/** The size `width` and `height` would have to be to keep the node as it is (box-sizing aware). */
export function cssSize(element: Element): { readonly width: number; readonly height: number } {
  const style = getComputedStyle(element);
  return { width: px(style.width), height: px(style.height) };
}

/**
 * Where a node sits in its containing block, as `left`/`top`/`right`/`bottom` would place it.
 * A positioned node reads its used insets; a node in flow is measured against its parent's
 * padding box, which is where ⌥P makes it the containing block.
 */
export function measuredBox(element: Element, zoom: number): MeasuredBox {
  const style = getComputedStyle(element);
  const { width, height } = { width: px(style.width), height: px(style.height) };
  if (style.position === "absolute" || style.position === "fixed") {
    return {
      left: px(style.left),
      top: px(style.top),
      right: px(style.right),
      bottom: px(style.bottom),
      width,
      height,
    };
  }
  const parent = element.parentElement;
  const box = element.getBoundingClientRect();
  const parentBox = parent?.getBoundingClientRect() ?? box;
  const left =
    (box.left - parentBox.left) / zoom - (parent?.clientLeft ?? 0) - px(style.marginLeft);
  const top = (box.top - parentBox.top) / zoom - (parent?.clientTop ?? 0) - px(style.marginTop);
  const outerWidth = box.width / zoom + px(style.marginLeft) + px(style.marginRight);
  const outerHeight = box.height / zoom + px(style.marginTop) + px(style.marginBottom);
  return {
    left,
    top,
    right: (parent?.clientWidth ?? 0) - left - outerWidth,
    bottom: (parent?.clientHeight ?? 0) - top - outerHeight,
    width,
    height,
  };
}

/** Elements a drop never goes inside, even when they could hold other elements. */
const LEAF_TAGS = new Set([
  "a",
  "button",
  "label",
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "textarea",
  "select",
  "option",
  "template",
]);

const holdsText = (element: ElementNode) =>
  element.children.some((child) => child.kind === "text" && child.value.trim() !== "");

function flowFromStyle(style: CSSStyleDeclaration): Flow | null {
  const display = style.display;
  if (display === "flex" || display === "inline-flex") {
    return {
      axis: style.flexDirection.startsWith("column") ? "column" : "row",
      wrap: style.flexWrap !== "nowrap",
      reverse: style.flexDirection.endsWith("-reverse"),
    };
  }
  if (display === "grid" || display === "inline-grid") {
    return { axis: "row", wrap: true, reverse: false };
  }
  if (display === "block" || display === "flow-root" || display === "list-item") {
    return { axis: "column", wrap: false, reverse: false };
  }
  return null;
}

/** A node's box for drop targeting: its rect, how it lays out children, and whether it's in flow. */
export function layoutBoxOf(
  element: Element,
  node: ElementNode,
  viewport: Element,
  camera: Camera,
): LayoutBox {
  const style = getComputedStyle(element);
  const canHold = holdsNodes(node) && !holdsText(node) && !LEAF_TAGS.has(node.tag);
  return {
    rect: worldRect(element, viewport, camera),
    flow: canHold ? flowFromStyle(style) : null,
    inFlow: style.position !== "absolute" && style.position !== "fixed",
  };
}
