// Theme edits (ADR 0037) as text splices on the theme files. Only the text an edit has to change
// moves: a new value replaces the old value's text, a new token goes after the last token of its
// collection in that scope, a new mode is an empty scope block after the others. Applying
// splices returns their exact inverse, so undo is applying it.
import {
  DesignMutationId,
  DesignRevision,
  DesignTextSplice,
  type DesignModeKey,
  type DesignTokenEdit,
} from "@t3tools/contracts/designCanvas";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { automaticCollectionFor, themeCollections } from "./collections.ts";
import { isContainedValue } from "./css.ts";
import type { CollectionOverride } from "./designFile.ts";
import { tokenRefs } from "./model.ts";
import { Actor, DesignStaleRevisionError } from "./ops.ts";
import {
  conditionOfModeKey,
  findMode,
  groupKeyOf,
  parseTheme,
  resolveToken,
  selectorOfCondition,
  splitSelectorList,
  tokenDeclaration,
  type Theme,
  type ThemeBlock,
  type TokenDeclaration,
} from "./theme.ts";
import { aliasOf, tailwindNamespace, tokenType } from "./tokenTypes.ts";

export const ThemeFileOps = Schema.Struct({
  /** A theme file, or `design/design.json` (whole-file splices). */
  path: Schema.String,
  splices: Schema.Array(DesignTextSplice),
});
export type ThemeFileOps = typeof ThemeFileOps.Type;

export class ThemeEditError extends Schema.TaggedError<ThemeEditError>()("ThemeEditError", {
  reason: Schema.Literals([
    "token-missing",
    "token-exists",
    "mode-missing",
    "mode-exists",
    "read-only",
    /** Delete refused: other tokens point at it. Delete with `replaceWith`. */
    "aliased",
    "alias-cycle",
    "not-an-alias",
    "invalid-value",
    /** Removing the mode would remove a block its selector shares with other elements. */
    "shared-scope",
    "no-writable-file",
    /** A splice's `remove` text isn't in the file: it changed since the edit was planned. */
    "text-mismatch",
  ]),
  subject: Schema.optionalKey(Schema.String),
}) {
  override get message(): string {
    return `Theme edit failed: ${this.reason}${this.subject === undefined ? "" : ` (${this.subject})`}.`;
  }
}

const fail = (reason: ThemeEditError["reason"], subject?: string) =>
  Result.fail(new ThemeEditError({ reason, ...(subject === undefined ? {} : { subject }) }));

/** Applies splices in order. Returns the new text and the splices that undo them. */
export function applySplices(
  text: string,
  splices: ReadonlyArray<DesignTextSplice>,
): Result.Result<
  { readonly text: string; readonly inverse: ReadonlyArray<DesignTextSplice> },
  ThemeEditError
> {
  let current = text;
  const inverse: DesignTextSplice[] = [];
  for (const splice of splices) {
    if (current.slice(splice.at, splice.at + splice.remove.length) !== splice.remove) {
      return fail("text-mismatch", `at ${splice.at}`);
    }
    current =
      current.slice(0, splice.at) + splice.insert + current.slice(splice.at + splice.remove.length);
    inverse.unshift({ at: splice.at, remove: splice.insert, insert: splice.remove });
  }
  return Result.succeed({ text: current, inverse });
}

/** One text change on the original text; a file's changes must not overlap. */
interface Change {
  readonly path: string;
  readonly start: number;
  readonly end: number;
  readonly insert: string;
}

/** Changes as splices that apply in order: last offset first, so earlier offsets hold. */
function toFileOps(theme: Theme, changes: ReadonlyArray<Change>): ReadonlyArray<ThemeFileOps> {
  return theme.sources.flatMap((source) => {
    // Same offset: the later change applies first, so the text keeps the planned order.
    const own = changes
      .map((change, order) => ({ change, order }))
      .filter(({ change }) => change.path === source.path)
      .toSorted((a, b) => b.change.start - a.change.start || b.order - a.order)
      .map(({ change }) => change);
    if (own.length === 0) return [];
    return [
      {
        path: source.path,
        splices: own.map((change) => ({
          at: change.start,
          remove: source.text.slice(change.start, change.end),
          insert: change.insert,
        })),
      },
    ];
  });
}

const textOf = (theme: Theme, path: string) =>
  theme.sources.find((source) => source.path === path)!.text;

const lineStartOf = (text: string, offset: number) => text.lastIndexOf("\n", offset - 1) + 1;

/** The whitespace before `offset` on its line, or "" when something else comes first. */
function indentAt(text: string, offset: number) {
  const before = text.slice(lineStartOf(text, offset), offset);
  return /^[ \t]*$/.test(before) ? before : "";
}

const indentUnit = (text: string) => (/\n\t/.test(text) ? "\t" : "  ");

/** From the end of the previous non-space text, so the line and its break go together. */
function removal(path: string, text: string, start: number, end: number): Change {
  let from = start;
  while (from > 0 && /\s/.test(text[from - 1]!)) from -= 1;
  return { path, start: from, end, insert: "" };
}

interface Plan {
  readonly theme: Theme;
  readonly overrides: ReadonlyArray<CollectionOverride>;
}

const writableBlocks = (theme: Theme, mode: DesignModeKey | null) =>
  theme.blocks.filter((block) => !block.readOnly && block.mode === mode);

/** The last writable file, which wins over every file before it. */
function lastWritable(theme: Theme) {
  return theme.sources.findLast((source) => source.readOnly !== true);
}

/** Text for a new scope block holding `body` lines (already indented one level). */
function blockText(
  mode: DesignModeKey | null,
  sibling: ThemeBlock | undefined,
  indent: string,
  unit: string,
  body: string,
) {
  const condition = mode === null ? null : conditionOfModeKey(mode);
  if (mode !== null && condition === null) {
    return `${indent}@media ${mode} {\n${indent}${unit}:root {${body.replaceAll("\n", `\n${unit}`)}\n${indent}${unit}}\n${indent}}`;
  }
  const first = sibling === undefined ? "" : splitSelectorList(sibling.prelude)[0]!;
  const prefix = /^(:root|html)/.exec(first)?.[1] ?? "";
  const selector = condition === null ? ":root" : `${prefix}${selectorOfCondition(condition)}`;
  return `${indent}${selector} {${body}\n${indent}}`;
}

/** Where a new scope block goes: after its mode's or group's last block, any mode's, else the base's. */
function newBlockAnchor(theme: Theme, mode: DesignModeKey | null): ThemeBlock | undefined {
  const file = lastWritable(theme);
  const topLevel = theme.blocks.filter(
    (block) =>
      block.path === file?.path &&
      !block.nested &&
      (block.kind === "root" || block.kind === "mode"),
  );
  const base = topLevel.findLast((block) => block.mode === null);
  if (mode === null) return base;
  const group = groupKeyOf(mode);
  return (
    topLevel.findLast((block) => block.mode === mode) ??
    topLevel.findLast((block) => block.mode !== null && groupKeyOf(block.mode) === group) ??
    topLevel.findLast((block) => block.mode !== null) ??
    base
  );
}

/** A change that adds a new block for `mode` holding `lines`, beside the others. */
function newBlock(
  theme: Theme,
  mode: DesignModeKey | null,
  lines: ReadonlyArray<string>,
): Result.Result<Change, ThemeEditError> {
  const file = lastWritable(theme);
  if (file === undefined) return fail("no-writable-file");
  const unit = indentUnit(file.text);
  const anchor = newBlockAnchor(theme, mode);
  const indent = anchor === undefined ? "" : indentAt(file.text, anchor.start);
  const body = lines.map((line) => `\n${indent}${unit}${line}`).join("");
  const sibling = anchor?.mode === null ? undefined : anchor;
  const text = blockText(mode, sibling, indent, unit, body);
  if (anchor !== undefined)
    return Result.succeed({
      path: file.path,
      start: anchor.end,
      end: anchor.end,
      insert: `\n\n${text}`,
    });
  const end = file.text.length;
  const lead = end === 0 ? "" : file.text.endsWith("\n") ? "\n" : "\n\n";
  return Result.succeed({ path: file.path, start: end, end, insert: `${lead}${text}\n` });
}

/** Adds `name: value;` after `after`, else after the block's last token, else at its end. */
function insertInto(
  theme: Theme,
  block: ThemeBlock,
  anchor: TokenDeclaration | undefined,
  line: string,
): Change {
  const text = textOf(theme, block.path);
  const after =
    anchor ??
    [...theme.tokens.values()]
      .flatMap((token) => token.declarations)
      .filter((declaration) => declaration.block === block.index)
      .toSorted((a, b) => a.start - b.start)
      .at(-1);
  if (after !== undefined) {
    return {
      path: block.path,
      start: after.end,
      end: after.end,
      insert: `\n${indentAt(text, after.start)}${line}`,
    };
  }
  const body = text.slice(block.bodyStart, block.bodyEnd);
  const blockIndent = indentAt(text, block.start);
  if (body.trim() === "") {
    return {
      path: block.path,
      start: block.bodyStart,
      end: block.bodyEnd,
      insert: `\n${blockIndent}${indentUnit(text)}${line}\n${blockIndent}`,
    };
  }
  const contentEnd = block.bodyStart + body.trimEnd().length;
  const firstContent = block.bodyStart + (body.length - body.trimStart().length);
  return {
    path: block.path,
    start: contentEnd,
    end: contentEnd,
    insert: `\n${indentAt(text, firstContent)}${line}`,
  };
}

/**
 * Where a new value for `mode` goes: after the last declaration in that scope of a token in
 * `near` (its collection), else at the end of the scope's last block. The base prefers `@theme`
 * for Tailwind names and `:root` for others. A mode's `prefers-color-scheme` copy gets it too.
 */
function placeValue(
  plan: Plan,
  name: string,
  mode: DesignModeKey | null,
  value: string,
  near: ReadonlyArray<string>,
): Result.Result<ReadonlyArray<Change>, ThemeEditError> {
  const { theme } = plan;
  const line = `${name}: ${value};`;
  const changes: Change[] = [];
  const blocks = writableBlocks(theme, mode);
  const isMirrorBlock = (block: ThemeBlock) =>
    block.kind === "media" && mode !== null && conditionOfModeKey(mode) !== null;
  const nearSet = new Set(near);
  const groups = [blocks.filter((block) => !isMirrorBlock(block)), blocks.filter(isMirrorBlock)];
  for (const [index, candidates] of groups.entries()) {
    if (candidates.length === 0) {
      if (index === 0) {
        const created = newBlock(theme, mode, [line]);
        if (Result.isFailure(created)) return Result.fail(created.failure);
        changes.push(created.success);
      }
      continue;
    }
    const indices = new Set(candidates.map((block) => block.index));
    const preferTheme = mode === null && tailwindNamespace(name) !== null;
    const anchors = [...theme.tokens.values()]
      .filter((token) => nearSet.has(token.name))
      .flatMap((token) => token.declarations)
      .filter((declaration) => indices.has(declaration.block))
      .toSorted((a, b) => cascadeOrder(theme, a) - cascadeOrder(theme, b));
    const anchor =
      anchors.findLast(
        (declaration) => (theme.blocks[declaration.block]!.kind === "theme") === preferTheme,
      ) ?? anchors.at(-1);
    const block =
      anchor === undefined
        ? (candidates.findLast((candidate) => (candidate.kind === "theme") === preferTheme) ??
          candidates.at(-1)!)
        : theme.blocks[anchor.block]!;
    changes.push(insertInto(theme, block, anchor, line));
  }
  return Result.succeed(changes);
}

const cascadeOrder = (theme: Theme, declaration: TokenDeclaration) =>
  theme.sources.findIndex((source) => source.path === declaration.path) * 1e9 + declaration.start;

const validValue = (value: string) => value.trim().length > 0 && isContainedValue(value.trim());

function requireMode(theme: Theme, mode: DesignModeKey | undefined) {
  return mode === undefined || findMode(theme, mode) !== undefined;
}

function setValue(
  plan: Plan,
  name: string,
  modeKey: DesignModeKey | undefined,
  rawValue: string,
  override: boolean,
): Result.Result<ReadonlyArray<Change>, ThemeEditError> {
  const { theme } = plan;
  const value = rawValue.trim();
  if (!validValue(value)) return fail("invalid-value", name);
  if (!requireMode(theme, modeKey)) return fail("mode-missing", modeKey);
  const token = theme.tokens.get(name);
  if (token === undefined) return fail("token-missing", name);
  const mode = modeKey ?? null;
  const winner = token.values.get(mode);
  const readOnly = (declaration: TokenDeclaration) => theme.blocks[declaration.block]!.readOnly;
  if (winner !== undefined && readOnly(winner)) {
    if (!override) return fail("read-only", name);
    const file = lastWritable(theme);
    const readOnlyIndex = theme.sources.findIndex((source) => source.path === winner.path);
    if (file === undefined || theme.sources.indexOf(file) < readOnlyIndex)
      return fail("no-writable-file");
  }
  // The value that applies, plus its `prefers-color-scheme` copies so they stay in step.
  const editable =
    winner === undefined || readOnly(winner)
      ? []
      : [
          winner,
          ...token.declarations.filter(
            (declaration) =>
              declaration.mode === mode &&
              declaration.mirror &&
              declaration !== winner &&
              !readOnly(declaration),
          ),
        ];
  if (editable.length > 0) {
    return Result.succeed(
      editable
        .filter((declaration) => declaration.value !== value)
        .map((declaration) => ({
          path: declaration.path,
          start: declaration.valueStart,
          end: declaration.valueEnd,
          insert: value,
        })),
    );
  }
  return placeValue(plan, name, mode, value, collectionPeers(plan, name));
}

/** The other tokens in the collection a token belongs (or would belong) to. */
function collectionPeers(
  plan: Plan,
  name: string,
  collection?: string,
  value?: string,
): ReadonlyArray<string> {
  const collections = themeCollections(plan.theme, plan.overrides);
  const id =
    collection ??
    collections.find((candidate) => candidate.tokens.includes(name))?.id ??
    automaticCollectionFor(plan.theme, name, tokenType(name, value ?? ""));
  return (
    collections.find((candidate) => candidate.id === id)?.tokens.filter((peer) => peer !== name) ??
    []
  );
}

const IDENTIFIER_CHAR = /[A-Za-z0-9_-]/;

/**
 * `text` with `from` written as `to`, outside comments and strings. With `companions`, also
 * Tailwind's companion names (`--text-xs--line-height` for `--text-xs`).
 */
export function renameInCss(text: string, from: string, to: string, companions: boolean): string {
  let result = text;
  for (const at of occurrences(text, from, companions).toReversed()) {
    result = result.slice(0, at) + to + result.slice(at + from.length);
  }
  return result;
}

/**
 * Offsets where `name` is written, outside comments and strings. With `companions`, also its
 * Tailwind companions (`--text-xs--line-height` for `--text-xs`).
 */
function occurrences(text: string, name: string, companions: boolean): ReadonlyArray<number> {
  const found: number[] = [];
  let index = 0;
  while (index < text.length) {
    const char = text[index]!;
    if (char === "/" && text[index + 1] === "*") {
      const close = text.indexOf("*/", index + 2);
      index = close === -1 ? text.length : close + 2;
      continue;
    }
    if (char === '"' || char === "'") {
      let end = index + 1;
      while (end < text.length && text[end] !== char && text[end] !== "\n")
        end += text[end] === "\\" ? 2 : 1;
      index = end + 1;
      continue;
    }
    if (text.startsWith(name, index) && (index === 0 || !IDENTIFIER_CHAR.test(text[index - 1]!))) {
      const after = text.slice(index + name.length, index + name.length + 3);
      if (!IDENTIFIER_CHAR.test(after[0] ?? "") || (companions && /^--[A-Za-z0-9_]/.test(after))) {
        found.push(index);
        index += name.length;
        continue;
      }
    }
    index += 1;
  }
  return found;
}

function renameChanges(
  theme: Theme,
  from: string,
  to: string,
  skip: ReadonlySet<string> | null,
): ReadonlyArray<Change> {
  return theme.sources
    .filter((source) => source.readOnly !== true)
    .flatMap((source) =>
      occurrences(source.text, from, skip === null)
        .filter((at) => !skip?.has(`${source.path}:${at}`))
        .map((at) => ({ path: source.path, start: at, end: at + from.length, insert: to })),
    );
}

function planOne(
  plan: Plan,
  edit: DesignTokenEdit,
): Result.Result<ReadonlyArray<Change>, ThemeEditError> {
  const { theme } = plan;
  switch (edit.type) {
    case "setValue":
      return setValue(plan, edit.name, edit.mode, edit.value, edit.override === true);
    case "setAlias": {
      if (!theme.tokens.has(edit.target)) return fail("token-missing", edit.target);
      const chain = resolveToken(theme, edit.target, edit.mode ?? null)?.chain ?? [edit.target];
      if (edit.target === edit.name || chain.includes(edit.name))
        return fail("alias-cycle", edit.target);
      return setValue(plan, edit.name, edit.mode, `var(${edit.target})`, false);
    }
    case "detachAlias": {
      const declaration = tokenDeclaration(theme, edit.name, edit.mode ?? null);
      if (declaration === undefined) return fail("token-missing", edit.name);
      if (aliasOf(declaration.value) === null) return fail("not-an-alias", edit.name);
      const resolved = resolveToken(theme, edit.name, edit.mode ?? null);
      if (resolved === null) return fail("alias-cycle", edit.name);
      return setValue(plan, edit.name, edit.mode, resolved.value, false);
    }
    case "clearValue": {
      const token = theme.tokens.get(edit.name);
      if (token === undefined) return fail("token-missing", edit.name);
      const own = token.declarations.filter((declaration) => declaration.mode === edit.mode);
      if (own.some((declaration) => theme.blocks[declaration.block]!.readOnly))
        return fail("read-only", edit.name);
      return Result.succeed(
        own.map((declaration) =>
          removal(
            declaration.path,
            textOf(theme, declaration.path),
            declaration.start,
            declaration.end,
          ),
        ),
      );
    }
    case "createToken": {
      if (theme.tokens.has(edit.name)) return fail("token-exists", edit.name);
      const values: ReadonlyArray<readonly [DesignModeKey | null, string]> = [
        [null, edit.value],
        ...Object.entries(edit.modeValues ?? {}),
      ];
      for (const [mode, value] of values) {
        if (mode !== null && findMode(theme, mode) === undefined) return fail("mode-missing", mode);
        if (!validValue(value)) return fail("invalid-value", edit.name);
      }
      const near = collectionPeers(plan, edit.name, edit.collection, edit.value);
      const changes: Change[] = [];
      for (const [mode, value] of values) {
        const placed = placeValue(plan, edit.name, mode, value.trim(), near);
        if (Result.isFailure(placed)) return Result.fail(placed.failure);
        changes.push(...placed.success);
      }
      return Result.succeed(changes);
    }
    case "renameToken": {
      const token = theme.tokens.get(edit.name);
      if (token === undefined) return fail("token-missing", edit.name);
      if (theme.tokens.has(edit.newName)) return fail("token-exists", edit.newName);
      if (token.declarations.some((declaration) => theme.blocks[declaration.block]!.readOnly)) {
        return fail("read-only", edit.name);
      }
      return Result.succeed(renameChanges(theme, edit.name, edit.newName, null));
    }
    case "deleteToken": {
      const token = theme.tokens.get(edit.name);
      if (token === undefined) return fail("token-missing", edit.name);
      if (token.declarations.some((declaration) => theme.blocks[declaration.block]!.readOnly)) {
        return fail("read-only", edit.name);
      }
      const removals = token.declarations.map((declaration) =>
        removal(
          declaration.path,
          textOf(theme, declaration.path),
          declaration.start,
          declaration.end,
        ),
      );
      if (edit.replaceWith === undefined) {
        const user = [...theme.tokens.values()].find(
          (other) =>
            other.name !== edit.name &&
            other.declarations.some((declaration) =>
              tokenRefs(declaration.value).includes(edit.name),
            ),
        );
        return user === undefined ? Result.succeed(removals) : fail("aliased", user.name);
      }
      if (edit.replaceWith === edit.name || !theme.tokens.has(edit.replaceWith)) {
        return fail("token-missing", edit.replaceWith);
      }
      const ownNames = new Set(
        token.declarations.map((declaration) => `${declaration.path}:${declaration.start}`),
      );
      const inside = (change: Change) =>
        removals.some(
          (removed) =>
            removed.path === change.path &&
            change.start >= removed.start &&
            change.end <= removed.end,
        );
      const refs = renameChanges(theme, edit.name, edit.replaceWith, ownNames).filter(
        (change) => !inside(change),
      );
      return Result.succeed([...refs, ...removals]);
    }
    case "addMode": {
      if (findMode(theme, edit.mode) !== undefined) return fail("mode-exists", edit.mode);
      if (conditionOfModeKey(edit.mode) === null) return fail("invalid-value", edit.mode);
      const created = newBlock(theme, edit.mode, []);
      return Result.isFailure(created)
        ? Result.fail(created.failure)
        : Result.succeed([created.success]);
    }
    case "removeMode": {
      const blocks = theme.blocks.filter((block) => block.mode === edit.mode);
      if (blocks.length === 0) return fail("mode-missing", edit.mode);
      if (blocks.some((block) => block.readOnly)) return fail("read-only", edit.mode);
      const shared = blocks.find((block) => block.shared);
      if (shared !== undefined) return fail("shared-scope", shared.prelude);
      return Result.succeed(
        blocks.map((block) =>
          removal(block.path, textOf(theme, block.path), block.start, block.end),
        ),
      );
    }
  }
}

function applyToTheme(
  theme: Theme,
  files: ReadonlyArray<ThemeFileOps>,
): Result.Result<Theme, ThemeEditError> {
  const sources = [];
  for (const source of theme.sources) {
    const ops = files.find((file) => file.path === source.path);
    if (ops === undefined) {
      sources.push(source);
      continue;
    }
    const applied = applySplices(source.text, ops.splices);
    if (Result.isFailure(applied)) return Result.fail(applied.failure);
    sources.push({ ...source, text: applied.success.text });
  }
  return Result.succeed(parseTheme(sources));
}

/**
 * Plans edits in order, each against the theme the previous ones left. Returns each changed
 * file's splices (in order) and the theme after them, which the canvas can show at once.
 */
export function planThemeEdits(
  theme: Theme,
  edits: ReadonlyArray<DesignTokenEdit>,
  overrides: ReadonlyArray<CollectionOverride> = [],
): Result.Result<
  { readonly files: ReadonlyArray<ThemeFileOps>; readonly theme: Theme },
  ThemeEditError
> {
  let current = theme;
  const files = new Map<string, DesignTextSplice[]>();
  for (const edit of edits) {
    const planned = planOne({ theme: current, overrides }, edit);
    if (Result.isFailure(planned)) return Result.fail(planned.failure);
    const ops = toFileOps(current, planned.success);
    const next = applyToTheme(current, ops);
    if (Result.isFailure(next)) return Result.fail(next.failure);
    for (const op of ops) files.set(op.path, [...(files.get(op.path) ?? []), ...op.splices]);
    current = next.success;
  }
  return Result.succeed({
    files: [...files].map(([path, splices]) => ({ path, splices })),
    theme: current,
  });
}

const ThemeMutationFields = {
  mutationId: DesignMutationId,
  actor: Actor,
  groupId: Schema.optionalKey(Schema.String),
};

/** Planned splices for the theme files (and design.json), based on one theme revision. */
export const ThemeMutation = Schema.Struct({
  expectedRevision: DesignRevision,
  ...ThemeMutationFields,
  files: Schema.Array(ThemeFileOps).check(Schema.isMinLength(1)),
});
export type ThemeMutation = typeof ThemeMutation.Type;

export const AppliedThemeMutation = Schema.Struct({
  revision: DesignRevision,
  ...ThemeMutationFields,
  files: Schema.Array(ThemeFileOps),
  /** Undoes `files`; apply each file's splices in order. */
  inverse: Schema.Array(ThemeFileOps),
});
export type AppliedThemeMutation = typeof AppliedThemeMutation.Type;

export interface ThemeState {
  /** One revision for every theme file and design.json together. */
  readonly revision: number;
  /** File text by path. A path that isn't here is an empty file. */
  readonly texts: ReadonlyMap<string, string>;
}

export function applyThemeMutation(
  state: ThemeState,
  mutation: ThemeMutation,
): Result.Result<
  { readonly state: ThemeState; readonly applied: AppliedThemeMutation },
  DesignStaleRevisionError | ThemeEditError
> {
  if (mutation.expectedRevision !== state.revision) {
    return Result.fail(
      new DesignStaleRevisionError({
        expectedRevision: mutation.expectedRevision,
        actualRevision: state.revision,
      }),
    );
  }
  const texts = new Map(state.texts);
  const inverse: ThemeFileOps[] = [];
  for (const file of mutation.files) {
    const applied = applySplices(texts.get(file.path) ?? "", file.splices);
    if (Result.isFailure(applied)) return Result.fail(applied.failure);
    texts.set(file.path, applied.success.text);
    inverse.unshift({ path: file.path, splices: applied.success.inverse });
  }
  const { expectedRevision: _, ...rest } = mutation;
  const revision = state.revision + 1;
  return Result.succeed({ state: { revision, texts }, applied: { ...rest, revision, inverse } });
}
