import { parseFrameFile } from "@t3tools/design-core/frameFile";
import type { FrameDoc } from "@t3tools/design-core/model";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { isAgentEdited, nextAgentMarks, NO_AGENT_MARKS } from "./agentEdits";

const doc = (rootCss: string, ctaCss = "color: red;"): FrameDoc =>
  Result.getOrThrow(
    parseFrameFile(
      `<style>\n[data-id="root"] {\n${rootCss}\n}\n[data-id="cta"] {\n${ctaCss}\n}\n</style>\n` +
        `<main data-id="root"><button data-id="cta">Go</button></main>\n`,
    ),
  ).doc;

const agent = (turnId: string) => ({ kind: "edit", actor: "agent", turnId }) as const;
const KEY = "home/a";

describe("nextAgentMarks", () => {
  it("marks what an agent turn changed, merging within the turn and replacing across turns", () => {
    const start = doc("padding: 8px;");
    const padded = doc("padding: 12px 8px;");
    let marks = nextAgentMarks(NO_AGENT_MARKS, KEY, start, padded, agent("t1"));
    expect(marks[KEY]).toEqual({ root: { turnId: "t1", properties: ["padding"] } });
    // A side field reads through the shorthand, so it shows the dot too.
    expect(isAgentEdited(marks[KEY]!.root, "padding-top")).toBe(true);
    expect(isAgentEdited(marks[KEY]!.root, "gap")).toBe(false);

    const gapped = doc("padding: 12px 8px;\ngap: 4px;");
    marks = nextAgentMarks(marks, KEY, padded, gapped, agent("t1"));
    expect(marks[KEY]!.root!.properties).toEqual(["padding", "gap"]);

    const next = doc("padding: 12px 8px;\ngap: 8px;");
    marks = nextAgentMarks(marks, KEY, gapped, next, agent("t2"));
    expect(marks[KEY]!.root).toEqual({ turnId: "t2", properties: ["gap"] });
  });

  it("clears a field when Lou changes it, and a turn's marks when it's undone", () => {
    const start = doc("padding: 8px;", "color: red;");
    const edited = doc("padding: 12px;\ngap: 4px;", "color: blue;");
    let marks = nextAgentMarks(NO_AGENT_MARKS, KEY, start, edited, agent("t1"));
    expect(Object.keys(marks[KEY]!)).toEqual(["root", "cta"]);

    // Lou edits the top padding: the shorthand folds it, so the padding mark goes, gap stays.
    const lou = doc("padding: 16px 12px 12px;\ngap: 4px;", "color: blue;");
    marks = nextAgentMarks(marks, KEY, edited, lou, { kind: "edit", actor: "user" });
    expect(marks[KEY]!.root!.properties).toEqual(["gap"]);
    expect(marks[KEY]!.cta).toBeDefined();

    // Undoing the turn arrives as an undo by the agent that made it.
    marks = nextAgentMarks(marks, KEY, lou, start, { kind: "undo", actor: "agent", turnId: "t1" });
    expect(marks).toEqual({});
  });

  it("drops marks on nodes that are gone, and counts a new node's own styles", () => {
    const start = doc("padding: 8px;");
    const marked = nextAgentMarks(
      NO_AGENT_MARKS,
      KEY,
      start,
      doc("padding: 9px;", "color: blue;"),
      agent("t1"),
    );
    const without = Result.getOrThrow(
      parseFrameFile(
        `<style>\n[data-id="root"] {\n  padding: 9px;\n}\n</style>\n<main data-id="root"></main>\n`,
      ),
    ).doc;
    const after = nextAgentMarks(marked, KEY, doc("padding: 9px;", "color: blue;"), without, {
      kind: "edit",
      actor: "user",
    });
    expect(Object.keys(after[KEY]!)).toEqual(["root"]);

    const added = nextAgentMarks(NO_AGENT_MARKS, KEY, without, doc("padding: 9px;"), agent("t3"));
    expect(added[KEY]).toEqual({ cta: { turnId: "t3", properties: ["color"] } });
  });

  it("shows the dot on W and H when Fill rewrote the flex beside them", () => {
    const marks = nextAgentMarks(
      NO_AGENT_MARKS,
      KEY,
      doc("display: flex;"),
      doc("display: flex;", "color: red;\nflex: 1;"),
      agent("t1"),
    );
    expect(isAgentEdited(marks[KEY]!.cta, "width", { sizing: true })).toBe(true);
    expect(isAgentEdited(marks[KEY]!.cta, "width")).toBe(false);
  });
});
