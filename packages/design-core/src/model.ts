import {
  DESIGN_STYLE_STATES,
  DesignBreakpoint,
  DesignNodeId,
  DesignStyleState,
} from "@t3tools/contracts/designCanvas";
import * as Schema from "effect/Schema";

export const Declaration = Schema.Struct({
  property: Schema.String,
  value: Schema.String,
});
export type Declaration = typeof Declaration.Type;

/** One block of a node's rule: Base, a state, a breakpoint, or a state inside a breakpoint. */
export const StyleBlock = Schema.Struct({
  breakpoint: Schema.NullOr(DesignBreakpoint),
  state: Schema.NullOr(DesignStyleState),
  declarations: Schema.Array(Declaration),
});
export type StyleBlock = typeof StyleBlock.Type;

export const NodeStyle = Schema.Struct({
  blocks: Schema.Array(StyleBlock),
  /** CSS inside the node's rule the model doesn't understand, kept verbatim. */
  raw: Schema.Array(Schema.String),
});
export type NodeStyle = typeof NodeStyle.Type;

export interface ElementNode {
  readonly kind: "element";
  readonly id: DesignNodeId;
  readonly tag: string;
  readonly attributes: { readonly [name: string]: string };
  readonly style: NodeStyle;
  readonly children: ReadonlyArray<DesignNode>;
}
export interface TextNode {
  readonly kind: "text";
  readonly value: string;
}
export interface CommentNode {
  readonly kind: "comment";
  readonly value: string;
}
export type DesignNode = ElementNode | TextNode | CommentNode;

const DesignNodeRef = Schema.suspend((): Schema.Codec<DesignNode> => DesignNode);

export const ElementNode = Schema.Struct({
  kind: Schema.Literal("element"),
  id: DesignNodeId,
  tag: Schema.String.check(Schema.isPattern(/^[A-Za-z][A-Za-z0-9-]*$/)),
  attributes: Schema.Record(Schema.String, Schema.String),
  style: NodeStyle,
  children: Schema.Array(DesignNodeRef),
});
export const TextNode = Schema.Struct({ kind: Schema.Literal("text"), value: Schema.String });
export const CommentNode = Schema.Struct({ kind: Schema.Literal("comment"), value: Schema.String });
export const DesignNode = Schema.Union([ElementNode, TextNode, CommentNode]);

/** One frame file: its root element and any top-level CSS the model doesn't understand. */
export const FrameDoc = Schema.Struct({
  root: ElementNode,
  raw: Schema.Array(Schema.String),
});
export type FrameDoc = typeof FrameDoc.Type;

export const VOID_ELEMENTS: ReadonlySet<string> = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

export const isSameTarget = (
  block: Pick<StyleBlock, "breakpoint" | "state">,
  breakpoint: number | null,
  state: DesignStyleState | null,
) => block.breakpoint === breakpoint && block.state === state;

/** Canonical block order: Base, its states, then each breakpoint ascending with its states. */
export const compareBlocks = (a: StyleBlock, b: StyleBlock) =>
  (a.breakpoint ?? 0) - (b.breakpoint ?? 0) || stateRank(a.state) - stateRank(b.state);

const stateRank = (state: DesignStyleState | null) =>
  state === null ? -1 : DESIGN_STYLE_STATES.indexOf(state);

/** Visits every element, parents before children. Return false to skip a subtree. */
export function walkElements(
  node: ElementNode,
  visit: (element: ElementNode, parent: ElementNode | null) => boolean | void,
  parent: ElementNode | null = null,
): void {
  if (visit(node, parent) === false) return;
  for (const child of node.children) {
    if (child.kind === "element") walkElements(child, visit, node);
  }
}

export function collectIds(node: ElementNode, into = new Set<string>()): Set<string> {
  walkElements(node, (element) => {
    into.add(element.id);
  });
  return into;
}

export function findElement(root: ElementNode, id: string): ElementNode | undefined {
  let found: ElementNode | undefined;
  walkElements(root, (element) => {
    if (found) return false;
    if (element.id === id) found = element;
  });
  return found;
}

/** Token names a CSS value refers to: `var(--surface, #fff)` → `["--surface"]`. */
export function tokenRefs(value: string): ReadonlyArray<string> {
  return [...value.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)].map((match) => match[1]!);
}

export function makeIdGenerator(taken: ReadonlySet<string>): () => string {
  const used = new Set(taken);
  let counter = 0;
  return () => {
    let id: string;
    do {
      counter += 1;
      id = `n${counter.toString(36)}`;
    } while (used.has(id));
    used.add(id);
    return id;
  };
}
