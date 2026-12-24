// How one node's rule resolves at a view (a width and an optional forced state), and where each
// value comes from. It mirrors the CSS the emitter writes: a state block beats a plain block
// (`[data-id]:hover` is more specific than `[data-id]`), and among equals the later block, the
// larger breakpoint, wins. `!important` beats both.
import type { DesignStyleState, DesignStyleTarget } from "@t3tools/contracts/designCanvas";

import { isSameTarget, type Declaration, type NodeStyle, type StyleBlock } from "./model.ts";

/** What the canvas is showing: one live width, with a state forced on the selection or not. */
export interface StyleView {
  readonly width: number;
  readonly state: DesignStyleState | null;
}

type BlockTarget = Pick<StyleBlock, "breakpoint" | "state">;

export const blockOf = (target: DesignStyleTarget): BlockTarget => ({
  breakpoint: target.breakpoint ?? null,
  state: target.state ?? null,
});

const targetOf = (block: BlockTarget): DesignStyleTarget => ({
  ...(block.breakpoint === null ? {} : { breakpoint: block.breakpoint }),
  ...(block.state === null ? {} : { state: block.state }),
});

export const appliesAt = (block: BlockTarget, view: StyleView) =>
  (block.breakpoint === null || block.breakpoint <= view.width) &&
  (block.state === null || block.state === view.state);

/** Negative when `a` loses to `b` wherever both apply. */
const comparePrecedence = (a: BlockTarget, b: BlockTarget) =>
  (a.state === null ? 0 : 1) - (b.state === null ? 0 : 1) ||
  (a.breakpoint ?? 0) - (b.breakpoint ?? 0);

/** Splits a value on top-level spaces or commas, leaving `var(…)`, `calc(…)` and strings whole. */
function splitTopLevel(value: string, separator: "space" | "comma"): string[] {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  let quote: string | null = null;
  for (const char of value) {
    if (quote !== null) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === "(") depth += 1;
    else if (char === ")") depth = Math.max(0, depth - 1);
    const splits = depth === 0 && (separator === "comma" ? char === "," : /\s/.test(char));
    if (splits) {
      if (current.trim() !== "") parts.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  if (current.trim() !== "") parts.push(current.trim());
  return parts;
}

const IMPORTANT = /\s*!\s*important\s*$/i;
const isImportant = (value: string) => IMPORTANT.test(value);
const withoutImportant = (value: string) => value.replace(IMPORTANT, "");

/** A declared shorthand split into its longhands, or null when the controls can't split it. */
export function expandShorthand(shorthand: string, value: string): ReadonlyArray<string> | null {
  const spec = SHORTHANDS[shorthand];
  return spec === undefined || isImportant(value) ? null : spec.expand(value);
}

/**
 * A shorthand the inspector reads through: a field showing `padding-top` also sees `padding`.
 * `expand` returns null for a form the controls can't split, which the CSS tab still shows.
 */
export interface Shorthand {
  readonly longhands: ReadonlyArray<string>;
  /** Each longhand's initial value, used for sides a shorthand leaves out. */
  readonly initial: ReadonlyArray<string>;
  readonly expand: (value: string) => ReadonlyArray<string> | null;
  readonly collapse: (values: ReadonlyArray<string>) => string;
}

const box = (longhands: ReadonlyArray<string>, initial: string): Shorthand => ({
  longhands,
  initial: longhands.map(() => initial),
  expand: (value) => {
    const parts = splitTopLevel(value, "space");
    if (parts.length < 1 || parts.length > 4 || parts.some((part) => part.includes("/"))) {
      return null;
    }
    const [top, right = top, bottom = top, left = right] = parts as [string, ...string[]];
    return [top, right, bottom, left];
  },
  collapse: ([top, right, bottom, left]) =>
    top === right && right === bottom && bottom === left
      ? top!
      : top === bottom && right === left
        ? `${top} ${right}`
        : right === left
          ? `${top} ${right} ${bottom}`
          : `${top} ${right} ${bottom} ${left}`,
});

const BORDER_STYLES = new Set([
  "none",
  "hidden",
  "dotted",
  "dashed",
  "solid",
  "double",
  "groove",
  "ridge",
  "inset",
  "outset",
]);
const BORDER_WIDTH = /^(thin|medium|thick|0|-?[\d.]+[a-z]+|calc\(.*\))$/i;
const NUMBER = /^-?[\d.]+$/;
const SIMPLE_BACKGROUND = /url\(|gradient\(|image-set\(|^none$/i;

export const SHORTHANDS: Readonly<Record<string, Shorthand>> = {
  padding: box(["padding-top", "padding-right", "padding-bottom", "padding-left"], "0"),
  inset: box(["top", "right", "bottom", "left"], "auto"),
  "border-radius": box(
    [
      "border-top-left-radius",
      "border-top-right-radius",
      "border-bottom-right-radius",
      "border-bottom-left-radius",
    ],
    "0",
  ),
  gap: {
    longhands: ["row-gap", "column-gap"],
    initial: ["normal", "normal"],
    expand: (value) => {
      const parts = splitTopLevel(value, "space");
      if (parts.length < 1 || parts.length > 2) return null;
      return [parts[0]!, parts[1] ?? parts[0]!];
    },
    collapse: ([row, column]) => (row === column ? row! : `${row} ${column}`),
  },
  border: {
    longhands: ["border-width", "border-style", "border-color"],
    initial: ["medium", "none", "currentcolor"],
    expand: (value) => {
      let width: string | undefined;
      let style: string | undefined;
      let color: string | undefined;
      for (const part of splitTopLevel(value, "space")) {
        if (style === undefined && BORDER_STYLES.has(part.toLowerCase())) style = part;
        else if (width === undefined && BORDER_WIDTH.test(part)) width = part;
        else if (color === undefined) color = part;
        else return null;
      }
      return [width ?? "medium", style ?? "none", color ?? "currentcolor"];
    },
    collapse: (values) => values.join(" "),
  },
  background: {
    longhands: ["background-color"],
    initial: ["transparent"],
    expand: (value) =>
      splitTopLevel(value, "space").length === 1 && !SIMPLE_BACKGROUND.test(value.trim())
        ? [value.trim()]
        : null,
    collapse: ([color]) => color!,
  },
  flex: {
    longhands: ["flex-grow", "flex-shrink", "flex-basis"],
    initial: ["0", "1", "auto"],
    expand: (value) => {
      const parts = splitTopLevel(value, "space");
      const [first, second, third] = parts;
      if (parts.length === 1) {
        if (first === "auto") return ["1", "1", "auto"];
        if (first === "none") return ["0", "0", "auto"];
        return NUMBER.test(first!) ? [first!, "1", "0%"] : ["1", "1", first!];
      }
      if (parts.length === 2 && NUMBER.test(first!)) {
        return NUMBER.test(second!) ? [first!, second!, "0%"] : [first!, "1", second!];
      }
      if (parts.length === 3 && NUMBER.test(first!) && NUMBER.test(second!)) {
        return [first!, second!, third!];
      }
      return null;
    },
    collapse: (values) => values.join(" "),
  },
};

const SHORTHAND_OF: ReadonlyMap<string, string> = new Map(
  Object.entries(SHORTHANDS).flatMap(([name, shorthand]) =>
    shorthand.longhands.map((longhand) => [longhand, name] as const),
  ),
);

/** The shorthand that also sets this longhand, if the inspector reads through one. */
export const shorthandOf = (longhand: string) => SHORTHAND_OF.get(longhand);

/** Where a property's value at a view comes from. */
export interface Resolved {
  /** Null when it was written in a form the controls can't split, e.g. `border-radius: 4px / 8px`. */
  readonly value: string | null;
  readonly important: boolean;
  /** The block it comes from. */
  readonly from: DesignStyleTarget;
  /** The declaration that set it, as written. */
  readonly declaration: Declaration;
}

function resolveLonghand(style: NodeStyle, property: string, view: StyleView): Resolved | null {
  const shorthand = shorthandOf(property);
  const blocks = style.blocks.filter((block) => appliesAt(block, view)).toSorted(comparePrecedence);
  let winner: Resolved | null = null;
  for (const block of blocks) {
    for (const declaration of block.declarations) {
      let value: string | null;
      if (declaration.property === property) {
        value = withoutImportant(declaration.value);
      } else if (shorthand !== undefined && declaration.property === shorthand) {
        const spec = SHORTHANDS[shorthand]!;
        const expanded = spec.expand(withoutImportant(declaration.value));
        value = expanded ? expanded[spec.longhands.indexOf(property)]! : null;
      } else {
        continue;
      }
      const important = isImportant(declaration.value);
      if (winner?.important && !important) continue;
      winner = { value, important, from: targetOf(block), declaration };
    }
  }
  return winner;
}

/**
 * The value a property has at a view, and where it comes from. Null when nothing sets it. A
 * shorthand (`padding`) resolves side by side and comes back collapsed (`8px 16px`); `from` is
 * then the block that set the winning value of its most specific side.
 */
export function resolveProperty(
  style: NodeStyle,
  property: string,
  view: StyleView,
): Resolved | null {
  const spec = SHORTHANDS[property];
  if (spec === undefined) return resolveLonghand(style, property, view);
  const sides = spec.longhands.map((longhand) => resolveLonghand(style, longhand, view));
  const set = sides.filter((side): side is Resolved => side !== null);
  if (set.length === 0) return null;
  const top = set.toSorted((a, b) => comparePrecedence(blockOf(a.from), blockOf(b.from))).at(-1)!;
  const values = sides.map((side, index) => (side ? side.value : spec.initial[index]!));
  return {
    value: values.some((value) => value === null) ? null : spec.collapse(values as string[]),
    important: set.some((side) => side.important),
    from: top.from,
    declaration: top.declaration,
  };
}

/**
 * set: the target sets it and it shows. inherited: a block under the target sets it (Base, a
 * smaller breakpoint, the plain block of a state). shadowed: a block that beats the target sets
 * it, so an edit here won't show at this width. unset: nothing in the rule sets it.
 */
export type ValueStatus = "set" | "inherited" | "shadowed" | "unset";

const declares = (style: NodeStyle, target: DesignStyleTarget, property: string) => {
  const { breakpoint, state } = blockOf(target);
  const block = style.blocks.find((entry) => isSameTarget(entry, breakpoint, state));
  const family = new Set([
    property,
    ...(SHORTHANDS[property]?.longhands ?? []),
    ...[shorthandOf(property)].filter((name) => name !== undefined),
  ]);
  return block?.declarations.some((declaration) => family.has(declaration.property)) === true;
};

export function valueStatus(
  style: NodeStyle,
  property: string,
  view: StyleView,
  target: DesignStyleTarget,
): ValueStatus {
  const resolved = resolveProperty(style, property, view);
  if (resolved === null) return "unset";
  const from = blockOf(resolved.from);
  const at = blockOf(target);
  if (isSameTarget(from, at.breakpoint, at.state)) return "set";
  if (declares(style, target, property)) return "shadowed";
  return comparePrecedence(from, at) < 0 ? "inherited" : "shadowed";
}

/**
 * The value a property inherits at a target from the blocks under it, ignoring the target's own
 * block. Removing the target's declaration falls back to this.
 */
export function inheritedValue(
  style: NodeStyle,
  property: string,
  target: DesignStyleTarget,
): Resolved | null {
  const at = blockOf(target);
  const below: NodeStyle = {
    ...style,
    blocks: style.blocks.filter((block) => !isSameTarget(block, at.breakpoint, at.state)),
  };
  return resolveProperty(below, property, { width: at.breakpoint ?? 0, state: at.state });
}
