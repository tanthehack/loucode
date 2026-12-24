import { TAILWIND_BREAKPOINTS } from "@t3tools/design-core/breakpoints";
import { describe, expect, it } from "vite-plus/test";

import { editViewOf, resolveEditTarget } from "./selectionStore";

const context = {
  viewWidth: null,
  frameWidth: 1440,
  pin: null,
  forcedState: null,
  breakpoints: TAILWIND_BREAKPOINTS,
};

describe("resolveEditTarget", () => {
  it("follows the reported view, else the frame's width, unless a breakpoint is pinned", () => {
    expect(resolveEditTarget(context)).toEqual({ breakpoint: 1280 });
    expect(resolveEditTarget({ ...context, viewWidth: 390 })).toEqual({});
    expect(resolveEditTarget({ ...context, viewWidth: 800, forcedState: "hover" })).toEqual({
      breakpoint: 768,
      state: "hover",
    });
    expect(resolveEditTarget({ ...context, pin: { breakpoint: null } })).toEqual({});
    expect(resolveEditTarget({ ...context, viewWidth: 390, pin: { breakpoint: 1024 } })).toEqual({
      breakpoint: 1024,
    });
    expect(editViewOf({ ...context, forcedState: "focus-visible" })).toEqual({
      width: 1440,
      state: "focus-visible",
    });
  });
});
