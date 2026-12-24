import { describe, expect, it } from "vite-plus/test";

import { isSafeAttribute } from "./frameDom";

describe("isSafeAttribute", () => {
  it.each([
    ["class", "card", true],
    ["href", "https://example.com", true],
    ["src", "assets/hero.png", true],
    ["onclick", "steal()", false],
    ["ONLOAD", "steal()", false],
    ["href", " java\tscript:steal()", false],
    ["xlink:href", "JavaScript:steal()", false],
    ["formaction", "javascript:steal()", false],
    ["autofocus", "", false],
    ["data-lc-force", "hover", false],
  ])("%s=%s → %s", (name, value, safe) => {
    expect(isSafeAttribute(name, value)).toBe(safe);
  });
});
