// Library flow (ADR 0038): what changed between two versions of a design system's theme, the
// release that calls for, and the frame rewrites a breaking update needs. Publishing diffs the
// theme against its last release; accepting an update diffs the installed and the new version.
import type {
  DesignModeKey,
  DesignReleaseBump,
  DesignTokenDiff,
  DesignTokenUsage,
  DesignTokenValueChange,
} from "@t3tools/contracts/designCanvas";

import { themeCollections } from "./collections.ts";
import type { CollectionOverride } from "./designFile.ts";
import { replaceTokensOps, frameTokenUsage } from "./frameTokens.ts";
import type { FrameDoc } from "./model.ts";
import type { FrameOp } from "./ops.ts";
import type { Theme, ThemeToken } from "./theme.ts";
import { renameInCss } from "./themeEdits.ts";
import { aliasOf } from "./tokenTypes.ts";

export interface TokenDiffOptions {
  /** Old name to new, from the package's changelog (`parseRenameHints`). */
  readonly renameHints?: ReadonlyMap<string, string>;
  /** The project's own theme: a token it sets keeps its value through an update. */
  readonly project?: Theme;
  readonly collections?: ReadonlyArray<CollectionOverride>;
}

type Values = ReadonlyMap<DesignModeKey | null, string>;

const normalise = (value: string) => value.trim().replace(/\s+/g, " ");

const valuesOf = (token: ThemeToken): Values =>
  new Map([...token.values].map(([mode, declaration]) => [mode, normalise(declaration.value)]));

const valuesRecord = (values: Values): Record<string, string> =>
  Object.fromEntries([...values].map(([mode, value]) => [mode ?? "base", value]));

/** Same values in every mode, whatever order the modes were written in. */
const signature = (values: Values) =>
  [...values]
    .map((entry) => JSON.stringify(entry))
    .toSorted()
    .join();

const modeKeys = (theme: Theme) =>
  new Set(theme.groups.flatMap((group) => group.modes.map((mode) => mode.key)));

const collectionNames = (theme: Theme, overrides: ReadonlyArray<CollectionOverride> = []) =>
  new Map(
    themeCollections(theme, overrides).flatMap((collection) =>
      collection.tokens.map((name) => [name, collection.name] as const),
    ),
  );

/** `text` with each old name written as its new one, Tailwind companions included. */
function applyRenames(text: string, renames: ReadonlyMap<string, string>): string {
  let result = text;
  for (const [from, to] of renames) result = renameInCss(result, from, to, true);
  return result;
}

interface ChangeContext {
  readonly renames: ReadonlyMap<string, string>;
  /** Their removal is listed once, not per token. */
  readonly removedModes: ReadonlySet<DesignModeKey>;
  readonly project: Theme | undefined;
}

function valueChanges(
  name: string,
  before: Values,
  after: Values,
  { renames, removedModes, project }: ChangeContext,
): ReadonlyArray<DesignTokenValueChange> {
  const modes = [...new Set([...before.keys(), ...after.keys()])].filter(
    (mode) => mode === null || !removedModes.has(mode),
  );
  return modes.flatMap((mode): ReadonlyArray<DesignTokenValueChange> => {
    const old = before.get(mode) ?? null;
    const next = after.get(mode) ?? null;
    if ((old === null ? null : applyRenames(old, renames)) === next) return [];
    const alias =
      (old !== null && aliasOf(old) !== null) || (next !== null && aliasOf(next) !== null);
    const overridden = project?.tokens.get(name)?.values.has(mode) ?? false;
    return [
      {
        mode,
        before: old,
        after: next,
        kind: alias ? "alias" : "value",
        ...(overridden ? { overridden } : {}),
      },
    ];
  });
}

/**
 * The token changes from `before` to `after`. A removed and an added token count as a rename when
 * the changelog says so, or when they are the only pair with the same values in every mode.
 */
export function diffThemes(
  before: Theme,
  after: Theme,
  options: TokenDiffOptions = {},
): DesignTokenDiff {
  const removedNames = [...before.tokens.keys()].filter((name) => !after.tokens.has(name));
  const addedNames = [...after.tokens.keys()].filter((name) => !before.tokens.has(name));
  const removedSet = new Set(removedNames);
  const addedSet = new Set(addedNames);

  const renames = new Map<string, string>();
  const sources = new Map<string, "values" | "changelog">();
  for (const [from, to] of options.renameHints ?? []) {
    if (removedSet.has(from) && addedSet.has(to) && ![...renames.values()].includes(to)) {
      renames.set(from, to);
      sources.set(from, "changelog");
    }
  }
  const bySignature = (names: ReadonlyArray<string>, theme: Theme, taken: ReadonlySet<string>) => {
    const groups = new Map<string, string[]>();
    for (const name of names) {
      if (taken.has(name)) continue;
      const key = signature(valuesOf(theme.tokens.get(name)!));
      groups.set(key, [...(groups.get(key) ?? []), name]);
    }
    return groups;
  };
  const removedGroups = bySignature(removedNames, before, new Set(renames.keys()));
  const addedGroups = bySignature(addedNames, after, new Set(renames.values()));
  for (const [key, olds] of removedGroups) {
    const news = addedGroups.get(key);
    if (olds.length === 1 && news?.length === 1) {
      renames.set(olds[0]!, news[0]!);
      sources.set(olds[0]!, "values");
    }
  }
  const renamedTo = new Set(renames.values());

  const newCollections = collectionNames(after, options.collections);
  const oldCollections = collectionNames(before, options.collections);
  const projectSets = (name: string) => options.project?.tokens.has(name) ?? false;
  const flag = (name: string) => (projectSets(name) ? { overridden: true } : {});
  const beforeModes = modeKeys(before);
  const afterModes = modeKeys(after);
  const removedModes = [...beforeModes].filter((key) => !afterModes.has(key));
  const context: ChangeContext = {
    renames,
    removedModes: new Set(removedModes),
    project: options.project,
  };

  return {
    added: addedNames
      .filter((name) => !renamedTo.has(name))
      .map((name) => ({
        name,
        collection: newCollections.get(name) ?? "",
        values: valuesRecord(valuesOf(after.tokens.get(name)!)),
        ...flag(name),
      })),
    removed: removedNames
      .filter((name) => !renames.has(name))
      .map((name) => ({
        name,
        collection: oldCollections.get(name) ?? "",
        values: valuesRecord(valuesOf(before.tokens.get(name)!)),
        ...flag(name),
      })),
    renamed: [...renames].map(([from, to]) => ({
      from,
      to,
      collection: newCollections.get(to) ?? "",
      source: sources.get(from)!,
      changes: valueChanges(
        to,
        valuesOf(before.tokens.get(from)!),
        valuesOf(after.tokens.get(to)!),
        context,
      ),
    })),
    changed: [...after.tokens.keys()].flatMap((name) => {
      const old = before.tokens.get(name);
      if (old === undefined) return [];
      const changes = valueChanges(name, valuesOf(old), valuesOf(after.tokens.get(name)!), context);
      return changes.length === 0
        ? []
        : [{ name, collection: newCollections.get(name) ?? "", changes }];
    }),
    modes: {
      added: [...afterModes].filter((key) => !beforeModes.has(key)),
      removed: removedModes,
    },
  };
}

/** Removing or renaming is major, adding is minor, a value change is patch; no change, none. */
export function suggestReleaseBump(diff: DesignTokenDiff): DesignReleaseBump | null {
  if (diff.removed.length > 0 || diff.renamed.length > 0 || diff.modes.removed.length > 0) {
    return "major";
  }
  if (diff.added.length > 0 || diff.modes.added.length > 0) return "minor";
  return diff.changed.length > 0 ? "patch" : null;
}

/**
 * Tokens a project has to replace: removed (and not set by the project itself) or renamed. An
 * update with any is handed to an agent, so code moves to the new names too.
 */
export const breakingTokens = (diff: DesignTokenDiff): ReadonlyArray<string> => [
  ...diff.removed.filter((token) => token.overridden !== true).map((token) => token.name),
  ...diff.renamed.map((rename) => rename.from),
];

const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

interface Version {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: ReadonlyArray<string>;
}

function parseVersion(text: string): Version | null {
  const match = VERSION.exec(text.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4]?.split(".") ?? [],
  };
}

/** The version after `current` for a bump, as `npm version` gives it. Null if not semver. */
export function nextVersion(current: string, bump: DesignReleaseBump): string | null {
  const version = parseVersion(current);
  if (version === null) return null;
  const { major, minor, patch } = version;
  const pre = version.prerelease.length > 0;
  switch (bump) {
    case "major":
      return pre && minor === 0 && patch === 0 ? `${major}.0.0` : `${major + 1}.0.0`;
    case "minor":
      return pre && patch === 0 ? `${major}.${minor}.0` : `${major}.${minor + 1}.0`;
    case "patch":
      return pre ? `${major}.${minor}.${patch}` : `${major}.${minor}.${patch + 1}`;
  }
}

/** Semver order: negative when `a` comes first. Prereleases come before their release. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (left === null || right === null) return a < b ? -1 : a > b ? 1 : 0;
  const core = left.major - right.major || left.minor - right.minor || left.patch - right.patch;
  if (core !== 0) return core;
  if (left.prerelease.length === 0 || right.prerelease.length === 0) {
    return right.prerelease.length - left.prerelease.length;
  }
  for (let index = 0; index < Math.max(left.prerelease.length, right.prerelease.length); index++) {
    const x = left.prerelease[index];
    const y = right.prerelease[index];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    const numeric = /^\d+$/.test(x) && /^\d+$/.test(y);
    if (numeric) return Number(x) - Number(y);
    if (/^\d+$/.test(x)) return -1;
    if (/^\d+$/.test(y)) return 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

/** The release tag for a version: the design.json pattern, else the usual default. */
export function releaseTag(
  pattern: string | undefined,
  packageName: string,
  version: string,
  checkoutRoot: boolean,
): string {
  return (pattern ?? (checkoutRoot ? "v{version}" : "{name}@{version}"))
    .replaceAll("{name}", packageName)
    .replaceAll("{version}", version);
}

/**
 * Replacements to pre-fill on "Accept update": every rename, plus changelog hints whose old token
 * was removed and whose new one exists after the update (`available`).
 */
export function suggestedReplacements(
  diff: DesignTokenDiff,
  hints: ReadonlyMap<string, string>,
  available: (name: string) => boolean,
): Record<string, string> {
  const removed = new Set(diff.removed.map((token) => token.name));
  return Object.fromEntries([
    ...[...hints].filter(([from, to]) => removed.has(from) && available(to)),
    ...diff.renamed.map((rename) => [rename.from, rename.to] as const),
  ]);
}

export interface DesignFrameRef {
  readonly pageId: string;
  readonly frameId: string;
  readonly doc: FrameDoc;
}

/** The frames that use each name, for "which frames each change touches". */
export function framesUsingTokens(
  frames: ReadonlyArray<DesignFrameRef>,
  names: Iterable<string>,
): ReadonlyMap<string, ReadonlyArray<DesignTokenUsage>> {
  return new Map(
    [...new Set(names)].map((name) => [
      name,
      frames.flatMap((frame) => {
        const nodeIds = frameTokenUsage(frame.doc, name);
        return nodeIds.length === 0
          ? []
          : [{ pageId: frame.pageId, frameId: frame.frameId, nodeIds: [...nodeIds] }];
      }),
    ]),
  );
}

export interface TokenReplacementPlan {
  /** One op list per frame that changes; together they are one undo step. */
  readonly frames: ReadonlyArray<{
    readonly pageId: string;
    readonly frameId: string;
    readonly ops: ReadonlyArray<FrameOp>;
  }>;
  /** Breaking tokens with no replacement, with the frames that still use them. */
  readonly unmapped: ReadonlyArray<{
    readonly name: string;
    readonly usages: ReadonlyArray<DesignTokenUsage>;
  }>;
  /** Replacements that can't apply: the old token isn't removed, or the new one won't exist. */
  readonly invalid: ReadonlyArray<{
    readonly from: string;
    readonly to: string;
    readonly reason: "not-breaking" | "missing-target";
  }>;
}

/**
 * The frame rewrites for an update's replacements (old name to new). `available` says whether a
 * token exists once the update is in: the new version's or the project's own.
 */
export function planTokenReplacements(input: {
  readonly diff: DesignTokenDiff;
  readonly replacements: Readonly<Record<string, string>>;
  readonly available: (name: string) => boolean;
  readonly frames: ReadonlyArray<DesignFrameRef>;
}): TokenReplacementPlan {
  const breaking = breakingTokens(input.diff);
  const breakingSet = new Set(breaking);
  const invalid: Array<TokenReplacementPlan["invalid"][number]> = [];
  const valid = new Map<string, string>();
  for (const [from, to] of Object.entries(input.replacements)) {
    if (!breakingSet.has(from)) invalid.push({ from, to, reason: "not-breaking" });
    else if (!input.available(to)) invalid.push({ from, to, reason: "missing-target" });
    else valid.set(from, to);
  }
  // A companion (`--text-xs--line-height`) moves with its token's replacement.
  const mapped = (name: string) =>
    valid.has(name) || [...valid.keys()].some((from) => name.startsWith(`${from}--`));
  const usages = framesUsingTokens(
    input.frames,
    breaking.filter((name) => !mapped(name)),
  );
  return {
    frames: input.frames.flatMap((frame) => {
      const ops = replaceTokensOps(frame.doc, valid);
      return ops.length === 0 ? [] : [{ pageId: frame.pageId, frameId: frame.frameId, ops }];
    }),
    unmapped: [...usages].map(([name, frames]) => ({ name, usages: frames })),
    invalid,
  };
}
