import { describe, expect, it } from "vite-plus/test";

import { MAX_ZOOM, MIN_ZOOM, fitBounds, screenToWorld, zoomAt } from "./camera";

describe("zoomAt", () => {
  it("keeps the world point under the pointer in place", () => {
    const camera = { x: 40, y: -20, zoom: 0.5 };
    const pointer = { x: 300, y: 200 };
    const before = screenToWorld(camera, pointer);
    const zoomed = zoomAt(camera, pointer, 2);
    expect(zoomed.zoom).toBe(2);
    expect(screenToWorld(zoomed, pointer)).toEqual(before);
  });

  it("stops at the zoom limits without drifting", () => {
    const camera = { x: 0, y: 0, zoom: MAX_ZOOM };
    expect(zoomAt(camera, { x: 100, y: 100 }, MAX_ZOOM * 4)).toEqual(camera);
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, { x: 0, y: 0 }, 0.0001).zoom).toBe(MIN_ZOOM);
  });
});

describe("fitBounds", () => {
  it("centres the frames, never zooming past 100%", () => {
    expect(
      fitBounds({ x: 100, y: 50, width: 200, height: 100 }, { width: 800, height: 600 }),
    ).toEqual({ x: 200, y: 200, zoom: 1 });
    const wide = fitBounds({ x: 0, y: 0, width: 2000, height: 500 }, { width: 1064, height: 600 });
    expect(wide.zoom).toBe(0.468);
    expect(wide.x).toBeCloseTo(64);
  });
});
