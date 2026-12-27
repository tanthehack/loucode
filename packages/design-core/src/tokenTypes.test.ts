import { describe, expect, it } from "vite-plus/test";

import { tokenType, tokenTypesForProperty } from "./tokenTypes.ts";

describe("tokenType", () => {
  it.each([
    // The Tailwind namespace decides, whatever the value looks like.
    ["--color-primary", "var(--primary)", "color"],
    ["--font-weight-bold", "700", "number"],
    ["--font-sans", "var(--app-font)", "font"],
    ["--text-xs", "0.75rem", "length"],
    ["--text-xs--line-height", "calc(1 / 0.75)", "number"],
    ["--shadow-dialog", "var(--dialog-shadow)", "shadow"],
    ["--spacing", "0.25rem", "length"],
    ["--ease-out", "cubic-bezier(0, 0, 0.2, 1)", "other"],
    // A bare name is only Tailwind's for --spacing; otherwise the value decides.
    ["--text", "#111111", "color"],
    ["--radius", "0.625rem", "length"],
    // From the value.
    ["--brand", "#3b5bdb", "color"],
    ["--surface", "oklch(1 0 0)", "color"],
    ["--soft", "color-mix(in srgb, var(--brand) 12%, white)", "color"],
    ["--ink", "rebeccapurple", "color"],
    ["--legacy", "222.2 84% 4.9%", "color"],
    ["--gutter", "calc(1rem + 2vw)", "length"],
    ["--pad", "8px 16px", "length"],
    ["--z", "46", "number"],
    ["--body", '"Source Sans 3", system-ui, sans-serif', "font"],
    ["--card-shadow", "0 1px 2px rgb(0 0 0 / 6%), 0 4px 12px rgb(0 0 0 / 8%)", "shadow"],
    ["--fill", "linear-gradient(#1e1e1e, #1e1e1e)", "other"],
    ["--alias", "var(--unknown, 4px)", "length"],
  ] as const)("%s: %s is %s", (name, value, type) => {
    expect(tokenType(name, value)).toBe(type);
  });

  it("types an alias and a calc() by the tokens they use", () => {
    const resolve = (name: string) =>
      name === "--spacing" ? "length" : name === "--brand" ? "color" : null;
    expect(tokenType("--accent", "var(--brand)", resolve)).toBe("color");
    expect(tokenType("--gap", "calc(var(--spacing) * 4)", resolve)).toBe("length");
  });
});

describe("tokenTypesForProperty", () => {
  it.each([
    ["background-color", ["color"]],
    ["border-left-color", ["color"]],
    ["padding-top", ["length"]],
    ["border-top-left-radius", ["length"]],
    ["box-shadow", ["shadow"]],
    ["font-family", ["font"]],
    ["line-height", ["number", "length"]],
    ["opacity", ["number"]],
    ["background", ["color", "other"]],
  ] as const)("%s takes %j", (property, types) => {
    expect([...tokenTypesForProperty(property)]).toEqual(types);
  });

  it("offers every type for custom and unknown properties", () => {
    expect(tokenTypesForProperty("--local").size).toBe(6);
    expect(tokenTypesForProperty("mask").size).toBe(6);
  });
});
