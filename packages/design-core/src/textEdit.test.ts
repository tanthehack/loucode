import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { parseFrameFile, serializeFrameFile } from "./frameFile.ts";
import { findElement, type FrameDoc } from "./model.ts";
import { applyFrameOps } from "./ops.ts";
import { textCommitOps, textDraftOf, textEditability, type TextDraft } from "./textEdit.ts";

const doc: FrameDoc = Result.getOrThrow(
  parseFrameFile(`<style>
[data-id="em"] {
  color: var(--accent);
}
</style>
<main data-id="root"><h1 data-id="title">Plan <strong data-id="em">your</strong> week</h1><button data-id="cta"><svg data-id="icon"><path d="M0 0"/></svg> Start</button><div data-id="card"><p data-id="p">Hi</p></div><p data-id="note">a<!-- todo -->b</p><img data-id="img" src="a.png"></main>
`),
).doc;

const commit = (nodeId: string, draft: TextDraft) => {
  const ops = Result.getOrThrow(textCommitOps(doc, nodeId, draft));
  const applied = Result.getOrThrow(applyFrameOps(doc, ops));
  return { ops, doc: applied.doc!, inverse: applied.inverse };
};

const html = (from: FrameDoc, id: string) =>
  serializeFrameFile({ root: findElement(from.root, id)!, raw: [] });

describe("textEditability", () => {
  it.each<[string, string | null]>([
    ["title", null],
    ["cta", null],
    ["card", "block-children"],
    ["note", "comments"],
    ["img", "void"],
    ["icon", "opaque"],
  ])("%s", (id, reason) => {
    const result = textEditability(findElement(doc.root, id)!);
    expect(result.editable ? null : result.reason).toBe(reason);
  });
});

describe("textCommitOps", () => {
  it("changes nothing when the draft is what the editor opened with", () => {
    for (const id of ["title", "cta"]) {
      const draft = textDraftOf(findElement(doc.root, id)!);
      expect(Result.getOrThrow(textCommitOps(doc, id, draft))).toEqual([]);
    }
  });

  it("keeps a mark's id and styles when its text changes", () => {
    const next = commit("title", [
      { kind: "text", value: "Plan " },
      { kind: "mark", tag: "strong", id: "em", children: [{ kind: "text", value: "our" }] },
      { kind: "text", value: " month" },
    ]);
    expect(html(next.doc, "title")).toContain(
      '[data-id="em"] {\n  color: var(--accent);\n}\n</style>\n<h1 data-id="title">Plan <strong data-id="em">our</strong> month</h1>',
    );
  });

  it("gives the second half of a split mark a fresh id and the same styles", () => {
    const half = (value: string) =>
      ({ kind: "mark", tag: "strong", id: "em", children: [{ kind: "text", value }] }) as const;
    const next = commit("title", [half("yo"), { kind: "text", value: "-" }, half("ur")]);
    const title = findElement(next.doc.root, "title")!;
    const marks = title.children.flatMap((child) => (child.kind === "element" ? [child] : []));
    expect(marks.map((mark) => mark.id)[0]).toBe("em");
    expect(marks[1]!.id).not.toBe("em");
    expect(marks[1]!.style).toEqual(marks[0]!.style);
  });

  it("unwraps a bare span, drops empty marks and joins text", () => {
    const next = commit("title", [
      { kind: "text", value: "Plan" },
      { kind: "mark", tag: "span", children: [{ kind: "text", value: " it" }] },
      { kind: "mark", tag: "em", children: [] },
    ]);
    expect(findElement(next.doc.root, "title")!.children).toEqual([
      { kind: "text", value: "Plan it" },
    ]);
    expect(findElement(next.doc.root, "em")).toBeUndefined();
  });

  it("keeps an atom exactly as it was", () => {
    const next = commit("cta", [
      { kind: "atom", id: "icon" },
      { kind: "text", value: " Begin" },
      { kind: "break" },
    ]);
    expect(html(next.doc, "cta")).toContain(
      '<button data-id="cta"><svg data-id="icon"><path d="M0 0"/></svg> Begin<br data-id=',
    );
  });

  it("is one remove and one insert whose inverse restores the element", () => {
    const next = commit("title", [{ kind: "text", value: "Plan" }]);
    expect(next.ops.map((op) => op.type)).toEqual(["removeNodes", "insertNodes"]);
    expect(Result.getOrThrow(applyFrameOps(next.doc, next.inverse)).doc).toEqual(doc);
  });

  it.each<[string, string, TextDraft]>([
    [
      "a tag outside the schema",
      "title",
      [{ kind: "mark", tag: "div", children: [{ kind: "text", value: "x" }] }],
    ],
    ["an atom the element didn't have", "title", [{ kind: "atom", id: "img" }]],
    [
      "a reserved attribute",
      "title",
      [
        {
          kind: "mark",
          tag: "a",
          attributes: { style: "x" },
          children: [{ kind: "text", value: "x" }],
        },
      ],
    ],
    ["an element the editor can't open", "card", [{ kind: "text", value: "x" }]],
  ])("refuses %s", (_name, id, draft) => {
    expect(Result.isFailure(textCommitOps(doc, id, draft))).toBe(true);
  });
});
