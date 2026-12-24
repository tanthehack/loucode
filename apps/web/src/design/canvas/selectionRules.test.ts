import { parseFrameFile } from "@t3tools/design-core/frameFile";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import {
  childrenOfSelection,
  parentsOfSelection,
  pickNode,
  stepInto,
  topLevelNodes,
} from "./selectionRules";

const doc = Result.getOrThrow(
  parseFrameFile(`<style></style>
<main data-id="root">
  <section data-id="hero">
    <div data-id="copy">
      <h1 data-id="title">Plan <em data-id="em">your</em> week</h1>
      <p data-id="lede">Three things.</p>
    </div>
    <button data-id="cta">Start</button>
  </section>
  <footer data-id="footer"><a data-id="link">More</a></footer>
</main>`),
).doc;

describe("pickNode", () => {
  it.each([
    ["a top-level child with nothing focused", "em", null, false, "hero"],
    ["the frame for its background", "root", null, false, "root"],
    ["the deepest node with ⌘", "em", null, true, "em"],
    ["the focused node again for a click inside it", "em", "hero", false, "hero"],
    ["a sibling of the focused node", "cta", "copy", false, "cta"],
    [
      "the focused node's child's sibling's descendant at its level",
      "lede",
      "title",
      false,
      "lede",
    ],
    ["a node at an ancestor's level", "link", "title", false, "footer"],
    ["a top-level child when the frame is focused", "title", "root", false, "hero"],
    ["nothing for a node not in the frame", "gone", null, false, null],
  ])("picks %s", (_, hit, focus, deep, expected) => {
    expect(pickNode(doc, hit, focus, deep)).toBe(expected);
  });
});

describe("stepping in and out", () => {
  it("double-click steps one level toward the pointer, and stops at a leaf", () => {
    expect(stepInto(doc, "hero", "em")).toBe("copy");
    expect(stepInto(doc, "root", "em")).toBe("hero");
    expect(stepInto(doc, "em", "em")).toBeNull();
    expect(stepInto(doc, "footer", "em")).toBeNull();
  });

  it("Enter selects children, Escape the parents once each", () => {
    expect(childrenOfSelection(doc, ["hero", "footer"])).toEqual(["copy", "cta", "link"]);
    expect(childrenOfSelection(doc, ["lede"])).toBeNull();
    expect(parentsOfSelection(doc, ["title", "lede", "cta"])).toEqual(["copy", "hero"]);
    expect(parentsOfSelection(doc, ["root"])).toEqual([]);
  });

  it("keeps only outermost nodes, in file order, without the root", () => {
    expect(topLevelNodes(doc, ["em", "footer", "copy", "root"])).toEqual(["copy", "footer"]);
  });
});
