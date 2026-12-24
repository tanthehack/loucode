// The client edit pipeline (ADR 0036): every gesture Lou makes on the canvas, in the inspector or
// in a text editor arrives here as frame ops. It shows the result at once, sends one mutation
// per frame at the revision it was built on, and backs out quietly if the frame moved on.
// Mutations, undo and redo run one at a time, so each is based on the one before.
import type {
  DesignFrameHeight,
  DesignFrameId,
  DesignPageId,
  DesignRevision,
  DesignToolError,
  DesignWorkingOnMarker,
} from "@t3tools/contracts/designCanvas";
import type { FrameDoc } from "@t3tools/design-core/model";
import { applyFrameOps, type FrameOp, type PageOp } from "@t3tools/design-core/ops";
import type { PageFrame } from "@t3tools/design-core/pageFile";
import * as Result from "effect/Result";
import type { StoreApi } from "zustand";

import { randomUUID } from "../../../lib/utils";

import type { DesignEditClient, DesignMutationRequest } from "../canvasSource";
import { displayedFrame, frameKey, type DesignCanvasState, type LoadedFrame } from "../canvasStore";

export interface DesignFrameEdit {
  readonly pageId: DesignPageId;
  readonly frameId: DesignFrameId;
  readonly ops: ReadonlyArray<FrameOp>;
  /** Mutations sharing a group undo as one step, e.g. one per frame of a drag (`drag:<id>`). */
  readonly groupId?: string | undefined;
}

/** A frame's place and size in page.json. Only the given fields change. */
export interface DesignFrameGeometryEdit {
  readonly frameId: DesignFrameId;
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: DesignFrameHeight;
}

export type DesignEditOutcome = "applied" | "unchanged" | "locked" | "stale" | "failed";

/** Who holds a frame. Lou's own lock stops Lou's edits too; an agent's marker is shown, not enforced. */
export type FrameLock =
  | { readonly kind: "user"; readonly marker: DesignWorkingOnMarker }
  | { readonly kind: "agent"; readonly marker: DesignWorkingOnMarker };

export interface DesignEditor {
  readonly submit: (edit: DesignFrameEdit) => Promise<DesignEditOutcome>;
  /** On the current page. */
  readonly submitFrameGeometry: (edit: DesignFrameGeometryEdit) => Promise<DesignEditOutcome>;
  /** An in-gesture preview of a frame on the current page; null drops it. Nothing is sent. */
  readonly previewFrame: (frameId: DesignFrameId, doc: FrameDoc | null) => void;
  readonly undo: () => Promise<void>;
  readonly redo: () => Promise<void>;
  readonly lockOf: (pageId: DesignPageId, frameId: DesignFrameId) => FrameLock | null;
}

export interface DesignEditorDeps {
  readonly store: StoreApi<DesignCanvasState>;
  readonly server: DesignEditClient;
  /** Reads a page again after an edit was refused as stale. */
  readonly reread: (pageId: DesignPageId) => Promise<void>;
  /** A quiet note to Lou (a toast). */
  readonly notify: (note: { readonly tone: "info" | "error"; readonly title: string }) => void;
  readonly newId?: () => string;
  /** Between retries of a mutation the connection dropped. */
  readonly wait?: (ms: number) => Promise<void>;
}

const RETRIES = 2;
const RETRY_DELAY_MS = 400;

export const STALE_NOTE = "The frame changed while you were editing, so that edit wasn't saved.";
export const LOCKED_NOTE = "This frame is locked. Unlock it to edit.";

function frameLockOf(
  markers: ReadonlyArray<DesignWorkingOnMarker>,
  pageId: DesignPageId,
  frameId: DesignFrameId,
): FrameLock | null {
  const on = markers.filter((marker) => marker.pageId === pageId && marker.frameId === frameId);
  const user = on.find((marker) => marker.holder.kind === "user" && marker.locked);
  if (user) return { kind: "user", marker: user };
  const agent = on.find((marker) => marker.holder.kind === "thread");
  return agent ? { kind: "agent", marker: agent } : null;
}

const withoutKey = <V>(record: Readonly<Record<string, V>>, key: string) => {
  const { [key]: _removed, ...rest } = record;
  return rest;
};

/** Keeps an answered overlay showing until the stream reaches its revision. */
const settled = <O extends { readonly until: DesignRevision | null }>(
  record: Readonly<Record<string, O>>,
  key: string,
  revision: DesignRevision,
  caughtUp: boolean,
): Readonly<Record<string, O>> => {
  const overlay = record[key];
  if (!overlay) return record;
  return caughtUp ? withoutKey(record, key) : { ...record, [key]: { ...overlay, until: revision } };
};

export function createDesignEditor(deps: DesignEditorDeps): DesignEditor {
  const { store, server } = deps;
  const newId = deps.newId ?? randomUUID;
  const wait = deps.wait ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let queue: Promise<unknown> = Promise.resolve();
  /** The newest revision a mutation of ours produced, which the stream may not have sent yet. */
  const acked = new Map<string, DesignRevision>();
  /** Edits sent but not answered, by key. */
  const inFlight = new Map<string, number>();
  /** Bumped when a key's pending edits are dropped, so edits queued on top of them are too. */
  const epochs = new Map<string, number>();

  const enqueue = <A>(run: () => Promise<A>): Promise<A> => {
    const next = queue.then(run, run);
    queue = next.catch(() => undefined);
    return next;
  };

  const lockOf = (pageId: DesignPageId, frameId: DesignFrameId) =>
    frameLockOf(store.getState().markers, pageId, frameId);

  const send = async (input: DesignMutationRequest) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await server.applyMutation(input);
      } catch (error) {
        // The same mutationId makes a retry safe: the server answers it once.
        if (attempt >= RETRIES) throw error;
        await wait(RETRY_DELAY_MS * 2 ** attempt);
      }
    }
  };

  const refused = (failure: DesignToolError | null): DesignEditOutcome => {
    if (failure?.code === "stale_revision") {
      deps.notify({ tone: "info", title: STALE_NOTE });
      return "stale";
    }
    deps.notify({
      tone: "error",
      title: failure ? failure.message : "Couldn't reach the server, so that edit wasn't saved.",
    });
    return "failed";
  };

  const dropPreview = (key: string) => {
    if (store.getState().previews[key]) {
      store.setState((state) => ({ previews: withoutKey(state.previews, key) }));
    }
  };

  const settle = (
    key: string,
    revision: DesignRevision,
    pending: "optimistic" | "optimisticPages",
    serverRevision: () => number | undefined,
  ) => {
    acked.set(key, Math.max(acked.get(key) ?? -1, revision));
    const left = (inFlight.get(key) ?? 1) - 1;
    inFlight.set(key, left);
    if (left > 0) return;
    const caughtUp = (serverRevision() ?? -1) >= revision;
    store.setState((state) =>
      pending === "optimistic"
        ? { optimistic: settled(state.optimistic, key, revision, caughtUp) }
        : { optimisticPages: settled(state.optimisticPages, key, revision, caughtUp) },
    );
  };

  const drop = (
    key: string,
    pending: "optimistic" | "optimisticPages",
    pageId: DesignPageId,
    reread: boolean,
  ) => {
    inFlight.set(key, 0);
    epochs.set(key, (epochs.get(key) ?? 0) + 1);
    store.setState((state) =>
      pending === "optimistic"
        ? { optimistic: withoutKey(state.optimistic, key) }
        : { optimisticPages: withoutKey(state.optimisticPages, key) },
    );
    if (reread) void deps.reread(pageId);
  };

  const submit = (edit: DesignFrameEdit): Promise<DesignEditOutcome> => {
    const key = frameKey(edit.pageId, edit.frameId);
    if (edit.ops.length === 0) {
      dropPreview(key);
      return Promise.resolve("unchanged");
    }
    if (lockOf(edit.pageId, edit.frameId)?.kind === "user") {
      dropPreview(key);
      deps.notify({ tone: "info", title: LOCKED_NOTE });
      return Promise.resolve("locked");
    }
    const state = store.getState();
    const pending = state.optimistic[key];
    const server = state.frames[key];
    const onPending =
      pending !== undefined && (pending.until === null || (server?.revision ?? -1) < pending.until);
    const base: LoadedFrame | undefined = onPending ? pending.frame : server;
    // The ops were built on this revision; null means on an edit of ours still in flight.
    const builtOn = onPending ? pending.until : (server?.revision ?? 0);
    const applied = base?.doc ? applyFrameOps(base.doc, edit.ops) : null;
    if (!base || !applied || Result.isFailure(applied) || !applied.success.doc) {
      dropPreview(key);
      deps.notify({
        tone: "error",
        title:
          applied && Result.isFailure(applied)
            ? applied.failure.message
            : "That frame can't be edited right now.",
      });
      return Promise.resolve("failed");
    }
    const frame: LoadedFrame = { ...base, doc: applied.success.doc };
    store.setState((current) => ({
      previews: withoutKey(current.previews, key),
      optimistic: { ...current.optimistic, [key]: { frame, until: null } },
    }));
    inFlight.set(key, (inFlight.get(key) ?? 0) + 1);
    const epoch = epochs.get(key) ?? 0;
    const mutationId = newId();
    return enqueue(async () => {
      if ((epochs.get(key) ?? 0) !== epoch) return "stale";
      try {
        const outcome = await send({
          scope: "frame",
          pageId: edit.pageId,
          frameId: edit.frameId,
          expectedRevision: builtOn ?? acked.get(key) ?? 0,
          mutationId,
          ...(edit.groupId === undefined ? {} : { groupId: edit.groupId }),
          ops: edit.ops,
        });
        if (outcome.ok) {
          settle(key, outcome.revision, "optimistic", () => store.getState().frames[key]?.revision);
          return "applied";
        }
        drop(key, "optimistic", edit.pageId, outcome.failure.code === "stale_revision");
        return refused(outcome.failure);
      } catch {
        drop(key, "optimistic", edit.pageId, true);
        return refused(null);
      }
    });
  };

  const submitFrameGeometry = (edit: DesignFrameGeometryEdit): Promise<DesignEditOutcome> => {
    const state = store.getState();
    const pageId = state.currentPageId;
    if (pageId === null) return Promise.resolve("failed");
    if (lockOf(pageId, edit.frameId)?.kind === "user") {
      deps.notify({ tone: "info", title: LOCKED_NOTE });
      return Promise.resolve("locked");
    }
    const listed = state.pages.find((page) => page.pageId === pageId);
    const pending = state.optimisticPages[pageId];
    const onPending =
      pending !== undefined && (pending.until === null || (listed?.revision ?? -1) < pending.until);
    const page = onPending ? pending.page : state.pageFiles[pageId]?.page;
    const builtOn = onPending ? pending.until : (state.pageFiles[pageId]?.revision ?? 0);
    const index = page?.frames.findIndex((frame) => frame.id === edit.frameId) ?? -1;
    if (!page || index === -1) {
      deps.notify({ tone: "error", title: "That frame can't be moved right now." });
      return Promise.resolve("failed");
    }
    const before = page.frames[index]!;
    const after: PageFrame = {
      ...before,
      ...(edit.x === undefined ? {} : { x: Math.round(edit.x) }),
      ...(edit.y === undefined ? {} : { y: Math.round(edit.y) }),
      ...(edit.width === undefined ? {} : { width: Math.max(1, Math.round(edit.width)) }),
      ...(edit.height === undefined
        ? {}
        : { height: edit.height === "auto" ? "auto" : Math.max(1, Math.round(edit.height)) }),
    };
    if (JSON.stringify(after) === JSON.stringify(before)) return Promise.resolve("unchanged");
    const ops: ReadonlyArray<PageOp> = [{ type: "putFrame", frame: after, index }];
    store.setState((current) => ({
      optimisticPages: {
        ...current.optimisticPages,
        [pageId]: { page: { ...page, frames: page.frames.with(index, after) }, until: null },
      },
    }));
    inFlight.set(pageId, (inFlight.get(pageId) ?? 0) + 1);
    const epoch = epochs.get(pageId) ?? 0;
    const mutationId = newId();
    const pageRevision = () =>
      store.getState().pages.find((entry) => entry.pageId === pageId)?.revision;
    return enqueue(async () => {
      if ((epochs.get(pageId) ?? 0) !== epoch) return "stale";
      try {
        const outcome = await send({
          scope: "page",
          pageId,
          expectedRevision: builtOn ?? acked.get(pageId) ?? 0,
          mutationId,
          ops,
        });
        if (outcome.ok) {
          settle(pageId, outcome.revision, "optimisticPages", pageRevision);
          return "applied";
        }
        drop(pageId, "optimisticPages", pageId, outcome.failure.code === "stale_revision");
        return refused(outcome.failure);
      } catch {
        drop(pageId, "optimisticPages", pageId, true);
        return refused(null);
      }
    });
  };

  const previewFrame = (frameId: DesignFrameId, doc: FrameDoc | null) => {
    const state = store.getState();
    const pageId = state.currentPageId;
    if (pageId === null) return;
    const key = frameKey(pageId, frameId);
    if (doc === null) return dropPreview(key);
    if (lockOf(pageId, frameId)?.kind === "user") return;
    const shown = displayedFrame(state, key);
    if (!shown) return;
    store.setState((current) => ({
      previews: { ...current.previews, [key]: { ...shown, doc } },
    }));
  };

  const replay = (direction: "undo" | "redo") =>
    enqueue(async () => {
      try {
        const history = await (direction === "undo" ? server.undo() : server.redo());
        store.setState({ history });
      } catch (error) {
        deps.notify({
          tone: "error",
          title:
            error instanceof Error && error.message
              ? error.message
              : `Couldn't ${direction} that edit.`,
        });
      }
    });

  return {
    submit,
    submitFrameGeometry,
    previewFrame,
    undo: () => replay("undo"),
    redo: () => replay("redo"),
    lockOf,
  };
}

/**
 * The callbacks the canvas-editing and text-editing parts emit, bound to the current page:
 * `onEdit({ frameId, ops, groupId })`, `onPreview(frameId, doc | null)` and
 * `onFrameEdit({ frameId, x?, y?, width?, height? })`.
 */
export function editCallbacks(editor: DesignEditor, store: StoreApi<DesignCanvasState>) {
  return {
    onEdit: (edit: {
      readonly frameId: DesignFrameId;
      readonly ops: ReadonlyArray<FrameOp>;
      readonly groupId?: string | undefined;
    }) => {
      const pageId = store.getState().currentPageId;
      if (pageId !== null) void editor.submit({ pageId, ...edit });
    },
    onPreview: (frameId: DesignFrameId, doc: FrameDoc | null) => editor.previewFrame(frameId, doc),
    onFrameEdit: (edit: DesignFrameGeometryEdit) => void editor.submitFrameGeometry(edit),
  };
}
