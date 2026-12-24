// Turns the agent tools' node edits into design-core ops against the frame as it is now.
// Indexes in tool inputs and results count element children only; whitespace text between
// elements doesn't count.
import type {
  DesignDeleteNodesInput,
  DesignDuplicateNodesInput,
  DesignDuplicateNodesResult,
  DesignFrameIssue,
  DesignMoveNodesInput,
  DesignMoveNodesResult,
  DesignNodeId,
  DesignOutlineNode,
  DesignSetTextInput,
  DesignUpdateStylesInput,
  DesignWriteHtmlInput,
} from "@t3tools/contracts/designCanvas";
import { parseHtmlFragment } from "@t3tools/design-core/frameFile";
import {
  collectIds,
  findElement,
  holdsNodes,
  walkElements,
  type DesignNode,
  type ElementNode,
  type FrameDoc,
} from "@t3tools/design-core/model";
import {
  applyFrameOps,
  cloneWithFreshIds,
  setTextOps,
  type DesignOpError,
  type FrameOp,
} from "@t3tools/design-core/ops";
import * as Result from "effect/Result";

export interface EditFailure {
  readonly code: "not_found" | "invalid_edit";
  readonly message: string;
  readonly issues?: ReadonlyArray<DesignFrameIssue>;
}

export interface FrameEdit<A> {
  readonly ops: ReadonlyArray<FrameOp>;
  readonly result: A;
}

type Built<A> = Result.Result<FrameEdit<A>, EditFailure>;

const notFound = (nodeId: string): EditFailure => ({
  code: "not_found",
  message: `No node "${nodeId}" in this frame. Read the frame for current ids.`,
});
const invalid = (message: string, issues?: ReadonlyArray<DesignFrameIssue>): EditFailure => ({
  code: "invalid_edit",
  message,
  ...(issues === undefined ? {} : { issues }),
});

export function opFailure(error: DesignOpError): EditFailure {
  const subject = error.subject === undefined ? "" : ` "${error.subject}"`;
  switch (error.reason) {
    case "node-missing":
      return notFound(error.subject ?? "");
    case "frame-missing":
    case "page-missing":
      return { code: "not_found", message: `The ${error.reason.split("-")[0]}${subject} is gone.` };
    case "not-a-container":
      return invalid(`Node${subject} can't hold children (a void element or an <svg>).`);
    case "index-out-of-range":
      return invalid(`The index is past the end of${subject}'s children.`);
    case "duplicate-node-id":
      return invalid(`The id${subject} is already used in this frame.`);
    case "move-into-self":
      return invalid(`Can't move${subject} inside itself.`);
    case "root-node":
      return invalid("The root element can't be moved or deleted. Replace it instead.");
    case "invalid-property":
      return invalid(`${subject.trim()} isn't a CSS property in kebab-case.`);
    case "invalid-value":
      return invalid(`The value for${subject} is empty or unbalanced.`);
    case "reserved-attribute":
      return invalid(`${subject.trim()} is managed by the canvas. Use styles instead of style="".`);
    case "invalid-attribute":
      return invalid(`${subject.trim()} isn't a valid attribute name.`);
  }
}

/** The parent of a node and its position among all of the parent's children. */
function locate(root: ElementNode, id: string) {
  let found: { readonly parent: ElementNode; readonly index: number } | undefined;
  walkElements(root, (element) => {
    if (found) return false;
    const index = element.children.findIndex(
      (child) => child.kind === "element" && child.id === id,
    );
    if (index !== -1) found = { parent: element, index };
  });
  return found;
}

const elementIndexOf = (children: ReadonlyArray<DesignNode>, rawIndex: number) =>
  children.slice(0, rawIndex).filter((child) => child.kind === "element").length;

/** Raw child position of the `elementIndex`-th element, or the end when past the last. */
function rawIndexOf(children: ReadonlyArray<DesignNode>, elementIndex: number): number {
  let seen = 0;
  for (let index = 0; index < children.length; index += 1) {
    if (children[index]!.kind !== "element") continue;
    if (seen === elementIndex) return index;
    seen += 1;
  }
  return children.length;
}

const elementIds = (nodes: ReadonlyArray<DesignNode>) => {
  const ids: DesignNodeId[] = [];
  for (const node of nodes) {
    if (node.kind === "element") walkElements(node, (element) => void ids.push(element.id));
  }
  return ids;
};

/** Applies ops one at a time so later ops are computed against the frame they will meet. */
class Running {
  readonly ops: FrameOp[] = [];
  doc: FrameDoc;
  constructor(doc: FrameDoc) {
    this.doc = doc;
  }
  apply(ops: ReadonlyArray<FrameOp>): EditFailure | undefined {
    const step = applyFrameOps(this.doc, ops);
    if (Result.isFailure(step)) return opFailure(step.failure);
    this.doc = step.success.doc!;
    this.ops.push(...ops);
    return undefined;
  }
}

export function writeHtmlEdit(
  doc: FrameDoc,
  input: Pick<DesignWriteHtmlInput, "targetNodeId" | "mode" | "index" | "html">,
): Built<{
  readonly createdNodeIds: ReadonlyArray<DesignNodeId>;
  readonly issues: ReadonlyArray<DesignFrameIssue>;
}> {
  const target = findElement(doc.root, input.targetNodeId);
  if (!target) return Result.fail(notFound(input.targetNodeId));
  // Ids inside what's being replaced are free again, so rewriting a node keeps its id.
  const freed =
    input.mode === "replace"
      ? collectIds(target)
      : input.mode === "replace-children"
        ? new Set(
            target.children.flatMap((child) =>
              child.kind === "element" ? [...collectIds(child)] : [],
            ),
          )
        : new Set<string>();
  const takenIds = new Set([...collectIds(doc.root)].filter((id) => !freed.has(id)));
  const parsed = parseHtmlFragment(input.html, { takenIds });
  const dropped = parsed.issues.filter((issue) => issue.kind === "dropped");
  if (dropped.length > 0) {
    return Result.fail(invalid("Part of this HTML can't be kept. Fix it and retry.", dropped));
  }
  const { nodes } = parsed;
  const result = { createdNodeIds: elementIds(nodes), issues: parsed.issues };
  if (input.mode === "replace") {
    if (target.id === doc.root.id) {
      const elements = nodes.filter((node) => node.kind === "element");
      if (elements.length !== 1 || nodes.length !== 1) {
        return Result.fail(invalid("Replacing the root needs exactly one element."));
      }
      return Result.succeed({
        ops: [{ type: "replaceFrame", doc: { root: elements[0]!, raw: doc.raw } }],
        result,
      });
    }
    const at = locate(doc.root, target.id)!;
    const ops: FrameOp[] = [
      { type: "removeNodes", parentId: at.parent.id, index: at.index, count: 1 },
    ];
    if (nodes.length > 0) {
      ops.push({ type: "insertNodes", parentId: at.parent.id, index: at.index, nodes });
    }
    return Result.succeed({ ops, result });
  }
  if (!holdsNodes(target)) {
    return Result.fail(invalid(`<${target.tag}> "${target.id}" can't hold children.`));
  }
  if (input.mode === "replace-children") {
    const ops: FrameOp[] = [];
    if (target.children.length > 0) {
      ops.push({
        type: "removeNodes",
        parentId: target.id,
        index: 0,
        count: target.children.length,
      });
    }
    if (nodes.length > 0) ops.push({ type: "insertNodes", parentId: target.id, index: 0, nodes });
    if (ops.length === 0) return Result.fail(invalid("Nothing to change."));
    return Result.succeed({ ops, result });
  }
  if (nodes.length === 0) return Result.fail(invalid("The HTML has no content to insert."));
  const index =
    input.index === undefined ? target.children.length : rawIndexOf(target.children, input.index);
  return Result.succeed({
    ops: [{ type: "insertNodes", parentId: target.id, index, nodes }],
    result,
  });
}

export function updateStylesEdit(
  doc: FrameDoc,
  input: Pick<DesignUpdateStylesInput, "updates">,
): Built<void> {
  const ops: FrameOp[] = [];
  for (const update of input.updates) {
    for (const nodeId of update.nodeIds) {
      if (!findElement(doc.root, nodeId)) return Result.fail(notFound(nodeId));
      ops.push({ type: "setStyles", nodeId, target: update.target ?? {}, set: update.styles });
    }
  }
  return Result.succeed({ ops, result: undefined });
}

export function setTextEdit(
  doc: FrameDoc,
  input: Pick<DesignSetTextInput, "updates">,
): Built<void> {
  const running = new Running(doc);
  for (const update of input.updates) {
    const element = findElement(running.doc.root, update.nodeId);
    if (!element) return Result.fail(notFound(update.nodeId));
    if (!holdsNodes(element)) {
      return Result.fail(invalid(`<${element.tag}> "${element.id}" can't hold text.`));
    }
    const failure = running.apply(setTextOps(element, update.text));
    if (failure) return Result.fail(failure);
  }
  if (running.ops.length === 0) return Result.fail(invalid("Nothing to change."));
  return Result.succeed({ ops: running.ops, result: undefined });
}

export function moveNodesEdit(
  doc: FrameDoc,
  input: Pick<DesignMoveNodesInput, "moves">,
): Built<DesignMoveNodesResult["moved"]> {
  const running = new Running(doc);
  const moved: Array<DesignMoveNodesResult["moved"][number]> = [];
  for (const move of input.moves) {
    const root = running.doc.root;
    const from = locate(root, move.nodeId);
    if (!from) {
      return Result.fail(
        move.nodeId === root.id
          ? invalid("The root element can't be moved or deleted. Replace it instead.")
          : notFound(move.nodeId),
      );
    }
    let parentId: string;
    let elementIndex: number | undefined;
    let sibling: string | undefined;
    let after = false;
    if ("parentId" in move) {
      parentId = move.parentId;
      elementIndex = move.index;
    } else {
      sibling = "before" in move ? move.before : move.after;
      after = "after" in move;
      if (sibling === move.nodeId) return Result.fail(invalid("A node can't move next to itself."));
      const at = locate(root, sibling);
      if (!at) return Result.fail(notFound(sibling));
      parentId = at.parent.id;
    }
    const parent = findElement(root, parentId);
    if (!parent) return Result.fail(notFound(parentId));
    // Positions are taken once the node has left its old place, as moveNode expects.
    const remaining =
      from.parent.id === parentId ? parent.children.toSpliced(from.index, 1) : parent.children;
    let index: number;
    if (sibling !== undefined) {
      const siblingIndex = remaining.findIndex(
        (child) => child.kind === "element" && child.id === sibling,
      );
      index = siblingIndex + (after ? 1 : 0);
    } else {
      index = elementIndex === undefined ? remaining.length : rawIndexOf(remaining, elementIndex);
    }
    const failure = running.apply([{ type: "moveNode", nodeId: move.nodeId, parentId, index }]);
    if (failure) return Result.fail(failure);
    const placed = locate(running.doc.root, move.nodeId)!;
    moved.push({
      nodeId: move.nodeId,
      parentId,
      index: elementIndexOf(placed.parent.children, placed.index),
    });
  }
  return Result.succeed({ ops: running.ops, result: moved });
}

export function duplicateNodesEdit(
  doc: FrameDoc,
  input: Pick<DesignDuplicateNodesInput, "nodes">,
): Built<DesignDuplicateNodesResult["duplicates"]> {
  const running = new Running(doc);
  const duplicates: Array<DesignDuplicateNodesResult["duplicates"][number]> = [];
  for (const entry of input.nodes) {
    const root = running.doc.root;
    const source = findElement(root, entry.nodeId);
    if (!source) return Result.fail(notFound(entry.nodeId));
    const { node, idMap } = cloneWithFreshIds(source, collectIds(root));
    let parentId: string;
    let index: number;
    if (entry.parentId !== undefined) {
      const parent = findElement(root, entry.parentId);
      if (!parent) return Result.fail(notFound(entry.parentId));
      parentId = parent.id;
      index =
        entry.index === undefined
          ? parent.children.length
          : rawIndexOf(parent.children, entry.index);
    } else {
      const at = locate(root, source.id);
      if (!at) return Result.fail(invalid("Duplicate the root's children, or the whole frame."));
      parentId = at.parent.id;
      index =
        entry.index === undefined ? at.index + 1 : rawIndexOf(at.parent.children, entry.index);
    }
    const failure = running.apply([{ type: "insertNodes", parentId, index, nodes: [node] }]);
    if (failure) return Result.fail(failure);
    duplicates.push({ sourceId: source.id, newId: node.id, idMap });
  }
  return Result.succeed({ ops: running.ops, result: duplicates });
}

export function deleteNodesEdit(
  doc: FrameDoc,
  input: Pick<DesignDeleteNodesInput, "nodeIds">,
): Built<void> {
  const running = new Running(doc);
  const removed = new Set<string>();
  for (const nodeId of input.nodeIds) {
    if (removed.has(nodeId)) continue;
    if (nodeId === running.doc.root.id) {
      return Result.fail(invalid("The root element can't be deleted. Delete the frame instead."));
    }
    const at = locate(running.doc.root, nodeId);
    if (!at) return Result.fail(notFound(nodeId));
    const node = at.parent.children[at.index] as ElementNode;
    for (const id of collectIds(node)) removed.add(id);
    const failure = running.apply([
      { type: "removeNodes", parentId: at.parent.id, index: at.index, count: 1 },
    ]);
    if (failure) return Result.fail(failure);
  }
  return Result.succeed({ ops: running.ops, result: undefined });
}

const OUTLINE_TEXT = 80;

export function outlineOf(element: ElementNode): DesignOutlineNode {
  const text = element.children
    .flatMap((child) => (child.kind === "text" ? [child.value] : []))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return {
    nodeId: element.id,
    tag: element.tag,
    ...(text === ""
      ? {}
      : { text: text.length > OUTLINE_TEXT ? `${text.slice(0, OUTLINE_TEXT)}…` : text }),
    children: element.children.flatMap((child) =>
      child.kind === "element" ? [outlineOf(child)] : [],
    ),
  };
}
