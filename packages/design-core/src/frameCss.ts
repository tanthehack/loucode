// The one CSS emitter for drawing frames (ADR 0007). The canvas draws each frame in its own
// shadow root, so breakpoints query the frame (`@container`) and tokens get a namespace the app's
// theme can't reach (ADR 0019). Play mode and export draw a frame as a whole document, so
// breakpoints become `@media` and the CSS stays as written.
import { emitNodeRule, type NodeRuleOptions } from "./css.ts";
import { walkElements, type FrameDoc, type NodeStyle } from "./model.ts";

export type FrameCssTarget = "canvas" | "document";

/** `--surface` in a frame file is `--lc-surface` on the canvas. */
const CANVAS_TOKEN_PREFIX = "--lc-";
/** The container name each canvas frame's host carries; node breakpoints query it. */
export const CANVAS_CONTAINER_NAME = "lc-frame";
/** Lists the states forced on a node, e.g. `data-lc-force="hover active"`. */
export const FORCE_STATE_ATTRIBUTE = "data-lc-force";

const CUSTOM_PROPERTY = /(?<![\w-])--(?=[A-Za-z_])/g;
const VIEWPORT_UNIT = /(?<![\w.-])(\d*\.?\d+)[dsl]?(vh|vw|vmin|vmax)\b/g;
const CONTAINER_UNIT = { vh: "cqh", vw: "cqw", vmin: "cqmin", vmax: "cqmax" } as const;
const ROOT_SELECTOR = /:root\b/g;

/**
 * Rewrites CSS text for a frame in a shadow root: custom properties get the canvas namespace,
 * viewport units measure the frame, and `:root` means the frame's host.
 */
export function toCanvasCss(css: string): string {
  return css
    .replace(CUSTOM_PROPERTY, CANVAS_TOKEN_PREFIX)
    .replace(
      VIEWPORT_UNIT,
      (_, amount: string, unit: keyof typeof CONTAINER_UNIT) => `${amount}${CONTAINER_UNIT[unit]}`,
    )
    .replace(ROOT_SELECTOR, ":host");
}

const toCanvasStyle = (style: NodeStyle): NodeStyle => ({
  blocks: style.blocks.map((block) => ({
    ...block,
    declarations: block.declarations.map((declaration) => ({
      property: toCanvasCss(declaration.property),
      value: toCanvasCss(declaration.value),
    })),
  })),
  raw: style.raw.map(toCanvasCss),
});

const CANVAS_RULE_OPTIONS: NodeRuleOptions = {
  containerName: CANVAS_CONTAINER_NAME,
  forceStateAttribute: FORCE_STATE_ATTRIBUTE,
};

/** A frame's stylesheet: one rule per node in tree order, then the CSS kept as written. */
export function emitFrameCss(doc: FrameDoc, target: FrameCssTarget): string {
  const canvas = target === "canvas";
  const rules: string[] = [];
  walkElements(doc.root, (element) => {
    const rule = canvas
      ? emitNodeRule(element.id, toCanvasStyle(element.style), "container", CANVAS_RULE_OPTIONS)
      : emitNodeRule(element.id, element.style, "media");
    if (rule) rules.push(rule);
  });
  for (const raw of doc.raw) rules.push(canvas ? toCanvasCss(raw) : raw);
  return rules.join("\n");
}

/** The project's token values (`{ "--surface": "#fff" }`) as one rule for the target. */
export function emitTokenCss(
  tokens: { readonly [name: string]: string },
  target: FrameCssTarget,
): string {
  const canvas = target === "canvas";
  const lines = Object.entries(tokens)
    .filter(([name]) => name.startsWith("--"))
    .map(([name, value]) =>
      canvas ? `  ${toCanvasCss(name)}: ${toCanvasCss(value)};` : `  ${name}: ${value};`,
    );
  return `${canvas ? ":host" : ":root"} {\n${lines.join("\n")}\n}`;
}
