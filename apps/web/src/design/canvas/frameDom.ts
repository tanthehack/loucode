// Draws one frame into an open shadow root (ADR 0007). The DOM is built from the model, never
// from HTML text, and anything that could run code in the app's origin is left out: frames come
// from files agents write, and the app holds the user's server connection.
import type {
  DesignFrameHeight,
  DesignModeKey,
  DesignNodeId,
  DesignStyleState,
} from "@t3tools/contracts/designCanvas";
import {
  CANVAS_CONTAINER_NAME,
  FORCE_STATE_ATTRIBUTE,
  emitFrameCss,
  emitTokenCss,
} from "@t3tools/design-core/frameCss";
import type { ElementNode, FrameDoc } from "@t3tools/design-core/model";
import type { Theme } from "@t3tools/design-core/theme";
import { emitThemeCss } from "@t3tools/design-core/themeCss";

// `all: initial` resets the app's inherited look; custom properties survive it, which is why
// tokens are namespaced. The root's min-height ties with a node rule and loses by sheet order.
const BASE_CSS = `:host {
  all: initial;
  display: block;
  overflow: clip;
  background: #fff;
  content-visibility: auto;
  container-name: ${CANVAS_CONTAINER_NAME};
}
:host > :where(*) {
  min-height: 100%;
}`;

const SVG_NS = "http://www.w3.org/2000/svg";

/** Drawn as an empty <template> so the node keeps its place and id but does nothing. */
const BLOCKED_TAGS: ReadonlySet<string> = new Set([
  "script",
  "base",
  "meta",
  "link",
  "object",
  "embed",
  "frame",
  "frameset",
  "portal",
]);
// autoplay would keep the canvas repainting.
const DROPPED_ATTRIBUTES: ReadonlySet<string> = new Set([
  "autofocus",
  "autoplay",
  "data-id",
  FORCE_STATE_ATTRIBUTE,
]);
const URL_ATTRIBUTES: ReadonlySet<string> = new Set([
  "href",
  "xlink:href",
  "src",
  "action",
  "formaction",
  "poster",
  "data",
]);

/** False for event handlers, `javascript:` URLs, and attributes the canvas owns or can't allow. */
export function isSafeAttribute(name: string, value: string): boolean {
  const lower = name.toLowerCase();
  if (lower.startsWith("on") || DROPPED_ATTRIBUTES.has(lower)) return false;
  // Browsers ignore control characters and spaces in a URL scheme.
  const scheme = value.replace(/[\u0000-\u0020]/g, "").toLowerCase();
  return !(URL_ATTRIBUTES.has(lower) && scheme.startsWith("javascript:"));
}

function sheetOf(css: string): CSSStyleSheet {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return sheet;
}

let baseSheet: CSSStyleSheet | null = null;
const frameSheets = new WeakMap<ShadowRoot, CSSStyleSheet>();

/** One sheet of token values shared by every frame; replacing its text restyles them all. */
export const createTokenSheet = () => sheetOf("");

export const writeTokenSheet = (
  sheet: CSSStyleSheet,
  tokens: { readonly [name: string]: string },
) => sheet.replaceSync(emitTokenCss(tokens, "canvas"));

/** The project's theme, each mode on its own selector; `media` pins system-only modes. */
export const writeThemeSheet = (
  sheet: CSSStyleSheet,
  theme: Theme,
  media: ReadonlyArray<DesignModeKey>,
) => sheet.replaceSync(emitThemeCss(theme, "canvas", { media }));

/** The host's size from page.json. A hugging frame can't be a size container, so no `cqh`. */
export function frameHostStyle(width: number, height: DesignFrameHeight) {
  const hugs = height === "auto";
  return {
    width: `${width}px`,
    height: hugs ? "auto" : `${height}px`,
    containerType: hugs ? "inline-size" : "size",
    containIntrinsicSize: hugs ? `${width}px auto 480px` : `${width}px ${height}px`,
  } as const;
}

export interface ForcedState {
  readonly nodeId: DesignNodeId;
  readonly state: DesignStyleState;
}

export function renderFrame(
  host: HTMLElement,
  doc: FrameDoc | null,
  tokenSheet: CSSStyleSheet,
  forceStates: ReadonlyArray<ForcedState> = [],
): ShadowRoot {
  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  let sheet = frameSheets.get(root);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    frameSheets.set(root, sheet);
  }
  sheet.replaceSync(doc ? emitFrameCss(doc, "canvas") : "");
  baseSheet ??= sheetOf(BASE_CSS);
  root.adoptedStyleSheets = [baseSheet, tokenSheet, sheet];
  root.replaceChildren(...(doc ? [buildElement(doc.root)] : []));
  const forced = new Map<string, string[]>();
  for (const { nodeId, state } of forceStates) {
    forced.set(nodeId, [...(forced.get(nodeId) ?? []), state]);
  }
  for (const [nodeId, states] of forced) {
    findNodeElement(root, nodeId)?.setAttribute(FORCE_STATE_ATTRIBUTE, states.join(" "));
  }
  return root;
}

/** Node ids are `[A-Za-z0-9_-]`, so they need no escaping in the selector. */
export const findNodeElement = (root: ShadowRoot, nodeId: string) =>
  root.querySelector(`[data-id="${nodeId}"]`);

function buildElement(node: ElementNode): Element {
  const blocked = BLOCKED_TAGS.has(node.tag);
  const tag = blocked ? "template" : node.tag;
  const element =
    tag === "svg" ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  element.setAttribute("data-id", node.id);
  if (blocked) return element;
  for (const [name, value] of Object.entries(node.attributes)) {
    if (isSafeAttribute(name, value)) setAttributeIfValid(element, name, value);
  }
  if (tag === "iframe") element.setAttribute("sandbox", "");
  if (node.markup !== undefined) {
    element.append(...parseOpaqueMarkup(node.tag, node.markup));
    return element;
  }
  const parent = element instanceof HTMLTemplateElement ? element.content : element;
  for (const child of node.children) {
    if (child.kind === "text") parent.append(child.value);
    else if (child.kind === "comment") parent.append(document.createComment(child.value));
    else parent.append(buildElement(child));
  }
  return element;
}

function setAttributeIfValid(element: Element, name: string, value: string) {
  try {
    element.setAttribute(name, value);
  } catch {
    // The model allows attribute names the DOM API rejects; such an attribute isn't drawn.
  }
}

/** An <svg>'s inner markup, parsed inert in a <template> and cleaned before it's adopted. */
function parseOpaqueMarkup(tag: string, markup: string): ReadonlyArray<Node> {
  const template = document.createElement("template");
  template.innerHTML = `<${tag}>${markup}</${tag}>`;
  const wrapper = template.content.firstElementChild;
  if (!wrapper) return [];
  for (const element of wrapper.querySelectorAll("*")) {
    if (BLOCKED_TAGS.has(element.localName.toLowerCase())) {
      element.remove();
      continue;
    }
    for (const name of element.getAttributeNames()) {
      if (!isSafeAttribute(name, element.getAttribute(name) ?? "")) element.removeAttribute(name);
    }
  }
  return [...wrapper.childNodes];
}
