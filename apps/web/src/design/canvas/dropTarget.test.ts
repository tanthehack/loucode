import { describe, expect, it } from "vite-plus/test";

import type { Rect } from "./camera";
import { dropTargetAt, insertionPoint, type Flow, type LayoutBox } from "./dropTarget";

const rect = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
});
const row: Flow = { axis: "row", wrap: false, reverse: false };
const column: Flow = { axis: "column", wrap: false, reverse: false };
const grid: Flow = { axis: "row", wrap: true, reverse: false };

// Three 100×40 items in a row, 20 apart.
const items = ["a", "b", "c"].map((id, index) => ({ id, rect: rect(index * 120, 0, 100, 40) }));
const container = rect(0, 0, 340, 40);

describe("insertionPoint", () => {
  it.each([
    ["before the first item", 10, "a", 0],
    ["between the first two, past the first's middle", 60, "b", 110],
    ["between the last two", 200, "c", 230],
    ["at the end, past the last's middle", 300, null, 340],
  ])("in a row: %s", (_, x, beforeId, lineX) => {
    const { beforeId: before, indicator } = insertionPoint(items, row, container, { x, y: 20 });
    expect(before).toBe(beforeId);
    expect(indicator).toEqual({ kind: "line", from: { x: lineX, y: 0 }, to: { x: lineX, y: 40 } });
  });

  it("uses the vertical axis in a column", () => {
    const stacked = items.map((item, index) => ({ ...item, rect: rect(0, index * 60, 100, 40) }));
    const point = insertionPoint(stacked, column, rect(0, 0, 100, 160), { x: 50, y: 75 });
    expect(point.beforeId).toBe("b");
    expect(point.indicator).toEqual({ kind: "line", from: { x: 0, y: 50 }, to: { x: 100, y: 50 } });
  });

  it("in a reversed row, later items come first along the axis", () => {
    const reversed = items.map((item, index) => ({
      ...item,
      rect: rect(240 - index * 120, 0, 100, 40),
    }));
    const flow = { ...row, reverse: true };
    expect(insertionPoint(reversed, flow, container, { x: 200, y: 20 }).beforeId).toBe("b");
    expect(insertionPoint(reversed, flow, container, { x: 10, y: 20 }).beforeId).toBeNull();
  });

  it("picks the nearest line of a grid, and its end goes before the next line's first", () => {
    // Two columns: a b / c d.
    const cells = ["a", "b", "c", "d"].map((id, index) => ({
      id,
      rect: rect((index % 2) * 120, Math.floor(index / 2) * 60, 100, 40),
    }));
    const box = rect(0, 0, 220, 100);
    expect(insertionPoint(cells, grid, box, { x: 10, y: 80 }).beforeId).toBe("c");
    expect(insertionPoint(cells, grid, box, { x: 200, y: 10 }).beforeId).toBe("c");
    expect(insertionPoint(cells, grid, box, { x: 200, y: 70 }).beforeId).toBeNull();
  });

  it("outlines an empty container", () => {
    expect(insertionPoint([], row, container, { x: 5, y: 5 })).toEqual({
      beforeId: null,
      indicator: { kind: "box", rect: container },
    });
  });
});

describe("dropTargetAt", () => {
  // A column root holding a row card (with two items) and a text paragraph.
  const boxes: Record<string, LayoutBox> = {
    root: { rect: rect(0, 0, 400, 300), flow: column, inFlow: true },
    card: { rect: rect(0, 0, 400, 100), flow: row, inFlow: true },
    one: { rect: rect(20, 20, 100, 60), flow: null, inFlow: true },
    two: { rect: rect(140, 20, 100, 60), flow: null, inFlow: true },
    text: { rect: rect(0, 120, 400, 40), flow: null, inFlow: true },
    badge: { rect: rect(300, 250, 50, 20), flow: null, inFlow: false },
  };
  const children: Record<string, ReadonlyArray<string>> = {
    root: ["card", "text", "badge"],
    card: ["one", "two"],
  };
  const source = {
    box: (id: string) => boxes[id] ?? null,
    children: (id: string) => children[id] ?? [],
  };

  it("drops inside a container past its edge band", () => {
    expect(dropTargetAt(source, "root", { x: 130, y: 50 }, 12)).toMatchObject({
      parentId: "card",
      beforeId: "two",
    });
  });

  it("drops beside a container near its edge, and ignores absolute children", () => {
    expect(dropTargetAt(source, "root", { x: 200, y: 4 }, 12)).toMatchObject({
      parentId: "root",
      beforeId: "card",
    });
    expect(dropTargetAt(source, "root", { x: 200, y: 280 }, 12)).toMatchObject({
      parentId: "root",
      beforeId: null,
    });
  });

  it("never drops into a leaf, and not at all outside the frame", () => {
    expect(dropTargetAt(source, "root", { x: 200, y: 130 }, 12)).toMatchObject({
      parentId: "root",
      beforeId: "text",
    });
    expect(dropTargetAt(source, "root", { x: 500, y: 10 }, 12)).toBeNull();
  });
});
