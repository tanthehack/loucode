// What kind of value a token holds (ADR 0037): from its Tailwind namespace first, then from its
// value. Pickers offer a property only the tokens of the types that fit it.
import { DESIGN_TOKEN_TYPES, type DesignTokenType } from "@t3tools/contracts/designCanvas";

import { tokenRefs } from "./model.ts";

/** Tailwind v4's theme namespaces. Longest first, so `--font-weight-*` isn't read as `--font-*`. */
const NAMESPACES: ReadonlyArray<readonly [string, DesignTokenType]> = [
  ["inset-shadow", "shadow"],
  ["drop-shadow", "shadow"],
  ["text-shadow", "shadow"],
  ["font-weight", "number"],
  ["breakpoint", "length"],
  ["perspective", "length"],
  ["container", "length"],
  ["tracking", "length"],
  ["leading", "number"],
  ["spacing", "length"],
  ["animate", "other"],
  ["radius", "length"],
  ["shadow", "shadow"],
  ["aspect", "other"],
  ["color", "color"],
  ["blur", "length"],
  ["ease", "other"],
  ["font", "font"],
  ["text", "length"],
];

/** Tailwind's per-size companions: `--text-xs--line-height`. */
const COMPANIONS: Readonly<Record<string, DesignTokenType>> = {
  "line-height": "number",
  "font-weight": "number",
  "letter-spacing": "length",
};

/**
 * `--color-primary` → `{ namespace: "color", key: "primary" }`. A bare name (`--radius`) has key
 * "": only `--spacing` is one of Tailwind's, so for others the value decides.
 */
export function tailwindNamespace(
  name: string,
): { readonly namespace: string; readonly key: string } | null {
  const body = name.slice(2);
  for (const [namespace] of NAMESPACES) {
    if (body === namespace) return { namespace, key: "" };
    if (body.startsWith(`${namespace}-`))
      return { namespace, key: body.slice(namespace.length + 1) };
  }
  return null;
}

/** The type a Tailwind namespace holds. */
export const namespaceType = (namespace: string): DesignTokenType =>
  NAMESPACES.find(([candidate]) => candidate === namespace)?.[1] ?? "other";

function typeOfName(name: string): DesignTokenType | null {
  const found = tailwindNamespace(name);
  if (found === null || (found.key === "" && found.namespace !== "spacing")) return null;
  const companion = /--([a-z-]+)$/.exec(found.key)?.[1];
  if (companion !== undefined && found.key.includes("--")) return COMPANIONS[companion] ?? "other";
  return namespaceType(found.namespace);
}

const NAMED_COLORS = new Set(
  (
    "transparent currentcolor aliceblue antiquewhite aqua aquamarine azure beige bisque black " +
    "blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral " +
    "cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen " +
    "darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon " +
    "darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink " +
    "deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro " +
    "ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo " +
    "ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan " +
    "lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen " +
    "lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen " +
    "magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen " +
    "mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream " +
    "mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid " +
    "palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum " +
    "powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown " +
    "seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen " +
    "steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen"
  ).split(" "),
);

const COLOR_FUNCTION = /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/i;
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
/** shadcn's Tailwind v3 themes store bare HSL channels: `222.2 84% 4.9%`. */
const HSL_CHANNELS = /^-?\d*\.?\d+(?:deg)?\s+\d*\.?\d+%\s+\d*\.?\d+%(?:\s*\/\s*\d*\.?\d+%?)?$/;
const NUMBER = /^-?\d*\.?\d+$/;
const LENGTH_UNIT =
  /-?\d*\.?\d+(px|rem|em|%|ch|ex|lh|rlh|vw|vh|vmin|vmax|svh|lvh|dvh|svw|lvw|dvw|cqw|cqh|cqi|cqb|cqmin|cqmax|pt|pc|in|cm|mm|q)\b/i;
const LENGTH = new RegExp(`^${LENGTH_UNIT.source}$`, "i");
const MATH = /^(calc|min|max|clamp)\(/i;
const GENERIC_FONTS =
  /(^|,)\s*(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|ui-rounded|-apple-system|BlinkMacSystemFont|emoji|math)\s*(,|$)/i;
const ALIAS = /^var\(\s*(--[A-Za-z0-9_-]+)\s*(?:,([\s\S]*))?\)$/;

/** The token a value is an alias of: `var(--blue-500)` → `--blue-500`. Null for any other value. */
export function aliasOf(
  value: string,
): { readonly target: string; readonly fallback: string | null } | null {
  const trimmed = value.trim();
  const match = ALIAS.exec(trimmed);
  if (!match || closingParen(trimmed, 3) !== trimmed.length - 1) return null;
  return { target: match[1]!, fallback: match[2]?.trim() || null };
}

function closingParen(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    else if (text[index] === ")" && --depth === 0) return index;
  }
  return -1;
}

type ResolveType = (name: string) => DesignTokenType | null;

/** The type a value looks like. `resolve` gives the type of a token it refers to. */
function typeOfValue(raw: string, resolve: ResolveType = () => null): DesignTokenType {
  const value = raw.replace(/\s*!important$/i, "").trim();
  const alias = aliasOf(value);
  if (alias !== null) {
    return (
      resolve(alias.target) ?? (alias.fallback ? typeOfValue(alias.fallback, resolve) : "other")
    );
  }
  const lower = value.toLowerCase();
  if (HEX.test(value) || COLOR_FUNCTION.test(value) || NAMED_COLORS.has(lower)) return "color";
  if (HSL_CHANNELS.test(value)) return "color";
  if (value.split(/\s+/).every((part) => LENGTH.test(part) || part === "0")) {
    return value === "0" ? "number" : "length";
  }
  if (NUMBER.test(value)) return "number";
  if (MATH.test(value)) {
    const referred = tokenRefs(value).map(resolve);
    if (LENGTH_UNIT.test(value) || referred.includes("length")) return "length";
    return "number";
  }
  if (isShadow(value)) return "shadow";
  if (/^["']/.test(value) || GENERIC_FONTS.test(value)) return "font";
  return "other";
}

const SHADOW_OFFSETS = /^(inset\s+)?-?\d*\.?\d+(px|rem|em)?\s+-?\d*\.?\d+(px|rem|em)?\s/;

/** Every layer starts with two offsets and has a colour: `0 1px 2px rgb(0 0 0 / 5%)`. */
const isShadow = (value: string) =>
  value.split(/,(?![^(]*\))/).every((layer) => {
    const trimmed = layer.trim();
    return (
      SHADOW_OFFSETS.test(`${trimmed} `) &&
      (/#|var\(|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i.test(trimmed) ||
        trimmed.split(/\s+/).some((word) => NAMED_COLORS.has(word.toLowerCase())))
    );
  });

/** A token's type: its Tailwind namespace, else what its value looks like. */
export function tokenType(name: string, value: string, resolve?: ResolveType): DesignTokenType {
  return typeOfName(name) ?? typeOfValue(value, resolve);
}

const ALL: ReadonlySet<DesignTokenType> = new Set(DESIGN_TOKEN_TYPES);
const only = (...types: ReadonlyArray<DesignTokenType>): ReadonlySet<DesignTokenType> =>
  new Set(types);

const COLOR = only("color");
const LENGTH_TYPES = only("length");
const NUMBER_TYPES = only("number");

const PROPERTY_TYPES: Readonly<Record<string, ReadonlySet<DesignTokenType>>> = {
  color: COLOR,
  "background-color": COLOR,
  "border-color": COLOR,
  "outline-color": COLOR,
  "text-decoration-color": COLOR,
  "caret-color": COLOR,
  "accent-color": COLOR,
  "column-rule-color": COLOR,
  fill: COLOR,
  stroke: COLOR,
  background: only("color", "other"),
  "background-image": only("other"),
  border: only("color", "length"),
  outline: only("color", "length"),
  "box-shadow": only("shadow"),
  "text-shadow": only("shadow"),
  "font-family": only("font"),
  font: only("font", "length"),
  "font-weight": NUMBER_TYPES,
  "line-height": only("number", "length"),
  opacity: NUMBER_TYPES,
  "z-index": NUMBER_TYPES,
  order: NUMBER_TYPES,
  "flex-grow": NUMBER_TYPES,
  "flex-shrink": NUMBER_TYPES,
  "aspect-ratio": only("number", "other"),
  transition: only("other"),
  "transition-timing-function": only("other"),
  "animation-timing-function": only("other"),
  animation: only("other"),
};

const LENGTH_PROPERTY =
  /^(width|height|min-width|min-height|max-width|max-height|inline-size|block-size|padding.*|margin.*|gap|row-gap|column-gap|inset.*|top|right|bottom|left|border(-[a-z]+)*-(width|radius)|border-radius|outline-width|outline-offset|font-size|letter-spacing|word-spacing|text-indent|flex-basis|translate|scroll-margin.*|scroll-padding.*)$/;

/** The token types a picker offers for a property. Custom properties and unknown ones take any. */
export function tokenTypesForProperty(property: string): ReadonlySet<DesignTokenType> {
  if (property.startsWith("--")) return ALL;
  if (/^border(-[a-z]+)*-color$/.test(property)) return COLOR;
  return PROPERTY_TYPES[property] ?? (LENGTH_PROPERTY.test(property) ? LENGTH_TYPES : ALL);
}
