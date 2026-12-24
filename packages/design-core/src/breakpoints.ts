// The canvas's breakpoint list and which one an edit lands on (ADR 0015). Frames store pixel
// min-widths (ADR 0035); the theme's `--breakpoint-*` tokens, else Tailwind's defaults, only
// name them. A width a frame uses that no token names still shows, labelled by its pixels.
import type { DesignStyleState, DesignStyleTarget } from "@t3tools/contracts/designCanvas";

import { walkElements, type FrameDoc } from "./model.ts";

export interface Breakpoint {
  readonly width: number;
  /** The theme's name for it (`md`), or null for a width only a frame uses. */
  readonly name: string | null;
}

export const TAILWIND_BREAKPOINTS: ReadonlyArray<Breakpoint> = [
  { name: "sm", width: 640 },
  { name: "md", width: 768 },
  { name: "lg", width: 1024 },
  { name: "xl", width: 1280 },
  { name: "2xl", width: 1536 },
];

const BREAKPOINT_TOKEN = /^--breakpoint-([A-Za-z0-9_-]+)$/;
const LENGTH = /^(\d+(?:\.\d+)?)(px|rem|em)$/;
const ROOT_FONT_SIZE = 16;

/**
 * Named breakpoints from the theme's tokens (`--breakpoint-md: 48rem`). Values that aren't a
 * plain px or rem length are skipped. Null when the theme has none, so Tailwind's apply.
 */
export function themeBreakpoints(tokens: {
  readonly [name: string]: string;
}): ReadonlyArray<Breakpoint> | null {
  const found: Breakpoint[] = [];
  for (const [token, value] of Object.entries(tokens)) {
    const name = BREAKPOINT_TOKEN.exec(token)?.[1];
    const length = LENGTH.exec(value.trim());
    if (name === undefined || length === null) continue;
    const width = Math.round(Number(length[1]) * (length[2] === "px" ? 1 : ROOT_FONT_SIZE));
    if (width >= 1 && width <= 8192) found.push({ name, width });
  }
  return found.length === 0 ? null : found.toSorted((a, b) => a.width - b.width);
}

/** Every min-width a frame's rules use. */
function usedBreakpoints(doc: FrameDoc): ReadonlySet<number> {
  const widths = new Set<number>();
  walkElements(doc.root, (element) => {
    for (const block of element.style.blocks) {
      if (block.breakpoint !== null) widths.add(block.breakpoint);
    }
  });
  return widths;
}

/**
 * The breakpoints the canvas offers: the named ones plus any other width the frames use, sorted.
 * Two names for one width keep the first.
 */
export function canvasBreakpoints(
  named: ReadonlyArray<Breakpoint> | null,
  docs: Iterable<FrameDoc>,
): ReadonlyArray<Breakpoint> {
  const byWidth = new Map<number, Breakpoint>();
  for (const breakpoint of named ?? TAILWIND_BREAKPOINTS) {
    if (!byWidth.has(breakpoint.width)) byWidth.set(breakpoint.width, breakpoint);
  }
  for (const doc of docs) {
    for (const width of usedBreakpoints(doc)) {
      if (!byWidth.has(width)) byWidth.set(width, { name: null, width });
    }
  }
  return [...byWidth.values()].toSorted((a, b) => a.width - b.width);
}

/**
 * Where an edit lands when Lou edits in a view of this width: the largest breakpoint at or
 * under it, or Base below the smallest. The state is the one forced on the selection.
 */
export function targetForWidth(
  breakpoints: ReadonlyArray<Breakpoint>,
  width: number,
  state: DesignStyleState | null = null,
): DesignStyleTarget {
  const band = breakpoints.findLast((breakpoint) => breakpoint.width <= width);
  return {
    ...(band === undefined ? {} : { breakpoint: band.width }),
    ...(state === null ? {} : { state }),
  };
}

/** The context bar's words: `Base`, `md`, `md · :hover`, `900px · :hover`. */
export function targetLabel(
  target: DesignStyleTarget,
  breakpoints: ReadonlyArray<Breakpoint>,
): string {
  const width = target.breakpoint;
  const name =
    width === undefined
      ? "Base"
      : (breakpoints.find((breakpoint) => breakpoint.width === width)?.name ?? `${width}px`);
  return target.state === undefined ? name : `${name} · :${target.state}`;
}
