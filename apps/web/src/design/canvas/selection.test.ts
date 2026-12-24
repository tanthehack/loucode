import { parseFrameFile } from "@t3tools/design-core/frameFile";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { describeSelection, pointerTarget, pruneSelection } from "./selection";

const element = (attributes: Record<string, string>) => ({
  getAttribute: (name: string) => attributes[name] ?? null,
});
const shadowRoot = {};
const viewport = element({ "data-canvas-viewport": "" });
const host = element({ "data-canvas-frame": "welcome" });
const view = element({ "data-canvas-frame": "welcome", "data-canvas-view": "768" });

const doc = Result.getOrThrow(
  parseFrameFile(`<style></style>
<main data-id="root">
  <h1 data-id="title">Plan   your
  <em data-id="em">week</em></h1>
  <svg data-id="icon" viewBox="0 0 1 1"><path d="M0 0"/></svg>
</main>`),
).doc;
const docs = new Map([
  ["welcome", doc],
  ["loading", null],
]);

describe("pointerTarget", () => {
  const node = (nodeId: string | null, at: number | null = null) => ({
    kind: "node",
    frameId: "welcome",
    view: at,
    nodeId,
  });
  it.each([
    [
      "the nearest node inside the frame",
      [element({ "data-id": "em" }), element({ "data-id": "title" }), shadowRoot, host, viewport],
      node("em"),
    ],
    [
      "the svg for a shape inside it, which has no id",
      [element({}), element({ "data-id": "icon" }), shadowRoot, host, viewport],
      node("icon"),
    ],
    [
      "the live width a node was hit in",
      [element({ "data-id": "title" }), shadowRoot, view, viewport],
      node("title", 768),
    ],
    [
      "the frame for its label",
      [element({}), element({ "data-canvas-frame-label": "welcome" }), viewport],
      { kind: "label", frameId: "welcome", view: null },
    ],
    [
      "a resize handle",
      [element({ "data-canvas-handle": "se" }), element({}), viewport],
      { kind: "handle", handle: "se" },
    ],
    [
      "a control on a label, before the label",
      [
        element({ "data-canvas-control": "" }),
        element({ "data-canvas-frame-label": "welcome" }),
        viewport,
      ],
      { kind: "control" },
    ],
    ["the frame for its empty host", [host, viewport], node(null)],
    ["nothing on the empty canvas", [viewport, element({ "data-id": "app" })], null],
    ["nothing outside the canvas", [element({ "data-id": "app" })], null],
  ])("finds %s", (_, path, expected) => {
    expect(pointerTarget(path)).toEqual(expected);
  });
});

describe("pruneSelection", () => {
  it.each([
    [
      { frameId: "welcome", nodeId: "em" },
      { frameId: "welcome", nodeId: "em" },
    ],
    [{ frameId: "welcome", nodeId: "gone" }, null],
    [
      { frameId: "welcome", nodeId: null },
      { frameId: "welcome", nodeId: null },
    ],
    [{ frameId: "removed", nodeId: null }, null],
    [
      { frameId: "loading", nodeId: null },
      { frameId: "loading", nodeId: null },
    ],
    [{ frameId: "loading", nodeId: "title" }, null],
  ])("%o → %o", (selection, expected) => {
    expect(pruneSelection(selection, docs)).toEqual(expected);
  });
});

describe("describeSelection", () => {
  it("reports the node with its collapsed text, edits landing on Base", () => {
    expect(
      describeSelection([{ frameId: "welcome", nodeId: "title" }], "onboarding", docs),
    ).toEqual({
      pageId: "onboarding",
      nodes: [{ frameId: "welcome", nodeId: "title", tag: "h1", text: "Plan your week" }],
      target: {},
    });
  });

  it("reports a selected frame as its root node, and nothing for an empty selection", () => {
    expect(
      describeSelection([{ frameId: "welcome", nodeId: null }], "onboarding", docs).nodes[0],
    ).toMatchObject({ nodeId: "root", tag: "main" });
    expect(describeSelection([], "onboarding", docs)).toEqual({
      pageId: "onboarding",
      nodes: [],
      target: {},
    });
  });
});
