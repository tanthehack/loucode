import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { inheritedValue, resolveProperty, valueStatus, type StyleView } from "./cascade.ts";
import { parseFrameFile } from "./frameFile.ts";
import { findElement } from "./model.ts";

const doc = Result.getOrThrow(
  parseFrameFile(`<style>
[data-id="cta"] {
  padding: 8px 16px;
  background: var(--accent);
  border: 1px solid var(--line);
  border-radius: 4px / 8px;
  flex: 1;
  color: red;
  color: blue;
  opacity: 0.5 !important;
  &:hover {
    background: var(--accent-hover);
  }
  @container (min-width: 768px) {
    padding-top: 12px;
    background: var(--accent-md);
    opacity: 1;
    &:hover {
      color: green;
    }
  }
  @container (min-width: 1024px) {
    width: 320px;
  }
}
</style>
<main data-id="root"><button data-id="cta">Go</button></main>
`),
).doc;
const style = findElement(doc.root, "cta")!.style;

const at = (width: number, state: StyleView["state"] = null): StyleView => ({ width, state });

describe("resolveProperty", () => {
  it.each<[string, string, StyleView, string | null, object | null]>([
    ["Base below the first breakpoint", "background-color", at(390), "var(--accent)", {}],
    [
      "a breakpoint overrides Base",
      "background-color",
      at(800),
      "var(--accent-md)",
      { breakpoint: 768 },
    ],
    // `[data-id]:hover` is more specific than `[data-id]` inside @container, so Base hover wins.
    [
      "Base hover beats a plain breakpoint",
      "background-color",
      at(800, "hover"),
      "var(--accent-hover)",
      { state: "hover" },
    ],
    [
      "a breakpoint's hover beats Base hover",
      "color",
      at(800, "hover"),
      "green",
      { breakpoint: 768, state: "hover" },
    ],
    ["the last declaration in a block wins", "color", at(390), "blue", {}],
    ["!important beats a later breakpoint", "opacity", at(800), "0.5", {}],
    ["a side read through its shorthand", "padding-left", at(800), "16px", {}],
    [
      "a longhand at a breakpoint beats Base's shorthand",
      "padding-top",
      at(800),
      "12px",
      { breakpoint: 768 },
    ],
    ["a shorthand resolves side by side", "padding", at(800), "12px 16px 8px", { breakpoint: 768 }],
    ["border color from the border shorthand", "border-color", at(390), "var(--line)", {}],
    ["flex grow from `flex: 1`", "flex-grow", at(390), "1", {}],
    ["a form the controls can't split", "border-top-left-radius", at(390), null, {}],
    ["nothing sets it", "margin-top", at(390), null, null],
  ])("%s", (_name, property, view, value, from) => {
    const resolved = resolveProperty(style, property, view);
    expect(resolved?.value ?? null).toBe(value);
    expect(resolved?.from ?? null).toEqual(from);
  });
});

describe("valueStatus", () => {
  it.each<[string, string, StyleView, object, string]>([
    ["set at the target", "padding-top", at(800), { breakpoint: 768 }, "set"],
    ["inherited from Base at md", "padding-left", at(800), { breakpoint: 768 }, "inherited"],
    [
      "a shorthand with one side set here counts as set",
      "padding",
      at(800),
      { breakpoint: 768 },
      "set",
    ],
    [
      "inherited from the plain block at hover",
      "padding-left",
      at(390, "hover"),
      { state: "hover" },
      "inherited",
    ],
    ["editing Base while a larger width overrides it", "width", at(1100), {}, "shadowed"],
    [
      "set here but beaten by !important below",
      "opacity",
      at(800),
      { breakpoint: 768 },
      "shadowed",
    ],
    ["unset", "margin-top", at(800), { breakpoint: 768 }, "unset"],
  ])("%s", (_name, property, view, target, status) => {
    expect(valueStatus(style, property, view, target)).toBe(status);
  });
});

describe("inheritedValue", () => {
  it("is what removing the target's declaration falls back to", () => {
    expect(inheritedValue(style, "padding-top", { breakpoint: 768 })?.value).toBe("8px");
    expect(inheritedValue(style, "width", { breakpoint: 1024 })).toBeNull();
    // At md · :hover, Base's :hover is under the target and beats md's plain value.
    expect(
      inheritedValue(style, "background-color", { breakpoint: 768, state: "hover" })?.value,
    ).toBe("var(--accent-hover)");
  });
});
