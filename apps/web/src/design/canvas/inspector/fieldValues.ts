// How a CSS value from the inspector's view model maps onto a control and back: a number field
// with its unit, the padding pair, X and Y out of `inset`, opacity as a percent.
import { SHORTHANDS } from "@t3tools/design-core/cascade";
import type { FieldView } from "@t3tools/design-core/inspector";

export interface Length {
  readonly amount: number;
  /** `px`, `%`, `rem`, or empty for a bare number (`line-height: 1.5`, `z-index: 2`). */
  readonly unit: string;
}

const LENGTH = /^(-?(?:\d+\.?\d*|\.\d+))([a-z%]*)$/i;

/** A plain number with an optional unit; anything else (a token, `auto`, `calc()`) is null. */
export function parseLength(value: string | null | undefined): Length | null {
  const match = value == null ? null : LENGTH.exec(value.trim());
  if (!match) return null;
  return { amount: Number(match[1]), unit: match[2]!.toLowerCase() };
}

/** Rounded to two places, the way the inspector shows and writes numbers. */
const tidy = (amount: number) => Math.round(amount * 100) / 100;

export function formatLength(amount: number, unit: string): string {
  return `${tidy(amount)}${unit}`;
}

/**
 * What a number field shows. Unset reads as empty with the field's default unit; a value the
 * field can't show as a number is `text`, which the field shows in a text input instead.
 */
export type NumberDisplay =
  | { readonly kind: "number"; readonly amount: number | null; readonly unit: string }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "mixed" };

export function numberDisplay(
  value: string | null,
  options: { readonly mixed: boolean; readonly unit: string },
): NumberDisplay {
  if (options.mixed) return { kind: "mixed" };
  if (value === null) return { kind: "number", amount: null, unit: options.unit };
  const length = parseLength(value);
  if (length === null) return { kind: "text", text: value };
  // `0` is a length in any unit; keep the field's.
  const unit = length.unit === "" && length.amount === 0 ? options.unit : length.unit;
  return { kind: "number", amount: length.amount, unit };
}

export interface Sides {
  readonly top: string;
  readonly right: string;
  readonly bottom: string;
  readonly left: string;
}

/** A box shorthand's four sides, or null for a form the controls can't split. */
function boxSides(shorthand: "padding" | "inset" | "border-radius", value: string | null) {
  if (value === null) return null;
  const sides = SHORTHANDS[shorthand]!.expand(value);
  if (!sides) return null;
  const [top, right, bottom, left] = sides as [string, string, string, string];
  return { top, right, bottom, left } satisfies Sides;
}

/**
 * Padding as Paper shows it: one vertical and one horizontal field when the sides pair up,
 * else all four. Each field lists the longhands it writes.
 */
export type PaddingRows =
  | {
      readonly kind: "pair";
      readonly vertical: string;
      readonly horizontal: string;
    }
  | { readonly kind: "sides"; readonly sides: Sides };

export function paddingRows(value: string | null): PaddingRows | null {
  if (value === null) return { kind: "pair", vertical: "0", horizontal: "0" };
  const sides = boxSides("padding", value);
  if (!sides) return null;
  return sides.top === sides.bottom && sides.left === sides.right
    ? { kind: "pair", vertical: sides.top, horizontal: sides.left }
    : { kind: "sides", sides };
}

export const PADDING_LONGHANDS = {
  vertical: ["padding-top", "padding-bottom"],
  horizontal: ["padding-left", "padding-right"],
  top: ["padding-top"],
  right: ["padding-right"],
  bottom: ["padding-bottom"],
  left: ["padding-left"],
} as const;

/** X and Y of a positioned node: its `left` and `top`, read through `inset`. */
export function insetPosition(value: string | null): { readonly x: string; readonly y: string } {
  const sides = boxSides("inset", value);
  return { x: sides?.left ?? "auto", y: sides?.top ?? "auto" };
}

/** Opacity as a 0–100 slider value. Unset is fully opaque. */
export function opacityPercent(value: string | null): number | null {
  if (value === null) return 100;
  const length = parseLength(value);
  if (!length) return null;
  const percent =
    length.unit === "%" ? length.amount : length.unit === "" ? length.amount * 100 : NaN;
  return Number.isFinite(percent) ? Math.min(100, Math.max(0, tidy(percent))) : null;
}

/** What the slider writes: `opacity: 0.5`, or removed at fully opaque when nothing else sets it. */
export const opacityValue = (percent: number) => `${tidy(percent / 100)}`;

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** The colour picker edits hex; tokens, `rgb()` and the rest stay text. */
export function hexColor(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (!HEX.test(trimmed)) return null;
  const digits = trimmed.slice(1).toLowerCase();
  return `#${digits.length === 3 ? [...digits].map((digit) => digit + digit).join("") : digits}`;
}

/** `display` as the Layout toggle shows it. */
export function layoutMode(field: FieldView | undefined): "block" | "flex" | "grid" | "mixed" {
  if (!field || field.mixed) return field?.mixed ? "mixed" : "block";
  const value = field.value?.trim().toLowerCase() ?? "";
  if (value === "flex" || value === "inline-flex") return "flex";
  if (value === "grid" || value === "inline-grid") return "grid";
  return "block";
}
