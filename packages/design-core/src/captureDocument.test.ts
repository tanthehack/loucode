import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { forcedStateCss } from "./captureDocument.ts";
import { parseFrameFile } from "./frameFile.ts";

const doc = Result.getOrThrow(
  parseFrameFile(`<style>
[data-id="cta"] {
  background: var(--accent);
  &:hover {
    background: var(--accent-hover);
  }
  @container (min-width: 768px) {
    padding: 12px;
    &:hover {
      transform: translateY(-1px);
    }
  }
}
</style>
<main data-id="root"><button data-id="cta">Start</button></main>`),
).doc;

describe("forcedStateCss", () => {
  it("applies a state's blocks unconditionally, keeping breakpoints in order", () => {
    expect(
      forcedStateCss(doc, [
        { nodeId: "cta", state: "hover" },
        { nodeId: "cta", state: "active" },
        { nodeId: "missing", state: "hover" },
      ]),
    ).toBe(
      [
        '[data-id="cta"][data-id="cta"] {',
        "  background: var(--accent-hover);",
        "  @container (min-width: 768px) {",
        "    transform: translateY(-1px);",
        "  }",
        "}",
      ].join("\n"),
    );
  });
});
