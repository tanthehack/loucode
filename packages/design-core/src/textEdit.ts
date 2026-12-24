// What the in-place text editor (ADR 0014) reads and writes. While Lou edits, ProseMirror holds
// a `TextDraft`; a commit turns it back into the element's children. Inline elements keep their
// `data-id`, and so their styles, for as long as the draft names them.
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import {
  collectIds,
  findElement,
  makeIdGenerator,
  OPAQUE_ELEMENTS,
  VOID_ELEMENTS,
  type DesignNode,
  type ElementNode,
  type FrameDoc,
  type NodeStyle,
} from "./model.ts";
import type { FrameOp } from "./ops.ts";

/** Inline elements the editor turns into marks. Anything else inline is kept whole (an atom). */
const TEXT_MARK_TAGS: ReadonlySet<string> = new Set([
  "span",
  "a",
  "strong",
  "em",
  "b",
  "i",
  "u",
  "s",
  "code",
  "small",
  "sub",
  "sup",
  "mark",
]);

/**
 * The editor's content. A mark or break that names an id from the element keeps it and its
 * styles; one without an id is new. An atom (an icon `<svg>`, an `<img>`) is carried by id and
 * written back exactly as it was.
 */
export type TextDraftNode =
  | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "break"; readonly id?: string }
  | {
      readonly kind: "mark";
      readonly tag: string;
      readonly id?: string;
      /** Omitted keeps the element's attributes (a link's `href`). */
      readonly attributes?: { readonly [name: string]: string };
      /** Omitted keeps the element's styles; a new mark starts unstyled. */
      readonly style?: NodeStyle;
      readonly children: TextDraft;
    }
  | { readonly kind: "atom"; readonly id: string };
export type TextDraft = ReadonlyArray<TextDraftNode>;

export type TextEditability =
  | { readonly editable: true }
  | {
      readonly editable: false;
      /** `block-children`: holds a `<div>`, `<p>` or similar; Lou edits inside those instead. */
      readonly reason: "void" | "opaque" | "block-children" | "comments";
    };

export class DesignTextCommitError extends Schema.TaggedError<DesignTextCommitError>()(
  "DesignTextCommitError",
  {
    reason: Schema.Literals([
      "node-missing",
      "not-editable",
      "unknown-tag",
      "unknown-atom",
      "reserved-attribute",
    ]),
    subject: Schema.String,
  },
) {
  override get message(): string {
    return `Text commit failed: ${this.reason} (${this.subject}).`;
  }
}

const isAtom = (element: ElementNode) =>
  element.tag !== "br" && (VOID_ELEMENTS.has(element.tag) || OPAQUE_ELEMENTS.has(element.tag));

function blocker(children: ReadonlyArray<DesignNode>): TextEditability | null {
  for (const child of children) {
    if (child.kind === "comment") return { editable: false, reason: "comments" };
    if (child.kind !== "element" || child.tag === "br" || isAtom(child)) continue;
    if (!TEXT_MARK_TAGS.has(child.tag) || child.markup !== undefined) {
      return { editable: false, reason: "block-children" };
    }
    const nested = blocker(child.children);
    if (nested) return nested;
  }
  return null;
}

/** Whether double-clicking the element opens the text editor on it. */
export function textEditability(element: ElementNode): TextEditability {
  if (VOID_ELEMENTS.has(element.tag)) return { editable: false, reason: "void" };
  if (element.markup !== undefined) return { editable: false, reason: "opaque" };
  return blocker(element.children) ?? { editable: true };
}

/** The draft the editor opens with. Committing it unchanged changes nothing. */
export function textDraftOf(element: ElementNode): TextDraft {
  return element.children.flatMap((child): TextDraftNode[] => {
    if (child.kind === "text") return [{ kind: "text", value: child.value }];
    if (child.kind === "comment") return [];
    if (child.tag === "br") return [{ kind: "break", id: child.id }];
    if (isAtom(child)) return [{ kind: "atom", id: child.id }];
    return [{ kind: "mark", tag: child.tag, id: child.id, children: textDraftOf(child) }];
  });
}

const EMPTY_STYLE: NodeStyle = { blocks: [], raw: [] };
const isEmptyStyle = (style: NodeStyle) => style.blocks.length === 0 && style.raw.length === 0;

const canonical = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(canonical)
    : value !== null && typeof value === "object"
      ? Object.fromEntries(
          Object.entries(value)
            .toSorted(([a], [b]) => a.localeCompare(b))
            .map(([key, entry]) => [key, canonical(entry)]),
        )
      : value;
const sameNodes = (a: ReadonlyArray<DesignNode>, b: ReadonlyArray<DesignNode>) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/**
 * A commit from the in-place editor: the element's children replaced (one remove, one insert),
 * or no ops when nothing changed. A named id keeps its styles; named again (a split mark), the
 * copy gets a fresh id and the same styles. Bare spans unwrap and empty marks drop.
 */
export function textCommitOps(
  doc: FrameDoc,
  nodeId: string,
  draft: TextDraft,
): Result.Result<ReadonlyArray<FrameOp>, DesignTextCommitError> {
  const fail = (reason: DesignTextCommitError["reason"], subject: string) =>
    Result.fail(new DesignTextCommitError({ reason, subject }));
  const element = findElement(doc.root, nodeId);
  if (!element) return fail("node-missing", nodeId);
  if (!textEditability(element).editable) return fail("not-editable", nodeId);

  const original = new Map<string, ElementNode>();
  for (const child of element.children) {
    if (child.kind === "element")
      collectIds(child).forEach((id) => original.set(id, findElement(child, id)!));
  }
  const taken = collectIds(doc.root);
  const freshId = makeIdGenerator(taken);
  const used = new Set<string>();
  /** The original's id the first time a draft names it; a fresh one after that, or for new nodes. */
  const claim = (id: string | undefined) => {
    if (id !== undefined && original.has(id) && !used.has(id)) {
      used.add(id);
      return { id, from: original.get(id)! };
    }
    return { id: freshId(), from: id === undefined ? undefined : original.get(id) };
  };

  type Built = Result.Result<DesignNode[], DesignTextCommitError>;
  const build = (nodes: TextDraft): Built => {
    const out: DesignNode[] = [];
    const pushText = (value: string) => {
      if (value === "") return;
      const previous = out.at(-1);
      if (previous?.kind === "text")
        out[out.length - 1] = { kind: "text", value: previous.value + value };
      else out.push({ kind: "text", value });
    };
    for (const node of nodes) {
      switch (node.kind) {
        case "text":
          pushText(node.value);
          break;
        case "break": {
          const { id, from } = claim(node.id);
          out.push({
            kind: "element",
            id,
            tag: "br",
            attributes: from?.tag === "br" ? from.attributes : {},
            style: from?.tag === "br" ? from.style : EMPTY_STYLE,
            children: [],
          });
          break;
        }
        case "atom": {
          const atom = original.get(node.id);
          if (!atom || !isAtom(atom)) return fail("unknown-atom", node.id);
          if (used.has(node.id)) {
            // Atoms hold no element children, so a copy needs only a new id of its own.
            out.push({ ...atom, id: freshId() });
          } else {
            used.add(node.id);
            out.push(atom);
          }
          break;
        }
        case "mark": {
          if (!TEXT_MARK_TAGS.has(node.tag)) return fail("unknown-tag", node.tag);
          const reserved = Object.keys(node.attributes ?? {}).find(
            (name) => name === "data-id" || name === "style",
          );
          if (reserved !== undefined) return fail("reserved-attribute", reserved);
          const children = build(node.children);
          if (Result.isFailure(children)) return children;
          if (children.success.length === 0) break;
          const { id, from } = claim(node.id);
          const attributes = node.attributes ?? from?.attributes ?? {};
          const style = node.style ?? from?.style ?? EMPTY_STYLE;
          if (node.tag === "span" && Object.keys(attributes).length === 0 && isEmptyStyle(style)) {
            for (const child of children.success) {
              if (child.kind === "text") pushText(child.value);
              else out.push(child);
            }
            break;
          }
          out.push({
            kind: "element",
            id,
            tag: node.tag,
            attributes,
            style,
            children: children.success,
          });
          break;
        }
      }
    }
    return Result.succeed(out);
  };

  const built = build(draft);
  if (Result.isFailure(built)) return Result.fail(built.failure);
  const children = built.success;
  if (sameNodes(children, element.children)) return Result.succeed([]);
  const ops: FrameOp[] = [];
  if (element.children.length > 0) {
    ops.push({ type: "removeNodes", parentId: nodeId, index: 0, count: element.children.length });
  }
  if (children.length > 0)
    ops.push({ type: "insertNodes", parentId: nodeId, index: 0, nodes: children });
  return Result.succeed(ops);
}
