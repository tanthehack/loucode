import { describe, expect, it } from "vite-plus/test";

import { hexToHsv, hsvToHex, normalizeHexInput } from "./color";

describe("picker color conversion", () => {
  it.each(["#000000", "#ffffff", "#808080", "#ff0000", "#00ff00", "#0000ff", "#2563eb"])(
    "round trips %s through HSV without changing the persisted color",
    (hex) => {
      const { h, s, v } = hexToHsv(hex);
      expect(hsvToHex(h, s, v)).toBe(hex);
    },
  );

  it("represents black and greys without undefined saturation", () => {
    expect(hexToHsv("#000000")).toEqual({ h: 0, s: 0, v: 0 });
    expect(hexToHsv("#ffffff")).toEqual({ h: 0, s: 0, v: 1 });
  });
});

describe("normalizeHexInput", () => {
  it.each([
    ["2F8CFF", "#2f8cff"],
    ["#2f8cff", "#2f8cff"],
    [" fff ", "#ffffff"],
    ["#0a3", "#00aa33"],
    ["2F8CF", null],
    ["2F8CFF00", null],
    ["blue", null],
    ["", null],
  ])("reads %j as %j", (input, expected) => {
    expect(normalizeHexInput(input)).toBe(expected);
  });
});
