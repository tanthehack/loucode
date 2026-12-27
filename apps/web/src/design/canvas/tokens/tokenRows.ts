// What the Tokens table shows: modes as columns, collections and tokens as rows, and each cell's
// value in its mode (ADR 0037).
import type { DesignModeKey, DesignTokenType } from "@t3tools/contracts/designCanvas";
import type { TokenCollection } from "@t3tools/design-core/collections";
import { tokenRefs, type ElementNode, type FrameDoc } from "@t3tools/design-core/model";
import { nodeModes } from "@t3tools/design-core/modes";
import {
  resolveToken,
  themeTokenType,
  type Theme,
  type ThemeModeGroup,
  type TokenDeclaration,
} from "@t3tools/design-core/theme";
import { aliasOf } from "@t3tools/design-core/tokenTypes";

export interface TokenColumn {
  /** "base" or the mode key. */
  readonly key: string;
  readonly mode: DesignModeKey | null;
  readonly label: string;
  /** The mode group's label above the mode's (`theme-id`); null for the base and class modes. */
  readonly groupLabel: string | null;
  readonly group: ThemeModeGroup | null;
}

/** The base, then each group's modes in theme order. */
export function tokenColumns(theme: Theme): ReadonlyArray<TokenColumn> {
  return [
    { key: "base", mode: null, label: "Base", groupLabel: null, group: null },
    ...theme.groups.flatMap((group) =>
      group.modes.map((mode) => ({
        key: mode.key,
        mode: mode.key,
        label: mode.label,
        groupLabel: group.kind === "attribute" ? group.label : null,
        group,
      })),
    ),
  ];
}

export type TokenRow =
  | {
      readonly kind: "collection";
      readonly key: string;
      readonly collection: TokenCollection;
      readonly count: number;
    }
  | {
      readonly kind: "token";
      readonly key: string;
      readonly name: string;
      readonly type: DesignTokenType;
      readonly collectionId: string;
    };

/** Rows for one collection, or every collection under its heading. `query` matches names and values. */
export function tokenRows(
  theme: Theme,
  collections: ReadonlyArray<TokenCollection>,
  filter: { readonly query: string; readonly collectionId: string | null },
): ReadonlyArray<TokenRow> {
  const query = filter.query.trim().toLowerCase();
  const matches = (name: string) =>
    query === "" ||
    name.toLowerCase().includes(query) ||
    (theme.tokens.get(name)?.declarations ?? []).some((declaration) =>
      declaration.value.toLowerCase().includes(query),
    );
  const rows: TokenRow[] = [];
  for (const collection of collections) {
    if (filter.collectionId !== null && collection.id !== filter.collectionId) continue;
    const names = collection.tokens.filter(matches);
    if (names.length === 0 && (query !== "" || filter.collectionId === null)) continue;
    if (filter.collectionId === null) {
      rows.push({
        kind: "collection",
        key: `collection:${collection.id}`,
        collection,
        count: names.length,
      });
    }
    for (const name of names) {
      rows.push({
        kind: "token",
        key: name,
        name,
        type: themeTokenType(theme, name),
        collectionId: collection.id,
      });
    }
  }
  return rows;
}

export interface TokenCell {
  /** The declaration this mode sets itself; undefined when it shows the base value. */
  readonly own: TokenDeclaration | undefined;
  /** What the cell shows: its own value, else the base's. */
  readonly shown: TokenDeclaration | undefined;
  /** The token it points at, when the value is `var(--x)`. */
  readonly alias: string | null;
  /** Followed through aliases, for the colour swatch. */
  readonly resolved: string | null;
  /** Written in an installed design system (ADR 0009). */
  readonly readOnly: boolean;
}

export function tokenCell(theme: Theme, name: string, mode: DesignModeKey | null): TokenCell {
  const token = theme.tokens.get(name);
  const own = token?.values.get(mode);
  const shown = own ?? token?.values.get(null);
  return {
    own,
    shown,
    alias: shown === undefined ? null : (aliasOf(shown.value)?.target ?? null),
    resolved: resolveToken(theme, name, mode)?.value ?? null,
    readOnly: shown !== undefined && theme.blocks[shown.block]!.readOnly,
  };
}

/** Other tokens whose values use this one, so deleting it would break them. */
export function tokensUsing(theme: Theme, name: string): ReadonlyArray<string> {
  const users: string[] = [];
  for (const token of theme.tokens.values()) {
    if (token.name === name) continue;
    if (token.declarations.some((declaration) => tokenRefs(declaration.value).includes(name))) {
      users.push(token.name);
    }
  }
  return users;
}

/** Tokens a token can point at: the same type, not itself. */
export function aliasTargets(theme: Theme, name: string): ReadonlyArray<string> {
  const type = themeTokenType(theme, name);
  return [...theme.tokens.keys()].filter(
    (candidate) => candidate !== name && themeTokenType(theme, candidate) === type,
  );
}

function* elements(root: ElementNode): Generator<ElementNode> {
  yield root;
  for (const child of root.children) if (child.kind === "element") yield* elements(child);
}

/** Frames where some element sets the mode itself (removing the mode leaves them alone). */
export function framesUsingMode(
  docs: ReadonlyArray<FrameDoc | null>,
  theme: Theme,
  mode: DesignModeKey,
): number {
  return docs.filter(
    (doc) =>
      doc !== null &&
      [...elements(doc.root)].some((element) =>
        nodeModes(doc, element.id, theme)?.some(
          (entry) => entry.mode === mode && entry.from === element.id,
        ),
      ),
  ).length;
}
