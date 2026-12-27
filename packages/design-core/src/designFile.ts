// `design/design.json`: the checkout's design settings (ADRs 0037, 0038). Theme file paths are
// saved once Lou confirms the ones the server found; collection regrouping lives here so the
// theme CSS is not touched by it; release settings only when the defaults don't fit.
import { DesignTokenName } from "@t3tools/contracts/designCanvas";
import * as Schema from "effect/Schema";

/** A theme file relative to the checkout. It may be inside node_modules (read-only). */
export const ThemeFilePath = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(512),
  Schema.isPattern(/^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^\\]+$/),
);

export const CollectionId = Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9-]{0,63}$/));

/**
 * Moves tokens into a collection, or renames one. An id the theme also derives (`color`) renames
 * that automatic collection and adds the listed tokens to it.
 */
export const CollectionOverride = Schema.Struct({
  id: CollectionId,
  name: Schema.optionalKey(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80))),
  tokens: Schema.optionalKey(Schema.Array(DesignTokenName)),
});
export type CollectionOverride = typeof CollectionOverride.Type;

/** Release settings for a design system this checkout publishes (ADR 0038). Defaults suit most. */
export const LibrarySettings = Schema.Struct({
  /**
   * The release tag, with `{name}` and `{version}` filled in. Default: `v{version}` for the
   * checkout's own package, `{name}@{version}` for a workspace package.
   */
  tag: Schema.optionalKey(
    Schema.String.check(Schema.isMaxLength(128), Schema.isPattern(/\{version\}/)),
  ),
  /** Relative to the package folder. Default `CHANGELOG.md`. */
  changelog: Schema.optionalKey(ThemeFilePath),
});
export type LibrarySettings = typeof LibrarySettings.Type;

export const DesignFile = Schema.Struct({
  version: Schema.Literal(1),
  /** In cascade order: later files win. Missing until Lou confirms them. */
  themes: Schema.optionalKey(Schema.Array(ThemeFilePath)),
  /** Listed collections come first, in this order; the automatic ones follow. */
  collections: Schema.optionalKey(Schema.Array(CollectionOverride)),
  library: Schema.optionalKey(LibrarySettings),
});
export type DesignFile = typeof DesignFile.Type;

/** Unknown keys are an error, not stripped: rewriting the file must not lose them. */
export const decodeDesignFile = Schema.decodeUnknownResult(Schema.fromJsonString(DesignFile), {
  onExcessProperty: "error",
});

const encode = Schema.encodeSync(DesignFile);

export const encodeDesignFile = (file: DesignFile) => `${JSON.stringify(encode(file), null, 2)}\n`;

/** design.json after a token is renamed, or deleted (`to` null), so overrides follow it. */
export function renameTokenInDesignFile(
  file: DesignFile,
  from: string,
  to: string | null,
): DesignFile {
  if (file.collections === undefined) return file;
  return {
    ...file,
    collections: file.collections.map((collection) =>
      collection.tokens?.includes(from)
        ? {
            ...collection,
            tokens: collection.tokens.flatMap((name) =>
              name !== from ? [name] : to === null ? [] : [to],
            ),
          }
        : collection,
    ),
  };
}
