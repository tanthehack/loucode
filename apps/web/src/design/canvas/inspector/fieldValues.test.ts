import { describe, expect, it } from "vite-plus/test";

import {
  hexColor,
  insetPosition,
  numberDisplay,
  opacityPercent,
  paddingRows,
  parseLength,
} from "./fieldValues";

describe("inspector field values", () => {
  it.each([
    ["16px", { amount: 16, unit: "px" }],
    ["-4.5rem", { amount: -4.5, unit: "rem" }],
    [".5", { amount: 0.5, unit: "" }],
    ["50%", { amount: 50, unit: "%" }],
    ["var(--space-4)", null],
    ["auto", null],
    ["calc(100% - 8px)", null],
  ] as const)("parseLength(%s)", (value, expected) => {
    expect(parseLength(value)).toEqual(expected);
  });

  it("shows numbers in a number field, the rest as text, and Mixed for a mixed selection", () => {
    expect(numberDisplay("24px", { mixed: false, unit: "px" })).toEqual({
      kind: "number",
      amount: 24,
      unit: "px",
    });
    expect(numberDisplay("0", { mixed: false, unit: "px" })).toEqual({
      kind: "number",
      amount: 0,
      unit: "px",
    });
    expect(numberDisplay(null, { mixed: false, unit: "px" })).toEqual({
      kind: "number",
      amount: null,
      unit: "px",
    });
    expect(numberDisplay("var(--gap)", { mixed: false, unit: "px" })).toEqual({
      kind: "text",
      text: "var(--gap)",
    });
    expect(numberDisplay(null, { mixed: true, unit: "px" })).toEqual({ kind: "mixed" });
  });

  it("splits padding into a vertical and horizontal pair when it pairs up, else four sides", () => {
    expect(paddingRows("8px 16px")).toEqual({ kind: "pair", vertical: "8px", horizontal: "16px" });
    expect(paddingRows("8px")).toEqual({ kind: "pair", vertical: "8px", horizontal: "8px" });
    expect(paddingRows("8px 16px 4px")).toEqual({
      kind: "sides",
      sides: { top: "8px", right: "16px", bottom: "4px", left: "16px" },
    });
    expect(paddingRows("4px / 8px")).toBeNull();
  });

  it("reads X and Y from inset, opacity as a percent and hex colours for the picker", () => {
    expect(insetPosition("10px auto auto 24px")).toEqual({ x: "24px", y: "10px" });
    expect(insetPosition(null)).toEqual({ x: "auto", y: "auto" });
    expect([opacityPercent(null), opacityPercent("0.5"), opacityPercent("40%")]).toEqual([
      100, 50, 40,
    ]);
    expect(opacityPercent("var(--muted)")).toBeNull();
    expect([hexColor("#ABC"), hexColor("#2f8cff"), hexColor("var(--accent)")]).toEqual([
      "#aabbcc",
      "#2f8cff",
      null,
    ]);
  });
});
