import type { DesignFrameSnapshot } from "@t3tools/contracts";
import type { DesignListPagesResult } from "@t3tools/contracts/designCanvas";
import { describe, expect, it, vi } from "vite-plus/test";

import type { DesignCanvasChange, DesignCanvasSource } from "./canvasSource";
import { canvasDisplayStatus, createDesignCanvasController, frameKey } from "./canvasStore";

const html = (text: string) => `<style>\n</style>\n<main data-id="root">${text}</main>\n`;

function fakeSource() {
  let listener: ((change: DesignCanvasChange) => void) | null = null;
  const reads: string[] = [];
  const revisions: Record<string, number> = { "home/a": 1, "home/b": 1, "other/c": 1 };
  const snapshot = (pageId: string, frameId: string, text?: string): DesignFrameSnapshot => {
    const key = `${pageId}/${frameId}`;
    return {
      pageId,
      frameId,
      revision: revisions[key]!,
      html: text ?? html(`${key}@${revisions[key]}`),
      issues: [],
      canRewrite: true,
    };
  };
  const list = (): DesignListPagesResult => {
    const summary = (pageId: string, frameId: string) => ({
      frameId,
      name: frameId,
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      revision: revisions[`${pageId}/${frameId}`]!,
    });
    return {
      pagesRevision: 1,
      pages: [
        {
          pageId: "home",
          name: "Home",
          revision: 1,
          frames: [summary("home", "a"), summary("home", "b")],
        },
        { pageId: "other", name: "Other", revision: 1, frames: [summary("other", "c")] },
      ],
    };
  };
  const pageFrames: Record<string, ReadonlyArray<string>> = { home: ["a", "b"], other: ["c"] };
  const source: DesignCanvasSource = {
    listPages: async () => list(),
    readPage: async (pageId) => {
      reads.push(pageId);
      return {
        page: { pageId, revision: 1, pageJson: null },
        frames: pageFrames[pageId]!.map((frameId) => snapshot(pageId, frameId)),
        markers: [],
      };
    },
    subscribe: (next) => {
      listener = next;
      return () => {
        listener = null;
      };
    },
  };
  return {
    source,
    reads,
    revisions,
    list,
    snapshot,
    emit: (change: DesignCanvasChange) => listener?.(change),
  };
}

describe("createDesignCanvasController", () => {
  it("reads only the current page, applies newer frames, and re-reads when the list is ahead", async () => {
    const fake = fakeSource();
    const controller = createDesignCanvasController(fake.source, null);
    const stop = controller.start();
    await vi.waitFor(() =>
      expect(Object.keys(controller.store.getState().frames).toSorted()).toEqual([
        "home/a",
        "home/b",
      ]),
    );
    expect(controller.store.getState().currentPageId).toBe("home");
    expect(fake.reads).toEqual(["home"]);

    const before = controller.store.getState().frames[frameKey("home", "a")];
    fake.emit({ kind: "frame", frame: fake.snapshot("home", "a") });
    expect(controller.store.getState().frames[frameKey("home", "a")]).toBe(before);

    fake.revisions["home/b"] = 2;
    fake.emit({ kind: "frame", frame: fake.snapshot("home", "b") });
    expect(controller.store.getState().frames[frameKey("home", "b")]?.revision).toBe(2);
    fake.emit({ kind: "pages", list: fake.list() });
    expect(fake.reads).toEqual(["home"]);

    // A frame change missed while disconnected shows up as a newer revision in the list.
    fake.revisions["home/a"] = 3;
    fake.emit({ kind: "pages", list: fake.list() });
    expect(fake.reads).toEqual(["home", "home"]);
    await vi.waitFor(() =>
      expect(controller.store.getState().frames[frameKey("home", "a")]?.revision).toBe(3),
    );

    stop();
    fake.revisions["home/a"] = 9;
    fake.emit({ kind: "pages", list: fake.list() });
    expect(fake.reads).toHaveLength(2);
  });

  it("keeps a frame file it can't parse as an error instead of a tree", async () => {
    const fake = fakeSource();
    const controller = createDesignCanvasController(fake.source, "other");
    controller.start();
    await vi.waitFor(() =>
      expect(controller.store.getState().frames[frameKey("other", "c")]).toBeDefined(),
    );
    fake.revisions["other/c"] = 2;
    fake.emit({ kind: "frame", frame: fake.snapshot("other", "c", "<div></div><div></div>") });
    const loaded = controller.store.getState().frames[frameKey("other", "c")];
    expect(loaded?.error).toMatch(/one root element/);
    expect(loaded?.doc).toBeNull();
  });
});

describe("canvasDisplayStatus", () => {
  it("treats a failed first read as loading until the connection settles, then recovers", async () => {
    const fake = fakeSource();
    const controller = createDesignCanvasController(
      { ...fake.source, listPages: async () => Promise.reject(new Error("Mac is not connected.")) },
      null,
    );
    controller.start();
    await vi.waitFor(() => expect(controller.store.getState().status).toBe("error"));
    const connection = (
      phase: "connecting" | "reconnecting" | "connected" | "offline",
      error: string | null = null,
    ) => ({ phase, error, traceId: null });
    const status = controller.store.getState().status;
    expect(canvasDisplayStatus(status, null)).toBe("loading");
    expect(canvasDisplayStatus(status, connection("connecting"))).toBe("loading");
    expect(canvasDisplayStatus(status, connection("reconnecting"))).toBe("loading");
    expect(canvasDisplayStatus(status, connection("reconnecting", "refused"))).toBe("error");
    expect(canvasDisplayStatus(status, connection("offline"))).toBe("error");
    expect(canvasDisplayStatus(status, connection("connected"))).toBe("error");

    // Once connected, the subscription's first event is the page list.
    fake.emit({ kind: "pages", list: fake.list() });
    expect(controller.store.getState().status).toBe("ready");
  });
});
