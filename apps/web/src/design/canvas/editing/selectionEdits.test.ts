import { describe, expect, it } from "vite-plus/test";
import * as Result from "effect/Result";

import { parseDeclarations } from "./selectionEdits";

describe("parseDeclarations", () => {
  it("keeps declarations as typed, including !important and the last semicolon left off", () => {
    expect(
      Result.getOrThrow(parseDeclarations("color: var(--ink);\n  padding: 8px 16px !important\n")),
    ).toEqual([
      { property: "color", value: "var(--ink)" },
      { property: "padding", value: "8px 16px !important" },
    ]);
    expect(Result.getOrThrow(parseDeclarations("  \n"))).toEqual([]);
  });

  it.each([
    ["an unclosed bracket", "width: calc(100% - 8px;"],
    ["a comment", "/* note */ color: red;"],
    ["a nested rule", "&:hover { color: red; }"],
    ["text that isn't a declaration", "color red;"],
    ["an empty value", "color: ;"],
  ])("refuses %s, so nothing is applied", (_name, text) => {
    expect(Result.isFailure(parseDeclarations(text))).toBe(true);
  });
});
