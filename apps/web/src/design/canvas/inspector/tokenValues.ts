// Tokens in inspector fields (ADR 0037): a `var(--x)` value is a token chip naming the token
// and its value in the node's modes; detaching writes that value; the picker offers the tokens
// whose type fits the property. Frame files use the theme's own names (`var(--x)`); only the
// canvas renderer adds the `--lc-` namespace.
import type { DesignModeKey, DesignTokenEdit } from "@t3tools/contracts/designCanvas";
import { themeTokenType, type Theme } from "@t3tools/design-core/theme";
import { aliasOf, tokenTypesForProperty } from "@t3tools/design-core/tokenTypes";

/** `var(--x)` → `--x`. Null for any other value, including `calc(var(--x) * 2)`. */
function tokenOf(value: string | null): string | null {
  return value === null ? null : (aliasOf(value)?.target ?? null);
}

/**
 * A token's final value with these modes on, weakest first, following aliases the way the
 * frame's sheet does: each step reads the strongest mode that sets it, else the base. Null when
 * a name is missing or the aliases loop.
 */
export function resolveTokenIn(
  theme: Theme,
  name: string,
  modes: ReadonlyArray<DesignModeKey>,
): string | null {
  const seen = new Set<string>();
  let current = name;
  while (!seen.has(current)) {
    seen.add(current);
    const token = theme.tokens.get(current);
    if (token === undefined) return null;
    let declaration = token.values.get(null);
    for (const mode of modes) declaration = token.values.get(mode) ?? declaration;
    if (declaration === undefined) return null;
    const alias = aliasOf(declaration.value);
    if (alias === null) return declaration.value;
    if (!theme.tokens.has(alias.target) && alias.fallback !== null) return alias.fallback;
    current = alias.target;
  }
  return null;
}

export interface TokenChip {
  readonly name: string;
  /** The value in the node's modes; null when the token is missing from the theme. */
  readonly resolved: string | null;
}

/** The chip a field shows for a token value, or null for a value that isn't one. */
export function tokenChip(
  theme: Theme,
  value: string | null,
  modes: ReadonlyArray<DesignModeKey>,
): TokenChip | null {
  const name = tokenOf(value);
  return name === null ? null : { name, resolved: resolveTokenIn(theme, name, modes) };
}

/** What "Detach" writes: the token's value in the node's modes. Null when it can't resolve. */
export const detachedValue = (
  theme: Theme,
  value: string | null,
  modes: ReadonlyArray<DesignModeKey>,
) => tokenChip(theme, value, modes)?.resolved ?? null;

/** The value a field writes for a picked token. */
export const tokenValue = (name: string) => `var(${name})`;

/** The tokens a property's picker offers, in theme order. */
export function tokensForProperty(theme: Theme, property: string): ReadonlyArray<string> {
  const types = tokenTypesForProperty(property);
  return [...theme.tokens.keys()].filter((name) => types.has(themeTokenType(theme, name)));
}

/** Names matching what's typed, with or without the dashes. */
export function filterTokens(names: ReadonlyArray<string>, query: string): ReadonlyArray<string> {
  const needle = query.trim().toLowerCase().replace(/^-+/, "");
  return needle === "" ? names : names.filter((name) => name.toLowerCase().includes(needle));
}

const PREFIXES: ReadonlyArray<readonly [RegExp, string]> = [
  [/color$|^fill$|^stroke$|^background(-color)?$/, "--color-"],
  [/^font-family$|^font$/, "--font-"],
  [/^font-size$/, "--text-"],
  [/^font-weight$/, "--font-weight-"],
  [/shadow$/, "--shadow-"],
  [/radius$/, "--radius-"],
  [/^(padding|margin|gap|row-gap|column-gap|inset|top|right|bottom|left)/, "--spacing-"],
];

/** Where a new token's name starts, by the property it comes from: `--color-` for a colour. */
export function tokenNamePrefix(property: string): string {
  return PREFIXES.find(([pattern]) => pattern.test(property))?.[1] ?? "--";
}

/** What's typed as a token name, with the dashes added when left off. */
export const normalizeTokenName = (input: string) => {
  const trimmed = input.trim();
  return trimmed.startsWith("--") ? trimmed : `--${trimmed.replace(/^-+/, "")}`;
};

const TOKEN_NAME = /^--[A-Za-z_][A-Za-z0-9_-]*$/;

/** Why a name can't be used for a new token, or null when it can. */
export function tokenNameProblem(theme: Theme, input: string): string | null {
  const name = normalizeTokenName(input);
  if (name === "--") return "Give the token a name.";
  if (!TOKEN_NAME.test(name) || name.length > 128) {
    return "Use letters, numbers, dashes and underscores, starting with a letter.";
  }
  if (name.endsWith("-")) return "Finish the name.";
  if (theme.tokens.has(name)) return `There's already a token called ${name}.`;
  return null;
}

/** Makes a token from a field's value; without a collection it joins the one its name implies. */
export function createTokenEdit(
  input: string,
  value: string,
  collection: string | null,
): DesignTokenEdit {
  return {
    type: "createToken",
    name: normalizeTokenName(input),
    value,
    ...(collection === null ? {} : { collection }),
  };
}
