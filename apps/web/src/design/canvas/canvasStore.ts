import type { EnvironmentConnectionPresentation } from "@t3tools/client-runtime/connection";
import type { DesignFrameSnapshot } from "@t3tools/contracts";
import type {
  DesignFrameId,
  DesignFrameIssue,
  DesignListPagesResult,
  DesignPageId,
  DesignRevision,
} from "@t3tools/contracts/designCanvas";
import { parseFrameFile } from "@t3tools/design-core/frameFile";
import type { FrameDoc } from "@t3tools/design-core/model";
import * as Result from "effect/Result";
import { createStore, type StoreApi } from "zustand";

import type { DesignCanvasChange, DesignCanvasSource } from "./canvasSource";

export type DesignCanvasPage = DesignListPagesResult["pages"][number];

export interface LoadedFrame {
  readonly revision: DesignRevision;
  /** Null when the file couldn't be read at all; `error` says why. */
  readonly doc: FrameDoc | null;
  readonly issues: ReadonlyArray<DesignFrameIssue>;
  readonly error: string | null;
}

export interface DesignCanvasState {
  readonly status: "loading" | "ready" | "error";
  readonly error: string | null;
  readonly pagesRevision: DesignRevision;
  /** In pages.json order. */
  readonly pages: ReadonlyArray<DesignCanvasPage>;
  readonly currentPageId: DesignPageId | null;
  /** By `frameKey`. Only the current page's frames are read. */
  readonly frames: Readonly<Record<string, LoadedFrame>>;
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
  }));
  let requestedPageId = initialPageId;
  let stopped = false;
  const pageReads = new Set<DesignPageId>();

  const applyFrame = (snapshot: DesignFrameSnapshot) => {
    const key = frameKey(snapshot.pageId, snapshot.frameId);
    const current = store.getState().frames[key];
    if (current && current.revision >= snapshot.revision) return;
    store.setState((state) => ({
      frames: { ...state.frames, [key]: loadFrame(snapshot) },
    }));
  };

  const readPage = async (pageId: DesignPageId) => {
    if (pageReads.has(pageId)) return;
    pageReads.add(pageId);
    try {
      const { frames } = await source.readPage(pageId);
      if (!stopped) for (const frame of frames) applyFrame(frame);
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
    if (change.kind === "pages") applyPages(change.list);
    else applyFrame(change.frame);
  };

  return {
    store,
    setCurrentPage: (pageId) => {
      requestedPageId = pageId;
      const currentPageId = resolveCurrentPageId(store.getState().pages, pageId);
      store.setState({ currentPageId });
      readStaleFrames(currentPageId);
    },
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
