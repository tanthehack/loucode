// Token collections (ADR 0037): automatic by name, regrouped by design.json's overrides.
// Automatic: a Tailwind namespace (`--color-*`, `--radius-*`), else a name prefix three or more
// tokens share (`--sidebar-*`), else the token's type, so shadcn's `--primary`, `--card`, …
// land together in "Colour".
import type { DesignTokenType } from "@t3tools/contracts/designCanvas";

import type { CollectionOverride } from "./designFile.ts";
import { themeTokenType, type Theme } from "./theme.ts";
import { namespaceType, tailwindNamespace } from "./tokenTypes.ts";

export interface TokenCollection {
  readonly id: string;
  readonly name: string;
  /** In theme order. */
  readonly tokens: ReadonlyArray<string>;
  /** Derived from names, with no override naming it. */
  readonly automatic: boolean;
}

const NAMES: Readonly<Record<string, string>> = {
  color: "Colour",
  font: "Font",
  text: "Text",
  "font-weight": "Font weight",
  tracking: "Letter spacing",
  leading: "Line height",
  breakpoint: "Breakpoints",
  container: "Containers",
  spacing: "Spacing",
  radius: "Radius",
  shadow: "Shadow",
  "inset-shadow": "Inset shadow",
  "drop-shadow": "Drop shadow",
  "text-shadow": "Text shadow",
  blur: "Blur",
  perspective: "Perspective",
  aspect: "Aspect ratio",
  ease: "Easing",
  animate: "Animation",
  size: "Size",
  number: "Number",
  other: "Other",
};

const BY_TYPE: Readonly<Record<DesignTokenType, string>> = {
  color: "color",
  length: "size",
  number: "number",
  font: "font",
  shadow: "shadow",
  other: "other",
};

const PREFIX_MINIMUM = 3;

const prefixOf = (name: string) => /^--([A-Za-z0-9]+)-/.exec(name)?.[1]?.toLowerCase() ?? null;

const nameOf = (id: string) =>
  NAMES[id] ?? id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, " ");

function prefixCounts(names: Iterable<string>): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const name of names) {
    if (tailwindNamespace(name) !== null) continue;
    const prefix = prefixOf(name);
    if (prefix !== null) counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
  }
  return counts;
}

function automaticId(
  name: string,
  counts: ReadonlyMap<string, number>,
  type: () => DesignTokenType,
): string {
  const found = tailwindNamespace(name);
  if (found !== null && (found.key !== "" || type() === namespaceType(found.namespace))) {
    return found.namespace;
  }
  const prefix = prefixOf(name);
  if (prefix !== null && (counts.get(prefix) ?? 0) >= PREFIX_MINIMUM) return prefix;
  return BY_TYPE[type()];
}

/** Each token's automatic collection id. */
function automaticCollections(theme: Theme): ReadonlyMap<string, string> {
  const counts = prefixCounts(theme.tokens.keys());
  return new Map(
    [...theme.tokens.keys()].map((name) => [
      name,
      automaticId(name, counts, () => themeTokenType(theme, name)),
    ]),
  );
}

/** The automatic collection a token not in the theme yet would join. */
export function automaticCollectionFor(theme: Theme, name: string, type: DesignTokenType): string {
  return automaticId(name, prefixCounts([...theme.tokens.keys(), name]), () => type);
}

/** The collections the Tokens view lists: overrides first, in their order, then the automatic ones. */
export function themeCollections(
  theme: Theme,
  overrides: ReadonlyArray<CollectionOverride> = [],
): ReadonlyArray<TokenCollection> {
  const assigned = new Map<string, string>();
  for (const override of overrides) {
    for (const name of override.tokens ?? []) {
      if (theme.tokens.has(name) && !assigned.has(name)) assigned.set(name, override.id);
    }
  }
  const automatic = automaticCollections(theme);
  const members = new Map<string, string[]>(overrides.map((override) => [override.id, []]));
  for (const name of theme.tokens.keys()) {
    const id = assigned.get(name) ?? automatic.get(name)!;
    members.set(id, [...(members.get(id) ?? []), name]);
  }
  return [...members].map(([id, tokens]) => {
    const override = overrides.find((candidate) => candidate.id === id);
    return {
      id,
      name: override?.name ?? nameOf(id),
      tokens,
      automatic: override === undefined,
    };
  });
}
