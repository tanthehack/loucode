// Reads the project's theme CSS into tokens and modes (ADRs 0008, 0037). Declarations keep
// their offsets so an edit replaces only value text. Custom properties outside the theme base,
// mode scopes and `prefers-color-scheme` blocks are left alone and reported (ADR 0035).
import type {
  DesignModeGroupKey,
  DesignModeKey,
  DesignThemeIssue,
  DesignTokenType,
} from "@t3tools/contracts/designCanvas";

import { parseCss, type CssItem } from "./css.ts";
import { aliasOf, tokenType } from "./tokenTypes.ts";

export interface ThemeSource {
  /** Relative to the checkout. */
  readonly path: string;
  readonly text: string;
  /** An installed design system (ADR 0009). */
  readonly readOnly?: boolean;
}

/**
 * - root: `:root`, `html` or `:host`; theme: `@theme`; mode: a mode's class or attribute scope,
 *   or `@variant <mode>` inside the base; media: a `prefers-color-scheme` block.
 */
export type ThemeBlockKind = "root" | "theme" | "mode" | "media";

export interface ThemeBlock {
  readonly index: number;
  readonly path: string;
  readonly readOnly: boolean;
  readonly kind: ThemeBlockKind;
  /** Null for the base. */
  readonly mode: DesignModeKey | null;
  /** The block's selector or at-rule, as the parser normalised it. */
  readonly prelude: string;
  /** `@theme inline`: Tailwind inlines the values instead of referring to the variables. */
  readonly inline: boolean;
  /** Inside another rule: `:root { @variant dark { … } }`. */
  readonly nested: boolean;
  /**
   * The selector list also names other elements (`:root.dark, .chrome [data-scope]`), so the
   * block can't be removed without changing them.
   */
  readonly shared: boolean;
  readonly start: number;
  readonly end: number;
  readonly bodyStart: number;
  readonly bodyEnd: number;
}

export interface TokenDeclaration {
  readonly name: string;
  readonly value: string;
  readonly path: string;
  readonly block: number;
  readonly mode: DesignModeKey | null;
  /** In a `prefers-color-scheme` block that copies a class or attribute mode. */
  readonly mirror: boolean;
  /** `--name: value;` */
  readonly start: number;
  readonly end: number;
  /** The value text, without a trailing `!important`. */
  readonly valueStart: number;
  readonly valueEnd: number;
}

export interface ThemeToken {
  readonly name: string;
  /** The declaration that wins in each mode that sets one; `null` is the base. */
  readonly values: ReadonlyMap<DesignModeKey | null, TokenDeclaration>;
  /** Every declaration, in cascade order (files in order, then source order). */
  readonly declarations: ReadonlyArray<TokenDeclaration>;
}

export interface ThemeMode {
  readonly key: DesignModeKey;
  readonly group: DesignModeGroupKey;
  /** `dark`, `brand`. */
  readonly label: string;
  readonly kind: "class" | "attribute" | "media";
  /** What turns it on for an element: `.dark`, `[data-theme="brand"]`. Null for a media mode. */
  readonly selector: string | null;
}

export interface ThemeModeGroup {
  readonly key: DesignModeGroupKey;
  readonly label: string;
  readonly kind: "class" | "attribute" | "media";
  /** For attribute groups: `data-theme`. */
  readonly attribute: string | null;
  /** Light and dark: the theme's `@custom-variant dark`, or a mode named dark or light. */
  readonly colorScheme: boolean;
  readonly modes: ReadonlyArray<ThemeMode>;
}

export interface Theme {
  readonly sources: ReadonlyArray<ThemeSource>;
  readonly blocks: ReadonlyArray<ThemeBlock>;
  /** In the order they first appear. */
  readonly tokens: ReadonlyMap<string, ThemeToken>;
  readonly groups: ReadonlyArray<ThemeModeGroup>;
  readonly issues: ReadonlyArray<DesignThemeIssue>;
}

type Condition =
  | { readonly kind: "class"; readonly name: string }
  | { readonly kind: "attribute"; readonly attribute: string; readonly value: string };

/** A block's scope before `prefers-color-scheme` is matched to a mode. */
type Scope =
  | { readonly kind: "base" }
  | { readonly kind: "condition"; readonly condition: Condition }
  | { readonly kind: "scheme"; readonly scheme: "dark" | "light" };

const TOKEN_NAME = /^--[A-Za-z_][A-Za-z0-9_-]*$/;
const NAME = "[A-Za-z_][A-Za-z0-9_-]*";
const VALUE = "[A-Za-z0-9_-]+";
const CONDITION = new RegExp(
  `^(?::root|html|:host|&)?(?:\\.(${NAME})|\\[\\s*(${NAME})\\s*=\\s*(?:"(${VALUE})"|'(${VALUE})'|(${VALUE}))\\s*\\])(?::root)?$`,
);
const BASE = /^(?::root|html|:host)$/;
const HOST_FUNCTION = /^:host\((.+)\)$/;
const SCHEME_MEDIA = /^@media\s*\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)$/i;
const VARIANT = /^@variant\s+([A-Za-z0-9_-]+)$/;
const CUSTOM_VARIANT = /^@custom-variant\s+([A-Za-z0-9_-]+)\s*([\s\S]*?);?$/;
const IMPORTANT = /\s*!\s*important$/i;

const modeKeyOf = (condition: Condition): DesignModeKey =>
  condition.kind === "class" ? `.${condition.name}` : `[${condition.attribute}=${condition.value}]`;

/** `.dark` → class `dark`; `[data-theme=brand]` → attribute; `(prefers-color-scheme: …)` → null. */
export function conditionOfModeKey(key: DesignModeKey): Condition | null {
  const match = CONDITION.exec(key);
  if (!match) return null;
  return match[1] !== undefined
    ? { kind: "class", name: match[1] }
    : { kind: "attribute", attribute: match[2]!, value: (match[3] ?? match[4] ?? match[5])! };
}

export const groupKeyOf = (key: DesignModeKey): DesignModeGroupKey => {
  const condition = conditionOfModeKey(key);
  if (condition === null) return "(prefers-color-scheme)";
  return condition.kind === "class" ? key : `[${condition.attribute}]`;
};

/** What an element needs for the mode: `.dark` or `[data-theme="brand"]`. */
export const selectorOfCondition = (condition: Condition) =>
  condition.kind === "class"
    ? `.${condition.name}`
    : `[${condition.attribute}="${condition.value}"]`;

/** Splits a selector list on its top-level commas. */
export function splitSelectorList(prelude: string): ReadonlyArray<string> {
  const items: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < prelude.length; index += 1) {
    const char = prelude[index];
    if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth -= 1;
    else if (char === "," && depth === 0) {
      items.push(prelude.slice(start, index).trim());
      start = index + 1;
    }
  }
  items.push(prelude.slice(start).trim());
  return items;
}

function conditionOfSelector(item: string): Condition | "base" | null {
  if (BASE.test(item)) return "base";
  const host = HOST_FUNCTION.exec(item)?.[1];
  const match = CONDITION.exec(host ?? item);
  if (!match) return null;
  return match[1] !== undefined
    ? { kind: "class", name: match[1] }
    : { kind: "attribute", attribute: match[2]!, value: (match[3] ?? match[4] ?? match[5])! };
}

/** The mode a `@custom-variant` body selects, e.g. `(&:where(.dark, .dark *))` → `.dark`. */
function conditionOfVariant(body: string): Condition | null {
  const match =
    /\.([A-Za-z_][A-Za-z0-9_-]*)|\[\s*([A-Za-z_][A-Za-z0-9_-]*)\s*=\s*["']?([A-Za-z0-9_-]+)["']?\s*\]/.exec(
      body,
    );
  if (!match || body.slice(0, match.index).includes(":not(")) return null;
  return match[1] !== undefined
    ? { kind: "class", name: match[1] }
    : { kind: "attribute", attribute: match[2]!, value: match[3]! };
}

const hasCustomProperty = (items: ReadonlyArray<CssItem>): boolean =>
  items.some(
    (item) =>
      (item.type === "declaration" && item.property.startsWith("--")) ||
      (item.type === "other" && item.raw.startsWith("--")) ||
      (item.type === "block" && hasCustomProperty(item.body)),
  );

const sameCondition = (a: Condition, b: Condition) => modeKeyOf(a) === modeKeyOf(b);

interface RawBlock {
  readonly path: string;
  readonly readOnly: boolean;
  readonly kind: ThemeBlockKind;
  readonly scope: Scope;
  readonly item: Extract<CssItem, { type: "block" }>;
  readonly inline: boolean;
  readonly nested: boolean;
  readonly shared: boolean;
  /** `@variant <name>` through a `@custom-variant`: a mode whatever it sets. */
  readonly fromVariant: boolean;
}

interface FileScan {
  readonly blocks: RawBlock[];
  readonly issues: Array<{ code: DesignThemeIssue["code"]; message: string; offset: number }>;
}

/** Line numbers for offsets in one text. */
function lineIndex(text: string) {
  const starts = [0];
  for (let index = text.indexOf("\n"); index !== -1; index = text.indexOf("\n", index + 1)) {
    starts.push(index + 1);
  }
  return (offset: number) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle]! <= offset) low = middle;
      else high = middle - 1;
    }
    return low + 1;
  };
}

function collectVariants(items: ReadonlyArray<CssItem>, into: Map<string, Condition>) {
  for (const item of items) {
    if (item.type === "block" && item.prelude.startsWith("@layer")) {
      collectVariants(item.body, into);
      continue;
    }
    const text = item.type === "other" ? item.raw : item.type === "block" ? item.raw : null;
    const match = text === null ? null : CUSTOM_VARIANT.exec(text);
    if (!match) continue;
    const condition = conditionOfVariant(match[2]!);
    if (condition && !into.has(match[1]!)) into.set(match[1]!, condition);
  }
}

function scanFile(
  source: ThemeSource,
  items: ReadonlyArray<CssItem>,
  variants: ReadonlyMap<string, Condition>,
): FileScan {
  const scan: FileScan = { blocks: [], issues: [] };
  const readOnly = source.readOnly === true;
  const report = (code: DesignThemeIssue["code"], message: string, offset: number) =>
    scan.issues.push({ code, message, offset });
  const addBlock = (block: Omit<RawBlock, "path" | "readOnly">) => {
    scan.blocks.push({ ...block, path: source.path, readOnly });
    checkBody(block.item, block.scope);
  };

  const checkBody = (block: Extract<CssItem, { type: "block" }>, scope: Scope) => {
    for (const item of block.body) {
      if (item.type === "other" && item.raw.startsWith("--")) {
        if (/^--[A-Za-z0-9_-]*\*\s*:/.test(item.raw)) {
          report("namespace-reset", `\`${item.raw}\` is kept as written.`, item.start);
        } else {
          report("unsupported-name", `\`${item.raw}\` can't be edited here.`, item.start);
        }
      } else if (item.type === "declaration" && item.property.startsWith("--")) {
        if (!TOKEN_NAME.test(item.property)) {
          report("unsupported-name", `\`${item.property}\` can't be edited here.`, item.start);
        }
      } else if (item.type === "block") {
        nested(item, scope);
      }
    }
  };

  const nested = (item: Extract<CssItem, { type: "block" }>, parent: Scope) => {
    const variant = VARIANT.exec(item.prelude)?.[1];
    const scheme = SCHEME_MEDIA.exec(item.prelude)?.[1]?.toLowerCase() as
      | "dark"
      | "light"
      | undefined;
    const selector = item.prelude.startsWith("&") ? conditionOfSelector(item.prelude) : null;
    let scope: Scope | null = null;
    if (variant !== undefined) {
      const condition = variants.get(variant);
      if (condition) scope = { kind: "condition", condition };
      else if (variant === "dark" || variant === "light")
        scope = { kind: "scheme", scheme: variant };
    } else if (scheme !== undefined) {
      scope = { kind: "scheme", scheme };
    } else if (selector !== null && selector !== "base") {
      scope = { kind: "condition", condition: selector };
    }
    if (scope === null || parent.kind !== "base") {
      if (hasCustomProperty(item.body)) {
        report(
          "conditional-value",
          scope === null
            ? `Tokens under \`${item.prelude}\` are kept as written.`
            : `Tokens under \`${item.prelude}\` inside a mode are kept as written.`,
          item.start,
        );
      }
      return;
    }
    addBlock({
      kind: scope.kind === "condition" ? "mode" : "media",
      scope,
      item,
      inline: false,
      nested: true,
      shared: false,
      fromVariant: variant !== undefined,
    });
  };

  const visit = (list: ReadonlyArray<CssItem>, media: "dark" | "light" | null) => {
    for (const item of list) {
      if (item.type !== "block") continue;
      const { prelude } = item;
      if (prelude.startsWith("@layer")) {
        visit(item.body, media);
        continue;
      }
      if (/^@theme\b/.test(prelude) && media === null) {
        addBlock({
          kind: "theme",
          scope: { kind: "base" },
          item,
          inline: /\binline\b/.test(prelude),
          nested: false,
          shared: false,
          fromVariant: false,
        });
        continue;
      }
      const scheme = SCHEME_MEDIA.exec(prelude)?.[1]?.toLowerCase() as "dark" | "light" | undefined;
      if (scheme !== undefined && media === null) {
        visit(item.body, scheme);
        continue;
      }
      if (prelude.startsWith("@")) {
        if (!prelude.startsWith("@custom-variant") && hasCustomProperty(item.body)) {
          report(
            "conditional-value",
            `Tokens under \`${prelude}\` are kept as written.`,
            item.start,
          );
        }
        continue;
      }
      const selectors = splitSelectorList(prelude).map((selector) =>
        conditionOfSelector(media === null ? selector : selector.replace(/:not\([^()]*\)/g, "")),
      );
      const chosen =
        selectors.find((selector) => selector !== null && selector !== "base") ??
        selectors.find((selector) => selector === "base");
      if (chosen === undefined || chosen === null || (media !== null && chosen !== "base")) {
        if (hasCustomProperty(item.body)) {
          report(
            "unrecognised-scope",
            `Tokens set in \`${prelude}\` are kept as written; it isn't the theme base or a mode.`,
            item.start,
          );
        }
        continue;
      }
      const shared = selectors.some((selector) =>
        chosen === "base"
          ? selector !== "base"
          : selector === null || selector === "base" || !sameCondition(selector, chosen),
      );
      const scope: Scope =
        media !== null
          ? { kind: "scheme", scheme: media }
          : chosen === "base"
            ? { kind: "base" }
            : { kind: "condition", condition: chosen };
      addBlock({
        kind: media !== null ? "media" : chosen === "base" ? "root" : "mode",
        scope,
        item,
        inline: false,
        nested: false,
        shared,
        fromVariant: false,
      });
    }
  };

  visit(items, null);
  return scan;
}

const LABEL_OF_SCHEME = { dark: "dark", light: "light" } as const;

const labelOf = (condition: Condition) =>
  condition.kind === "class" ? condition.name : condition.value;

/**
 * Parses theme files, in cascade order (later files win), into tokens, modes and issues.
 * `prefers-color-scheme` blocks belong to the mode `@custom-variant dark` (or `light`) names,
 * else to a mode called dark (or light); with neither they are a mode of their own.
 */
export function parseTheme(sources: ReadonlyArray<ThemeSource>): Theme {
  const parsed = sources.map((source) => ({ source, css: parseCss(source.text) }));
  const variants = new Map<string, Condition>();
  for (const { css } of parsed) collectVariants(css.items, variants);

  const issues: DesignThemeIssue[] = [];
  const raws: RawBlock[] = [];
  const scanned: Array<{ path: string; lineAt: (offset: number) => number }> = [];
  const lines = new Map<string, (offset: number) => number>();
  for (const { source, css } of parsed) {
    const lineAt = lineIndex(source.text);
    lines.set(source.path, lineAt);
    if (css.unterminated) {
      issues.push({
        code: "unterminated-css",
        message: "The file ends inside a block or comment.",
        path: source.path,
        line: lineAt(source.text.length),
      });
    }
    const scan = scanFile(source, css.items, variants);
    raws.push(...scan.blocks);
    scanned.push({ path: source.path, lineAt });
    for (const issue of scan.issues) {
      issues.push({
        code: issue.code,
        message: issue.message,
        path: source.path,
        line: lineAt(issue.offset),
      });
    }
  }

  // A class or attribute scope is a mode when it sets a token the base has, comes from a
  // `@custom-variant`, or is still empty (just added). Others are a component's own variables.
  const baseNames = new Set(
    raws.flatMap((raw) =>
      raw.scope.kind === "base"
        ? raw.item.body.flatMap((item) => (item.type === "declaration" ? [item.property] : []))
        : [],
    ),
  );
  const isMode = (raw: RawBlock) =>
    raw.fromVariant ||
    raw.item.body.every((item) => item.type === "comment") ||
    raw.item.body.some((item) => item.type === "declaration" && baseNames.has(item.property));
  const kept = raws.filter((raw) => {
    if (raw.scope.kind !== "condition" || isMode(raw)) return true;
    if (hasCustomProperty(raw.item.body)) {
      issues.push({
        code: "unrecognised-scope",
        message: `Tokens set in \`${raw.item.prelude}\` are kept as written; it isn't the theme base or a mode.`,
        path: raw.path,
        line: scanned.find((file) => file.path === raw.path)!.lineAt(raw.item.start),
      });
    }
    return false;
  });

  const conditions: Condition[] = [];
  for (const raw of kept) {
    if (raw.scope.kind !== "condition") continue;
    const { condition } = raw.scope;
    if (!conditions.some((known) => sameCondition(known, condition))) conditions.push(condition);
  }
  const schemeModes = new Map<"dark" | "light", DesignModeKey>();
  const schemeTarget = (scheme: "dark" | "light"): { key: DesignModeKey; mirror: boolean } => {
    const variant = variants.get(scheme);
    const condition =
      (variant && conditions.find((known) => sameCondition(known, variant))) ??
      conditions.find((known) => labelOf(known) === LABEL_OF_SCHEME[scheme]);
    if (condition) {
      schemeModes.set(scheme, modeKeyOf(condition));
      return { key: modeKeyOf(condition), mirror: true };
    }
    const key: DesignModeKey = `(prefers-color-scheme: ${scheme})`;
    schemeModes.set(scheme, key);
    return { key, mirror: false };
  };

  const blocks: ThemeBlock[] = [];
  const declarations: TokenDeclaration[] = [];
  const modeOrder: DesignModeKey[] = [];
  for (const raw of kept) {
    const target =
      raw.scope.kind === "base"
        ? { key: null, mirror: false }
        : raw.scope.kind === "condition"
          ? { key: modeKeyOf(raw.scope.condition), mirror: false }
          : schemeTarget(raw.scope.scheme);
    if (target.key !== null && !modeOrder.includes(target.key)) modeOrder.push(target.key);
    const index = blocks.length;
    blocks.push({
      index,
      path: raw.path,
      readOnly: raw.readOnly,
      kind: raw.kind,
      mode: target.key,
      prelude: raw.item.prelude,
      inline: raw.inline,
      nested: raw.nested,
      shared: raw.shared,
      start: raw.item.start,
      end: raw.item.end,
      bodyStart: raw.item.bodyStart,
      bodyEnd: raw.item.bodyEnd,
    });
    for (const item of raw.item.body) {
      if (item.type !== "declaration" || !TOKEN_NAME.test(item.property)) continue;
      const important = IMPORTANT.exec(item.value);
      const value = important ? item.value.slice(0, important.index) : item.value;
      if (value.length === 0) continue;
      declarations.push({
        name: item.property,
        value,
        path: raw.path,
        block: index,
        mode: target.key,
        mirror: target.mirror,
        start: item.start,
        end: item.end,
        valueStart: item.valueStart,
        valueEnd: item.valueStart + value.length,
      });
    }
  }

  // Not `Map.groupBy`: the web app's TypeScript lib predates it.
  const byName = new Map<string, TokenDeclaration[]>();
  for (const declaration of declarations) {
    const list = byName.get(declaration.name);
    if (list) list.push(declaration);
    else byName.set(declaration.name, [declaration]);
  }
  const tokens = new Map<string, ThemeToken>();
  for (const [name, list] of byName) {
    tokens.set(name, { name, values: winners(list, blocks), declarations: list });
  }

  for (const token of tokens.values()) {
    for (const [mode, winner] of token.values) {
      if (winner.mirror) continue;
      for (const declaration of token.declarations) {
        if (!declaration.mirror || declaration.mode !== mode) continue;
        if (normalise(declaration.value) === normalise(winner.value)) continue;
        issues.push({
          code: "mirror-differs",
          message: `\`${token.name}\` is \`${declaration.value}\` here but \`${winner.value}\` in \`${mode}\`.`,
          path: declaration.path,
          line: lines.get(declaration.path)!(declaration.start),
        });
      }
    }
  }

  return { sources, blocks, tokens, groups: modeGroups(modeOrder, schemeModes, variants), issues };
}

const normalise = (value: string) => value.replace(/\s+/g, " ").trim();

/**
 * Per mode, the declaration that applies: a scope beats its `prefers-color-scheme` copy, a plain
 * rule beats `@theme` (Tailwind puts `@theme` in an earlier layer), and later beats earlier.
 */
function winners(
  list: ReadonlyArray<TokenDeclaration>,
  blocks: ReadonlyArray<ThemeBlock>,
): ReadonlyMap<DesignModeKey | null, TokenDeclaration> {
  const rank = (declaration: TokenDeclaration) =>
    (declaration.mirror ? 0 : 2) + (blocks[declaration.block]!.kind === "theme" ? 0 : 1);
  const best = new Map<DesignModeKey | null, TokenDeclaration>();
  for (const declaration of list) {
    const current = best.get(declaration.mode);
    if (current === undefined || rank(declaration) >= rank(current)) {
      best.set(declaration.mode, declaration);
    }
  }
  return best;
}

function modeGroups(
  order: ReadonlyArray<DesignModeKey>,
  schemeModes: ReadonlyMap<"dark" | "light", DesignModeKey>,
  variants: ReadonlyMap<string, Condition>,
): ReadonlyArray<ThemeModeGroup> {
  const schemeKeys = new Set(schemeModes.values());
  for (const scheme of ["dark", "light"] as const) {
    const variant = variants.get(scheme);
    if (variant) schemeKeys.add(modeKeyOf(variant));
  }
  const groups = new Map<DesignModeGroupKey, ThemeModeGroup>();
  for (const key of order) {
    const condition = conditionOfModeKey(key);
    const groupKey = groupKeyOf(key);
    const mode: ThemeMode = {
      key,
      group: groupKey,
      label: condition === null ? key.slice(23, -1) : labelOf(condition),
      kind: condition === null ? "media" : condition.kind,
      selector: condition === null ? null : selectorOfCondition(condition),
    };
    const group = groups.get(groupKey);
    groups.set(groupKey, {
      key: groupKey,
      label:
        condition === null
          ? "color scheme"
          : condition.kind === "class"
            ? condition.name
            : condition.attribute.replace(/^data-/, ""),
      kind: mode.kind,
      attribute: condition?.kind === "attribute" ? condition.attribute : null,
      colorScheme: (group?.colorScheme ?? false) || condition === null || schemeKeys.has(key),
      modes: [...(group?.modes ?? []), mode],
    });
  }
  return [...groups.values()];
}

export const findMode = (theme: Theme, key: DesignModeKey) =>
  theme.groups.flatMap((group) => group.modes).find((mode) => mode.key === key);

/** The declaration a token uses in a mode: the mode's own, else the base. */
export function tokenDeclaration(
  theme: Theme,
  name: string,
  mode: DesignModeKey | null,
): TokenDeclaration | undefined {
  const token = theme.tokens.get(name);
  return token?.values.get(mode) ?? token?.values.get(null);
}

/**
 * A token's final value in a mode, following aliases (`var(--x)`), with the names it passed
 * through. Null when a name is missing (and has no fallback) or the aliases loop.
 */
export function resolveToken(
  theme: Theme,
  name: string,
  mode: DesignModeKey | null,
): { readonly value: string; readonly chain: ReadonlyArray<string> } | null {
  const chain: string[] = [];
  let current = name;
  while (true) {
    if (chain.includes(current)) return null;
    chain.push(current);
    const declaration = tokenDeclaration(theme, current, mode);
    if (declaration === undefined) return null;
    const alias = aliasOf(declaration.value);
    if (alias === null) return { value: declaration.value, chain };
    if (!theme.tokens.has(alias.target) && alias.fallback !== null) {
      return { value: alias.fallback, chain };
    }
    current = alias.target;
  }
}

/** A token's type, from its namespace, else its base value, following aliases. */
export function themeTokenType(theme: Theme, name: string): DesignTokenType {
  const seen = new Set<string>();
  const typeOf = (current: string): DesignTokenType | null => {
    if (seen.has(current)) return null;
    seen.add(current);
    const token = theme.tokens.get(current);
    const declaration = token?.values.get(null) ?? token?.declarations[0];
    return declaration === undefined ? null : tokenType(current, declaration.value, typeOf);
  };
  return typeOf(name) ?? "other";
}
