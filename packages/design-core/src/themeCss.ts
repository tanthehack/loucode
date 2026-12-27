// The theme as CSS for drawing frames (ADRs 0007, 0037). The theme's own selectors (`:root.dark`,
// `@variant dark`, `@theme`) don't work in a frame's shadow root, so each mode becomes a rule on
// its class or attribute, which any element in the frame can carry: the frame's root for a frame
// mode, a child for an element mode. On the canvas tokens get the `--lc-` namespace.
import type { DesignModeKey } from "@t3tools/contracts/designCanvas";

import { toCanvasCss, type FrameCssTarget } from "./frameCss.ts";
import { tokenRefs } from "./model.ts";
import type { Theme, TokenDeclaration } from "./theme.ts";

const rule = (
  selector: string,
  declarations: ReadonlyArray<TokenDeclaration>,
  canvas: boolean,
  indent = "",
) => {
  const lines = declarations.map((declaration) =>
    canvas
      ? `${indent}  ${toCanvasCss(declaration.name)}: ${toCanvasCss(declaration.value)};`
      : `${indent}  ${declaration.name}: ${declaration.value};`,
  );
  return `${indent}${selector} {\n${lines.join("\n")}\n${indent}}`;
};

/**
 * Every token: the base on the frame host (or `:root`), then a rule per mode. `prefers-color-
 * scheme` copies of a mode are left out; a theme with only `prefers-color-scheme` keeps it as a
 * media query, unless `media` pins it: listed modes apply, others don't ("preview as dark").
 */
export function emitThemeCss(
  theme: Theme,
  target: FrameCssTarget,
  options: { readonly media?: ReadonlyArray<DesignModeKey> } = {},
): string {
  const canvas = target === "canvas";
  const host = canvas ? ":host" : ":root";
  const tokens = [...theme.tokens.values()];
  const modes = theme.groups.flatMap((group) => group.modes);
  const valuesIn = (mode: string | null) =>
    tokens.flatMap((token) => {
      const declaration = token.values.get(mode);
      return declaration === undefined ? [] : [declaration];
    });

  const rules = [rule(host, valuesIn(null), canvas)];
  const selectors = modes.flatMap((mode) => (mode.selector === null ? [] : [mode.selector]));
  // A value built from other tokens is computed where it's declared, so an element that turns a
  // mode on declares it again to pick up the mode's values. Values a mode sets itself are left
  // to that mode's rule.
  const derived = valuesIn(null).filter(
    (declaration) =>
      tokenRefs(declaration.value).length > 0 &&
      !modes.some((mode) => theme.tokens.get(declaration.name)!.values.has(mode.key)),
  );
  if (selectors.length > 0 && derived.length > 0) {
    rules.push(rule(selectors.join(", "), derived, canvas));
  }
  for (const mode of modes) {
    const values = valuesIn(mode.key);
    if (mode.selector !== null) rules.push(rule(mode.selector, values, canvas));
    else if (options.media === undefined)
      rules.push(`@media ${mode.key} {\n${rule(host, values, canvas, "  ")}\n}`);
    else if (options.media.includes(mode.key)) rules.push(rule(host, values, canvas));
  }
  return rules.join("\n");
}
