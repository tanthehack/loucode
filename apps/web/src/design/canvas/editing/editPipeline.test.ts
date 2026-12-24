import { ThreadId, type DesignFrameSnapshot } from "@t3tools/contracts";
import type { DesignListPagesResult, DesignWorkingOnMarker } from "@t3tools/contracts/designCanvas";
import { findElement } from "@t3tools/design-core/model";
import type { FrameOp } from "@t3tools/design-core/ops";
import { describe, expect, it, vi } from "vite-plus/test";

import type {
  DesignCanvasChange,
  DesignEditClient,
  DesignMutationOutcome,
  DesignMutationRequest,
} from "../canvasSource";
import { createDesignCanvasController, displayedFrame, frameKey } from "../canvasStore";
import { createDesignEditor, LOCKED_NOTE, STALE_NOTE } from "./editPipeline";

const KEY = frameKey("home", "a");
const html = (color: string) =>
  `<style>\n[data-id="root"] {\n  color: ${color};\n}\n</style>\n<main data-id="root"></main>\n`;
const snapshot = (revision: number, color: string): DesignFrameSnapshot => ({
  pageId: "home",
  frameId: "a",
  revision,
  html: html(color),
  issues: [],
  canRewrite: true,
});
const list = (revision: number): DesignListPagesResult => ({
  pagesRevision: 1,
  pages: [
    {
      pageId: "home",
      name: "Home",
      revision: 1,
      frames: [{ frameId: "a", name: "A", x: 0, y: 0, width: 400, height: 300, revision }],
    },
  ],
});
const setColor = (color: string): ReadonlyArray<FrameOp> => [
  { type: "setStyles", nodeId: "root", target: {}, set: { color } },
];

interface Deferred<A> {
  readonly promise: Promise<A>;
  readonly resolve: (value: A) => void;
  readonly reject: (error: unknown) => void;
}
function deferred<A>(): Deferred<A> {
  let resolve!: (value: A) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<A>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function setup() {
  let emit: (change: DesignCanvasChange) => void = () => undefined;
  const reads: string[] = [];
  const controller = createDesignCanvasController(
    {
      listPages: async () => list(1),
      readPage: async (pageId) => {
        reads.push(pageId);
        return {
          page: { pageId, revision: 1, pageJson: null },
          frames: [snapshot(1, "red")],
          markers: [],
        };
      },
      subscribe: (listener) => {
        emit = listener;
        return () => undefined;
      },
    },
    null,
  );
  controller.start();
  await vi.waitFor(() => expect(controller.store.getState().frames[KEY]).toBeDefined());
  reads.length = 0;

  const sent: DesignMutationRequest[] = [];
  const answers: Array<Deferred<DesignMutationOutcome>> = [];
  const client: DesignEditClient = {
    applyMutation: (input) => {
      sent.push(input);
      const answer = deferred<DesignMutationOutcome>();
      answers.push(answer);
      return answer.promise;
    },
    undo: async () => ({ canUndo: false, canRedo: true }),
    redo: async () => ({ canUndo: true, canRedo: false }),
  };
  const notes: string[] = [];
  let ids = 0;
  const editor = createDesignEditor({
    store: controller.store,
    server: client,
    reread: controller.reread,
    notify: ({ title }) => notes.push(title),
    newId: () => `m-${(ids += 1)}`,
    wait: async () => undefined,
  });
  const shownColor = () => {
    const doc = displayedFrame(controller.store.getState(), KEY)?.doc;
    return doc ? findElement(doc.root, "root")?.style.blocks[0]?.declarations[0]?.value : null;
  };
  return {
    controller,
    editor,
    sent,
    answers,
    notes,
    reads,
    shownColor,
    emit: (change: DesignCanvasChange) => emit(change),
  };
}

describe("createDesignEditor", () => {
  it("shows an edit at once and keeps it until the server's frame catches up", async () => {
    const t = await setup();
    const done = t.editor.submit({ pageId: "home", frameId: "a", ops: setColor("blue") });
    expect(t.shownColor()).toBe("blue");
    await vi.waitFor(() => expect(t.sent).toHaveLength(1));
    expect(t.sent[0]).toMatchObject({
      scope: "frame",
      pageId: "home",
      frameId: "a",
      expectedRevision: 1,
      mutationId: "m-1",
    });
    t.answers[0]!.resolve({ ok: true, revision: 2 });
    expect(await done).toBe("applied");
    // The answer came before the stream's event: still showing the edit, not the old frame.
    expect(t.shownColor()).toBe("blue");
    t.emit({ kind: "frame", frame: snapshot(2, "blue") });
    expect(displayedFrame(t.controller.store.getState(), KEY)).toBe(
      t.controller.store.getState().frames[KEY],
    );
  });

  it("bases a queued edit on the revision the one before produced, and passes groupId through", async () => {
    const t = await setup();
    const first = t.editor.submit({
      pageId: "home",
      frameId: "a",
      ops: setColor("blue"),
      groupId: "scrub:1",
    });
    const second = t.editor.submit({
      pageId: "home",
      frameId: "a",
      ops: setColor("green"),
      groupId: "scrub:1",
    });
    expect(t.shownColor()).toBe("green");
    await vi.waitFor(() => expect(t.sent).toHaveLength(1));
    t.answers[0]!.resolve({ ok: true, revision: 2 });
    await vi.waitFor(() => expect(t.sent).toHaveLength(2));
    expect(t.sent.map((input) => [input.expectedRevision, input.groupId])).toEqual([
      [1, "scrub:1"],
      [2, "scrub:1"],
    ]);
    t.answers[1]!.resolve({ ok: true, revision: 3 });
    expect([await first, await second]).toEqual(["applied", "applied"]);
    const plain = t.editor.submit({ pageId: "home", frameId: "a", ops: setColor("red") });
    await vi.waitFor(() => expect(t.sent).toHaveLength(3));
    expect("groupId" in t.sent[2]!).toBe(false);
    t.answers[2]!.resolve({ ok: true, revision: 4 });
    await plain;
  });

  it("on a stale revision drops the edit and what was queued on it, re-reads, and says so once", async () => {
    const t = await setup();
    const first = t.editor.submit({ pageId: "home", frameId: "a", ops: setColor("blue") });
    const second = t.editor.submit({ pageId: "home", frameId: "a", ops: setColor("green") });
    await vi.waitFor(() => expect(t.sent).toHaveLength(1));
    t.answers[0]!.resolve({
      ok: false,
      failure: {
        code: "stale_revision",
        message: "stale",
        expectedRevision: 1,
        currentRevision: 2,
      },
    });
    expect([await first, await second]).toEqual(["stale", "stale"]);
    expect(t.sent).toHaveLength(1);
    expect(t.shownColor()).toBe("red");
    expect(t.reads).toEqual(["home"]);
    expect(t.notes).toEqual([STALE_NOTE]);
  });

  it("retries a dropped connection with the same mutationId", async () => {
    const t = await setup();
    const done = t.editor.submit({ pageId: "home", frameId: "a", ops: setColor("blue") });
    await vi.waitFor(() => expect(t.sent).toHaveLength(1));
    t.answers[0]!.reject(new Error("socket closed"));
    await vi.waitFor(() => expect(t.sent).toHaveLength(2));
    t.answers[1]!.resolve({ ok: true, revision: 2 });
    expect(await done).toBe("applied");
    expect(t.sent.map((input) => input.mutationId)).toEqual(["m-1", "m-1"]);
  });

  it("refuses edits and previews on a frame Lou locked, but not one an agent is working on", async () => {
    const t = await setup();
    const marker = (holder: DesignWorkingOnMarker["holder"]): DesignWorkingOnMarker => ({
      pageId: "home",
      frameId: "a",
      holder,
      locked: true,
      since: "2026-12-24T00:00:00.000Z",
    });
    t.emit({ kind: "markers", markers: [marker({ kind: "user" })] });
    expect(await t.editor.submit({ pageId: "home", frameId: "a", ops: setColor("blue") })).toBe(
      "locked",
    );
    t.editor.previewFrame("a", t.controller.store.getState().frames[KEY]!.doc);
    expect(t.controller.store.getState().previews).toEqual({});
    expect(t.notes).toEqual([LOCKED_NOTE]);
    expect(t.sent).toHaveLength(0);

    t.emit({
      kind: "markers",
      markers: [marker({ kind: "thread", threadId: ThreadId.make("thread-1") })],
    });
    expect(t.editor.lockOf("home", "a")?.kind).toBe("agent");
    void t.editor.submit({ pageId: "home", frameId: "a", ops: setColor("blue") });
    await vi.waitFor(() => expect(t.sent).toHaveLength(1));
  });

  it("a submit replaces the gesture's preview, and undo waits for edits in flight", async () => {
    const t = await setup();
    const doc = t.controller.store.getState().frames[KEY]!.doc!;
    t.editor.previewFrame("a", { ...doc, root: { ...doc.root, tag: "section" } });
    expect(displayedFrame(t.controller.store.getState(), KEY)?.doc?.root.tag).toBe("section");
    const done = t.editor.submit({ pageId: "home", frameId: "a", ops: setColor("blue") });
    expect(t.controller.store.getState().previews).toEqual({});
    expect(t.shownColor()).toBe("blue");

    const undone = t.editor.undo();
    await Promise.resolve();
    expect(t.controller.store.getState().history.canRedo).toBe(false);
    await vi.waitFor(() => expect(t.sent).toHaveLength(1));
    t.answers[0]!.resolve({ ok: true, revision: 2 });
    await done;
    await undone;
    expect(t.controller.store.getState().history).toEqual({ canUndo: false, canRedo: true });
  });
});
