// The inspector's mode controls (ADR 0037): one row per mode group a node can carry, with
// light and dark as one "Colour scheme" row. Each option says which design-core `setModesOps`
// change picks it, or why it can't be picked here.
import type {
  DesignModeGroupKey,
  DesignModeKey,
  DesignNodeId,
} from "@t3tools/contracts/designCanvas";
import type { ElementNode, FrameDoc } from "@t3tools/design-core/model";
import { nodeModes, type NodeMode } from "@t3tools/design-core/modes";
import type { Theme, ThemeMode, ThemeModeGroup } from "@t3tools/design-core/theme";

export interface ModeChange {
  readonly set?: ReadonlyArray<DesignModeKey>;
  readonly clear?: ReadonlyArray<DesignModeGroupKey>;
}

export interface ModeOption {
  readonly id: string;
  readonly label: string;
  readonly selected: boolean;
  /** Null when it can't be picked here; `hint` says why. */
  readonly change: ModeChange | null;
  readonly hint: string | null;
}

export interface ModeRow {
  readonly id: string;
  readonly label: string;
  /** own: the node sets it; inherited: an ancestor does; base: nothing does. */
  readonly source: "own" | "inherited" | "base";
  /** The ancestor an inherited mode comes from; `frame` when it's the frame's root. */
  readonly from: { readonly nodeId: DesignNodeId; readonly frame: boolean } | null;
  readonly options: ReadonlyArray<ModeOption>;
  /** Takes the node's own mode off, so it follows its parent again (the base, on a frame). */
  readonly clear: ModeChange | null;
}

export const COLOR_SCHEME_ROW = "color-scheme";
export const LIGHT_UNAVAILABLE_HINT = "Add a light mode to the theme to use light inside dark.";
const BASE_UNAVAILABLE_HINT = "The theme has no scope that turns this off inside it.";

/** Ids from the root to the node; empty when the node isn't in the frame. */
function pathIds(root: ElementNode, id: string): ReadonlyArray<DesignNodeId> {
  if (root.id === id) return [root.id];
  for (const child of root.children) {
    if (child.kind !== "element") continue;
    const path = pathIds(child, id);
    if (path.length > 0) return [root.id, ...path];
  }
  return [];
}

const isLight = (mode: ThemeMode) => /light/i.test(mode.label);

/** Light and dark classes share one row; the rest get a row per group. */
const isSchemeGroup = (group: ThemeModeGroup) =>
  group.kind === "class" && (group.colorScheme || /^(light|dark)$/i.test(group.label));

/** The mode that applies from these groups, set by the node nearest the end of `path`. */
function nearest(
  entries: ReadonlyArray<NodeMode>,
  path: ReadonlyArray<DesignNodeId>,
): NodeMode | undefined {
  return entries
    .filter((entry) => entry.mode !== null && entry.from !== null)
    .toSorted((a, b) => path.indexOf(b.from!) - path.indexOf(a.from!))[0];
}

/**
 * The modes that apply at a node, weakest first: `pinned` system modes (the canvas preview),
 * then each group's mode, the nearest setter last, as the cascade resolves them.
 */
export function modesAt(
  theme: Theme,
  doc: FrameDoc,
  nodeId: string,
  pinned: ReadonlyArray<DesignModeKey> = [],
): ReadonlyArray<DesignModeKey> {
  const path = pathIds(doc.root, nodeId);
  const set = (nodeModes(doc, nodeId, theme) ?? []).filter(
    (entry) => entry.mode !== null && entry.from !== null,
  );
  const groupIndex = (entry: NodeMode) =>
    theme.groups.findIndex((group) => group.key === entry.group);
  const ordered = set.toSorted(
    (a, b) => path.indexOf(a.from!) - path.indexOf(b.from!) || groupIndex(a) - groupIndex(b),
  );
  return [...pinned, ...ordered.map((entry) => entry.mode!)];
}

/** The dark mode of a theme whose dark styling only follows the system, or null. */
export function systemDarkMode(theme: Theme): DesignModeKey | null {
  const group = theme.groups.find((candidate) => candidate.kind === "media");
  return group?.modes.find((mode) => !isLight(mode))?.key ?? null;
}

/** The mode rows for one node, in theme order. Undefined when the node isn't in the frame. */
export function modeRows(
  theme: Theme,
  doc: FrameDoc,
  nodeId: string,
): ReadonlyArray<ModeRow> | undefined {
  const own = nodeModes(doc, nodeId, theme);
  if (own === undefined) return undefined;
  const path = pathIds(doc.root, nodeId);
  const parentId = path.at(-2);
  const inherited = parentId === undefined ? [] : (nodeModes(doc, parentId, theme) ?? []);
  const fromOf = (entry: NodeMode | undefined) =>
    entry?.from && entry.from !== nodeId
      ? { nodeId: entry.from, frame: entry.from === doc.root.id }
      : null;
  const sourceOf = (entries: ReadonlyArray<NodeMode>, applied: NodeMode | undefined) =>
    entries.some((entry) => entry.from === nodeId && entry.mode !== null)
      ? ("own" as const)
      : applied
        ? ("inherited" as const)
        : ("base" as const);

  const rows: ModeRow[] = [];
  const candidates = theme.groups.filter(isSchemeGroup);
  // A lone `.light` class has no dark to pair with, so it's an ordinary on/off row.
  const schemeGroups = candidates.some((group) => group.modes.some((mode) => !isLight(mode)))
    ? candidates
    : [];
  let schemeAdded = false;
  for (const group of theme.groups) {
    if (group.kind === "media") continue;
    if (schemeGroups.includes(group)) {
      if (schemeAdded) continue;
      schemeAdded = true;
      rows.push(schemeRow(schemeGroups, own, inherited, path, fromOf, sourceOf));
      continue;
    }
    const entry = own.find((candidate) => candidate.group === group.key)!;
    const parentMode = inherited.find((candidate) => candidate.group === group.key)?.mode ?? null;
    const source = sourceOf([entry], entry.mode === null ? undefined : entry);
    const pick = (mode: DesignModeKey | null): ModeChange =>
      mode === parentMode ? { clear: [group.key] } : { set: [mode!] };
    rows.push({
      id: group.key,
      label: group.label,
      source,
      from: source === "inherited" ? fromOf(entry) : null,
      options: [
        {
          id: "base",
          label: group.kind === "class" ? "Off" : "Default",
          selected: entry.mode === null,
          change: parentMode === null ? pick(null) : null,
          hint: parentMode === null ? null : BASE_UNAVAILABLE_HINT,
        },
        ...group.modes.map((mode) => ({
          id: mode.key,
          label: group.kind === "class" ? "On" : mode.label,
          selected: entry.mode === mode.key,
          change: pick(mode.key),
          hint: null,
        })),
      ],
      clear: source === "own" ? { clear: [group.key] } : null,
    });
  }
  return rows;
}

function schemeRow(
  groups: ReadonlyArray<ThemeModeGroup>,
  own: ReadonlyArray<NodeMode>,
  inherited: ReadonlyArray<NodeMode>,
  path: ReadonlyArray<DesignNodeId>,
  fromOf: (entry: NodeMode | undefined) => ModeRow["from"],
  sourceOf: (entries: ReadonlyArray<NodeMode>, applied: NodeMode | undefined) => ModeRow["source"],
): ModeRow {
  const keys = groups.map((group) => group.key);
  const modes = groups.flatMap((group) => group.modes);
  const light = modes.find(isLight);
  const dark = modes.find((mode) => !isLight(mode))!;
  const inRow = (entries: ReadonlyArray<NodeMode>) =>
    entries.filter((entry) => keys.includes(entry.group));
  const applied = nearest(inRow(own), path);
  const fromParent = nearest(inRow(inherited), path);
  const appliedMode = modes.find((mode) => mode.key === applied?.mode);
  const parentMode = modes.find((mode) => mode.key === fromParent?.mode);
  const parentDark = parentMode !== undefined && !isLight(parentMode);
  const setOnly = (mode: ThemeMode): ModeChange => ({
    set: [mode.key],
    clear: keys.filter((key) => key !== mode.group),
  });
  const source = sourceOf(inRow(own), applied);
  return {
    id: COLOR_SCHEME_ROW,
    label: "Colour scheme",
    source,
    from: source === "inherited" ? fromOf(applied) : null,
    options: [
      {
        id: light?.key ?? "base",
        label: "Light",
        selected: appliedMode === undefined || isLight(appliedMode),
        change: !parentDark ? { clear: keys } : light ? setOnly(light) : null,
        hint: !parentDark || light ? null : LIGHT_UNAVAILABLE_HINT,
      },
      {
        id: dark.key,
        label: "Dark",
        selected: appliedMode !== undefined && !isLight(appliedMode),
        change: parentDark ? { clear: keys } : setOnly(dark),
        hint: null,
      },
    ],
    clear: source === "own" ? { clear: keys } : null,
  };
}
