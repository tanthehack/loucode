import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { parseFrameFile, serializeFrameFile } from "./frameFile.ts";
import { collectIds, findElement, type FrameDoc } from "./model.ts";
import {
  applyFrameMutation,
  applyFrameOps,
  applyPageMutation,
  applyPagesMutation,
  cloneWithFreshIds,
  setTextOps,
  type FrameMutation,
  type FrameOp,
  type PageMutation,
} from "./ops.ts";
import type { PageFile } from "./pageFile.ts";

const doc: FrameDoc = Result.getOrThrow(
  parseFrameFile(`<style>
[data-id="root"] {
  display: flex;
  color: red;
  color: var(--text);
}
[data-id="card"] {
  padding: 8px;
  &:hover {
    background: var(--surface-hover);
  }
}
</style>
<main data-id="root"><section data-id="card"><h2 data-id="title" class="t">Hello <b data-id="b">you</b></h2></section><img data-id="img" src="a.png"><footer data-id="foot"><svg data-id="icon"><path d="M0 0h24"/></svg></footer></main>
`),
).doc;

const apply = (ops: ReadonlyArray<FrameOp>, from: FrameDoc | null = doc) =>
  Result.getOrThrow(applyFrameOps(from, ops));

const card = findElement(doc.root, "card")!;
const title = findElement(doc.root, "title")!;
const copy = cloneWithFreshIds(card, collectIds(doc.root));

describe("applyFrameOps", () => {
  it.each<[string, FrameOp]>([
    [
      "insertNodes",
      { type: "insertNodes", parentId: "foot", index: 0, nodes: [{ kind: "text", value: "©" }] },
    ],
    [
      "insertNodes (duplicate)",
      { type: "insertNodes", parentId: "root", index: 1, nodes: [copy.node] },
    ],
    ["removeNodes", { type: "removeNodes", parentId: "root", index: 0, count: 2 }],
    ["moveNode", { type: "moveNode", nodeId: "img", parentId: "card", index: 0 }],
    ["moveNode within parent", { type: "moveNode", nodeId: "foot", parentId: "root", index: 0 }],
    [
      "setStyles base",
      { type: "setStyles", nodeId: "root", target: {}, set: { color: "blue", gap: "4px" } },
    ],
    ["setStyles remove", { type: "setStyles", nodeId: "root", target: {}, set: { color: null } }],
    [
      "setStyles state in breakpoint",
      {
        type: "setStyles",
        nodeId: "card",
        target: { breakpoint: 768, state: "hover" },
        set: { color: "var(--accent)" },
      },
    ],
    [
      "replaceStyleBlock",
      { type: "replaceStyleBlock", nodeId: "card", target: { state: "hover" }, declarations: [] },
    ],
    [
      "setAttributes",
      { type: "setAttributes", nodeId: "title", set: { class: null, "aria-level": "2" } },
    ],
    ["replaceFrame", { type: "replaceFrame", doc: { root: title, raw: [] } }],
  ])("%s changes the frame and its inverse restores it exactly", (_name, op) => {
    const forward = apply([op]);
    expect(forward.doc).not.toEqual(doc);
    expect(apply(forward.inverse, forward.doc).doc).toEqual(doc);
  });

  it("writes a state × breakpoint edit as a nested block in the file", () => {
    const { doc: next } = apply([
      {
        type: "setStyles",
        nodeId: "card",
        target: { breakpoint: 768, state: "hover" },
        set: { color: "var(--accent)" },
      },
      { type: "setStyles", nodeId: "root", target: {}, set: { color: "blue" } },
    ]);
    expect(serializeFrameFile(next!)).toContain(`[data-id="root"] {
  display: flex;
  color: blue;
}
[data-id="card"] {
  padding: 8px;
  &:hover {
    background: var(--surface-hover);
  }
  @container (min-width: 768px) {
    &:hover {
      color: var(--accent);
    }
  }
}`);
  });

  it("sets text through remove + insert, undoable back to rich text", () => {
    const forward = apply(setTextOps(title, "Bye"));
    expect(findElement(forward.doc!.root, "title")!.children).toEqual([
      { kind: "text", value: "Bye" },
    ]);
    expect(apply(forward.inverse, forward.doc).doc).toEqual(doc);
  });

  it("creates and deletes whole frames with replaceFrame", () => {
    const created = apply([{ type: "replaceFrame", doc }], null);
    expect(created.doc).toEqual(doc);
    expect(apply(created.inverse, created.doc).doc).toBeNull();
  });

  it.each<[string, FrameOp, string]>([
    [
      "missing node",
      { type: "setStyles", nodeId: "nope", target: {}, set: { color: "red" } },
      "node-missing",
    ],
    [
      "void parent",
      { type: "moveNode", nodeId: "foot", parentId: "img", index: 0 },
      "not-a-container",
    ],
    [
      "an svg's contents",
      { type: "insertNodes", parentId: "icon", index: 0, nodes: [{ kind: "text", value: "x" }] },
      "not-a-container",
    ],
    [
      "into itself",
      { type: "moveNode", nodeId: "card", parentId: "b", index: 0 },
      "move-into-self",
    ],
    ["root", { type: "moveNode", nodeId: "root", parentId: "card", index: 0 }, "root-node"],
    [
      "out of range",
      { type: "removeNodes", parentId: "root", index: 2, count: 5 },
      "index-out-of-range",
    ],
    [
      "reused id",
      { type: "insertNodes", parentId: "root", index: 0, nodes: [card] },
      "duplicate-node-id",
    ],
    [
      "bad property",
      { type: "setStyles", nodeId: "root", target: {}, set: { "color;": "red" } },
      "invalid-property",
    ],
    [
      "value escaping its rule",
      {
        type: "setStyles",
        nodeId: "root",
        target: {},
        set: { color: "red } body { display: none" },
      },
      "invalid-value",
    ],
    [
      "data-id",
      { type: "setAttributes", nodeId: "root", set: { "data-id": "x" } },
      "reserved-attribute",
    ],
    [
      "style attribute",
      { type: "setAttributes", nodeId: "root", set: { style: "color: red" } },
      "reserved-attribute",
    ],
  ])("refuses %s", (_name, op, reason) => {
    const result = applyFrameOps(doc, [op]);
    expect(Result.isFailure(result) && result.failure.reason).toBe(reason);
  });

  it("is all or nothing and names the failing op", () => {
    const result = applyFrameOps(doc, [
      { type: "setStyles", nodeId: "root", target: {}, set: { gap: "4px" } },
      { type: "removeNodes", parentId: "nope", index: 0, count: 1 },
    ]);
    expect(Result.isFailure(result) && [result.failure.opIndex, result.failure.subject]).toEqual([
      1,
      "nope",
    ]);
  });

  it("refuses node ops on a frame that has no file", () => {
    const result = applyFrameOps(null, [
      { type: "setAttributes", nodeId: "root", set: { title: "x" } },
    ]);
    expect(Result.isFailure(result) && result.failure.reason).toBe("frame-missing");
  });
});

describe("applyFrameMutation", () => {
  const mutation: FrameMutation = {
    pageId: "home",
    frameId: "welcome",
    mutationId: "m1",
    expectedRevision: 3,
    actor: { kind: "user" },
    ops: [{ type: "setStyles", nodeId: "root", target: {}, set: { gap: "4px" } }],
  };

  it("applies on the expected revision and bumps it", () => {
    const { state, applied } = Result.getOrThrow(
      applyFrameMutation({ revision: 3, doc }, mutation),
    );
    expect(state.revision).toBe(4);
    expect(applied).toMatchObject({ mutationId: "m1", revision: 4, frameId: "welcome" });
    expect(applied.inverse).toEqual([
      {
        type: "replaceStyleBlock",
        nodeId: "root",
        target: {},
        declarations: [
          { property: "display", value: "flex" },
          { property: "color", value: "red" },
          { property: "color", value: "var(--text)" },
        ],
      },
    ]);
  });

  it("refuses an edit based on an older revision", () => {
    const result = applyFrameMutation({ revision: 5, doc }, mutation);
    expect(Result.isFailure(result) && result.failure).toMatchObject({
      _tag: "DesignStaleRevisionError",
      expectedRevision: 3,
      actualRevision: 5,
    });
  });
});

describe("applyPageMutation", () => {
  const page: PageFile = {
    version: 1,
    name: "Home",
    frames: [
      { id: "a", name: "A", x: 0, y: 0, width: 390, height: 844 },
      { id: "b", name: "B", x: 470, y: 0, width: 390, height: "auto" },
    ],
  };
  const mutate = (ops: PageMutation["ops"]) =>
    Result.getOrThrow(
      applyPageMutation(
        { revision: 1, page },
        { pageId: "home", mutationId: "p", expectedRevision: 1, actor: { kind: "user" }, ops },
      ),
    );

  it.each<[string, PageMutation["ops"]]>([
    [
      "add a frame",
      [
        {
          type: "putFrame",
          frame: { id: "c", name: "C", x: 0, y: 900, width: 1440, height: 900 },
          index: 2,
        },
      ],
    ],
    [
      "move a frame on the canvas",
      [{ type: "putFrame", frame: { ...page.frames[0]!, x: 40 }, index: 0 }],
    ],
    ["reorder", [{ type: "putFrame", frame: page.frames[0]!, index: 1 }]],
    ["remove a frame", [{ type: "removeFrame", frameId: "a" }]],
    ["rename the page", [{ type: "replacePage", page: { ...page, name: "Start" } }]],
    ["delete the page", [{ type: "replacePage", page: null }]],
  ])("%s, then undo it", (_name, ops) => {
    const forward = mutate(ops);
    expect(forward.state.page).not.toEqual(page);
    const back = Result.getOrThrow(
      applyPageMutation(forward.state, {
        pageId: "home",
        mutationId: "undo",
        expectedRevision: 2,
        actor: { kind: "user" },
        ops: forward.applied.inverse,
      }),
    );
    expect(back.state.page).toEqual(page);
  });
});

describe("applyPagesMutation", () => {
  it("swaps pages.json and undoes back, including from no file", () => {
    const forward = Result.getOrThrow(
      applyPagesMutation(
        { revision: 0, pages: null },
        {
          mutationId: "p",
          expectedRevision: 0,
          actor: { kind: "user" },
          ops: [{ type: "replacePages", pages: { version: 1, pages: ["home"] } }],
        },
      ),
    );
    expect(forward.state).toEqual({ revision: 1, pages: { version: 1, pages: ["home"] } });
    const back = Result.getOrThrow(
      applyPagesMutation(forward.state, {
        mutationId: "undo",
        expectedRevision: 1,
        actor: { kind: "user" },
        ops: forward.applied.inverse,
      }),
    );
    expect(back.state).toEqual({ revision: 2, pages: null });
  });
});
