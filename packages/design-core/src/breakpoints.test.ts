import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import {
  canvasBreakpoints,
  TAILWIND_BREAKPOINTS,
  targetForWidth,
  targetLabel,
  themeBreakpoints,
} from "./breakpoints.ts";
import { parseFrameFile } from "./frameFile.ts";

describe("themeBreakpoints", () => {
  it("reads px and rem tokens, sorted, and skips other forms", () => {
    expect(
      themeBreakpoints({
        "--breakpoint-desktop": "1920px",
        "--breakpoint-md": "48rem",
        "--breakpoint-odd": "calc(40rem + 1px)",
        "--color-ground": "#161616",
      }),
    ).toEqual([
      { name: "md", width: 768 },
      { name: "desktop", width: 1920 },
    ]);
    expect(themeBreakpoints({ "--color-ground": "#161616" })).toBeNull();
  });
});

describe("canvasBreakpoints", () => {
  it("adds widths a frame uses that nothing names", () => {
    const doc = Result.getOrThrow(
      parseFrameFile(`<style>
[data-id="root"] {
  @container (min-width: 900px) { gap: 8px; }
  @container (min-width: 768px) { gap: 4px; }
}
</style>
<main data-id="root"></main>
`),
    ).doc;
    expect(canvasBreakpoints(null, [doc]).map((entry) => entry.name ?? entry.width)).toEqual([
      "sm",
      "md",
      900,
      "lg",
      "xl",
      "2xl",
    ]);
  });
});

describe("targetForWidth", () => {
  it.each<[number, object]>([
    [390, {}],
    [640, { breakpoint: 640 }],
    [800, { breakpoint: 768 }],
    [1440, { breakpoint: 1280 }],
  ])("a %ipx view edits %o", (width, target) => {
    expect(targetForWidth(TAILWIND_BREAKPOINTS, width)).toEqual(target);
  });

  it("carries the forced state", () => {
    expect(targetForWidth(TAILWIND_BREAKPOINTS, 800, "hover")).toEqual({
      breakpoint: 768,
      state: "hover",
    });
  });
});

describe("targetLabel", () => {
  it.each<[object, string]>([
    [{}, "Base"],
    [{ state: "hover" }, "Base · :hover"],
    [{ breakpoint: 768, state: "hover" }, "md · :hover"],
    [{ breakpoint: 900 }, "900px"],
  ])("%o reads %s", (target, label) => {
    expect(targetLabel(target, TAILWIND_BREAKPOINTS)).toBe(label);
  });
});
