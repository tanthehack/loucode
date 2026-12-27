// Changelog entries for design system releases (ADR 0038), and reading renames back out of a
// package's changelog so "Accept update" can pre-fill them. A rename is written as a plain line,
// "Renamed `--old` to `--new`", so hand-written changelogs that say the same are read too.
import type {
  DesignModeKey,
  DesignTokenDiff,
  DesignTokenValueChange,
} from "@t3tools/contracts/designCanvas";

import { compareVersions, suggestReleaseBump } from "./library.ts";
import { conditionOfModeKey } from "./theme.ts";
import { aliasOf } from "./tokenTypes.ts";

/** `dark` for `.dark`, `ocean` for `[data-theme=ocean]`, `system dark` for the media mode. */
function modeLabel(mode: DesignModeKey | null): string {
  if (mode === null) return "base";
  const condition = conditionOfModeKey(mode);
  if (condition === null) return mode.includes("light") ? "system light" : "system dark";
  return condition.kind === "class" ? condition.name : condition.value;
}

const code = (text: string) => `\`${text}\``;

function describeValue(value: string | null): string {
  if (value === null) return "not set";
  const alias = aliasOf(value);
  return alias === null ? code(value) : `points at ${code(alias.target)}`;
}

function changeLine(name: string, change: DesignTokenValueChange): string {
  const where = change.mode === null ? "" : ` in ${modeLabel(change.mode)}`;
  return `- Changed ${code(name)}${where}: ${describeValue(change.before)} → ${describeValue(change.after)}`;
}

/**
 * A changelog entry for a release, grouped by collection: renamed, removed, added, then changed.
 * Ends with a newline.
 */
export function changelogEntry(input: {
  readonly version: string;
  /** `YYYY-MM-DD`. */
  readonly date: string;
  readonly diff: DesignTokenDiff;
  readonly notes?: string;
}): string {
  const { diff } = input;
  const groups = new Map<string, string[]>();
  const add = (collection: string, line: string) =>
    groups.set(collection || "Other", [...(groups.get(collection || "Other") ?? []), line]);
  for (const rename of diff.renamed) {
    add(rename.collection, `- Renamed ${code(rename.from)} to ${code(rename.to)}`);
    for (const change of rename.changes) add(rename.collection, changeLine(rename.to, change));
  }
  for (const token of diff.removed) add(token.collection, `- Removed ${code(token.name)}`);
  for (const token of diff.added) add(token.collection, `- Added ${code(token.name)}`);
  for (const token of diff.changed) {
    for (const change of token.changes) add(token.collection, changeLine(token.name, change));
  }
  for (const mode of diff.modes.removed) add("Modes", `- Removed the ${modeLabel(mode)} mode`);
  for (const mode of diff.modes.added) add("Modes", `- Added the ${modeLabel(mode)} mode`);

  const parts = [`## ${input.version} (${input.date})`];
  const notes = input.notes?.trim();
  if (notes) parts.push(notes);
  if (suggestReleaseBump(diff) === "major") {
    parts.push(
      "Breaking: tokens below were renamed or removed. Projects that use them need to switch to the new names.",
    );
  }
  if (groups.size === 0) parts.push("No token changes.");
  for (const [collection, lines] of groups) parts.push(`### ${collection}\n\n${lines.join("\n")}`);
  return `${parts.join("\n\n")}\n`;
}

/** The changelog with `entry` above the newest release, or after the title when there's none. */
export function insertChangelogEntry(existing: string | null, entry: string): string {
  if (existing === null || existing.trim() === "") return `# Changelog\n\n${entry}`;
  const lines = existing.split("\n");
  const release = lines.findIndex((line) => /^##\s/.test(line));
  if (release !== -1) {
    return [
      ...lines.slice(0, release),
      ...entry.trimEnd().split("\n"),
      "",
      ...lines.slice(release),
    ].join("\n");
  }
  return `${existing.trimEnd()}\n\n${entry}`;
}

const HEADING = /^#{1,3}\s+\[?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]?/;
const TOKEN = /--[A-Za-z_][A-Za-z0-9_-]*/g;

/**
 * Renames (old name to new) the changelog lists in releases after `after`, up to and including
 * `upTo`. A token renamed twice maps from its first name to its last.
 */
export function parseRenameHints(
  changelog: string,
  range: { readonly after?: string; readonly upTo?: string } = {},
): ReadonlyMap<string, string> {
  const sections: Array<{ readonly version: string; readonly lines: string[] }> = [];
  for (const line of changelog.split("\n")) {
    const heading = HEADING.exec(line);
    if (heading) sections.push({ version: heading[1]!, lines: [] });
    else sections.at(-1)?.lines.push(line);
  }
  const inRange = sections
    .filter(
      ({ version }) =>
        (range.after === undefined || compareVersions(version, range.after) > 0) &&
        (range.upTo === undefined || compareVersions(version, range.upTo) <= 0),
    )
    .toSorted((a, b) => compareVersions(a.version, b.version));
  const renames = new Map<string, string>();
  for (const { lines } of inRange) {
    for (const line of lines) {
      if (!/\brenamed?\b/i.test(line)) continue;
      const [from, to] = line.match(TOKEN) ?? [];
      if (from === undefined || to === undefined || from === to) continue;
      for (const [first, last] of renames) if (last === from) renames.set(first, to);
      if (!renames.has(from)) renames.set(from, to);
    }
  }
  return renames;
}
