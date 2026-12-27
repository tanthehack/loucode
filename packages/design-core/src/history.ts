// Undo history. Everything one agent turn does is one step (ADR 0005); Lou's edits are one
// step each unless they share a `groupId`. A step holds inverse ops, newest first, so undoing
// it means submitting each entry as a mutation at the current revision, in order.
import { DesignFrameId, DesignPageId } from "@t3tools/contracts/designCanvas";
import * as Schema from "effect/Schema";

import {
  Actor,
  FrameOp,
  PageOp,
  PagesOp,
  type AppliedFrameMutation,
  type AppliedPageMutation,
  type AppliedPagesMutation,
} from "./ops.ts";
import { ThemeFileOps, type AppliedThemeMutation } from "./themeEdits.ts";

export const UndoEntry = Schema.Union([
  Schema.Struct({
    scope: Schema.Literal("frame"),
    pageId: DesignPageId,
    frameId: DesignFrameId,
    ops: Schema.Array(FrameOp),
  }),
  Schema.Struct({ scope: Schema.Literal("page"), pageId: DesignPageId, ops: Schema.Array(PageOp) }),
  Schema.Struct({ scope: Schema.Literal("pages"), ops: Schema.Array(PagesOp) }),
  /** Theme files and design.json: submit `files` as one theme mutation. */
  Schema.Struct({ scope: Schema.Literal("theme"), files: Schema.Array(ThemeFileOps) }),
  /**
   * A library update (ADR 0038): write `package.json` and the lockfile back as they were, then
   * run the package manager's install. Applying it records the current texts as the inverse.
   */
  Schema.Struct({
    scope: Schema.Literal("packageFiles"),
    files: Schema.Array(Schema.Struct({ path: Schema.String, text: Schema.NullOr(Schema.String) })),
  }),
]);
export type UndoEntry = typeof UndoEntry.Type;

export const UndoStep = Schema.Struct({
  /** Edits with the same key merge into one step while it is the newest. */
  key: Schema.NullOr(Schema.String),
  actor: Actor,
  entries: Schema.Array(UndoEntry),
});
export type UndoStep = typeof UndoStep.Type;

export interface UndoHistory {
  readonly undo: ReadonlyArray<UndoStep>;
  readonly redo: ReadonlyArray<UndoStep>;
}

export const emptyHistory: UndoHistory = { undo: [], redo: [] };

const HISTORY_LIMIT = 100;

type Applied =
  | AppliedFrameMutation
  | AppliedPageMutation
  | AppliedPagesMutation
  | AppliedThemeMutation;

const inverseEntry = (applied: Applied): UndoEntry =>
  "files" in applied
    ? { scope: "theme", files: applied.inverse }
    : "frameId" in applied
      ? { scope: "frame", pageId: applied.pageId, frameId: applied.frameId, ops: applied.inverse }
      : "pageId" in applied
        ? { scope: "page", pageId: applied.pageId, ops: applied.inverse }
        : { scope: "pages", ops: applied.inverse };

function groupKey(applied: Applied): string | null {
  if (applied.actor.kind === "agent")
    return `agent:${applied.actor.threadId}:${applied.actor.turnId}`;
  return applied.groupId === undefined ? null : `${applied.actor.kind}:${applied.groupId}`;
}

function pushOrMerge(steps: ReadonlyArray<UndoStep>, applied: Applied): ReadonlyArray<UndoStep> {
  const key = groupKey(applied);
  const top = steps.at(-1);
  if (key !== null && top?.key === key) {
    return steps.with(steps.length - 1, {
      ...top,
      entries: [inverseEntry(applied), ...top.entries],
    });
  }
  return [...steps, { key, actor: applied.actor, entries: [inverseEntry(applied)] }].slice(
    -HISTORY_LIMIT,
  );
}

/** Records a new edit. Clears redo. */
export const recordEdit = (history: UndoHistory, applied: Applied): UndoHistory => ({
  undo: pushOrMerge(history.undo, applied),
  redo: [],
});

export const takeUndo = (history: UndoHistory) => {
  const step = history.undo.at(-1);
  return step && { step, history: { ...history, undo: history.undo.slice(0, -1) } };
};

export const takeRedo = (history: UndoHistory) => {
  const step = history.redo.at(-1);
  return step && { step, history: { ...history, redo: history.redo.slice(0, -1) } };
};

const stepFrom = (step: UndoStep, applied: ReadonlyArray<Applied>): UndoStep => ({
  key: null,
  actor: step.actor,
  entries: applied.map(inverseEntry).toReversed(),
});

/** After applying a taken undo step's entries, records how to redo them. */
export const recordUndo = (
  history: UndoHistory,
  step: UndoStep,
  applied: ReadonlyArray<Applied>,
): UndoHistory => ({ ...history, redo: [...history.redo, stepFrom(step, applied)] });

/** After applying a taken redo step's entries, records how to undo them again. */
export const recordRedo = (
  history: UndoHistory,
  step: UndoStep,
  applied: ReadonlyArray<Applied>,
): UndoHistory => ({ ...history, undo: [...history.undo, stepFrom(step, applied)] });
