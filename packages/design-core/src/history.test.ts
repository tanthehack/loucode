import { ThreadId } from "@t3tools/contracts";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { parseFrameFile } from "./frameFile.ts";
import {
  emptyHistory,
  recordEdit,
  recordRedo,
  recordUndo,
  takeRedo,
  takeUndo,
  type UndoHistory,
  type UndoStep,
} from "./history.ts";
import type { FrameDoc } from "./model.ts";
import {
  applyFrameMutation,
  type Actor,
  type AppliedFrameMutation,
  type FrameOp,
  type FrameState,
} from "./ops.ts";

const frame = (html: string): FrameDoc => Result.getOrThrow(parseFrameFile(html)).doc;

const agent: Actor = { kind: "agent", threadId: ThreadId.make("thread-1"), turnId: "turn-1" };

// A tiny in-memory canvas: frame states plus the shared undo history.
function canvas(frames: Record<string, FrameDoc>) {
  const states = new Map<string, FrameState>(
    Object.entries(frames).map(([id, doc]) => [id, { revision: 1, doc }]),
  );
  let history: UndoHistory = emptyHistory;
  let counter = 0;
  const submit = (frameId: string, actor: Actor, ops: ReadonlyArray<FrameOp>, groupId?: string) => {
    const state = states.get(frameId)!;
    const { state: next, applied } = Result.getOrThrow(
      applyFrameMutation(state, {
        pageId: "home",
        frameId,
        mutationId: `m${(counter += 1)}`,
        expectedRevision: state.revision,
        actor,
        ops,
        ...(groupId === undefined ? {} : { groupId }),
      }),
    );
    states.set(frameId, next);
    return applied;
  };
  const replay = (step: UndoStep) =>
    step.entries.map((entry) => {
      if (entry.scope !== "frame") throw new Error("frame entries only in this test");
      return submit(entry.frameId, step.actor, entry.ops);
    });
  return {
    doc: (frameId: string) => states.get(frameId)!.doc,
    edit: (frameId: string, actor: Actor, ops: ReadonlyArray<FrameOp>, groupId?: string) => {
      history = recordEdit(history, submit(frameId, actor, ops, groupId));
    },
    undo: () => {
      const taken = takeUndo(history)!;
      history = recordUndo(taken.history, taken.step, replay(taken.step));
    },
    redo: () => {
      const taken = takeRedo(history)!;
      history = recordRedo(taken.history, taken.step, replay(taken.step));
    },
    history: () => history,
  };
}

const style = (nodeId: string, set: Record<string, string | null>): FrameOp => ({
  type: "setStyles",
  nodeId,
  target: {},
  set,
});

describe("undo history", () => {
  const a = frame('<div data-id="a"><p data-id="p">x</p></div>');
  const b = frame('<div data-id="b"></div>');

  it("undoes everything one agent turn did as one step, across frames", () => {
    const c = canvas({ a, b });
    c.edit("a", agent, [style("a", { gap: "4px" })]);
    c.edit("b", agent, [style("b", { color: "red" })]);
    c.edit("a", agent, [
      { type: "moveNode", nodeId: "p", parentId: "a", index: 0 },
      style("p", { margin: "0" }),
    ]);
    expect(c.history().undo).toHaveLength(1);
    expect(
      c.history().undo[0]!.entries.map((entry) => entry.scope === "frame" && entry.frameId),
    ).toEqual(["a", "b", "a"]);

    const after = { a: c.doc("a"), b: c.doc("b") };
    c.undo();
    expect([c.doc("a"), c.doc("b")]).toEqual([a, b]);
    c.redo();
    expect([c.doc("a"), c.doc("b")]).toEqual([after.a, after.b]);
  });

  it("keeps Lou's edits as their own steps, grouping only by groupId", () => {
    const c = canvas({ a });
    c.edit("a", agent, [style("a", { gap: "4px" })]);
    c.edit("a", { kind: "user" }, [style("a", { gap: "5px" })], "drag-1");
    c.edit("a", { kind: "user" }, [style("a", { gap: "6px" })], "drag-1");
    c.edit("a", { kind: "user" }, [style("a", { color: "red" })]);
    c.edit("a", { kind: "user" }, [style("a", { color: "blue" })]);
    expect(c.history().undo.map((step) => [step.actor.kind, step.entries.length])).toEqual([
      ["agent", 1],
      ["user", 2],
      ["user", 1],
      ["user", 1],
    ]);
  });

  it("starts a new step when the same turn continues after someone else's edit", () => {
    const c = canvas({ a });
    c.edit("a", agent, [style("a", { gap: "4px" })]);
    c.edit("a", { kind: "user" }, [style("a", { color: "red" })]);
    c.edit("a", agent, [style("a", { gap: "8px" })]);
    expect(c.history().undo).toHaveLength(3);
  });

  it("clears redo on a new edit", () => {
    const c = canvas({ a });
    c.edit("a", { kind: "user" }, [style("a", { gap: "4px" })]);
    c.undo();
    expect(c.history().redo).toHaveLength(1);
    c.edit("a", { kind: "user" }, [style("a", { gap: "2px" })]);
    expect(c.history().redo).toEqual([]);
  });

  it("records the applied inverse, newest first", () => {
    const applied: AppliedFrameMutation = {
      pageId: "home",
      frameId: "a",
      revision: 2,
      mutationId: "m",
      actor: agent,
      ops: [],
      inverse: [style("a", { gap: null })],
    };
    const history = recordEdit(recordEdit(emptyHistory, applied), { ...applied, frameId: "b" });
    expect(
      history.undo[0]!.entries.map((entry) => entry.scope === "frame" && entry.frameId),
    ).toEqual(["b", "a"]);
  });
});
