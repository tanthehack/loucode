import { parseFrameFile, serializeFrameFile } from "@t3tools/design-core/frameFile";
import { findElement, type FrameDoc } from "@t3tools/design-core/model";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import {
  deleteEdit,
  duplicateEdit,
  pasteDestination,
  pasteEdit,
  unwrapEdit,
  wrapEdit,
} from "./nodeEdits";

const doc = Result.getOrThrow(
  parseFrameFile(`<style>
[data-id="list"] {
  display: flex;
  flex-direction: column;
}
[data-id="a"] {
  color: red;
}
</style>
<main data-id="root">
  <ul data-id="list">
    <li data-id="a">A</li>
    <li data-id="b">B</li>
  </ul>
  <p data-id="text">Words</p>
</main>`),
).doc;

const body = (frame: FrameDoc) => serializeFrameFile(frame).replace(/^[\s\S]*<\/style>\n/, "");
const childIds = (frame: FrameDoc, id: string) =>
  findElement(frame.root, id)!.children.flatMap((child) =>
    child.kind === "element" ? [child.id] : [],
  );

describe("structure edits", () => {
  it("deletes a node with its line break, once even when its child is selected too", () => {
    const edit = deleteEdit(doc, ["a", "list"])!;
    expect(body(edit.doc)).toBe(`<main data-id="root">
  <p data-id="text">Words</p>
</main>
`);
    expect(body(deleteEdit(doc, ["a"])!.doc)).toContain(`<ul data-id="list">
    <li data-id="b">B</li>
  </ul>`);
    expect(deleteEdit(doc, ["root"])).toBeNull();
  });

  it("duplicates right after the original with fresh ids and the same styles", () => {
    const edit = duplicateEdit(doc, ["a"])!;
    const [copy] = edit.select;
    expect(childIds(edit.doc, "list")).toEqual(["a", copy, "b"]);
    expect(findElement(edit.doc.root, copy!)!.style).toEqual(findElement(doc.root, "a")!.style);
    expect(body(edit.doc)).toContain(`<li data-id="a">A</li>
    <li data-id="${copy}">A</li>
    <li data-id="b">B</li>`);
  });

  it("pastes into a selected container at its end, else after the selection", () => {
    expect(pasteDestination(doc, ["list"])).toEqual({ parentId: "list", index: 4 });
    expect(pasteDestination(doc, ["a"])).toEqual({ parentId: "list", index: 2 });
    expect(pasteDestination(doc, ["text"])).toEqual({ parentId: "root", index: 4 });
    expect(pasteDestination(doc, [])).toEqual({ parentId: "root", index: 4 });
    const clipboard = [findElement(doc.root, "a")!, findElement(doc.root, "b")!];
    const edit = pasteEdit(doc, clipboard, pasteDestination(doc, ["list"]))!;
    expect(childIds(edit.doc, "list")).toEqual(["a", "b", ...edit.select]);
    expect(edit.select.every((id) => !["a", "b"].includes(id))).toBe(true);
  });

  it("wraps siblings in a flex container in their place, and unwraps back", () => {
    const wrapped = wrapEdit(doc, ["b", "a"], "column")!;
    const [wrapper] = wrapped.select;
    expect(childIds(wrapped.doc, "list")).toEqual([wrapper]);
    expect(childIds(wrapped.doc, wrapper!)).toEqual(["a", "b"]);
    expect(wrapEdit(doc, ["a", "text"], "column")).toBeNull();
    const unwrapped = unwrapEdit(wrapped.doc, wrapper!)!;
    expect(childIds(unwrapped.doc, "list")).toEqual(["a", "b"]);
    expect(unwrapped.select).toEqual(["a", "b"]);
    expect(unwrapEdit(doc, "text")).toBeNull();
  });
});
