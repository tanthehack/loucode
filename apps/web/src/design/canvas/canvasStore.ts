import type { EnvironmentConnectionPresentation } from "@t3tools/client-runtime/connection";
import type {
  DesignFrameChange,
  DesignFrameSnapshot,
  DesignHistoryState,
  DesignPageFileSnapshot,
} from "@t3tools/contracts";
import type {
  DesignFrameId,
  DesignFrameIssue,
  DesignListPagesResult,
  DesignPageId,
  DesignRevision,
  DesignWorkingOnMarker,
} from "@t3tools/contracts/designCanvas";
import { parseFrameFile } from "@t3tools/design-core/frameFile";
import type { FrameDoc } from "@t3tools/design-core/model";
import { decodePageFile, type PageFile } from "@t3tools/design-core/pageFile";
import * as Result from "effect/Result";
import { createStore, type StoreApi } from "zustand";

import type { DesignCanvasChange, DesignCanvasSource } from "./canvasSource";
import { NO_AGENT_MARKS, nextAgentMarks, type AgentMarks } from "./editing/agentEdits";

export type DesignCanvasPage = DesignListPagesResult["pages"][number];

export interface LoadedFrame {
  readonly revision: DesignRevision;
  /** Null when the file couldn't be read at all; `error` says why. */
  readonly doc: FrameDoc | null;
  readonly issues: ReadonlyArray<DesignFrameIssue>;
  readonly error: string | null;
}

/** A page.json as the server last sent it; `page` is null when it has none or can't be read. */
export interface LoadedPageFile {
  readonly revision: DesignRevision;
  readonly page: PageFile | null;
}

/**
 * Lou's edits shown before the server has them (editing/editPipeline.ts). `until` is the
 * revision that carries them; once the server's copy reaches it, the server's copy shows.
 */
export interface FrameOverlay {
  readonly frame: LoadedFrame;
  readonly until: DesignRevision | null;
}

export interface PageOverlay {
  readonly page: PageFile;
  readonly until: DesignRevision | null;
}

export interface DesignCanvasState {
  readonly status: "loading" | "ready" | "error";
  readonly error: string | null;
  readonly pagesRevision: DesignRevision;
  /** In pages.json order. */
  readonly pages: ReadonlyArray<DesignCanvasPage>;
  readonly currentPageId: DesignPageId | null;
  /** By `frameKey`, as the server has them. Only the current page's frames are read. */
  readonly frames: Readonly<Record<string, LoadedFrame>>;
  /** By page id, for edits that rewrite a frame's entry (moves and resizes). */
  readonly pageFiles: Readonly<Record<string, LoadedPageFile>>;
  readonly markers: ReadonlyArray<DesignWorkingOnMarker>;
  readonly history: DesignHistoryState;
  /** In-gesture previews by `frameKey`; they win over everything else. */
  readonly previews: Readonly<Record<string, LoadedFrame>>;
  /** Submitted edits by `frameKey`, until the server's frame catches up. */
  readonly optimistic: Readonly<Record<string, FrameOverlay>>;
  readonly optimisticPages: Readonly<Record<string, PageOverlay>>;
  readonly agentMarks: AgentMarks;
}

/** A frame with Lou's submitted edits, which new edits build on: pending, else the server's. */
export function committedFrame(state: DesignCanvasState, key: string): LoadedFrame | undefined {
  const server = state.frames[key];
  const pending = state.optimistic[key];
  if (pending && (pending.until === null || (server?.revision ?? -1) < pending.until)) {
    return pending.frame;
  }
  return server;
}

/** What the canvas, layers and inspector draw for a frame: an in-gesture preview, else committed. */
export const displayedFrame = (state: DesignCanvasState, key: string): LoadedFrame | undefined =>
  state.previews[key] ?? committedFrame(state, key);

/** The page's frames with pending moves and resizes applied. */
export function displayedPage(state: DesignCanvasState, page: DesignCanvasPage): DesignCanvasPage {
  const pending = state.optimisticPages[page.pageId];
  if (!pending || (pending.until !== null && page.revision >= pending.until)) return page;
  const byId = new Map(pending.page.frames.map((frame) => [frame.id, frame]));
  return {
    ...page,
    frames: page.frames.map((frame) => {
      const moved = byId.get(frame.frameId);
      return moved
        ? { ...frame, x: moved.x, y: moved.y, width: moved.width, height: moved.height }
        : frame;
    }),
  };
}

export const frameKey = (pageId: DesignPageId, frameId: DesignFrameId) => `${pageId}/${frameId}`;

/**
 * Opened by URL, the first read can fail before the environment connects; the subscription
 * still delivers the pages once it does. Until the connection settles, that failure is loading.
 */
export function canvasDisplayStatus(
  status: DesignCanvasState["status"],
  connection: EnvironmentConnectionPresentation | null,
): DesignCanvasState["status"] {
  if (status !== "error") return status;
  const pending =
    connection === null ||
    connection.phase === "connecting" ||
    (connection.phase === "reconnecting" && connection.error === null);
  return pending ? "loading" : "error";
}

export interface DesignCanvasController {
  readonly store: StoreApi<DesignCanvasState>;
  readonly setCurrentPage: (pageId: DesignPageId) => void;
  /** Reads a page again, e.g. after an edit was refused as stale. */
  readonly reread: (pageId: DesignPageId) => Promise<void>;
  /** Starts loading and following changes; returns the stop function. */
  readonly start: () => () => void;
}

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "The canvas could not be read.";

/** A frame snapshot parsed for the layer tree, inspector and renderer. */
function loadFrame(snapshot: DesignFrameSnapshot): LoadedFrame {
  if (snapshot.html === null || snapshot.error !== undefined) {
    return {
      revision: snapshot.revision,
      doc: null,
      issues: snapshot.issues,
      error: snapshot.error ?? "The frame was deleted.",
    };
  }
  const parsed = parseFrameFile(snapshot.html);
  return Result.isSuccess(parsed)
    ? {
        revision: snapshot.revision,
        doc: parsed.success.doc,
        issues: [...snapshot.issues, ...parsed.success.issues],
        error: null,
      }
    : {
        revision: snapshot.revision,
        doc: null,
        issues: snapshot.issues,
        error: parsed.failure.message,
      };
}

function loadPageFile(snapshot: DesignPageFileSnapshot): LoadedPageFile {
  const decoded = snapshot.pageJson === null ? null : decodePageFile(snapshot.pageJson);
  return {
    revision: snapshot.revision,
    page: decoded && Result.isSuccess(decoded) ? decoded.success : null,
  };
}

/** A page asked for by id, else the first page. */
function resolveCurrentPageId(
  pages: ReadonlyArray<DesignCanvasPage>,
  requested: DesignPageId | null,
): DesignPageId | null {
  return pages.find((page) => page.pageId === requested)?.pageId ?? pages[0]?.pageId ?? null;
}

/**
 * Follows one checkout's pages and the current page's frames. Changes carry the new content;
 * a page is re-read only when the page list reports a frame newer than what's held. Revisions
 * guard against an older read landing after a newer one.
 */
export function createDesignCanvasController(
  source: DesignCanvasSource,
  initialPageId: DesignPageId | null,
): DesignCanvasController {
  const store = createStore<DesignCanvasState>(() => ({
    status: "loading",
    error: null,
    pagesRevision: 0,
    pages: [],
    currentPageId: null,
    frames: {},
    pageFiles: {},
    markers: [],
    history: { canUndo: false, canRedo: false },
    previews: {},
    optimistic: {},
    optimisticPages: {},
    agentMarks: NO_AGENT_MARKS,
  }));
  let requestedPageId = initialPageId;
  let stopped = false;
  const pageReads = new Set<DesignPageId>();

  const applyFrame = (snapshot: DesignFrameSnapshot, change?: DesignFrameChange) => {
    const key = frameKey(snapshot.pageId, snapshot.frameId);
    const current = store.getState().frames[key];
    if (current && current.revision >= snapshot.revision) return;
    const loaded = loadFrame(snapshot);
    store.setState((state) => ({
      frames: { ...state.frames, [key]: loaded },
      agentMarks:
        change === undefined
          ? state.agentMarks
          : nextAgentMarks(state.agentMarks, key, current?.doc ?? null, loaded.doc, change),
    }));
  };

  const applyPageFile = (snapshot: DesignPageFileSnapshot) => {
    const current = store.getState().pageFiles[snapshot.pageId];
    if (current && current.revision >= snapshot.revision) return;
    store.setState((state) => ({
      pageFiles: { ...state.pageFiles, [snapshot.pageId]: loadPageFile(snapshot) },
    }));
  };

  const readPage = async (pageId: DesignPageId) => {
    if (pageReads.has(pageId)) return;
    pageReads.add(pageId);
    try {
      // Markers come from the subscription, which starts with them.
      const { page, frames } = await source.readPage(pageId);
      if (!stopped) {
        applyPageFile(page);
        for (const frame of frames) applyFrame(frame);
      }
    } catch {
      // The frames stay as they were; the next page list with newer revisions reads again.
    } finally {
      pageReads.delete(pageId);
    }
  };

  const readStaleFrames = (pageId: DesignPageId | null) => {
    const { pages, frames } = store.getState();
    const page = pages.find((entry) => entry.pageId === pageId);
    const stale = page?.frames.some((frame) => {
      const known = frames[frameKey(page.pageId, frame.frameId)];
      return !known || known.revision < frame.revision;
    });
    if (page && stale) void readPage(page.pageId);
  };

  const applyPages = (list: DesignListPagesResult) => {
    if (stopped || list.pagesRevision < store.getState().pagesRevision) return;
    const currentPageId = resolveCurrentPageId(list.pages, requestedPageId);
    store.setState({
      status: "ready",
      error: null,
      pagesRevision: list.pagesRevision,
      pages: list.pages,
      currentPageId,
    });
    readStaleFrames(currentPageId);
  };

  const onChange = (change: DesignCanvasChange) => {
    if (stopped) return;
    switch (change.kind) {
      case "pages":
        return applyPages(change.list);
      case "frame":
        return applyFrame(change.frame, change.change);
      case "page":
        return applyPageFile(change.page);
      case "markers":
        return store.setState({ markers: change.markers });
      case "history":
        return store.setState({ history: change.history });
    }
  };

  return {
    store,
    setCurrentPage: (pageId) => {
      requestedPageId = pageId;
      const currentPageId = resolveCurrentPageId(store.getState().pages, pageId);
      store.setState({ currentPageId });
      readStaleFrames(currentPageId);
    },
    reread: readPage,
    start: () => {
      stopped = false;
      const unsubscribe = source.subscribe(onChange);
      source.listPages().then(applyPages, (error: unknown) => {
        if (!stopped) store.setState({ status: "error", error: errorMessage(error) });
      });
      return () => {
        stopped = true;
        unsubscribe();
      };
    },
  };
}
