// Which node a click, a double-click or a key selects (step 1), after Figma: a plain click works
// at the level Lou is at, ⌘-click goes straight to the deepest node, double-click and Enter step
// in, Escape steps out.
import {
  findElement,
  findParent,
  type ElementNode,
  type FrameDoc,
} from "@t3tools/design-core/model";

/** Ids from the root down to `nodeId`; empty when the node isn't in the tree. */
function pathTo(root: ElementNode, nodeId: string): ReadonlyArray<string> {
  const path: string[] = [];
  const visit = (element: ElementNode): boolean => {
    path.push(element.id);
    if (element.id === nodeId) return true;
    for (const child of element.children) {
      if (child.kind === "element" && visit(child)) return true;
    }
    path.pop();
    return false;
  };
  return visit(root) ? path : [];
}

/**
 * What a click on `hitId` selects. A plain click picks among the children of the focused node's
 * ancestors (its siblings, its parent's siblings…), or a top-level child of the frame when
 * nothing in the frame is focused, so a click inside the focused node keeps it. A deep click
 * picks the node under the pointer. The root, for a click on the frame's background, is the frame.
 */
export function pickNode(
  doc: FrameDoc,
  hitId: string,
  focusId: string | null,
  deep: boolean,
): string | null {
  const path = pathTo(doc.root, hitId);
  if (path.length === 0) return null;
  if (deep) return hitId;
  const context = focusId === null ? [] : pathTo(doc.root, focusId).slice(0, -1);
  const level = path.findLastIndex((id) => context.includes(id));
  const at = Math.max(0, level);
  return path[at + 1] ?? path[at]!;
}

/** Double-click: the focused node's child on the way to `hitId`, or null when there's none. */
export function stepInto(doc: FrameDoc, focusId: string, hitId: string): string | null {
  const path = pathTo(doc.root, hitId);
  const index = path.indexOf(focusId);
  return index === -1 ? null : (path[index + 1] ?? null);
}

const elementChildren = (element: ElementNode | undefined) =>
  element?.children.flatMap((child) => (child.kind === "element" ? [child.id] : [])) ?? [];

/** Enter: every selected node's children, or null when none has any. */
export function childrenOfSelection(
  doc: FrameDoc,
  nodeIds: ReadonlyArray<string>,
): ReadonlyArray<string> | null {
  const children = nodeIds.flatMap((id) => elementChildren(findElement(doc.root, id)));
  return children.length === 0 ? null : [...new Set(children)];
}

/** Escape: the selected nodes' parents, once each. The root steps out to nothing. */
export function parentsOfSelection(
  doc: FrameDoc,
  nodeIds: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const parents = nodeIds.flatMap((id) => {
    const parent = findParent(doc.root, id);
    return parent ? [parent.id] : [];
  });
  return [...new Set(parents)];
}

/** The selection without the root and without nodes inside another selected node, in file order. */
export function topLevelNodes(
  doc: FrameDoc,
  nodeIds: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const selected = new Set(nodeIds);
  const result: string[] = [];
  const visit = (element: ElementNode) => {
    if (selected.has(element.id) && element.id !== doc.root.id) {
      result.push(element.id);
      return;
    }
    for (const child of element.children) if (child.kind === "element") visit(child);
  };
  visit(doc.root);
  return result;
}

/** The selection with `item` added, or taken out when it's already in (shift-click). */
export function toggleIn<T>(
  list: ReadonlyArray<T>,
  item: T,
  same: (a: T, b: T) => boolean,
): ReadonlyArray<T> {
  return list.some((entry) => same(entry, item))
    ? list.filter((entry) => !same(entry, item))
    : [...list, item];
}
