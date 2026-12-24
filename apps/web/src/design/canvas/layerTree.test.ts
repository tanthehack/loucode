import { parseFrameFile } from "@t3tools/design-core/frameFile";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { buildLayerRows, type LayerTreeFrame } from "./layerTree";
import {
  canvasSelectionFor,
  nextSelection,
  nodeRefFromCanvas,
  selectionForAgent,
} from "./selectionStore";

const doc = Result.getOrThrow(
  parseFrameFile(`<style>
[data-id="page"] { display: flex; }
</style>
<main data-id="page">
  <section data-id="hero">
    <h1 data-id="headline">Plan your week</h1>
    <div data-id="actions"><button data-id="cta">Start</button></div>
  </section>
  <p data-id="n1a">Generated id with text</p>
  <svg data-id="logo" viewBox="0 0 1 1"><g><circle r="1" /></g></svg>
</main>`),
).doc;

const frames: ReadonlyArray<LayerTreeFrame> = [
  { frameId: "welcome", name: "Welcome", doc },
  { frameId: "loading", name: "Loading", doc: null },
];

const visible = (rows: ReturnType<typeof buildLayerRows>) =>
  rows.map((row) => `${"  ".repeat(row.depth)}${row.label}${row.selected ? " *" : ""}`);

describe("buildLayerRows", () => {
  it("opens frames one level and shows a frame that hasn't loaded as one row", () => {
    const rows = buildLayerRows({ frames, selection: [], open: {} });
    expect(visible(rows)).toEqual([
      "Welcome",
      "  Hero",
      "  Generated id with text",
      "  Logo",
      "Loading",
    ]);
    expect(rows.map((row) => row.kind)).toEqual(["frame", "box", "text", "vector", "frame"]);
    expect(rows[0]!.nodeId).toBe("page");
  });

  it("reveals and marks a node selected on the canvas, until the user closes its parent", () => {
    const selection = [{ frameId: "welcome", nodeId: "cta" }];
    expect(visible(buildLayerRows({ frames, selection, open: {} }))).toEqual([
      "Welcome",
      "  Hero",
      "    Headline",
      "    Actions",
      "      Cta *",
      "  Generated id with text",
      "  Logo",
      "Loading",
    ]);
    expect(
      visible(buildLayerRows({ frames, selection, open: { "welcome/hero": false } })).slice(0, 3),
    ).toEqual(["Welcome", "  Hero", "  Generated id with text"]);
  });

  it("selects the same node in another frame separately", () => {
    const rows = buildLayerRows({
      frames: [frames[0]!, { frameId: "copy", name: "Copy", doc }],
      selection: [{ frameId: "copy", nodeId: "page" }],
      open: { "welcome/page": false, "copy/page": false },
    });
    expect(visible(rows)).toEqual(["Welcome", "Copy *"]);
  });
});

describe("selection", () => {
  it("toggles with shift and replaces otherwise", () => {
    const a = { frameId: "welcome", nodeId: "hero" };
    const b = { frameId: "welcome", nodeId: "cta" };
    expect(nextSelection([a], b, false)).toEqual([b]);
    expect(nextSelection([a], b, true)).toEqual([a, b]);
    expect(nextSelection([a, b], a, true)).toEqual([b]);
  });

  it("outlines the last picked node on the canvas, a frame standing for its root", () => {
    const docs = (frameId: string) => (frameId === "welcome" ? doc : null);
    const hero = { frameId: "welcome", nodeId: "hero" };
    const root = { frameId: "welcome", nodeId: "page" };
    expect(canvasSelectionFor([root, hero], docs)).toEqual({ frameId: "welcome", nodeId: "hero" });
    expect(canvasSelectionFor([hero, root], docs)).toEqual({ frameId: "welcome", nodeId: null });
    expect(canvasSelectionFor([], docs)).toBeNull();
    expect(nodeRefFromCanvas({ frameId: "welcome", nodeId: null }, docs)).toEqual(root);
    expect(nodeRefFromCanvas({ frameId: "welcome", nodeId: "cta" }, docs)).toEqual({
      frameId: "welcome",
      nodeId: "cta",
    });
    expect(nodeRefFromCanvas({ frameId: "loading", nodeId: null }, docs)).toBeNull();
  });

  it("reports only nodes that still exist to the agent, with their text", () => {
    expect(
      selectionForAgent(
        {
          pageId: "onboarding",
          nodes: [
            { frameId: "welcome", nodeId: "headline" },
            { frameId: "welcome", nodeId: "gone" },
            { frameId: "loading", nodeId: "page" },
          ],
          target: { state: "hover" },
        },
        (frameId) => (frameId === "welcome" ? doc : null),
      ),
    ).toEqual({
      pageId: "onboarding",
      nodes: [{ frameId: "welcome", nodeId: "headline", tag: "h1", text: "Plan your week" }],
      target: { state: "hover" },
    });
  });
});
