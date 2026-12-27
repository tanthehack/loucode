// The theme as the client holds it: the server's snapshot (theme files + design.json, one
// revision), live `theme` events applied as splices, and design.json regrouping (ADR 0037).
import type { DesignThemeSnapshot } from "@t3tools/contracts";
import { themeCollections, type TokenCollection } from "@t3tools/design-core/collections";
import {
  decodeDesignFile,
  type CollectionOverride,
  type DesignFile,
} from "@t3tools/design-core/designFile";
import { parseTheme, type Theme } from "@t3tools/design-core/theme";
import { applySplices } from "@t3tools/design-core/themeEdits";
import * as Result from "effect/Result";

import type { DesignThemeEvent } from "../canvasSource";

const DESIGN_JSON_PATH = "design/design.json";

/** What the Tokens view and the canvas read: the parsed theme with its collections. */
export interface DerivedTheme {
  readonly theme: Theme;
  /** Null when design.json is missing or can't be read. */
  readonly designFile: DesignFile | null;
  readonly designFileError: string | null;
  readonly collections: ReadonlyArray<TokenCollection>;
}

export function deriveTheme(snapshot: DesignThemeSnapshot): DerivedTheme {
  const theme = parseTheme(
    snapshot.files.flatMap((file) =>
      file.text === null
        ? []
        : [{ path: file.path, text: file.text, readOnly: file.origin === "package" }],
    ),
  );
  const decoded = snapshot.designJson === null ? null : decodeDesignFile(snapshot.designJson);
  const designFile = decoded !== null && Result.isSuccess(decoded) ? decoded.success : null;
  const designFileError =
    snapshot.designJsonError ??
    (decoded !== null && Result.isFailure(decoded) ? "design/design.json can't be read." : null);
  return withDesignFile(theme, designFile, designFileError);
}

export const withDesignFile = (
  theme: Theme,
  designFile: DesignFile | null,
  designFileError: string | null = null,
): DerivedTheme => ({
  theme,
  designFile,
  designFileError,
  collections: themeCollections(theme, designFile?.collections ?? []),
});

export type ThemeEventResult =
  | { readonly kind: "ignore" }
  | { readonly kind: "applied"; readonly snapshot: DesignThemeSnapshot }
  | { readonly kind: "reread" };

const themesOf = (designJson: string | null) => {
  const decoded = designJson === null ? null : decodeDesignFile(designJson);
  const themes = decoded !== null && Result.isSuccess(decoded) ? decoded.success.themes : undefined;
  return themes === undefined ? null : themes.join("\n");
};

/**
 * A `theme` event against the snapshot held. Splices apply only on top of `revision - 1`; anything
 * else (a gap, a splice that doesn't fit, a changed theme file list) means reading the theme again.
 */
export function applyThemeEvent(
  held: DesignThemeSnapshot,
  event: Omit<DesignThemeEvent, "type">,
): ThemeEventResult {
  if (event.revision <= held.revision) return { kind: "ignore" };
  if (event.revision !== held.revision + 1 || event.splices === undefined) {
    return { kind: "reread" };
  }
  let designJson = held.designJson;
  const files = [...held.files];
  for (const change of event.splices) {
    if (change.path === DESIGN_JSON_PATH) {
      const applied = applySplices(designJson ?? "", change.splices);
      if (Result.isFailure(applied)) return { kind: "reread" };
      designJson = applied.success.text;
      continue;
    }
    const index = files.findIndex((file) => file.path === change.path);
    const file = files[index];
    if (file === undefined || file.text === null) return { kind: "reread" };
    const applied = applySplices(file.text, change.splices);
    if (Result.isFailure(applied)) return { kind: "reread" };
    files[index] = { ...file, text: applied.success.text };
  }
  if (event.designJson !== undefined) designJson = event.designJson;
  // Confirming or changing the theme file list changes which files the server reads.
  if (themesOf(designJson) !== themesOf(held.designJson)) return { kind: "reread" };
  const { designJsonError: _, ...rest } = held;
  return {
    kind: "applied",
    snapshot: {
      ...(designJson === held.designJson ? held : rest),
      revision: event.revision,
      designJson,
      files,
    },
  };
}

// Regrouping (ADR 0037): design.json overrides only; the theme CSS is not touched.

export const designFileOrEmpty = (file: DesignFile | null): DesignFile => file ?? { version: 1 };

/** Overrides without the named tokens; an override left with no name and no tokens goes. */
function withoutTokens(
  overrides: ReadonlyArray<CollectionOverride>,
  names: ReadonlySet<string>,
): ReadonlyArray<CollectionOverride> {
  return overrides.flatMap((override) => {
    if (!override.tokens?.some((name) => names.has(name))) return [override];
    const tokens = override.tokens.filter((name) => !names.has(name));
    if (tokens.length === 0 && override.name === undefined) return [];
    return [{ ...override, tokens }];
  });
}

/** Renames a collection; an automatic one gets an override with its id. */
export function renameCollection(file: DesignFile, id: string, name: string): DesignFile {
  const overrides = file.collections ?? [];
  const exists = overrides.some((override) => override.id === id);
  return {
    ...file,
    collections: exists
      ? overrides.map((override) => (override.id === id ? { ...override, name } : override))
      : [...overrides, { id, name }],
  };
}

/**
 * Moves tokens into a collection. A token going back to the automatic collection its name puts
 * it in only leaves its override, so the collection order doesn't change.
 */
export function moveTokens(
  file: DesignFile,
  collections: ReadonlyArray<TokenCollection>,
  names: ReadonlyArray<string>,
  automaticIdOf: (name: string) => string,
  toId: string,
): DesignFile {
  const moving = new Set(names);
  const overrides = withoutTokens(file.collections ?? [], moving);
  const target = collections.find((collection) => collection.id === toId);
  const listed = overrides.some((override) => override.id === toId);
  const adding = names.filter(
    (name) => listed || !target?.automatic || automaticIdOf(name) !== toId,
  );
  if (adding.length === 0) return { ...file, collections: overrides };
  return {
    ...file,
    collections: listed
      ? overrides.map((override) =>
          override.id === toId
            ? { ...override, tokens: [...(override.tokens ?? []), ...adding] }
            : override,
        )
      : [...overrides, { id: toId, tokens: adding }],
  };
}

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56) || "collection";

/** A new collection, with an id no collection has yet, holding the given tokens. */
export function createCollection(
  file: DesignFile,
  collections: ReadonlyArray<TokenCollection>,
  name: string,
  names: ReadonlyArray<string> = [],
): { readonly file: DesignFile; readonly id: string } {
  const taken = new Set([
    ...collections.map((collection) => collection.id),
    ...(file.collections ?? []).map((override) => override.id),
  ]);
  const base = slug(name);
  let id = base;
  for (let suffix = 2; taken.has(id); suffix += 1) id = `${base}-${suffix}`;
  const overrides = withoutTokens(file.collections ?? [], new Set(names));
  return {
    id,
    file: { ...file, collections: [...overrides, { id, name, tokens: [...names] }] },
  };
}

/** Saves the theme files the server found, in cascade order, so they're confirmed. */
export const confirmThemeFiles = (file: DesignFile, paths: ReadonlyArray<string>): DesignFile => ({
  ...file,
  themes: [...paths],
});
