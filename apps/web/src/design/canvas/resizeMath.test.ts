import { describe, expect, it } from "vite-plus/test";

import { resizeBox } from "./resizeMath";

const start = { width: 200, height: 100 };
const plain = { keepRatio: false, fromCentre: false };

describe("resizeBox", () => {
  it.each([
    ["se grows both", "se", { x: 10.4, y: 5.6 }, plain, { width: 210, height: 106, dx: 0, dy: 0 }],
    [
      "w moves the left edge",
      "w",
      { x: -20, y: 50 },
      plain,
      { width: 220, height: 100, dx: -20, dy: 0 },
    ],
    [
      "n moves the top edge",
      "n",
      { x: 0, y: 30 },
      plain,
      { width: 200, height: 70, dx: 0, dy: 30 },
    ],
    [
      "⌥ grows from the centre",
      "e",
      { x: 10, y: 0 },
      { keepRatio: false, fromCentre: true },
      { width: 220, height: 100, dx: -10, dy: 0 },
    ],
    [
      "⇧ on a corner follows the larger change",
      "se",
      { x: 100, y: 10 },
      { keepRatio: true, fromCentre: false },
      { width: 300, height: 150, dx: 0, dy: 0 },
    ],
    [
      "⇧ on a side grows the other axis about its middle",
      "e",
      { x: 200, y: 0 },
      { keepRatio: true, fromCentre: false },
      { width: 400, height: 200, dx: 0, dy: -50 },
    ],
    ["never below 1px", "e", { x: -500, y: 0 }, plain, { width: 1, height: 100, dx: 0, dy: 0 }],
  ] as const)("%s", (_, handle, delta, options, expected) => {
    expect(resizeBox(start, handle, delta, options)).toMatchObject(expected);
  });

  it("sets only the axes the handle drags, unless the ratio is kept", () => {
    expect(resizeBox(start, "e", { x: 5, y: 0 }, plain).axes).toEqual({
      width: true,
      height: false,
    });
    expect(resizeBox(start, "s", { x: 0, y: 5 }, plain).axes).toEqual({
      width: false,
      height: true,
    });
    expect(
      resizeBox(start, "s", { x: 0, y: 5 }, { keepRatio: true, fromCentre: false }).axes,
    ).toEqual({ width: true, height: true });
  });
});
