import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { parseFrameFile, serializeFrameFile } from "./frameFile.ts";
import { frameTokenUsage, renameTokenOps } from "./frameTokens.ts";
import { applyFrameOps } from "./ops.ts";

const SOURCE = `<style>
[data-id="root"] {
  background: var(--surface);
  @container (min-width: 768px) {
    &:hover {
      color: var(--text-xs--line-height, var(--brand));
    }
  }
}
[data-id="cta"] {
  border: 1px solid var(--brand);
  --brand-soft: var(--brand-strong);
}
</style>
<main data-id="root">
  <button data-id="cta">Go</button>
  <p data-id="note">Hi</p>
</main>
`;

const doc = Result.getOrThrow(parseFrameFile(SOURCE)).doc;

describe("frameTokenUsage", () => {
  it("lists the nodes whose styles use a token, not ones that share its prefix", () => {
    expect(frameTokenUsage(doc, "--brand")).toEqual(["root", "cta"]);
    expect(frameTokenUsage(doc, "--brand-strong")).toEqual(["cta"]);
    expect(frameTokenUsage(doc, "--muted")).toEqual([]);
  });
});

describe("renameTokenOps", () => {
  it("rewrites only the blocks that use the token, and undoes exactly", () => {
    const ops = renameTokenOps(doc, "--brand", "--accent", false);
    expect(ops.map((op) => op.type === "replaceStyleBlock" && [op.nodeId, op.target])).toEqual([
      ["root", { breakpoint: 768, state: "hover" }],
      ["cta", {}],
    ]);
    const { doc: next, inverse } = Result.getOrThrow(applyFrameOps(doc, ops));
    const html = serializeFrameFile(next!);
    expect(html).toContain("color: var(--text-xs--line-height, var(--accent));");
    expect(html).toContain(
      "border: 1px solid var(--accent);\n  --brand-soft: var(--brand-strong);",
    );
    expect(serializeFrameFile(Result.getOrThrow(applyFrameOps(next, inverse)).doc!)).toBe(
      serializeFrameFile(doc),
    );
  });

  it("swaps the whole frame when kept CSS mentions the token", () => {
    const kept = Result.getOrThrow(
      parseFrameFile(`<style>
[data-id="root"] {
  &::before { color: var(--brand); }
}
</style>
<main data-id="root"></main>
`),
    ).doc;
    const ops = renameTokenOps(kept, "--brand", "--accent", false);
    expect(ops.map((op) => op.type)).toEqual(["replaceFrame"]);
    expect(serializeFrameFile(Result.getOrThrow(applyFrameOps(kept, ops)).doc!)).toContain(
      "var(--accent)",
    );
  });
});
