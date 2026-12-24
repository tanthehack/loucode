import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { parseFrameFile } from "./frameFile.ts";
import { inspectorView, type InspectorView } from "./inspector.ts";
import type { FrameDoc } from "./model.ts";

const doc: FrameDoc = Result.getOrThrow(
  parseFrameFile(`<style>
[data-id="root"] {
  display: flex;
  flex-direction: column;
  padding: 24px 16px;
}
[data-id="a"] {
  padding: 8px;
  background: var(--accent);
  &::before {
    content: "";
  }
  @container (min-width: 768px) {
    padding-top: 12px;
  }
}
[data-id="b"] {
  padding: 4px;
}
</style>
<main data-id="root"><button data-id="a">Go</button><button data-id="b">Stop</button></main>
`),
).doc;

const fieldOf = (view: InspectorView | null, section: string, key: string) =>
  view?.sections.find((entry) => entry.key === section)?.fields.find((entry) => entry.key === key);

const md = { width: 800, state: null } as const;

describe("inspectorView", () => {
  it("shows what is set here, what is inherited and where it comes from", () => {
    const view = inspectorView([{ doc, nodeId: "a" }], md, { breakpoint: 768 });
    expect(fieldOf(view, "layout", "padding")).toMatchObject({
      value: "12px 8px 8px",
      status: "set",
      from: { breakpoint: 768 },
    });
    expect(fieldOf(view, "fill", "background-color")).toMatchObject({
      value: "var(--accent)",
      status: "inherited",
      from: {},
    });
    expect(fieldOf(view, "position", "width")).toMatchObject({ status: "unset", mode: "fill" });
    expect(view?.sections.find((entry) => entry.key === "stroke")?.hasValues).toBe(false);
  });

  it("marks values that differ across the selection as mixed", () => {
    const view = inspectorView(
      [
        { doc, nodeId: "a" },
        { doc, nodeId: "b" },
      ],
      md,
      {},
    );
    expect(fieldOf(view, "layout", "padding")).toMatchObject({ mixed: true, value: null });
    expect(fieldOf(view, "fill", "background-color")).toMatchObject({
      mixed: true,
      status: "mixed",
    });
    expect(view?.css).toBeNull();
  });

  it("shows flex fields for a flex container and text for a text node", () => {
    const root = inspectorView([{ doc, nodeId: "root" }], md, {});
    expect(fieldOf(root, "layout", "flex-direction")?.value).toBe("column");
    expect(fieldOf(root, "layout", "grid-template-columns")).toBeUndefined();
    expect(root?.sections.some((entry) => entry.key === "text")).toBe(false);
    const button = inspectorView([{ doc, nodeId: "a" }], md, {});
    expect(button?.sections.some((entry) => entry.key === "text")).toBe(true);
  });

  it("lists the CSS blocks with the target, and kept CSS read-only", () => {
    const view = inspectorView([{ doc, nodeId: "a" }], md, { state: "hover" });
    expect(view?.css?.blocks.map((block) => [block.target, block.isTarget])).toEqual([
      [{}, false],
      [{ state: "hover" }, true],
      [{ breakpoint: 768 }, false],
    ]);
    expect(view?.css?.kept).toEqual(['&::before {\n    content: "";\n  }']);
  });

  it("says when the pinned target doesn't apply at this width", () => {
    const view = inspectorView(
      [{ doc, nodeId: "a" }],
      { width: 390, state: null },
      { breakpoint: 768 },
    );
    expect(view?.targetApplies).toBe(false);
  });
});
