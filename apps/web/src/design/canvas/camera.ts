/** Where the canvas looks: a screen point is `world * zoom + (x, y)`, relative to the viewport. */
export interface Camera {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;

const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

/** Zooms to `zoom` keeping the world point under `anchor` (a screen point) where it is. */
export function zoomAt(camera: Camera, anchor: Point, zoom: number): Camera {
  const next = clampZoom(zoom);
  const ratio = next / camera.zoom;
  return {
    x: anchor.x - (anchor.x - camera.x) * ratio,
    y: anchor.y - (anchor.y - camera.y) * ratio,
    zoom: next,
  };
}

export const panBy = (camera: Camera, dx: number, dy: number): Camera => ({
  ...camera,
  x: camera.x + dx,
  y: camera.y + dy,
});

/** Centres `bounds` in the viewport, never above 100% so a lone small frame isn't blown up. */
export function fitBounds(
  bounds: Rect,
  viewport: { readonly width: number; readonly height: number },
  padding = 64,
): Camera {
  const zoom = clampZoom(
    Math.min(
      1,
      (viewport.width - padding * 2) / Math.max(1, bounds.width),
      (viewport.height - padding * 2) / Math.max(1, bounds.height),
    ),
  );
  return {
    x: (viewport.width - bounds.width * zoom) / 2 - bounds.x * zoom,
    y: (viewport.height - bounds.height * zoom) / 2 - bounds.y * zoom,
    zoom,
  };
}

export function unionRects(rects: ReadonlyArray<Rect>): Rect | null {
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

const LINE_HEIGHT_PX = 16;

/** A wheel event's delta in pixels, whatever unit the device reported. */
export function wheelPixels(
  event: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode">,
  pageHeight: number,
): Point {
  const scale =
    event.deltaMode === 1 ? LINE_HEIGHT_PX : event.deltaMode === 2 ? Math.max(1, pageHeight) : 1;
  return { x: event.deltaX * scale, y: event.deltaY * scale };
}

/**
 * The zoom factor for a ctrl/⌘ wheel step. Trackpad pinches arrive as many small deltas, a mouse
 * notch as one large one; capping the delta keeps a notch to a comfortable step.
 */
export const wheelZoomFactor = (deltaY: number) =>
  Math.exp(-Math.min(50, Math.max(-50, deltaY)) * 0.01);

export const screenToWorld = (camera: Camera, point: Point): Point => ({
  x: (point.x - camera.x) / camera.zoom,
  y: (point.y - camera.y) / camera.zoom,
});
