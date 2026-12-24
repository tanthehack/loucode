// Frame files (ADR 0020): plain HTML with one <style> block, one rule per node keyed by
// `[data-id="…"]`, states and breakpoints nested inside it. Parsing never drops anything
// silently: what the model can't hold is kept verbatim or reported as an issue. An <svg> is one
// node; everything inside it is kept as written and needs no data-id.
import {
  DesignNodeId,
  type DesignFrameIssue,
  type DesignStyleState,
} from "@t3tools/contracts/designCanvas";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";

import {
  breakpointOfPrelude,
  emitNodeRule,
  nodeIdOfSelector,
  parseCss,
  stateOfPrelude,
  type CssItem,
} from "./css.ts";
import {
  compareBlocks,
  makeIdGenerator,
  OPAQUE_ELEMENTS,
  VOID_ELEMENTS,
  walkElements,
  type Declaration,
  type DesignNode,
  type ElementNode,
  type FrameDoc,
  type NodeStyle,
} from "./model.ts";

type P5Element = DefaultTreeAdapterTypes.Element;
type P5Child = DefaultTreeAdapterTypes.ChildNode;

export class DesignFrameFileError extends Schema.TaggedError<DesignFrameFileError>()(
  "DesignFrameFileError",
  {
    reason: Schema.Literals(["no-root-element", "multiple-root-elements"]),
    tags: Schema.Array(Schema.String),
  },
) {
  override get message(): string {
    return this.reason === "no-root-element"
      ? "A frame file needs one root element after its <style> block."
      : `A frame file holds one <style> block and one root element; found ${this.tags.map((tag) => `<${tag}>`).join(", ")}.`;
  }
}

export interface FrameParse {
  readonly doc: FrameDoc;
  readonly issues: ReadonlyArray<DesignFrameIssue>;
  /** False when writing `doc` back would lose something. Leave the file and report the issues. */
  readonly canRewrite: boolean;
}

const canRewrite = (issues: ReadonlyArray<DesignFrameIssue>) =>
  !issues.some((entry) => entry.kind === "dropped");

export interface FragmentParse {
  readonly nodes: ReadonlyArray<DesignNode>;
  readonly issues: ReadonlyArray<DesignFrameIssue>;
}

const isValidNodeId = Schema.is(DesignNodeId);
const isElement = (node: P5Child): node is P5Element => "tagName" in node;
const isTemplate = (node: P5Element): node is DefaultTreeAdapterTypes.Template =>
  node.tagName === "template" && "content" in node;
const childNodesOf = (element: P5Element) =>
  isTemplate(element) ? element.content.childNodes : element.childNodes;
const textOf = (element: P5Element) =>
  element.childNodes.map((child) => ("value" in child ? child.value : "")).join("");

// A node's styles while parsing: blocks keyed by `${breakpoint}|${state}`.
interface DraftStyle {
  readonly blocks: Map<
    string,
    { breakpoint: number | null; state: DesignStyleState | null; declarations: Declaration[] }
  >;
  readonly raw: string[];
}

const draftStyle = (): DraftStyle => ({ blocks: new Map(), raw: [] });

function addDeclarations(
  style: DraftStyle,
  breakpoint: number | null,
  state: DesignStyleState | null,
  declarations: ReadonlyArray<Declaration>,
): boolean {
  const key = `${breakpoint}|${state}`;
  const existing = style.blocks.get(key);
  if (existing) {
    existing.declarations.push(...declarations);
    return true;
  }
  style.blocks.set(key, { breakpoint, state, declarations: [...declarations] });
  return false;
}

const finishStyle = (style: DraftStyle | undefined): NodeStyle =>
  style
    ? { blocks: [...style.blocks.values()].toSorted(compareBlocks), raw: [...style.raw] }
    : { blocks: [], raw: [] };

const cloneDraft = (style: DraftStyle): DraftStyle => ({
  blocks: new Map(
    [...style.blocks].map(([key, block]) => [
      key,
      { ...block, declarations: [...block.declarations] },
    ]),
  ),
  raw: [...style.raw],
});

const declarationsOf = (items: ReadonlyArray<CssItem>) =>
  items.flatMap((item) =>
    item.type === "declaration" ? [{ property: item.property, value: item.value }] : [],
  );

function readRuleBody(
  id: string,
  body: ReadonlyArray<CssItem>,
  style: DraftStyle,
  issue: (issue: DesignFrameIssue) => void,
) {
  const nodeId = isValidNodeId(id) ? { nodeId: id } : {};
  const keep = (raw: string, what: string) => {
    style.raw.push(raw);
    issue({
      kind: "kept",
      code: "unsupported-css",
      message: `Kept ${what} in the rule for "${id}" as written; the canvas can't edit it.`,
      ...nodeId,
    });
  };
  const merged = () =>
    issue({
      kind: "normalised",
      code: "merged-rules",
      message: `Merged repeated blocks for "${id}".`,
      ...nodeId,
    });
  let sawNested = false;
  let reportedOrder = false;
  for (const item of body) {
    if (item.type === "declaration") {
      if (sawNested && !reportedOrder) {
        reportedOrder = true;
        issue({
          kind: "normalised",
          code: "declaration-order",
          message: `Moved declarations for "${id}" above its nested state and breakpoint blocks.`,
          ...nodeId,
        });
      }
      addDeclarations(style, null, null, [{ property: item.property, value: item.value }]);
      continue;
    }
    if (item.type === "comment") {
      style.raw.push(item.raw);
      issue({
        kind: "kept",
        code: "css-comment",
        message: `Kept a CSS comment for "${id}"; it moves to the end of the rule.`,
        ...nodeId,
      });
      continue;
    }
    if (item.type === "other") {
      keep(item.raw, `"${item.raw.slice(0, 40)}"`);
      continue;
    }
    sawNested = true;
    const state = stateOfPrelude(item.prelude);
    if (state) {
      if (item.body.every((child) => child.type === "declaration")) {
        if (addDeclarations(style, null, state, declarationsOf(item.body))) merged();
      } else keep(item.raw, `"${item.prelude}"`);
      continue;
    }
    const breakpoint = breakpointOfPrelude(item.prelude);
    const simple =
      breakpoint &&
      item.body.every(
        (child) =>
          child.type === "declaration" ||
          (child.type === "block" &&
            stateOfPrelude(child.prelude) !== null &&
            child.body.every((leaf) => leaf.type === "declaration")),
      );
    if (!breakpoint || !simple) {
      keep(item.raw, `"${item.prelude}"`);
      continue;
    }
    if (breakpoint.fromMedia) {
      issue({
        kind: "normalised",
        code: "media-to-container",
        message: `Wrote @media (min-width: ${breakpoint.width}px) for "${id}" as @container, the frame file form.`,
        ...nodeId,
      });
    }
    let repeated = addDeclarations(style, breakpoint.width, null, declarationsOf(item.body));
    for (const child of item.body) {
      if (child.type !== "block") continue;
      const childState = stateOfPrelude(child.prelude)!;
      repeated =
        addDeclarations(style, breakpoint.width, childState, declarationsOf(child.body)) ||
        repeated;
    }
    if (repeated) merged();
  }
}

interface StyleSheetRead {
  readonly rules: Map<string, DraftStyle>;
  readonly raw: string[];
}

function readStyleSheet(
  css: string,
  sourceIds: ReadonlySet<string>,
  issue: (issue: DesignFrameIssue) => void,
): StyleSheetRead {
  const { items, unterminated } = parseCss(css);
  if (unterminated) {
    issue({
      kind: "normalised",
      code: "unterminated-css",
      message: "Closed an unterminated CSS block or comment.",
    });
  }
  const rules = new Map<string, DraftStyle>();
  const raw: string[] = [];
  for (const item of items) {
    const id = item.type === "block" ? nodeIdOfSelector(item.prelude) : null;
    if (item.type !== "block" || id === null) {
      raw.push(item.raw);
      issue({
        kind: "kept",
        code: item.type === "comment" ? "css-comment" : "unsupported-css",
        message:
          item.type === "comment"
            ? "Kept a top-level CSS comment at the end of the <style> block."
            : `Kept "${item.type === "block" ? item.prelude : item.raw.slice(0, 40)}" as written at the end of the <style> block; only [data-id] rules are editable.`,
      });
      continue;
    }
    if (!sourceIds.has(id)) {
      raw.push(item.raw);
      issue({
        kind: "kept",
        code: "orphan-style",
        message: `Kept the rule for "${id}" as written; no node has that data-id.`,
      });
      continue;
    }
    const existing = rules.get(id);
    if (existing) {
      issue({
        kind: "normalised",
        code: "merged-rules",
        message: `Merged repeated rules for "${id}".`,
        ...(isValidNodeId(id) ? { nodeId: id } : {}),
      });
    }
    const style = existing ?? draftStyle();
    rules.set(id, style);
    readRuleBody(id, item.body, style, issue);
  }
  return { rules, raw };
}

interface TopLevel {
  readonly source: string;
  readonly styles: string[];
  readonly nodes: P5Child[];
}

function splitTopLevel(html: string): TopLevel {
  const fragment = parseFragment(html, { sourceCodeLocationInfo: true });
  const styles: string[] = [];
  const nodes: P5Child[] = [];
  for (const child of fragment.childNodes) {
    if (isElement(child) && child.tagName === "style") styles.push(textOf(child));
    else nodes.push(child);
  }
  return { source: html, styles, nodes };
}

const dataIdOf = (element: P5Element) =>
  element.attrs.find((attr) => attr.name === "data-id" && !attr.prefix)?.value;

/** Ids of nodes, or with `insideOpaque` every data-id in the source. */
function collectSourceIds(
  nodes: ReadonlyArray<P5Child>,
  insideOpaque: boolean,
  into = new Set<string>(),
) {
  for (const node of nodes) {
    if (!isElement(node)) continue;
    const id = dataIdOf(node);
    if (id !== undefined) into.add(id);
    if (insideOpaque || !OPAQUE_ELEMENTS.has(node.tagName)) {
      collectSourceIds(childNodesOf(node), insideOpaque, into);
    }
  }
  return into;
}

/** The children's source text exactly as written. */
function innerSource(element: P5Element, source: string): string {
  const location = element.sourceCodeLocation;
  if (!location?.startTag) return serialize(element);
  return source.slice(
    location.startTag.endOffset,
    location.endTag?.startOffset ?? location.endOffset,
  );
}

function convertNodes(
  top: TopLevel,
  takenIds: ReadonlySet<string>,
  issue: (issue: DesignFrameIssue) => void,
): { readonly nodes: DesignNode[]; readonly raw: ReadonlyArray<string> } {
  if (top.styles.length > 1) {
    issue({
      kind: "normalised",
      code: "merged-style-blocks",
      message: `Merged ${top.styles.length} <style> blocks into one.`,
    });
  }
  const sourceIds = collectSourceIds(top.nodes, false);
  const sheet = readStyleSheet(top.styles.join("\n"), sourceIds, issue);
  const nextId = makeIdGenerator(new Set([...takenIds, ...collectSourceIds(top.nodes, true)]));
  const seen = new Set<string>();

  const convertElement = (element: P5Element): ElementNode => {
    const original = dataIdOf(element);
    let id: string;
    if (original === undefined) {
      id = nextId();
      issue({
        kind: "normalised",
        code: "assigned-id",
        message: `Gave a <${element.tagName}> the id "${id}".`,
        nodeId: id,
      });
    } else if (!isValidNodeId(original)) {
      id = nextId();
      issue({
        kind: "normalised",
        code: "invalid-id",
        message: `Replaced the invalid id "${original}" with "${id}".`,
        nodeId: id,
      });
    } else if (seen.has(original) || takenIds.has(original)) {
      id = nextId();
      issue({
        kind: "normalised",
        code: "duplicate-id",
        message: `"${original}" was used twice; this copy is now "${id}".`,
        nodeId: id,
      });
    } else {
      id = original;
    }
    seen.add(id);

    const fromSheet = original === undefined ? undefined : sheet.rules.get(original);
    const style = fromSheet ? cloneDraft(fromSheet) : draftStyle();
    const attributes: Record<string, string> = {};
    for (const attr of element.attrs) {
      const name = attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name;
      if (name === "data-id") continue;
      if (name !== "style") {
        attributes[name] = attr.value;
        continue;
      }
      const inline = parseCss(attr.value).items;
      addDeclarations(style, null, null, declarationsOf(inline));
      const leftovers = inline.filter((item) => item.type !== "declaration");
      issue({
        kind: leftovers.length > 0 ? "dropped" : "normalised",
        code: "inline-style-moved",
        message:
          leftovers.length > 0
            ? `Moved the inline style of "${id}" into its rule; ${leftovers.length} unreadable part(s) would be lost.`
            : `Moved the inline style of "${id}" into its rule.`,
        nodeId: id,
      });
    }
    if (element.tagName === "script") {
      issue({
        kind: "kept",
        code: "script",
        message: `Kept <script> "${id}"; prototype mode doesn't run scripts.`,
        nodeId: id,
      });
    } else if (element.tagName === "style") {
      issue({
        kind: "kept",
        code: "unsupported-css",
        message: `Kept the nested <style> "${id}" as an element; only the top-level <style> is editable.`,
        nodeId: id,
      });
    }
    const base = {
      kind: "element" as const,
      id,
      tag: element.tagName,
      attributes,
      style: finishStyle(style),
    };
    return OPAQUE_ELEMENTS.has(element.tagName)
      ? { ...base, children: [], markup: innerSource(element, top.source) }
      : { ...base, children: childNodesOf(element).flatMap(convertChild) };
  };

  const convertChild = (node: P5Child): DesignNode[] => {
    if (isElement(node)) return [convertElement(node)];
    if (node.nodeName === "#text" && "value" in node) return [{ kind: "text", value: node.value }];
    if (node.nodeName === "#comment" && "data" in node)
      return [{ kind: "comment", value: node.data }];
    return [];
  };

  return { nodes: top.nodes.flatMap(convertChild), raw: sheet.raw };
}

export function parseFrameFile(source: string): Result.Result<FrameParse, DesignFrameFileError> {
  const issues: DesignFrameIssue[] = [];
  const issue = (entry: DesignFrameIssue) => issues.push(entry);
  if (/<!doctype|<(?:html|head|body)[\s>]/i.test(source)) {
    issue({
      kind: "normalised",
      code: "document-wrapper",
      message: "Removed the <html>/<head>/<body> wrapper; frame files are fragments.",
    });
    if (/<(?:html|body)\s+[^>]*[^\s>]/i.test(source)) {
      issue({
        kind: "dropped",
        code: "document-wrapper",
        message: "Attributes on <html> or <body> would be lost.",
      });
    }
  }
  const top = splitTopLevel(source);
  const elements = top.nodes.filter(isElement);
  if (elements.length !== 1) {
    return Result.fail(
      new DesignFrameFileError({
        reason: elements.length === 0 ? "no-root-element" : "multiple-root-elements",
        tags: elements.map((element) => element.tagName),
      }),
    );
  }
  for (const node of top.nodes) {
    if (isElement(node)) continue;
    const text = "value" in node ? node.value : "data" in node ? `<!--${node.data}-->` : "";
    if (text.trim() === "") continue;
    issue({
      kind: "dropped",
      code: "top-level-content",
      message: `"${text.trim().slice(0, 40)}" sits outside the root element and would be lost.`,
    });
  }
  const { nodes, raw } = convertNodes({ ...top, nodes: elements }, new Set(), issue);
  const root = nodes[0];
  if (root?.kind !== "element") {
    return Result.fail(new DesignFrameFileError({ reason: "no-root-element", tags: [] }));
  }
  return Result.succeed({ doc: { root, raw: [...raw] }, issues, canRewrite: canRewrite(issues) });
}

/**
 * Parses HTML an agent writes into an existing frame. Ids already in the frame are reassigned.
 * Top-level CSS that isn't a rule for one of these nodes comes back as a "dropped" issue.
 */
export function parseHtmlFragment(
  html: string,
  options: { readonly takenIds: ReadonlySet<string> },
): FragmentParse {
  const issues: DesignFrameIssue[] = [];
  const { nodes, raw: leftovers } = convertNodes(splitTopLevel(html), options.takenIds, (entry) =>
    issues.push(entry),
  );
  // Top-level CSS the model can't hold has no frame to be kept in here.
  const kept = issues.filter((entry) => !(entry.kind === "kept" && entry.nodeId === undefined));
  for (const raw of leftovers) {
    kept.push({
      kind: "dropped",
      code: "unsupported-css",
      message: `"${raw.slice(0, 40)}" isn't a rule for a node in this HTML and wasn't added.`,
    });
  }
  const isBlank = (node: DesignNode | undefined) =>
    node?.kind === "text" && node.value.trim() === "";
  let start = 0;
  let end = nodes.length;
  while (start < end && isBlank(nodes[start])) start += 1;
  while (end > start && isBlank(nodes[end - 1])) end -= 1;
  return { nodes: nodes.slice(start, end), issues: kept };
}

const RAW_TEXT = new Set([
  "style",
  "script",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "noscript",
  "plaintext",
]);

const escapeText = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/\u00a0/g, "&nbsp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
const escapeAttribute = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/\u00a0/g, "&nbsp;")
    .replace(/"/g, "&quot;");

/** HTML for a node and its subtree, without styles. */
function serializeNodeHtml(node: DesignNode, rawText = false): string {
  if (node.kind === "text") return rawText ? node.value : escapeText(node.value);
  if (node.kind === "comment") return `<!--${node.value}-->`;
  const attributes = Object.entries(node.attributes)
    .map(([name, value]) => (value === "" ? ` ${name}` : ` ${name}="${escapeAttribute(value)}"`))
    .join("");
  const open = `<${node.tag} data-id="${node.id}"${attributes}>`;
  if (VOID_ELEMENTS.has(node.tag)) return open;
  if (node.markup !== undefined) return `${open}${node.markup}</${node.tag}>`;
  const childRaw = RAW_TEXT.has(node.tag);
  return `${open}${node.children.map((child) => serializeNodeHtml(child, childRaw)).join("")}</${node.tag}>`;
}

/** The canonical frame file. Also serves one subtree, e.g. `{ root: node, raw: [] }`. */
export function serializeFrameFile(doc: FrameDoc): string {
  const rules: string[] = [];
  walkElements(doc.root, (element) => {
    const rule = emitNodeRule(element.id, element.style);
    if (rule) rules.push(rule);
  });
  const css = [...rules, ...doc.raw].join("\n");
  return `<style>\n${css ? `${css}\n` : ""}</style>\n${serializeNodeHtml(doc.root)}\n`;
}
