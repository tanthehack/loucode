import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import type { StyleView } from "./cascade.ts";
import { emitNodeRule } from "./css.ts";
import {
  gestureGroupId,
  groupByFrame,
  makeAbsoluteEdit,
  makeFlowEdit,
  moveAbsoluteEdit,
  moveEdit,
  resetEdit,
  resizeEdit,
  sizingEdit,
  sizingMode,
  styleEdit,
  type MeasuredBox,
} from "./edits.ts";
import { parseFrameFile, serializeFrameFile } from "./frameFile.ts";
import { emptyHistory, recordEdit } from "./history.ts";
import { findElement, type FrameDoc } from "./model.ts";
import { applyFrameMutation, applyFrameOps, type FrameOp } from "./ops.ts";

const frame = (css: string, html: string): FrameDoc =>
  Result.getOrThrow(parseFrameFile(`<style>\n${css}\n</style>\n${html}\n`)).doc;

const after = (doc: FrameDoc, ops: ReadonlyArray<FrameOp>) =>
  Result.getOrThrow(applyFrameOps(doc, ops)).doc!;

const rule = (doc: FrameDoc, id: string) =>
  emitNodeRule(id, findElement(doc.root, id)!.style) ?? "";

const ids = (doc: FrameDoc, parentId: string) =>
  findElement(doc.root, parentId)!.children.flatMap((child) =>
    child.kind === "element" ? [child.id] : [],
  );

const narrow: StyleView = { width: 390, state: null };

describe("styleEdit", () => {
  const doc = frame(
    `[data-id="cta"] {
  padding: 8px 16px;
  border-radius: 4px / 8px;
}`,
    `<main data-id="root"><button data-id="cta">Go</button><button data-id="alt">No</button></main>`,
  );

  it("writes a state inside a breakpoint, on every selected node", () => {
    const ops = Result.getOrThrow(
      styleEdit(
        doc,
        ["cta", "alt"],
        { breakpoint: 768, state: "hover" },
        {
          "background-color": "var(--accent-hover)",
        },
      ),
    );
    const next = after(doc, ops);
    for (const id of ["cta", "alt"]) {
      expect(rule(next, id)).toContain(
        "@container (min-width: 768px) {\n    &:hover {\n      background-color: var(--accent-hover);",
      );
    }
  });

  it("changes nothing when the value is already there", () => {
    expect(Result.getOrThrow(styleEdit(doc, ["cta"], {}, { padding: "8px 16px" }))).toEqual([]);
  });

  it("folds a side edit into the shorthand already in the block", () => {
    const ops = Result.getOrThrow(styleEdit(doc, ["cta"], {}, { "padding-top": "12px" }));
    expect(rule(after(doc, ops), "cta")).toContain("padding: 12px 16px 8px;");
  });

  it("writes a shorthand over the longhands in the block", () => {
    const sides = after(
      doc,
      Result.getOrThrow(
        styleEdit(doc, ["alt"], {}, { "padding-top": "4px", "padding-left": "2px" }),
      ),
    );
    const ops = Result.getOrThrow(styleEdit(sides, ["alt"], {}, { padding: "6px" }));
    expect(rule(after(sides, ops), "alt")).toBe('[data-id="alt"] {\n  padding: 6px;\n}');
  });

  it("moves a longhand after a shorthand it can't fold into, so it still wins", () => {
    const withCorner = after(
      doc,
      Result.getOrThrow(styleEdit(doc, ["alt"], {}, { "border-top-left-radius": "1px" })),
    );
    const shorthandAfter = after(withCorner, [
      { type: "setStyles", nodeId: "alt", target: {}, set: { "border-radius": "4px / 8px" } },
    ]);
    const ops = Result.getOrThrow(
      styleEdit(shorthandAfter, ["alt"], {}, { "border-top-left-radius": "2px" }),
    );
    expect(rule(after(shorthandAfter, ops), "alt")).toBe(
      '[data-id="alt"] {\n  border-radius: 4px / 8px;\n  border-top-left-radius: 2px;\n}',
    );
  });

  it("reset removes the field's whole family at the target", () => {
    const md = after(
      doc,
      Result.getOrThrow(styleEdit(doc, ["cta"], { breakpoint: 768 }, { "padding-top": "20px" })),
    );
    const ops = Result.getOrThrow(resetEdit(md, ["cta"], { breakpoint: 768 }, ["padding"]));
    expect(rule(after(md, ops), "cta")).not.toContain("768px");
  });

  it("refuses a node that isn't there", () => {
    expect(Result.isFailure(styleEdit(doc, ["gone"], {}, { color: "red" }))).toBe(true);
  });
});

describe("sizing", () => {
  const doc = frame(
    `[data-id="row"] {
  display: flex;
}
[data-id="a"] {
  flex: 1;
}
[data-id="col"] {
  display: flex;
  flex-direction: column;
}`,
    `<main data-id="root"><div data-id="row"><div data-id="a"></div><div data-id="b"></div></div><div data-id="col"><p data-id="c"></p></div><p data-id="d"></p></main>`,
  );

  it.each<[string, "width" | "height", string]>([
    ["a", "width", "fill"],
    ["b", "width", "hug"],
    // A flex child stretches across the cross axis by default.
    ["b", "height", "fill"],
    ["c", "width", "fill"],
    ["d", "width", "fill"],
    ["d", "height", "hug"],
  ])("reads %s's %s as %s", (id, axis, mode) => {
    expect(sizingMode(doc, id, axis, narrow)).toBe(mode);
  });

  it("Fill along a row is flex: 1, and reads back as Fill", () => {
    const next = after(doc, Result.getOrThrow(sizingEdit(doc, ["b"], "width", "fill", {}, narrow)));
    expect(rule(next, "b")).toContain("flex: 1;");
    expect(sizingMode(next, "b", "width", narrow)).toBe("fill");
  });

  it("Fixed at md undoes a Base Fill by writing initial values, not by removing", () => {
    const md = { breakpoint: 768 };
    const wide: StyleView = { width: 800, state: null };
    const ops = Result.getOrThrow(sizingEdit(doc, ["a"], "width", "fixed", md, wide, { a: 240.4 }));
    const next = after(doc, ops);
    expect(rule(next, "a")).toContain(
      "@container (min-width: 768px) {\n    width: 240px;\n    flex: 0 1 auto;",
    );
    expect(sizingMode(next, "a", "width", wide)).toBe("fixed");
    expect(sizingMode(next, "a", "width", narrow)).toBe("fill");
  });

  it("Fill across a column is align-self: stretch; in block flow it is 100%", () => {
    const cross = after(
      doc,
      Result.getOrThrow(sizingEdit(doc, ["b"], "height", "fill", {}, narrow)),
    );
    expect(rule(cross, "b")).toContain("align-self: stretch;");
    const flow = after(doc, Result.getOrThrow(sizingEdit(doc, ["d"], "width", "fill", {}, narrow)));
    expect(rule(flow, "d")).toContain("width: 100%;");
  });

  it("a resize handle makes a Fill node Fixed", () => {
    const ops = Result.getOrThrow(
      resizeEdit(doc, [{ nodeId: "a", width: 180, height: 40 }], {}, narrow),
    );
    const next = after(doc, ops);
    expect(rule(next, "a")).toBe('[data-id="a"] {\n  width: 180px;\n  height: 40px;\n}');
    expect(sizingMode(next, "a", "width", narrow)).toBe("fixed");
  });

  it("Fixed needs the measured size", () => {
    expect(Result.isFailure(sizingEdit(doc, ["b"], "width", "fixed", {}, narrow))).toBe(true);
  });
});

describe("moveEdit", () => {
  const doc = frame(
    "",
    `<main data-id="root"><div data-id="a"></div><div data-id="b"></div><div data-id="c"></div><div data-id="d"><span data-id="e"></span></div></main>`,
  );
  const move = (nodeIds: string[], parentId: string, beforeId: string | null) =>
    after(doc, Result.getOrThrow(moveEdit(doc, nodeIds, { parentId, beforeId })));

  it.each<[string, string[], string | null, string[]]>([
    ["before a sibling", ["c"], "a", ["c", "a", "b", "d"]],
    ["to the end", ["a"], null, ["b", "c", "d", "a"]],
    [
      "several keep their order, whatever order they were picked in",
      ["c", "a"],
      "d",
      ["b", "a", "c", "d"],
    ],
    [
      "before one of the moved nodes means before the next one that stays",
      ["b", "c"],
      "c",
      ["a", "b", "c", "d"],
    ],
  ])("%s", (_name, nodeIds, beforeId, order) => {
    expect(ids(move(nodeIds, "root", beforeId), "root")).toEqual(order);
  });

  it("leaves out moves that change nothing", () => {
    expect(Result.getOrThrow(moveEdit(doc, ["a"], { parentId: "root", beforeId: "b" }))).toEqual(
      [],
    );
  });

  it("drops into another parent", () => {
    const next = move(["a"], "d", "e");
    expect(ids(next, "d")).toEqual(["a", "e"]);
    expect(ids(next, "root")).toEqual(["b", "c", "d"]);
  });

  it("keeps one node per line in a flex parent, and undoes exactly", () => {
    const flex = frame(
      `[data-id="root"] {\n  display: flex;\n}`,
      `<main data-id="root">\n  <h1 data-id="a"></h1>\n  <p data-id="b"></p>\n  <i data-id="c"></i>\n</main>`,
    );
    const html = (from: FrameDoc) => serializeFrameFile(from).split("</style>\n")[1]!;
    for (const [nodeId, beforeId, order] of [
      ["c", "a", "c a b"],
      ["a", null, "b c a"],
    ] as const) {
      const ops = Result.getOrThrow(moveEdit(flex, [nodeId], { parentId: "root", beforeId }));
      const applied = Result.getOrThrow(applyFrameOps(flex, ops));
      const lines = html(applied.doc!).split("\n").slice(1, 4);
      expect(lines.map((line) => /data-id="(\w)"/.exec(line)?.[1]).join(" ")).toBe(order);
      expect(lines.every((line) => line.startsWith("  <"))).toBe(true);
      expect(Result.getOrThrow(applyFrameOps(applied.doc, applied.inverse)).doc).toEqual(flex);
    }
  });

  it("refuses to move a node into itself", () => {
    expect(Result.isFailure(moveEdit(doc, ["d"], { parentId: "e", beforeId: null }))).toBe(true);
  });
});

describe("absolute position", () => {
  const doc = frame(
    `[data-id="badge"] {
  position: absolute;
  right: 8px;
  top: 4px;
}`,
    `<main data-id="root"><div data-id="card"><span data-id="badge"></span><p data-id="copy"></p></div></main>`,
  );
  const box: MeasuredBox = { left: 100, top: 4, right: 8, bottom: 50, width: 20, height: 10 };

  it("moves the side each axis is anchored to", () => {
    const ops = Result.getOrThrow(
      moveAbsoluteEdit(doc, [{ nodeId: "badge", box }], { x: 10, y: 5 }, {}, narrow),
    );
    const css = rule(after(doc, ops), "badge");
    expect(css).toContain("right: -2px;");
    expect(css).toContain("top: 9px;");
    expect(css).not.toContain("left");
  });

  it("refuses a node in the flow", () => {
    const moved = moveAbsoluteEdit(doc, [{ nodeId: "copy", box }], { x: 1, y: 0 }, {}, narrow);
    expect(Result.isFailure(moved)).toBe(true);
  });

  it("makes a node absolute where it is, and its static parent the containing block", () => {
    const ops = Result.getOrThrow(
      makeAbsoluteEdit(doc, [{ nodeId: "copy", box: { ...box, left: 12.6, top: 30 } }], {}, narrow),
    );
    const next = after(doc, ops);
    expect(rule(next, "card")).toBe('[data-id="card"] {\n  position: relative;\n}');
    expect(rule(next, "copy")).toBe(
      '[data-id="copy"] {\n  position: absolute;\n  left: 13px;\n  top: 30px;\n  width: 20px;\n  height: 10px;\n}',
    );
    const back = after(next, Result.getOrThrow(makeFlowEdit(next, ["copy"], {})));
    expect(rule(back, "copy")).toBe('[data-id="copy"] {\n  width: 20px;\n  height: 10px;\n}');
  });
});

describe("gesture grouping", () => {
  it("one gesture across two frames is one mutation per frame and one undo step", () => {
    const one = frame("", `<main data-id="root"><p data-id="x"></p></main>`);
    const groupId = gestureGroupId("scrub", "s1");
    const selection = [
      { frameId: "welcome", nodeId: "x" },
      { frameId: "plan", nodeId: "x" },
      { frameId: "welcome", nodeId: "root" },
    ];
    let history = emptyHistory;
    for (const [frameId, nodeIds] of groupByFrame(selection)) {
      const ops = Result.getOrThrow(styleEdit(one, nodeIds, {}, { opacity: "0.5" }));
      const { applied } = Result.getOrThrow(
        applyFrameMutation(
          { revision: 1, doc: one },
          {
            pageId: "home",
            frameId,
            expectedRevision: 1,
            mutationId: frameId,
            actor: { kind: "user" },
            groupId,
            ops,
          },
        ),
      );
      history = recordEdit(history, applied);
    }
    expect([...groupByFrame(selection).values()]).toEqual([["x", "root"], ["x"]]);
    expect(history.undo).toHaveLength(1);
    expect(
      history.undo[0]!.entries.map((entry) => entry.scope === "frame" && entry.frameId),
    ).toEqual(["plan", "welcome"]);
  });
});
