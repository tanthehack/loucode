// The extra widths a frame shows side by side (ADR 0015). App state, not saved in git: it lasts
// while the app is open.
import { targetForWidth, targetLabel, type Breakpoint } from "@t3tools/design-core/breakpoints";
import { create } from "zustand";

/** A phone width, so a desktop frame can always show the Base view next to it. */
const BASE_PREVIEW_WIDTH = 390;
/** Gap between a frame and its extra views on the canvas. */
const VIEW_GAP = 40;

interface LiveWidthsState {
  /** Extra widths by `pageId/frameId`, narrowest first. */
  readonly widths: { readonly [frameKey: string]: ReadonlyArray<number> };
  readonly add: (frameKey: string, width: number) => void;
  readonly remove: (frameKey: string, width: number) => void;
}

export const liveWidthsKey = (pageId: string, frameId: string) => `${pageId}/${frameId}`;

const NO_WIDTHS: ReadonlyArray<number> = [];

export const useLiveWidthsStore = create<LiveWidthsState>()((set) => ({
  widths: {},
  add: (frameKey, width) =>
    set((state) => {
      const current = state.widths[frameKey] ?? NO_WIDTHS;
      if (current.includes(width)) return state;
      return {
        widths: { ...state.widths, [frameKey]: [...current, width].toSorted((a, b) => a - b) },
      };
    }),
  remove: (frameKey, width) =>
    set((state) => ({
      widths: {
        ...state.widths,
        [frameKey]: (state.widths[frameKey] ?? NO_WIDTHS).filter((entry) => entry !== width),
      },
    })),
}));

export interface WidthPreset {
  readonly width: number;
  /** What edits at this width land on: `Base`, `md`, `900px`. */
  readonly label: string;
}

/** The widths a frame can add: Base and each breakpoint, minus the ones it already shows. */
export function widthPresets(
  breakpoints: ReadonlyArray<Breakpoint>,
  shown: ReadonlyArray<number>,
): ReadonlyArray<WidthPreset> {
  const widths = [BASE_PREVIEW_WIDTH, ...breakpoints.map((breakpoint) => breakpoint.width)];
  return [...new Set(widths)]
    .filter((width) => !shown.includes(width))
    .toSorted((a, b) => a - b)
    .map((width) => ({ width, label: viewLabel(breakpoints, width) }));
}

/** The edit target a view of this width lands on, as the context bar names it. */
export const viewLabel = (breakpoints: ReadonlyArray<Breakpoint>, width: number) =>
  targetLabel(targetForWidth(breakpoints, width), breakpoints);

/** Where each extra view of a frame sits: to its right, in order, `VIEW_GAP` apart. */
export function viewOffsets(
  frameWidth: number,
  widths: ReadonlyArray<number>,
): ReadonlyArray<number> {
  const offsets: number[] = [];
  let x = frameWidth + VIEW_GAP;
  for (const width of widths) {
    offsets.push(x);
    x += width + VIEW_GAP;
  }
  return offsets;
}
