import { parseFrameFile } from "@t3tools/design-core/frameFile";
import { findElement, type DesignNode, type FrameDoc } from "@t3tools/design-core/model";
import { applyFrameOps } from "@t3tools/design-core/ops";
import { textCommitOps } from "@t3tools/design-core/textEdit";
import { EditorState, TextSelection, type Command } from "@tiptap/pm/state";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { textDocOf, textDraftOfDoc, toggleInlineTag } from "./textDoc";
import { textTargetOf } from "./textTarget";

const FRAME = `<style>
[data-id="em"] { color: red; }
</style>
<main data-id="root">
  <h1 data-id="title">Plan <strong data-id="em">your</strong> week</h1>
  <button data-id="cta"><svg data-id="icon" viewBox="0 0 1 1"></svg> Go<br data-id="br">now</button>
  <h2 data-id="noted">Hi <!-- keep --><b data-id="b">there</b></h2>
  <section data-id="card"><!-- card --><p data-id="body">Body</p></section>
</main>
`;

const frame = (): FrameDoc => Result.getOrThrow(parseFrameFile(FRAME)).doc;

const html = (nodes: ReadonlyArray<DesignNode>): string =>
  nodes
    .map((node) =>
      node.kind === "text"
        ? node.value
        : node.kind === "comment"
          ? `<!--${node.value}-->`
          : node.tag === "br"
            ? `<br#${node.id}>`
            : `<${node.tag}#${node.id}>${html(node.children)}</${node.tag}>`,
    )
    .join("");

/** Edits `nodeId` with ProseMirror steps, commits, and returns its children and the new doc. */
function edit(nodeId: string, ...steps: ReadonlyArray<(state: EditorState) => EditorState>) {
  const doc = frame();
  let state = EditorState.create({ doc: textDocOf(findElement(doc.root, nodeId)!) });
  for (const step of steps) state = step(state);
  const ops = Result.getOrThrow(textCommitOps(doc, nodeId, textDraftOfDoc(state.doc)));
  const next = Result.getOrThrow(applyFrameOps(doc, ops)).doc!;
  return {
    ops,
    element: findElement(next.root, nodeId)!,
    children: html(findElement(next.root, nodeId)!.children),
  };
}

const select = (from: number, to: number) => (state: EditorState) =>
  state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
const type = (text: string, at: number) => (state: EditorState) =>
  state.apply(state.tr.insertText(text, at));
const run = (command: Command) => (state: EditorState) => {
  let next = state;
  command(state, (tr) => {
    next = state.apply(tr);
  });
  return next;
};

describe("text editing commits", () => {
  it("commits nothing when the text is unchanged", () => {
    expect(edit("title").ops).toEqual([]);
    expect(edit("cta").ops).toEqual([]);
  });

  it("replaces the contents and keeps inline ids and their styles", () => {
    // "Plan your week" -> "Plan your month": positions are character offsets.
    const result = edit("title", (state) => state.apply(state.tr.insertText("month", 10, 14)));
    expect(result.ops.map((op) => op.type)).toEqual(["removeNodes", "insertNodes"]);
    expect(result.children).toBe("Plan <strong#em>your</strong> month");
  });

  it("writes ⌘B as a new <strong> and unbolds a part as a split with a copy of the styles", () => {
    const bolded = edit("title", select(10, 14), run(toggleInlineTag("strong")));
    expect(bolded.children).toMatch(
      /^Plan <strong#em>your<\/strong> <strong#[\w-]+>week<\/strong>$/,
    );
    expect(bolded.children).not.toContain("strong#em>week");

    const split = edit("title", select(6, 7), run(toggleInlineTag("strong")));
    const [first, , second] = split.element.children;
    expect(split.children).toMatch(
      /^Plan <strong#em>y<\/strong>o<strong#[\w-]+>ur<\/strong> week$/,
    );
    expect(first?.kind === "element" && second?.kind === "element" && second.style).toEqual(
      first?.kind === "element" && first.style,
    );
  });

  it("puts a new mark around the marks it covers, and inside one that runs past it", () => {
    expect(edit("title", select(0, 14), run(toggleInlineTag("em"))).children).toMatch(
      /^<em#[\w-]+>Plan <strong#em>your<\/strong> week<\/em>$/,
    );
    expect(edit("title", select(6, 8), run(toggleInlineTag("em"))).children).toMatch(
      /^Plan <strong#em>y<em#[\w-]+>ou<\/em>r<\/strong> week$/,
    );
  });

  it("keeps icons and line breaks while the label around them changes", () => {
    // [icon] " Go" <br> "now": the icon is position 0, the break follows "Go".
    expect(edit("cta", type("!", 4)).children).toBe(" <svg#icon></svg> Go!<br#br>now".trimStart());
  });
});

describe("textTargetOf", () => {
  it.each([
    { hit: "em", expected: { kind: "edit", nodeId: "title" } },
    { hit: "icon", expected: { kind: "edit", nodeId: "cta" } },
    { hit: "b", expected: { kind: "has-comment" } },
    { hit: "body", expected: { kind: "edit", nodeId: "body" } },
    { hit: "card", expected: null },
    { hit: "root", expected: null },
  ])("double-clicking $hit", ({ hit, expected }) => {
    expect(textTargetOf(frame().root, hit)).toEqual(expected);
  });
});
