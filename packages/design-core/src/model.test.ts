import { describe, expect, it } from "vite-plus/test";

import { isFlexOrGrid, type StyleBlock } from "./model.ts";

const base = (display: string): StyleBlock => ({
  breakpoint: null,
  state: null,
  declarations: [{ property: "display", value: display }],
});

describe("isFlexOrGrid", () => {
  it.each<[string, ReadonlyArray<StyleBlock>, boolean]>([
    ["flex", [base("flex")], true],
    ["inline-grid !important", [base("INLINE-GRID !important")], true],
    ["block", [base("block")], false],
    ["no rule", [], false],
    [
      "the last display wins",
      [
        {
          breakpoint: null,
          state: null,
          declarations: [
            { property: "display", value: "grid" },
            { property: "display", value: "block" },
          ],
        },
      ],
      false,
    ],
    ["flex only at a breakpoint", [{ ...base("flex"), breakpoint: 768 }], false],
    ["flex only on hover", [{ ...base("flex"), state: "hover" }], false],
  ])("%s", (_name, blocks, expected) => {
    expect(isFlexOrGrid({ blocks, raw: [] })).toBe(expected);
  });
});
