// Edits are JSON ops (ADR 0007). Applying an op returns its exact inverse, so undo is applying
// inverses newest first. A mutation names the revision it was based on and is refused if the
// frame or page has changed since. Envelope shape after Synara Design (MIT,
// github.com/Emanuele-web04/synara): `mutationId` + `expectedRevision`, inverse-op undo.
import { ThreadId } from "@t3tools/contracts";
import {
  DesignFrameId,
  DesignMutationId,
  DesignNodeId,
  DesignPageId,
  DesignRevision,
  DesignStyleTarget,
  type DesignStyleState,
} from "@t3tools/contracts/designCanvas";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { isContainedValue, isValidProperty } from "./css.ts";
import {
  compareBlocks,
  Declaration,
  DesignNode,
  FrameDoc,
  isSameTarget,
  makeIdGenerator,
  holdsNodes,
  collectIds,
  findElement,
  type ElementNode,
  type NodeStyle,
} from "./model.ts";
import { PageFile, PageFrame, PagesFile } from "./pageFile.ts";

export const Actor = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("user") }),
  Schema.Struct({ kind: Schema.Literal("agent"), threadId: ThreadId, turnId: Schema.String }),
  /** A file change no thread claimed, e.g. an edit made in another editor. */
  Schema.Struct({ kind: Schema.Literal("external") }),
]);
export type Actor = typeof Actor.Type;

const AttributePatch = Schema.Record(Schema.String, Schema.NullOr(Schema.String));

export const FrameOp = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("insertNodes"),
    parentId: DesignNodeId,
    index: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
    nodes: Schema.Array(DesignNode).check(Schema.isMinLength(1)),
  }),
  Schema.Struct({
    type: Schema.Literal("removeNodes"),
    parentId: DesignNodeId,
    index: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
    count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  }),
  Schema.Struct({
    type: Schema.Literal("moveNode"),
    nodeId: DesignNodeId,
    parentId: DesignNodeId,
    /** Position among the new parent's children once the node has left its old place. */
    index: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  }),
  Schema.Struct({
    type: Schema.Literal("setStyles"),
    nodeId: DesignNodeId,
    target: DesignStyleTarget,
    set: AttributePatch,
  }),
  Schema.Struct({
    type: Schema.Literal("replaceStyleBlock"),
    nodeId: DesignNodeId,
    target: DesignStyleTarget,
    declarations: Schema.Array(Declaration),
  }),
  Schema.Struct({
    type: Schema.Literal("setAttributes"),
    nodeId: DesignNodeId,
    set: AttributePatch,
  }),
  /** Whole-frame swap: file edits, creating (from null) and deleting (to null) a frame. */
  Schema.Struct({
    type: Schema.Literal("replaceFrame"),
    doc: Schema.NullOr(FrameDoc),
  }),
]);
export type FrameOp = typeof FrameOp.Type;

export const PageOp = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("putFrame"),
    frame: PageFrame,
    index: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  }),
  Schema.Struct({ type: Schema.Literal("removeFrame"), frameId: DesignFrameId }),
  /** Whole page.json swap: renaming, file edits, creating (from null) and deleting (to null). */
  Schema.Struct({ type: Schema.Literal("replacePage"), page: Schema.NullOr(PageFile) }),
]);
export type PageOp = typeof PageOp.Type;

/** `pages.json` changes. Null means the file doesn't exist. */
export const PagesOp = Schema.Struct({
  type: Schema.Literal("replacePages"),
  pages: Schema.NullOr(PagesFile),
});
export type PagesOp = typeof PagesOp.Type;

const MutationFields = {
  mutationId: DesignMutationId,
  actor: Actor,
  /** Edits sharing a group undo together, e.g. one drag. Agent turns group automatically. */
  groupId: Schema.optionalKey(Schema.String),
};

export const FrameMutation = Schema.Struct({
  pageId: DesignPageId,
  frameId: DesignFrameId,
  expectedRevision: DesignRevision,
  ...MutationFields,
  ops: Schema.Array(FrameOp).check(Schema.isMinLength(1)),
});
export type FrameMutation = typeof FrameMutation.Type;

export const AppliedFrameMutation = Schema.Struct({
  pageId: DesignPageId,
  frameId: DesignFrameId,
  /** The frame's revision after this mutation. */
  revision: DesignRevision,
  ...MutationFields,
  ops: Schema.Array(FrameOp),
  /** Undoes `ops`, in order. */
  inverse: Schema.Array(FrameOp),
});
export type AppliedFrameMutation = typeof AppliedFrameMutation.Type;

export const PageMutation = Schema.Struct({
  pageId: DesignPageId,
  expectedRevision: DesignRevision,
  ...MutationFields,
  ops: Schema.Array(PageOp).check(Schema.isMinLength(1)),
});
export type PageMutation = typeof PageMutation.Type;

export const AppliedPageMutation = Schema.Struct({
  pageId: DesignPageId,
  revision: DesignRevision,
  ...MutationFields,
  ops: Schema.Array(PageOp),
  inverse: Schema.Array(PageOp),
});
export type AppliedPageMutation = typeof AppliedPageMutation.Type;

export const PagesMutation = Schema.Struct({
  expectedRevision: DesignRevision,
  ...MutationFields,
  ops: Schema.Array(PagesOp).check(Schema.isMinLength(1)),
});
export type PagesMutation = typeof PagesMutation.Type;

export const AppliedPagesMutation = Schema.Struct({
  revision: DesignRevision,
  ...MutationFields,
  ops: Schema.Array(PagesOp),
  inverse: Schema.Array(PagesOp),
});
export type AppliedPagesMutation = typeof AppliedPagesMutation.Type;

export class DesignStaleRevisionError extends Schema.TaggedError<DesignStaleRevisionError>()(
  "DesignStaleRevisionError",
  { expectedRevision: DesignRevision, actualRevision: DesignRevision },
) {
  override get message(): string {
    return `Based on revision ${this.expectedRevision}, but it is now at ${this.actualRevision}. Read it again and retry.`;
  }
}

export class DesignOpError extends Schema.TaggedError<DesignOpError>()("DesignOpError", {
  opIndex: Schema.Int,
  reason: Schema.Literals([
    "frame-missing",
    "page-missing",
    "node-missing",
    "not-a-container",
    "index-out-of-range",
    "duplicate-node-id",
    "move-into-self",
    "root-node",
    "invalid-property",
    "invalid-value",
    "reserved-attribute",
    "invalid-attribute",
  ]),
  /** The node, frame, property or attribute the op named. */
  subject: Schema.optionalKey(Schema.String),
}) {
  override get message(): string {
    return `Op ${this.opIndex} failed: ${this.reason}${this.subject === undefined ? "" : ` (${this.subject})`}.`;
  }
}

function updateElement(
  node: ElementNode,
  id: string,
  update: (element: ElementNode) => ElementNode,
): ElementNode | undefined {
  if (node.id === id) return update(node);
  for (let index = 0; index < node.children.length; index += 1) {
    const child = node.children[index]!;
    if (child.kind !== "element") continue;
    const next = updateElement(child, id, update);
    if (next) return { ...node, children: node.children.with(index, next) };
  }
  return undefined;
}

function locate(
  node: ElementNode,
  id: string,
): { readonly parent: ElementNode; readonly index: number } | undefined {
  for (let index = 0; index < node.children.length; index += 1) {
    const child = node.children[index]!;
    if (child.kind !== "element") continue;
    if (child.id === id) return { parent: node, index };
    const found = locate(child, id);
    if (found) return found;
  }
  return undefined;
}

function replaceBlock(
  style: NodeStyle,
  breakpoint: number | null,
  state: DesignStyleState | null,
  declarations: ReadonlyArray<Declaration>,
): NodeStyle {
  const others = style.blocks.filter((block) => !isSameTarget(block, breakpoint, state));
  const blocks =
    declarations.length === 0 ? others : [...others, { breakpoint, state, declarations }];
  return { ...style, blocks: blocks.toSorted(compareBlocks) };
}

function duplicateIdIn(nodes: ReadonlyArray<DesignNode>, taken: Set<string>): string | undefined {
  for (const node of nodes) {
    if (node.kind !== "element") continue;
    if (taken.has(node.id)) return node.id;
    taken.add(node.id);
    const nested = duplicateIdIn(node.children, taken);
    if (nested) return nested;
  }
  return undefined;
}

/** A copy of a subtree with new ids, for duplicating. */
export function cloneWithFreshIds(
  node: ElementNode,
  takenIds: ReadonlySet<string>,
): { readonly node: ElementNode; readonly idMap: Readonly<Record<string, string>> } {
  const nextId = makeIdGenerator(takenIds);
  const idMap: Record<string, string> = {};
  const clone = (element: ElementNode): ElementNode => {
    const id = nextId();
    idMap[element.id] = id;
    return {
      ...element,
      id,
      children: element.children.map((child) => (child.kind === "element" ? clone(child) : child)),
    };
  };
  return { node: clone(node), idMap };
}

/** Ops that make a node's only child the given plain text. */
export function setTextOps(element: ElementNode, text: string): ReadonlyArray<FrameOp> {
  const ops: FrameOp[] = [];
  if (element.children.length > 0) {
    ops.push({
      type: "removeNodes",
      parentId: element.id,
      index: 0,
      count: element.children.length,
    });
  }
  if (text !== "") {
    ops.push({
      type: "insertNodes",
      parentId: element.id,
      index: 0,
      nodes: [{ kind: "text", value: text }],
    });
  }
  return ops;
}

type OpReason = DesignOpError["reason"];

interface Step<Doc, Op> {
  readonly doc: Doc;
  readonly inverse: Op;
}

const ATTRIBUTE_NAME = /^[^\s"'>/=\u0000-\u001f]+$/;

function applyFrameOp(
  doc: FrameDoc | null,
  op: FrameOp,
): Result.Result<Step<FrameDoc | null, FrameOp>, readonly [OpReason, string?]> {
  if (op.type === "replaceFrame") {
    if (op.doc) {
      const duplicate = duplicateIdIn([op.doc.root], new Set());
      if (duplicate) return Result.fail(["duplicate-node-id", duplicate]);
    }
    return Result.succeed({ doc: op.doc, inverse: { type: "replaceFrame", doc } });
  }
  if (!doc) return Result.fail(["frame-missing"]);
  const { root } = doc;
  const withRoot = (next: ElementNode | undefined, inverse: FrameOp) =>
    Result.succeed({ doc: { ...doc, root: next! }, inverse });

  switch (op.type) {
    case "insertNodes": {
      const parent = findElement(root, op.parentId);
      if (!parent) return Result.fail(["node-missing", op.parentId]);
      if (!holdsNodes(parent)) return Result.fail(["not-a-container", op.parentId]);
      if (op.index > parent.children.length)
        return Result.fail(["index-out-of-range", op.parentId]);
      const duplicate = duplicateIdIn(op.nodes, collectIds(root));
      if (duplicate) return Result.fail(["duplicate-node-id", duplicate]);
      return withRoot(
        updateElement(root, op.parentId, (element) => ({
          ...element,
          children: element.children.toSpliced(op.index, 0, ...op.nodes),
        })),
        { type: "removeNodes", parentId: op.parentId, index: op.index, count: op.nodes.length },
      );
    }
    case "removeNodes": {
      const parent = findElement(root, op.parentId);
      if (!parent) return Result.fail(["node-missing", op.parentId]);
      if (op.index + op.count > parent.children.length) {
        return Result.fail(["index-out-of-range", op.parentId]);
      }
      return withRoot(
        updateElement(root, op.parentId, (element) => ({
          ...element,
          children: element.children.toSpliced(op.index, op.count),
        })),
        {
          type: "insertNodes",
          parentId: op.parentId,
          index: op.index,
          nodes: parent.children.slice(op.index, op.index + op.count),
        },
      );
    }
    case "moveNode": {
      if (op.nodeId === root.id) return Result.fail(["root-node", op.nodeId]);
      const from = locate(root, op.nodeId);
      if (!from) return Result.fail(["node-missing", op.nodeId]);
      const node = from.parent.children[from.index] as ElementNode;
      const target = findElement(root, op.parentId);
      if (!target) return Result.fail(["node-missing", op.parentId]);
      if (!holdsNodes(target)) return Result.fail(["not-a-container", op.parentId]);
      if (findElement(node, op.parentId)) return Result.fail(["move-into-self", op.nodeId]);
      const detached = updateElement(root, from.parent.id, (element) => ({
        ...element,
        children: element.children.toSpliced(from.index, 1),
      }))!;
      if (op.index > findElement(detached, op.parentId)!.children.length) {
        return Result.fail(["index-out-of-range", op.parentId]);
      }
      return withRoot(
        updateElement(detached, op.parentId, (element) => ({
          ...element,
          children: element.children.toSpliced(op.index, 0, node),
        })),
        { type: "moveNode", nodeId: op.nodeId, parentId: from.parent.id, index: from.index },
      );
    }
    case "setStyles":
    case "replaceStyleBlock": {
      const element = findElement(root, op.nodeId);
      if (!element) return Result.fail(["node-missing", op.nodeId]);
      const breakpoint = op.target.breakpoint ?? null;
      const state = op.target.state ?? null;
      const current =
        element.style.blocks.find((block) => isSameTarget(block, breakpoint, state))
          ?.declarations ?? [];
      const entries =
        op.type === "setStyles"
          ? Object.entries(op.set)
          : op.declarations.map(
              (declaration) => [declaration.property, declaration.value] as const,
            );
      for (const [property, value] of entries) {
        if (!isValidProperty(property)) return Result.fail(["invalid-property", property]);
        if (value !== null && (value.trim() === "" || !isContainedValue(value))) {
          return Result.fail(["invalid-value", property]);
        }
      }
      let next: ReadonlyArray<Declaration>;
      if (op.type === "replaceStyleBlock") {
        next = op.declarations;
      } else {
        let declarations = [...current];
        for (const [property, value] of entries) {
          const first = declarations.findIndex((declaration) => declaration.property === property);
          declarations = declarations.filter(
            (declaration, index) =>
              declaration.property !== property || (value !== null && index === first),
          );
          if (value === null) continue;
          if (first === -1) declarations.push({ property, value });
          else declarations[first] = { property, value };
        }
        next = declarations;
      }
      return withRoot(
        updateElement(root, op.nodeId, (target) => ({
          ...target,
          style: replaceBlock(target.style, breakpoint, state, next),
        })),
        { type: "replaceStyleBlock", nodeId: op.nodeId, target: op.target, declarations: current },
      );
    }
    case "setAttributes": {
      const element = findElement(root, op.nodeId);
      if (!element) return Result.fail(["node-missing", op.nodeId]);
      const previous: Record<string, string | null> = {};
      const attributes: Record<string, string> = { ...element.attributes };
      for (const [name, value] of Object.entries(op.set)) {
        if (name === "data-id" || name === "style")
          return Result.fail(["reserved-attribute", name]);
        if (!ATTRIBUTE_NAME.test(name)) return Result.fail(["invalid-attribute", name]);
        previous[name] = Object.hasOwn(element.attributes, name) ? element.attributes[name]! : null;
        if (value === null) delete attributes[name];
        else attributes[name] = value;
      }
      return withRoot(
        updateElement(root, op.nodeId, (target) => ({ ...target, attributes })),
        { type: "setAttributes", nodeId: op.nodeId, set: previous },
      );
    }
  }
}

function applyAll<Doc, Op>(
  doc: Doc,
  ops: ReadonlyArray<Op>,
  apply: (doc: Doc, op: Op) => Result.Result<Step<Doc, Op>, readonly [OpReason, string?]>,
): Result.Result<{ readonly doc: Doc; readonly inverse: ReadonlyArray<Op> }, DesignOpError> {
  let current = doc;
  const inverse: Op[] = [];
  for (const [opIndex, op] of ops.entries()) {
    const step = apply(current, op);
    if (Result.isFailure(step)) {
      const [reason, subject] = step.failure;
      return Result.fail(
        new DesignOpError({ opIndex, reason, ...(subject === undefined ? {} : { subject }) }),
      );
    }
    current = step.success.doc;
    inverse.unshift(step.success.inverse);
  }
  return Result.succeed({ doc: current, inverse });
}

/** Applies ops in order, all or nothing. `inverse` undoes them, in order. */
export const applyFrameOps = (doc: FrameDoc | null, ops: ReadonlyArray<FrameOp>) =>
  applyAll(doc, ops, applyFrameOp);

export interface FrameState {
  readonly revision: number;
  /** Null when the frame has no file (not created yet, or deleted). */
  readonly doc: FrameDoc | null;
}

export function applyFrameMutation(
  state: FrameState,
  mutation: FrameMutation,
): Result.Result<
  { readonly state: FrameState; readonly applied: AppliedFrameMutation },
  DesignStaleRevisionError | DesignOpError
> {
  if (mutation.expectedRevision !== state.revision) {
    return Result.fail(
      new DesignStaleRevisionError({
        expectedRevision: mutation.expectedRevision,
        actualRevision: state.revision,
      }),
    );
  }
  return Result.map(applyFrameOps(state.doc, mutation.ops), ({ doc, inverse }) => {
    const { expectedRevision: _, ...rest } = mutation;
    const revision = state.revision + 1;
    return { state: { revision, doc }, applied: { ...rest, revision, inverse } };
  });
}

function applyPageOp(
  page: PageFile | null,
  op: PageOp,
): Result.Result<Step<PageFile | null, PageOp>, readonly [OpReason, string?]> {
  if (op.type === "replacePage") {
    return Result.succeed({ doc: op.page, inverse: { type: "replacePage", page } });
  }
  if (!page) return Result.fail(["page-missing"]);
  const index = page.frames.findIndex(
    (frame) => frame.id === (op.type === "putFrame" ? op.frame.id : op.frameId),
  );
  if (op.type === "removeFrame") {
    if (index === -1) return Result.fail(["frame-missing", op.frameId]);
    return Result.succeed({
      doc: { ...page, frames: page.frames.toSpliced(index, 1) },
      inverse: { type: "putFrame", frame: page.frames[index]!, index },
    });
  }
  const others = index === -1 ? page.frames : page.frames.toSpliced(index, 1);
  if (op.index > others.length) return Result.fail(["index-out-of-range", op.frame.id]);
  return Result.succeed({
    doc: { ...page, frames: others.toSpliced(op.index, 0, op.frame) },
    inverse:
      index === -1
        ? { type: "removeFrame", frameId: op.frame.id }
        : { type: "putFrame", frame: page.frames[index]!, index },
  });
}

export interface PageState {
  readonly revision: number;
  /** Null when the page has no folder (not created yet, or deleted). */
  readonly page: PageFile | null;
}

export function applyPageMutation(
  state: PageState,
  mutation: PageMutation,
): Result.Result<
  { readonly state: PageState; readonly applied: AppliedPageMutation },
  DesignStaleRevisionError | DesignOpError
> {
  if (mutation.expectedRevision !== state.revision) {
    return Result.fail(
      new DesignStaleRevisionError({
        expectedRevision: mutation.expectedRevision,
        actualRevision: state.revision,
      }),
    );
  }
  return Result.map(applyAll(state.page, mutation.ops, applyPageOp), ({ doc, inverse }) => {
    const { expectedRevision: _, ...rest } = mutation;
    const revision = state.revision + 1;
    return { state: { revision, page: doc }, applied: { ...rest, revision, inverse } };
  });
}

export interface PagesState {
  readonly revision: number;
  /** Null when `pages.json` doesn't exist. */
  readonly pages: PagesFile | null;
}

export function applyPagesMutation(
  state: PagesState,
  mutation: PagesMutation,
): Result.Result<
  { readonly state: PagesState; readonly applied: AppliedPagesMutation },
  DesignStaleRevisionError | DesignOpError
> {
  if (mutation.expectedRevision !== state.revision) {
    return Result.fail(
      new DesignStaleRevisionError({
        expectedRevision: mutation.expectedRevision,
        actualRevision: state.revision,
      }),
    );
  }
  return Result.map(
    applyAll(state.pages, mutation.ops, (pages: PagesFile | null, op: PagesOp) =>
      Result.succeed({ doc: op.pages, inverse: { type: "replacePages" as const, pages } }),
    ),
    ({ doc, inverse }) => {
      const { expectedRevision: _, ...rest } = mutation;
      const revision = state.revision + 1;
      return { state: { revision, pages: doc }, applied: { ...rest, revision, inverse } };
    },
  );
}
