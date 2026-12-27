import type { DesignThemeSnapshot } from "@t3tools/contracts";
import { BRAND_CSS } from "@t3tools/design-core/fixtures/themes";
import { planThemeEdits } from "@t3tools/design-core/themeEdits";
import * as Result from "effect/Result";
import { describe, expect, it, vi } from "vite-plus/test";

import type { DesignThemeEvent } from "../canvasSource";
import type { DesignThemeClient } from "./themeClient";
import { createDesignThemeController, THEME_STALE_NOTE } from "./themeController";
import { deriveTheme } from "./themeData";

const SNAPSHOT: DesignThemeSnapshot = {
  revision: 1,
  confirmed: true,
  designJson: null,
  files: [{ path: "theme.css", origin: "project", text: BRAND_CSS }],
};

function setup(reads: ReadonlyArray<DesignThemeSnapshot> = [SNAPSHOT]) {
  let emit: (event: DesignThemeEvent) => void = () => undefined;
  let read = 0;
  const server = {
    readTheme: vi.fn(async () => reads[Math.min(read++, reads.length - 1)]!),
    subscribe: (listener: (event: DesignThemeEvent) => void) => {
      emit = listener;
      return () => undefined;
    },
    applyThemeEdit: vi.fn<DesignThemeClient["applyThemeEdit"]>(),
    updateDesignFile: vi.fn<DesignThemeClient["updateDesignFile"]>(),
  };
  const notify = vi.fn();
  let id = 0;
  const controller = createDesignThemeController({
    server,
    notify,
    newId: () => `m${++id}`,
    wait: () => Promise.resolve(),
  });
  return { controller, server, notify, emit: (event: DesignThemeEvent) => emit(event) };
}

const accent = (state: ReturnType<typeof setup>["controller"]["store"]) =>
  state.getState().shown?.theme.tokens.get("--accent")?.values.get(null)?.value;

describe("createDesignThemeController", () => {
  it("shows an edit at once and keeps it until the stream brings the revision that carries it", async () => {
    const { controller, server, emit } = setup();
    controller.start();
    await controller.reread();
    server.applyThemeEdit.mockResolvedValue({
      ok: true,
      value: { revision: 2, framesChanged: [], codeFiles: [] },
    });
    const edits = [{ type: "setValue", name: "--accent", value: "#ff0000" }] as const;
    const sent = controller.edit(edits, { groupId: "g1" });
    expect(accent(controller.store)).toBe("#ff0000");
    await sent;
    expect(server.applyThemeEdit).toHaveBeenCalledWith({
      expectedRevision: 1,
      mutationId: "m1",
      groupId: "g1",
      edits,
    });
    expect(controller.store.getState().pending?.until).toBe(2);

    const planned = Result.getOrThrow(planThemeEdits(deriveTheme(SNAPSHOT).theme, edits));
    emit({ type: "theme", revision: 2, splices: planned.files });
    expect(controller.store.getState().pending).toBeNull();
    expect(controller.store.getState().snapshot?.revision).toBe(2);
    expect(accent(controller.store)).toBe("#ff0000");
    expect(server.readTheme).toHaveBeenCalledTimes(1);
  });

  it("sends the next edit on the revision the last one produced, before the stream catches up", async () => {
    const { controller, server } = setup();
    controller.start();
    await controller.reread();
    server.applyThemeEdit
      .mockResolvedValueOnce({ ok: true, value: { revision: 2, framesChanged: [], codeFiles: [] } })
      .mockResolvedValueOnce({
        ok: true,
        value: { revision: 3, framesChanged: [], codeFiles: [] },
      });
    void controller.edit([{ type: "setValue", name: "--accent", value: "#ff0000" }]);
    await controller.edit([{ type: "setValue", name: "--text", value: "#222222" }]);
    expect(server.applyThemeEdit.mock.calls.map(([input]) => input.expectedRevision)).toEqual([
      1, 2,
    ]);
  });

  it("retries a lost connection with the same mutationId", async () => {
    const { controller, server } = setup();
    controller.start();
    await controller.reread();
    server.applyThemeEdit.mockRejectedValueOnce(new Error("socket closed")).mockResolvedValueOnce({
      ok: true,
      value: { revision: 2, framesChanged: [], codeFiles: [] },
    });
    const outcome = await controller.edit([{ type: "setValue", name: "--accent", value: "#f00" }]);
    expect(outcome.ok).toBe(true);
    expect(server.applyThemeEdit.mock.calls.map(([input]) => input.mutationId)).toEqual([
      "m1",
      "m1",
    ]);
  });

  it("drops the edit, re-reads and tells Lou quietly when the theme changed underneath", async () => {
    const newer = { ...SNAPSHOT, revision: 3 };
    const { controller, server, notify } = setup([SNAPSHOT, newer]);
    controller.start();
    await controller.reread();
    server.applyThemeEdit.mockResolvedValue({
      ok: false,
      failure: {
        code: "stale_revision",
        message: "stale",
        expectedRevision: 1,
        currentRevision: 3,
      },
    });
    await controller.edit([{ type: "setValue", name: "--accent", value: "#ff0000" }]);
    await controller.reread();
    expect(notify).toHaveBeenCalledWith({ tone: "info", title: THEME_STALE_NOTE });
    expect(controller.store.getState().snapshot?.revision).toBe(3);
    expect(accent(controller.store)).toBe("#2f6fed");
  });

  it("re-reads when an event can't be applied to what it holds", async () => {
    const newer = { ...SNAPSHOT, revision: 5 };
    const { controller, server, emit } = setup([SNAPSHOT, newer]);
    controller.start();
    await controller.reread();
    emit({ type: "theme", revision: 5 });
    await controller.reread();
    expect(server.readTheme).toHaveBeenCalledTimes(2);
    expect(controller.store.getState().snapshot?.revision).toBe(5);
  });
});
