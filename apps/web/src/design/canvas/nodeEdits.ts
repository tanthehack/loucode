// Delete, duplicate, paste and wrap as step 0 ops (no new op types, ADR 0036). Each returns
// the ops for one frame mutation, the frame they produce (the preview) and what to select after.
import { moveEdit } from "@t3tools/design-core/edits";
import {
  collectIds,
  findElement,
  findParent,
  holdsNodes,
  isFlexOrGrid,
  makeIdGenerator,
  type DesignNode,
  type ElementNode,
  type FrameDoc,
} from "@t3tools/design-core/model";
import { applyFrameOps, cloneWithFreshIds, type FrameOp } from "@t3tools/design-core/ops";
import * as Result from "effect/Result";

import { topLevelNodes } from "./selectionRules";

export interface StructureEdit {
  readonly ops: ReadonlyArray<FrameOp>;
  readonly doc: FrameDoc;
  readonly select: ReadonlyArray<string>;
}

const isBlank = (node: DesignNode | undefined): node is DesignNode & { kind: "text" } =>
  node?.kind === "text" && node.value.trim() === "";

const indexIn = (parent: ElementNode, nodeId: string) =>
  parent.children.findIndex((child) => child.kind === "element" && child.id === nodeId);

/** Applies ops one at a time, so each is built against the frame as the previous one left it. */
class Steps {
  readonly ops: FrameOp[] = [];
  constructor(public doc: FrameDoc) {}
  apply(op: FrameOp): boolean {
    const applied = applyFrameOps(this.doc, [op]);
    if (Result.isFailure(applied) || !applied.success.doc) return false;
    this.doc = applied.success.doc;
    this.ops.push(op);
    return true;
  }
  result(select: ReadonlyArray<string>): StructureEdit | null {
    return this.ops.length === 0 ? null : { ops: this.ops, doc: this.doc, select };
  }
}

/**
 * Delete: removes the nodes and the line break before each, where it can't matter: in flex or
 * grid parents, or with whitespace after it too, which collapses with it anyway.
 */
export function deleteEdit(doc: FrameDoc, nodeIds: ReadonlyArray<string>): StructureEdit | null {
  const steps = new Steps(doc);
  for (const nodeId of topLevelNodes(doc, nodeIds)) {
    const parent = findParent(steps.doc.root, nodeId)!;
    const index = indexIn(parent, nodeId);
    const tidy =
      isBlank(parent.children[index - 1]) &&
      (isFlexOrGrid(parent.style) || isBlank(parent.children[index + 1]));
    steps.apply({
      type: "removeNodes",
      parentId: parent.id,
      index: tidy ? index - 1 : index,
      count: tidy ? 2 : 1,
    });
  }
  return steps.result([]);
}

/** The line break to put before a node inserted at `index` of a flex or grid parent. */
function lineBreakAt(parent: ElementNode, index: number): DesignNode | null {
  if (!isFlexOrGrid(parent.style)) return null;
  const before = parent.children.slice(0, index).findLast((child) => child.kind === "element");
  const at = before ? parent.children.indexOf(before) : -1;
  const blank = parent.children[at - 1] ?? parent.children[at + 1];
  return isBlank(blank) ? blank : null;
}

/** Copies of `nodes` with ids no other node in the frame (or in the batch) has. */
function freshCopies(doc: FrameDoc, nodes: ReadonlyArray<ElementNode>) {
  const taken = collectIds(doc.root);
  return nodes.map((node) => {
    const { node: copy } = cloneWithFreshIds(node, taken);
    collectIds(copy, taken);
    return copy;
  });
}

function insertWithBreak(steps: Steps, parentId: string, index: number, node: ElementNode) {
  const parent = findElement(steps.doc.root, parentId)!;
  const lineBreak = lineBreakAt(parent, index);
  return steps.apply({
    type: "insertNodes",
    parentId,
    index,
    nodes: lineBreak ? [lineBreak, node] : [node],
  });
}

/** ⌘D: a copy of each node right after it, with fresh ids and the same styles. */
export function duplicateEdit(doc: FrameDoc, nodeIds: ReadonlyArray<string>): StructureEdit | null {
  const ids = topLevelNodes(doc, nodeIds);
  const copies = freshCopies(
    doc,
    ids.map((id) => findElement(doc.root, id)!),
  );
  const steps = new Steps(doc);
  ids.forEach((nodeId, index) => {
    const parent = findParent(steps.doc.root, nodeId)!;
    insertWithBreak(steps, parent.id, indexIn(parent, nodeId) + 1, copies[index]!);
  });
  return steps.result(copies.map((copy) => copy.id));
}

const holdsText = (element: ElementNode) =>
  element.children.some((child) => child.kind === "text" && child.value.trim() !== "");

/**
 * Where ⌘V puts nodes: inside a selected container (one that holds other elements and no
 * text), at its end; else after the last selected node; with nothing selected, at the end of
 * the frame.
 */
export function pasteDestination(
  doc: FrameDoc,
  nodeIds: ReadonlyArray<string>,
): { readonly parentId: string; readonly index: number } {
  const last = nodeIds.at(-1);
  const element = last === undefined ? doc.root : (findElement(doc.root, last) ?? doc.root);
  const container =
    element.id === doc.root.id ||
    (holdsNodes(element) &&
      !holdsText(element) &&
      element.children.some((child) => child.kind === "element"));
  if (container) {
    const end = element.children.findLastIndex((child) => child.kind === "element") + 1;
    return { parentId: element.id, index: end };
  }
  const parent = findParent(doc.root, element.id)!;
  return { parentId: parent.id, index: indexIn(parent, element.id) + 1 };
}

/** ⌘V: copies of the clipboard's nodes, in order, at the destination. */
export function pasteEdit(
  doc: FrameDoc,
  nodes: ReadonlyArray<ElementNode>,
  destination: { readonly parentId: string; readonly index: number },
): StructureEdit | null {
  const copies = freshCopies(doc, nodes);
  const steps = new Steps(doc);
  let index = destination.index;
  for (const copy of copies) {
    const before = findElement(steps.doc.root, destination.parentId)!.children.length;
    if (!insertWithBreak(steps, destination.parentId, index, copy)) return null;
    index += findElement(steps.doc.root, destination.parentId)!.children.length - before;
  }
  return steps.result(copies.map((copy) => copy.id));
}

/**
 * ⌘G: wraps sibling nodes in a new flex container where the first of them was, running the
 * same way as their parent. Null when they don't share a parent.
 */
export function wrapEdit(
  doc: FrameDoc,
  nodeIds: ReadonlyArray<string>,
  direction: "row" | "column",
): StructureEdit | null {
  const ids = topLevelNodes(doc, nodeIds);
  if (ids.length === 0) return null;
  const parent = findParent(doc.root, ids[0]!)!;
  if (ids.some((id) => findParent(doc.root, id)?.id !== parent.id)) return null;
  const wrapperId = makeIdGenerator(collectIds(doc.root))();
  const wrapper: ElementNode = {
    kind: "element",
    id: wrapperId,
    tag: "div",
    attributes: {},
    style: {
      blocks: [
        {
          breakpoint: null,
          state: null,
          declarations: [
            { property: "display", value: "flex" },
            { property: "flex-direction", value: direction },
          ],
        },
      ],
      raw: [],
    },
    children: [],
  };
  const steps = new Steps(doc);
  steps.apply({
    type: "insertNodes",
    parentId: parent.id,
    index: indexIn(parent, ids[0]!),
    nodes: [wrapper],
  });
  const moved = moveEdit(steps.doc, ids, { parentId: wrapperId, beforeId: null });
  if (Result.isFailure(moved)) return null;
  for (const op of moved.success) steps.apply(op);
  return steps.result([wrapperId]);
}

/**
 * ⇧⌘G, the way back from wrapping: the node's children take its place and it goes. Null for
 * the root, a node with no element children, or one holding text that would be lost.
 */
export function unwrapEdit(doc: FrameDoc, nodeId: string): StructureEdit | null {
  const element = findElement(doc.root, nodeId);
  if (!element || element.id === doc.root.id || holdsText(element)) return null;
  const children = element.children.flatMap((child) =>
    child.kind === "element" ? [child.id] : [],
  );
  if (children.length === 0) return null;
  const parent = findParent(doc.root, nodeId)!;
  const steps = new Steps(doc);
  const moved = moveEdit(doc, children, { parentId: parent.id, beforeId: nodeId });
  if (Result.isFailure(moved)) return null;
  for (const op of moved.success) steps.apply(op);
  const removed = deleteEdit(steps.doc, [nodeId]);
  if (!removed) return null;
  for (const op of removed.ops) steps.apply(op);
  return steps.result(children);
}
