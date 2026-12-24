import { parseFrameFile } from "@t3tools/design-core/frameFile";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { nudgePlan, type ArrowKey } from "./nudge";

const doc = Result.getOrThrow(
  parseFrameFile(`<style>
[data-id="root"] { position: relative; }
[data-id="row"] { display: flex; }
[data-id="grid"] { display: grid; }
[data-id="pin"] { position: absolute; left: 4px; }
[data-id="pin2"] { position: absolute; top: 4px; }
</style>
<main data-id="root">
  <div data-id="row"><i data-id="r1"></i><i data-id="r2"></i><i data-id="r3"></i></div>
  <div data-id="grid"><i data-id="g1"></i><i data-id="g2"></i></div>
  <p data-id="text">Text</p>
  <span data-id="pin"></span>
  <span data-id="pin2"></span>
</main>`),
).doc;
const view = { width: 1024, state: null };

describe("nudgePlan", () => {
  it.each([
    [
      "absolute nodes move 1px",
      ["pin", "pin2"],
      "ArrowLeft",
      false,
      { kind: "absolute", delta: { x: -1, y: 0 } },
    ],
    ["⇧ moves them 10px", ["pin"], "ArrowDown", true, { kind: "absolute", delta: { x: 0, y: 10 } }],
    [
      "→ in a row goes after the next sibling",
      ["r1"],
      "ArrowRight",
      false,
      { kind: "reorder", parentId: "row", beforeId: "r3" },
    ],
    [
      "→ before the last goes to the end",
      ["r2"],
      "ArrowRight",
      false,
      { kind: "reorder", parentId: "row", beforeId: null },
    ],
    [
      "← goes before the previous sibling",
      ["r2", "r3"],
      "ArrowLeft",
      false,
      { kind: "reorder", parentId: "row", beforeId: "r1" },
    ],
    [
      "↓ in block flow reorders, skipping absolute siblings",
      ["grid"],
      "ArrowDown",
      false,
      { kind: "reorder", parentId: "root", beforeId: null },
    ],
    [
      "↑ in a grid reorders too",
      ["g2"],
      "ArrowUp",
      false,
      { kind: "reorder", parentId: "grid", beforeId: "g1" },
    ],
    ["↑ across a row does nothing", ["r2"], "ArrowUp", false, null],
    ["← at the start does nothing", ["r1"], "ArrowLeft", false, null],
    ["mixed absolute and flow does nothing", ["pin", "text"], "ArrowUp", false, null],
    ["different parents do nothing", ["r1", "g1"], "ArrowRight", false, null],
    ["the root does nothing", ["root"], "ArrowRight", false, null],
  ] as const)("%s", (_, nodeIds, key, large, expected) => {
    expect(nudgePlan(doc, nodeIds, key as ArrowKey, large, view)).toEqual(expected);
  });
});
