import type { Point } from "./camera";

export const RESIZE_HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
export type ResizeHandle = (typeof RESIZE_HANDLES)[number];

export const isResizeHandle = (value: string | null): value is ResizeHandle =>
  value !== null && (RESIZE_HANDLES as ReadonlyArray<string>).includes(value);

export interface ResizeOptions {
  /** ⇧: keep the starting width-to-height ratio. */
  readonly keepRatio: boolean;
  /** ⌥: grow from the centre, so both opposite sides move. */
  readonly fromCentre: boolean;
}

export interface ResizeResult {
  readonly width: number;
  readonly height: number;
  /** How far the left and top edges moved, for nodes and frames placed by their corner. */
  readonly dx: number;
  readonly dy: number;
  /** The axes the gesture sets; the other keeps its mode (Hug, Fill) untouched. */
  readonly axes: { readonly width: boolean; readonly height: boolean };
}

/**
 * A resize handle dragged by `delta` (world px) from a box of `start` size. Sizes are whole
 * pixels, at least `min`.
 */
export function resizeBox(
  start: { readonly width: number; readonly height: number },
  handle: ResizeHandle,
  delta: Point,
  options: ResizeOptions,
  min = 1,
): ResizeResult {
  const sx = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
  const sy = handle.includes("s") ? 1 : handle.startsWith("n") ? -1 : 0;
  const factor = options.fromCentre ? 2 : 1;
  let width = start.width + sx * delta.x * factor;
  let height = start.height + sy * delta.y * factor;
  const ratio = options.keepRatio && start.width > 0 && start.height > 0;
  if (ratio) {
    const scaleX = width / start.width;
    const scaleY = height / start.height;
    const scale =
      sx === 0
        ? scaleY
        : sy === 0
          ? scaleX
          : Math.abs(scaleX - 1) >= Math.abs(scaleY - 1)
            ? scaleX
            : scaleY;
    width = start.width * scale;
    height = start.height * scale;
  }
  width = Math.max(min, Math.round(width));
  height = Math.max(min, Math.round(height));
  const grownX = width - start.width;
  const grownY = height - start.height;
  // The edge opposite the handle stays put; from the centre, or for the axis a side handle
  // drags along with the ratio, both edges move by half.
  const shift = (side: number, grown: number, follows: boolean) =>
    options.fromCentre || (side === 0 && follows) ? -grown / 2 : side < 0 ? -grown : 0;
  return {
    width,
    height,
    // `+ 0` turns a -0 into 0.
    dx: Math.round(shift(sx, grownX, ratio)) + 0,
    dy: Math.round(shift(sy, grownY, ratio)) + 0,
    axes: { width: sx !== 0 || ratio, height: sy !== 0 || ratio },
  };
}
