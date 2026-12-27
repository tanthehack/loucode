import { SHADCN_CSS } from "@t3tools/design-core/fixtures/themes";
import { parseTheme } from "@t3tools/design-core/theme";
import { describe, expect, it } from "vite-plus/test";

import {
  createTokenEdit,
  detachedValue,
  filterTokens,
  tokenChip,
  tokenNameProblem,
  tokensForProperty,
} from "./tokenValues";

const theme = parseTheme([{ path: "globals.css", text: SHADCN_CSS }]);

describe("inspector token values", () => {
  it("names the token a value uses and resolves it through aliases in the node's modes", () => {
    expect(tokenChip(theme, "var(--color-primary)", [])).toEqual({
      name: "--color-primary",
      resolved: "oklch(0.205 0 0)",
    });
    expect(tokenChip(theme, "var(--color-primary)", [".dark"])?.resolved).toBe("oklch(0.922 0 0)");
    expect(tokenChip(theme, "var(--gone)", [])).toEqual({ name: "--gone", resolved: null });
    expect(tokenChip(theme, "calc(var(--radius) * 2)", [])).toBeNull();
    expect(tokenChip(theme, "#fff", [])).toBeNull();
  });

  it("detaches to the value the token has where the node is", () => {
    expect(detachedValue(theme, "var(--ring)", [".dark"])).toBe("oklch(0.556 0 0)");
    expect(detachedValue(theme, "var(--radius-lg)", [])).toBe("0.625rem");
    expect(detachedValue(theme, "var(--gone)", [])).toBeNull();
  });

  it("offers the tokens whose type fits the property, filtered by what's typed", () => {
    const colours = tokensForProperty(theme, "background-color");
    expect(colours).toContain("--color-primary");
    expect(colours).toContain("--primary");
    expect(colours).not.toContain("--radius-lg");
    expect(tokensForProperty(theme, "border-radius")).toEqual([
      "--radius-sm",
      "--radius-md",
      "--radius-lg",
      "--radius",
    ]);
    expect(filterTokens(colours, "--chart")).toEqual([
      "--color-chart-1",
      "--color-chart-2",
      "--color-chart-3",
      "--chart-1",
      "--chart-2",
      "--chart-3",
    ]);
  });

  it("checks a new token's name and builds the create edit", () => {
    expect(tokenNameProblem(theme, "--color-")).toBe("Finish the name.");
    expect(tokenNameProblem(theme, "primary")).toBe("There's already a token called --primary.");
    expect(tokenNameProblem(theme, "--2col")).not.toBeNull();
    expect(tokenNameProblem(theme, "brand-blue")).toBeNull();
    expect(createTokenEdit("brand-blue", "#2563eb", null)).toEqual({
      type: "createToken",
      name: "--brand-blue",
      value: "#2563eb",
    });
    expect(createTokenEdit("--color-brand", "#2563eb", "color")).toEqual({
      type: "createToken",
      name: "--color-brand",
      value: "#2563eb",
      collection: "color",
    });
  });
});
