// One checkout's `design/` folder (ADRs 0003, 0005, 0020, 0034): pages, frames, revisions,
// undo, working-on markers, and a watcher that turns direct file edits into checked edits.
// State lives in memory per checkout, keyed by its resolved root; the files are the truth.
import type {
  DesignCanvasEvent,
  DesignFrameChange,
  DesignFrameSnapshot,
  DesignHistoryState,
  DesignPageFileSnapshot,
  DesignReadPageResult,
  ThreadId,
} from "@t3tools/contracts";
import {
  DesignFrameId,
  DesignFrameIssue,
  DesignPageId,
  DesignWorkingOnMarker,
  type DesignClearWorkingOnInput,
  type DesignCreateFrameInput,
  type DesignCreateFrameResult,
  type DesignCreatePageInput,
  type DesignCreatePageResult,
  type DesignDeleteFrameInput,
  type DesignDeleteNodesInput,
  type DesignDeletePageInput,
  type DesignDuplicateNodesInput,
  type DesignDuplicateNodesResult,
  type DesignFrameEditResult,
  type DesignListPagesResult,
  type DesignMoveNodesInput,
  type DesignMoveNodesResult,
  type DesignPageEditResult,
  type DesignPagesEditResult,
  type DesignReadFrameInput,
  type DesignReadFrameResult,
  type DesignRenamePageInput,
  type DesignReorderPagesInput,
  type DesignSetTextInput,
  type DesignSetUserLockInput,
  type DesignSetWorkingOnInput,
  type DesignUpdateFrameInput,
  type DesignUpdateStylesInput,
  type DesignWorkingOnResult,
  type DesignWriteHtmlInput,
  type DesignWriteHtmlResult,
} from "@t3tools/contracts/designCanvas";
import { parseFrameFile, serializeFrameFile } from "@t3tools/design-core/frameFile";
import {
  emptyHistory,
  recordEdit,
  recordRedo,
  recordUndo,
  takeRedo,
  takeUndo,
  type UndoHistory,
  type UndoStep,
} from "@t3tools/design-core/history";
import { findElement, type FrameDoc } from "@t3tools/design-core/model";
import {
  applyFrameMutation,
  applyPageMutation,
  applyPagesMutation,
  DesignStaleRevisionError,
  FrameOp,
  PageOp,
  PagesOp,
  type Actor,
  type AppliedFrameMutation,
  type AppliedPageMutation,
  type AppliedPagesMutation,
  type DesignOpError,
} from "@t3tools/design-core/ops";
import {
  decodePageFile,
  decodePagesFile,
  encodePageFile,
  encodePagesFile,
  orderPageIds,
  type PageFile,
  type PageFrame,
  type PagesFile,
} from "@t3tools/design-core/pageFile";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Result from "effect/Result";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import { forkParked } from "../serverActivation.ts";
import * as DesignTurns from "./DesignTurns.ts";
import {
  deleteNodesEdit,
  duplicateNodesEdit,
  moveNodesEdit,
  opFailure,
  outlineOf,
  setTextEdit,
  updateStylesEdit,
  writeHtmlEdit,
  type EditFailure,
  type FrameEdit,
} from "./frameEdits.ts";

export class DesignEditRejectedError extends Schema.TaggedError<DesignEditRejectedError>()(
  "DesignEditRejectedError",
  {
    code: Schema.Literals(["not_found", "invalid_edit"]),
    explanation: Schema.String,
    issues: Schema.optionalKey(Schema.Array(DesignFrameIssue)),
  },
) {
  override get message(): string {
    return this.explanation;
  }
}

export class DesignLockedError extends Schema.TaggedError<DesignLockedError>()(
  "DesignLockedError",
  { marker: DesignWorkingOnMarker },
) {
  override get message(): string {
    return this.marker.holder.kind === "user"
      ? "Lou has locked this frame."
      : "Another thread has locked this frame.";
  }
}

/** The frame file has "dropped" findings or can't be read, so it isn't rewritten until fixed. */
export class DesignUnreadableFileError extends Schema.TaggedError<DesignUnreadableFileError>()(
  "DesignUnreadableFileError",
  {
    pageId: DesignPageId,
    frameId: Schema.optionalKey(DesignFrameId),
    reason: Schema.Literals(["unparseable", "would-drop-content"]),
    issues: Schema.Array(DesignFrameIssue),
  },
) {
  override get message(): string {
    const file = `design/${this.pageId}/${this.frameId === undefined ? "page.json" : `${this.frameId}.html`}`;
    return this.reason === "unparseable"
      ? `${file} can't be read. Fix the file, then read it again.`
      : `${file} has content the canvas would lose if it rewrote it. Fix the issues in the file, then read it again.`;
  }
}

export class DesignFileError extends Schema.TaggedError<DesignFileError>()("DesignFileError", {
  path: Schema.String,
  operation: Schema.Literals(["read", "write", "remove", "list"]),
  cause: Schema.Defect(),
}) {
  override get message(): string {
    return `Couldn't ${this.operation} ${this.path}.`;
  }
}

export type DesignCanvasError =
  | DesignEditRejectedError
  | DesignLockedError
  | DesignUnreadableFileError
  | DesignFileError
  | DesignStaleRevisionError;

/** Who is editing. Agents are resolved to their current turn so a turn undoes as one step. */
export type DesignCaller =
  | { readonly kind: "agent"; readonly threadId: ThreadId }
  | { readonly kind: "user" };

export interface DesignUserMutationInput {
  readonly scope: "frame" | "page" | "pages";
  readonly pageId?: DesignPageId;
  readonly frameId?: DesignFrameId;
  readonly expectedRevision: number;
  readonly mutationId: string;
  readonly groupId?: string;
  readonly ops: ReadonlyArray<unknown>;
}

export interface DesignUndoOutcome {
  readonly applied: boolean;
  readonly history: DesignHistoryState;
}

export type Edit<I, A> = (
  cwd: string,
  caller: DesignCaller,
  input: I,
) => Effect.Effect<A, DesignCanvasError>;

export class DesignCanvas extends Context.Service<
  DesignCanvas,
  {
    readonly listPages: (cwd: string) => Effect.Effect<DesignListPagesResult, DesignCanvasError>;
    readonly readPage: (
      cwd: string,
      pageId: DesignPageId,
    ) => Effect.Effect<DesignReadPageResult, DesignCanvasError>;
    readonly readFrame: (
      cwd: string,
      input: DesignReadFrameInput,
    ) => Effect.Effect<DesignReadFrameResult, DesignCanvasError>;
    /** The frame's revision now, or 0 when it doesn't exist. */
    readonly frameRevision: (
      cwd: string,
      pageId: DesignPageId,
      frameId: DesignFrameId,
    ) => Effect.Effect<number, DesignCanvasError>;
    readonly createPage: Edit<DesignCreatePageInput, DesignCreatePageResult>;
    readonly renamePage: Edit<DesignRenamePageInput, DesignPageEditResult>;
    readonly deletePage: Edit<DesignDeletePageInput, DesignPagesEditResult>;
    readonly reorderPages: Edit<DesignReorderPagesInput, DesignPagesEditResult>;
    readonly createFrame: Edit<DesignCreateFrameInput, DesignCreateFrameResult>;
    readonly updateFrame: Edit<DesignUpdateFrameInput, DesignPageEditResult>;
    readonly deleteFrame: Edit<DesignDeleteFrameInput, DesignPageEditResult>;
    readonly writeHtml: Edit<DesignWriteHtmlInput, DesignWriteHtmlResult>;
    readonly updateStyles: Edit<DesignUpdateStylesInput, DesignFrameEditResult>;
    readonly setText: Edit<DesignSetTextInput, DesignFrameEditResult>;
    readonly moveNodes: Edit<DesignMoveNodesInput, DesignMoveNodesResult>;
    readonly duplicateNodes: Edit<DesignDuplicateNodesInput, DesignDuplicateNodesResult>;
    readonly deleteNodes: Edit<DesignDeleteNodesInput, DesignFrameEditResult>;
    /** Lou's raw ops from the canvas (inspector, drags). */
    readonly applyUserMutation: (
      cwd: string,
      input: DesignUserMutationInput,
    ) => Effect.Effect<{ readonly revision: number }, DesignCanvasError>;
    readonly undo: (cwd: string) => Effect.Effect<DesignUndoOutcome, DesignCanvasError>;
    readonly redo: (cwd: string) => Effect.Effect<DesignUndoOutcome, DesignCanvasError>;
    readonly setWorkingOn: (
      cwd: string,
      threadId: ThreadId,
      input: DesignSetWorkingOnInput,
    ) => Effect.Effect<DesignWorkingOnResult, DesignCanvasError>;
    readonly clearWorkingOn: (
      cwd: string,
      threadId: ThreadId,
      input: DesignClearWorkingOnInput,
    ) => Effect.Effect<DesignWorkingOnResult, DesignCanvasError>;
    readonly setUserLock: (
      cwd: string,
      input: DesignSetUserLockInput,
    ) => Effect.Effect<DesignWorkingOnResult, DesignCanvasError>;
    /** Removes a thread's markers on every canvas. Lou's locks stay. */
    readonly clearThreadMarkers: (threadId: ThreadId) => Effect.Effect<void>;
    /** Starts with the page list, markers and history, then every change. */
    readonly changes: (cwd: string) => Stream.Stream<DesignCanvasEvent, DesignCanvasError>;
  }
>()("t3/design/DesignCanvas") {}

interface FrameEntry {
  readonly revision: number;
  readonly doc: FrameDoc | null;
  /** What we last read from or wrote to disk; null when there is no file. */
  readonly text: string | null;
  readonly issues: ReadonlyArray<DesignFrameIssue>;
  readonly canRewrite: boolean;
  readonly error?: string;
}

interface PageEntry {
  readonly revision: number;
  /** The last page.json that decoded; null when the page has none. */
  readonly page: PageFile | null;
  readonly text: string | null;
  readonly error?: string;
}

interface PagesEntry {
  readonly revision: number;
  readonly pages: PagesFile | null;
  readonly text: string | null;
  readonly error?: string;
}

interface Checkout {
  readonly root: string;
  readonly designDir: string;
  readonly lock: Semaphore.Semaphore;
  readonly events: PubSub.PubSub<DesignCanvasEvent>;
  pagesEntry: PagesEntry;
  readonly pages: Map<DesignPageId, PageEntry>;
  readonly frames: Map<string, FrameEntry>;
  history: UndoHistory;
  markers: ReadonlyArray<DesignWorkingOnMarker>;
  /** Results of recent mutations by id, so a retry returns the first answer. */
  readonly results: Map<string, unknown>;
}

const RESULT_MEMORY = 500;
const EMPTY_FRAME: FrameEntry = {
  revision: 0,
  doc: null,
  text: null,
  issues: [],
  canRewrite: true,
};
const EMPTY_PAGE: PageEntry = { revision: 0, page: null, text: null };
const DEFAULT_FRAME_HTML = `<style>
[data-id="root"] {
  display: flex;
  flex-direction: column;
}
</style>
<div data-id="root"></div>
`;
const FRAME_GAP = 80;

const frameKey = (pageId: string, frameId: string) => `${pageId}/${frameId}`;
const isPageId = Schema.is(DesignPageId);
const isFrameId = Schema.is(DesignFrameId);
const decodeFrameOps = Schema.decodeUnknownResult(Schema.Array(FrameOp));
const decodePageOps = Schema.decodeUnknownResult(Schema.Array(PageOp));
const decodePagesOps = Schema.decodeUnknownResult(Schema.Array(PagesOp));
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const rejected = (failure: EditFailure) =>
  new DesignEditRejectedError({
    code: failure.code,
    explanation: failure.message,
    ...(failure.issues === undefined ? {} : { issues: failure.issues }),
  });
const notFound = (explanation: string) =>
  new DesignEditRejectedError({ code: "not_found", explanation });
const invalidEdit = (explanation: string) =>
  new DesignEditRejectedError({ code: "invalid_edit", explanation });

function slugify(name: string, taken: ReadonlySet<string>, fallback: string): string {
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 56) || fallback;
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

type Applied = AppliedFrameMutation | AppliedPageMutation | AppliedPagesMutation;

interface Write {
  readonly path: string;
  readonly text: string | null;
}

/**
 * Staged changes to one checkout, applied all or nothing: ops are checked against the staged
 * state, files are written on commit, and only then does the checkout see the new state.
 */
class Tx {
  readonly frames = new Map<string, FrameEntry>();
  readonly pages = new Map<DesignPageId, PageEntry>();
  pagesEntry: PagesEntry | undefined;
  readonly writes: Write[] = [];
  readonly emptiedPages = new Set<DesignPageId>();
  readonly applied: Applied[] = [];
  readonly checkout: Checkout;
  readonly paths: Paths;
  readonly actor: Actor;
  readonly mutationId: string;
  readonly groupId: string | undefined;
  /** False when the files already hold the new state (a file the watcher just read). */
  readonly persist: boolean;
  /** Whether reading a file that isn't in canonical form may write it back canonical. */
  readonly canonicalize: boolean;
  constructor(options: {
    readonly checkout: Checkout;
    readonly paths: Paths;
    readonly actor: Actor;
    readonly mutationId: string;
    readonly groupId: string | undefined;
    readonly persist: boolean;
    readonly canonicalize?: boolean;
  }) {
    this.checkout = options.checkout;
    this.paths = options.paths;
    this.actor = options.actor;
    this.mutationId = options.mutationId;
    this.groupId = options.groupId;
    this.persist = options.persist;
    this.canonicalize = options.canonicalize ?? false;
  }

  frame(pageId: string, frameId: string): FrameEntry {
    const key = frameKey(pageId, frameId);
    return this.frames.get(key) ?? this.checkout.frames.get(key) ?? EMPTY_FRAME;
  }
  page(pageId: DesignPageId): PageEntry {
    return this.pages.get(pageId) ?? this.checkout.pages.get(pageId) ?? EMPTY_PAGE;
  }
  pagesState(): PagesEntry {
    return this.pagesEntry ?? this.checkout.pagesEntry;
  }

  private fields() {
    return {
      mutationId: this.mutationId,
      actor: this.actor,
      ...(this.groupId === undefined ? {} : { groupId: this.groupId }),
    };
  }

  applyFrame(
    pageId: DesignPageId,
    frameId: DesignFrameId,
    expectedRevision: number,
    ops: ReadonlyArray<FrameOp>,
    read?: {
      readonly text: string | null;
      readonly issues: ReadonlyArray<DesignFrameIssue>;
      readonly canRewrite: boolean;
    },
  ): Result.Result<AppliedFrameMutation, DesignStaleRevisionError | DesignOpError> {
    const entry = this.frame(pageId, frameId);
    return Result.map(
      applyFrameMutation(
        { revision: entry.revision, doc: entry.doc },
        { pageId, frameId, expectedRevision, ...this.fields(), ops },
      ),
      ({ state, applied }) => {
        const text =
          read !== undefined
            ? read.text
            : state.doc === null
              ? null
              : serializeFrameFile(state.doc);
        this.frames.set(frameKey(pageId, frameId), {
          revision: state.revision,
          doc: state.doc,
          text,
          issues: read?.issues ?? [],
          canRewrite: read?.canRewrite ?? true,
        });
        if (this.persist) this.writes.push({ path: this.paths.frame(pageId, frameId), text });
        this.applied.push(applied);
        return applied;
      },
    );
  }

  applyPage(
    pageId: DesignPageId,
    expectedRevision: number,
    ops: ReadonlyArray<PageOp>,
    read?: { readonly text: string | null },
  ): Result.Result<AppliedPageMutation, DesignStaleRevisionError | DesignOpError> {
    const entry = this.page(pageId);
    return Result.map(
      applyPageMutation(
        { revision: entry.revision, page: entry.page },
        { pageId, expectedRevision, ...this.fields(), ops },
      ),
      ({ state, applied }) => {
        const text =
          read !== undefined ? read.text : state.page === null ? null : encodePageFile(state.page);
        this.pages.set(pageId, { revision: state.revision, page: state.page, text });
        if (this.persist) {
          this.writes.push({ path: this.paths.page(pageId), text });
          if (state.page === null) this.emptiedPages.add(pageId);
        }
        this.applied.push(applied);
        return applied;
      },
    );
  }

  applyPages(
    expectedRevision: number,
    ops: ReadonlyArray<PagesOp>,
    read?: { readonly text: string | null },
  ): Result.Result<AppliedPagesMutation, DesignStaleRevisionError | DesignOpError> {
    const entry = this.pagesState();
    return Result.map(
      applyPagesMutation(
        { revision: entry.revision, pages: entry.pages },
        { expectedRevision, ...this.fields(), ops },
      ),
      ({ state, applied }) => {
        const text =
          read !== undefined
            ? read.text
            : state.pages === null
              ? null
              : encodePagesFile(state.pages);
        this.pagesEntry = { revision: state.revision, pages: state.pages, text };
        if (this.persist) this.writes.push({ path: this.paths.pages, text });
        this.applied.push(applied);
        return applied;
      },
    );
  }

  /** A file changed without a model change: new text, findings or a read error. */
  noteFrame(pageId: string, frameId: string, update: Partial<FrameEntry>, bump: boolean) {
    const entry = this.frame(pageId, frameId);
    const { error: _, ...rest } = entry;
    this.frames.set(frameKey(pageId, frameId), {
      ...rest,
      ...update,
      revision: entry.revision + (bump ? 1 : 0),
    });
  }
  notePage(pageId: DesignPageId, update: Partial<PageEntry>, bump: boolean) {
    const entry = this.page(pageId);
    const { error: _, ...rest } = entry;
    this.pages.set(pageId, { ...rest, ...update, revision: entry.revision + (bump ? 1 : 0) });
  }
  notePages(update: Partial<PagesEntry>, bump: boolean) {
    const entry = this.pagesState();
    const { error: _, ...rest } = entry;
    this.pagesEntry = { ...rest, ...update, revision: entry.revision + (bump ? 1 : 0) };
  }
  rewrite(path: string, text: string | null) {
    this.writes.push({ path, text });
  }
}

interface Paths {
  readonly pages: string;
  readonly page: (pageId: string) => string;
  readonly frame: (pageId: string, frameId: string) => string;
  readonly pageDir: (pageId: string) => string;
}

type RecordMode =
  | { readonly kind: "edit" }
  | { readonly kind: "none" }
  | { readonly kind: "undo"; readonly step: UndoStep }
  | { readonly kind: "redo"; readonly step: UndoStep };

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const turns = yield* DesignTurns.DesignTurns;
  const checkouts = new Map<string, Checkout>();
  const openLock = yield* Semaphore.make(1);
  const watchers = yield* FiberMap.make<string>();
  let watchBatch = 0;

  const pathsOf = (checkout: Checkout): Paths => ({
    pages: path.join(checkout.designDir, "pages.json"),
    page: (pageId) => path.join(checkout.designDir, pageId, "page.json"),
    frame: (pageId, frameId) => path.join(checkout.designDir, pageId, `${frameId}.html`),
    pageDir: (pageId) => path.join(checkout.designDir, pageId),
  });

  const readText = (file: string) =>
    fs.readFileString(file).pipe(
      Effect.map((text): string | null => text),
      Effect.catchTags({
        PlatformError: (cause) =>
          cause.reason._tag === "NotFound"
            ? Effect.succeed(null)
            : Effect.fail(new DesignFileError({ path: file, operation: "read", cause })),
      }),
    );

  const listDirectories = (dir: string) =>
    fs.readDirectory(dir).pipe(
      Effect.catchTags({
        PlatformError: (cause) =>
          cause.reason._tag === "NotFound"
            ? Effect.succeed([] as string[])
            : Effect.fail(new DesignFileError({ path: dir, operation: "list", cause })),
      }),
    );

  const writeFile = Effect.fn("DesignCanvas.writeFile")(function* (write: Write) {
    if (write.text === null) {
      yield* fs.remove(write.path).pipe(
        Effect.catchTags({
          PlatformError: (cause) =>
            cause.reason._tag === "NotFound"
              ? Effect.void
              : Effect.fail(new DesignFileError({ path: write.path, operation: "remove", cause })),
        }),
      );
      return;
    }
    const text = write.text;
    yield* fs.makeDirectory(path.dirname(write.path), { recursive: true }).pipe(
      Effect.andThen(fs.writeFileString(write.path, text)),
      Effect.mapError(
        (cause) => new DesignFileError({ path: write.path, operation: "write", cause }),
      ),
    );
  });

  // Page folders only go when nothing we don't track is left in them.
  const removeIfEmpty = (dir: string) =>
    fs.readDirectory(dir).pipe(
      Effect.flatMap((entries) =>
        entries.length === 0 ? fs.remove(dir, { recursive: true }) : Effect.void,
      ),
      Effect.ignore,
    );

  const frameSnapshot = (
    checkout: Checkout,
    pageId: DesignPageId,
    frameId: DesignFrameId,
  ): DesignFrameSnapshot => {
    const entry = checkout.frames.get(frameKey(pageId, frameId)) ?? EMPTY_FRAME;
    return {
      pageId,
      frameId,
      revision: entry.revision,
      html: entry.text,
      issues: [...entry.issues],
      canRewrite: entry.canRewrite,
      ...(entry.error === undefined ? {} : { error: entry.error }),
    };
  };

  const pageSnapshot = (checkout: Checkout, pageId: DesignPageId): DesignPageFileSnapshot => {
    const entry = checkout.pages.get(pageId) ?? EMPTY_PAGE;
    return {
      pageId,
      revision: entry.revision,
      pageJson: entry.page === null ? null : encodePageFile(entry.page),
      ...(entry.error === undefined ? {} : { error: entry.error }),
    };
  };

  const markersOn = (checkout: Checkout, pageId: string, frameId: string) =>
    checkout.markers.filter((marker) => marker.pageId === pageId && marker.frameId === frameId);

  const pageOrder = (checkout: Checkout) =>
    orderPageIds(
      checkout.pagesEntry.pages,
      [...checkout.pages].flatMap(([pageId, entry]) =>
        entry.page !== null || entry.error !== undefined ? [pageId] : [],
      ),
    );

  const pageList = (checkout: Checkout): DesignListPagesResult => ({
    pagesRevision: checkout.pagesEntry.revision,
    pages: pageOrder(checkout).map((pageId) => {
      const entry = checkout.pages.get(pageId) ?? EMPTY_PAGE;
      return {
        pageId,
        name: entry.page?.name ?? pageId,
        revision: entry.revision,
        frames: (entry.page?.frames ?? []).map((frame) => {
          const frameEntry = checkout.frames.get(frameKey(pageId, frame.id)) ?? EMPTY_FRAME;
          const markers = markersOn(checkout, pageId, frame.id);
          const issueCount = frameEntry.issues.length + (frameEntry.error === undefined ? 0 : 1);
          return {
            frameId: frame.id,
            name: frame.name,
            x: frame.x,
            y: frame.y,
            width: frame.width,
            height: frame.height,
            revision: frameEntry.revision,
            ...(markers.length === 0 ? {} : { workingOn: markers }),
            ...(issueCount === 0 ? {} : { issueCount }),
          };
        }),
      };
    }),
  });

  const historyState = (checkout: Checkout): DesignHistoryState => ({
    canUndo: checkout.history.undo.length > 0,
    canRedo: checkout.history.redo.length > 0,
  });

  const commit = Effect.fn("DesignCanvas.commit")(function* (tx: Tx, record: RecordMode) {
    const checkout = tx.checkout;
    for (const write of tx.writes) yield* writeFile(write);
    for (const pageId of tx.emptiedPages) yield* removeIfEmpty(tx.paths.pageDir(pageId));

    for (const [key, entry] of tx.frames) checkout.frames.set(key, entry);
    for (const [pageId, entry] of tx.pages) checkout.pages.set(pageId, entry);
    if (tx.pagesEntry) checkout.pagesEntry = tx.pagesEntry;

    const historyBefore = historyState(checkout);
    switch (record.kind) {
      case "edit":
        checkout.history = tx.applied.reduce(recordEdit, checkout.history);
        break;
      case "undo":
        checkout.history = recordUndo(checkout.history, record.step, tx.applied);
        break;
      case "redo":
        checkout.history = recordRedo(checkout.history, record.step, tx.applied);
        break;
      case "none":
        break;
    }

    const events: DesignCanvasEvent[] = [];
    // Loading files the canvas hadn't read yet isn't a change anyone made.
    const change: DesignFrameChange | undefined =
      record.kind === "none"
        ? undefined
        : {
            kind: record.kind,
            actor: tx.actor.kind,
            ...(tx.actor.kind === "agent" ? { turnId: tx.actor.turnId } : {}),
          };
    for (const key of tx.frames.keys()) {
      const [pageId, frameId] = key.split("/") as [DesignPageId, DesignFrameId];
      const frame = frameSnapshot(checkout, pageId, frameId);
      events.push(change ? { type: "frame", frame, change } : { type: "frame", frame });
    }
    for (const pageId of tx.pages.keys()) {
      events.push({ type: "page", page: pageSnapshot(checkout, pageId) });
    }
    if (tx.pages.size > 0 || tx.pagesEntry !== undefined || tx.frames.size > 0) {
      events.push({ type: "pages", list: pageList(checkout) });
    }
    const historyAfter = historyState(checkout);
    if (record.kind !== "none" || !sameJson(historyBefore, historyAfter)) {
      events.push({ type: "history", history: historyAfter });
    }
    yield* PubSub.publishAll(checkout.events, events);
  });

  const publishMarkers = (checkout: Checkout) =>
    PubSub.publish(checkout.events, { type: "markers", markers: [...checkout.markers] });

  /** Brings one frame in line with its file. */
  const syncFrame = Effect.fn("DesignCanvas.syncFrame")(function* (
    tx: Tx,
    pageId: DesignPageId,
    frameId: DesignFrameId,
  ) {
    const file = tx.paths.frame(pageId, frameId);
    const text = yield* readText(file);
    const entry = tx.frame(pageId, frameId);
    if (text === entry.text) return;
    const agent = tx.actor.kind === "agent" ? tx.actor : undefined;
    if (agent && lockAgainst(tx.checkout, pageId, frameId, agent.threadId)) {
      // A locked frame keeps its content: put the file back as it was.
      tx.rewrite(file, entry.text);
      return;
    }
    if (text === null) {
      if (entry.doc !== null) {
        tx.applyFrame(pageId, frameId, entry.revision, [{ type: "replaceFrame", doc: null }], {
          text: null,
          issues: [],
          canRewrite: true,
        });
      } else {
        tx.noteFrame(
          pageId,
          frameId,
          { text: null, issues: [], canRewrite: true },
          entry.error !== undefined,
        );
      }
      return;
    }
    const parsed = parseFrameFile(text);
    if (Result.isFailure(parsed)) {
      tx.noteFrame(
        pageId,
        frameId,
        { text, issues: [], canRewrite: false, error: parsed.failure.message },
        true,
      );
      return;
    }
    const { doc, issues, canRewrite } = parsed.success;
    // Never rewrite a file whose reading dropped something (canRewrite false).
    const canonical = canRewrite && tx.canonicalize ? serializeFrameFile(doc) : text;
    if (canonical !== text) tx.rewrite(file, canonical);
    const stored = canonical;
    if (sameJson(doc, entry.doc) && entry.error === undefined) {
      // Same model, but a file kept as written (canRewrite false) still changed under readers.
      tx.noteFrame(pageId, frameId, { text: stored, issues, canRewrite }, stored !== entry.text);
      return;
    }
    tx.applyFrame(pageId, frameId, entry.revision, [{ type: "replaceFrame", doc }], {
      text: stored,
      issues,
      canRewrite,
    });
  });

  const syncPage = Effect.fn("DesignCanvas.syncPage")(function* (tx: Tx, pageId: DesignPageId) {
    const text = yield* readText(tx.paths.page(pageId));
    const entry = tx.page(pageId);
    let page = entry.page;
    if (text !== entry.text) {
      if (text === null) {
        if (entry.page !== null)
          tx.applyPage(pageId, entry.revision, [{ type: "replacePage", page: null }], { text });
        else tx.notePage(pageId, { text }, entry.error !== undefined);
        page = null;
      } else {
        const decoded = decodePageFile(text);
        if (Result.isFailure(decoded)) {
          tx.notePage(pageId, { text, error: "page.json doesn't match the page format." }, true);
        } else if (sameJson(decoded.success, entry.page) && entry.error === undefined) {
          tx.notePage(pageId, { text }, false);
        } else {
          tx.applyPage(pageId, entry.revision, [{ type: "replacePage", page: decoded.success }], {
            text,
          });
          page = decoded.success;
        }
      }
    }
    const frameIds = new Set<DesignFrameId>(page?.frames.map((frame) => frame.id) ?? []);
    for (const key of tx.checkout.frames.keys()) {
      const [owner, frameId] = key.split("/");
      if (owner === pageId && isFrameId(frameId)) frameIds.add(frameId);
    }
    for (const frameId of frameIds) yield* syncFrame(tx, pageId, frameId);
  });

  const syncPagesFile = Effect.fn("DesignCanvas.syncPagesFile")(function* (tx: Tx) {
    const text = yield* readText(tx.paths.pages);
    const entry = tx.pagesState();
    if (text === entry.text) return;
    if (text === null) {
      if (entry.pages !== null)
        tx.applyPages(entry.revision, [{ type: "replacePages", pages: null }], { text });
      else tx.notePages({ text }, entry.error !== undefined);
      return;
    }
    const decoded = decodePagesFile(text);
    if (Result.isFailure(decoded)) {
      tx.notePages({ text, error: "pages.json doesn't match the pages format." }, true);
    } else if (sameJson(decoded.success, entry.pages) && entry.error === undefined) {
      tx.notePages({ text }, false);
    } else {
      tx.applyPages(entry.revision, [{ type: "replacePages", pages: decoded.success }], { text });
    }
  });

  type SyncScope =
    | { readonly all: true }
    | { readonly pagesFile: boolean; readonly pages: ReadonlySet<DesignPageId> };

  const sync = Effect.fn("DesignCanvas.sync")(function* (
    checkout: Checkout,
    scope: SyncScope,
    mode: "load" | "watch",
  ) {
    let actor: Actor = { kind: "external" };
    if (mode === "watch") {
      const active = yield* turns.activeTurnsIn(checkout.root);
      if (active.length === 1) actor = { kind: "agent", ...active[0]! };
    }
    watchBatch += 1;
    const batch = `file:${watchBatch}`;
    const tx = new Tx({
      checkout: checkout,
      paths: pathsOf(checkout),
      actor: actor,
      mutationId: batch,
      groupId: actor.kind === "agent" ? undefined : batch,
      persist: false,
      canonicalize: mode === "watch",
    });
    if ("all" in scope || scope.pagesFile) yield* syncPagesFile(tx);
    const pageIds = new Set<DesignPageId>("all" in scope ? checkout.pages.keys() : scope.pages);
    if ("all" in scope) {
      for (const name of yield* listDirectories(checkout.designDir))
        if (isPageId(name)) pageIds.add(name);
    }
    for (const pageId of pageIds) yield* syncPage(tx, pageId);
    if (
      tx.frames.size === 0 &&
      tx.pages.size === 0 &&
      tx.pagesEntry === undefined &&
      tx.writes.length === 0
    )
      return;
    yield* commit(
      tx,
      mode === "load" || tx.applied.length === 0 ? { kind: "none" } : { kind: "edit" },
    );
  });

  const scopeOf = (checkout: Checkout, files: ReadonlyArray<string>): SyncScope => {
    const pages = new Set<DesignPageId>();
    let pagesFile = false;
    for (const file of files) {
      const relative = path.relative(checkout.designDir, file);
      if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative))
        return { all: true };
      const [first, ...rest] = relative.split(path.sep);
      if (first === "pages.json" && rest.length === 0) pagesFile = true;
      else if (isPageId(first)) pages.add(first);
    }
    return { pagesFile, pages };
  };

  const watch = Effect.fn("DesignCanvas.watch")(
    function* (checkout: Checkout) {
      while (true) {
        const hasDesign = yield* fs.exists(checkout.designDir);
        if (hasDesign) {
          yield* fs.watch(checkout.designDir, { recursive: true }).pipe(
            Stream.map((event) => path.resolve(checkout.designDir, event.path)),
            Stream.groupedWithin(512, "60 millis"),
            Stream.runForEach((files) =>
              checkout.lock.withPermit(sync(checkout, scopeOf(checkout, files), "watch")),
            ),
          );
        } else {
          yield* fs.watch(checkout.root).pipe(
            Stream.filter((event) => path.basename(event.path) === "design"),
            Stream.runHead,
          );
        }
        yield* checkout.lock.withPermit(sync(checkout, { all: true }, "watch"));
        // A watch only ends when its folder goes; give the next one a moment.
        yield* Effect.sleep("250 millis");
      }
    },
    (effect, checkout) =>
      effect.pipe(
        Effect.tapCause((cause) =>
          Effect.logWarning("design watcher stopped", { root: checkout.root, cause }),
        ),
        Effect.retry(Schedule.spaced("2 seconds")),
        Effect.ignore,
      ),
  );

  const open = Effect.fn("DesignCanvas.open")(function* (cwd: string) {
    const root = path.resolve(cwd);
    const existing = checkouts.get(root);
    if (existing) return existing;
    return yield* openLock.withPermit(
      Effect.gen(function* () {
        const again = checkouts.get(root);
        if (again) return again;
        const checkout: Checkout = {
          root,
          designDir: path.join(root, "design"),
          lock: yield* Semaphore.make(1),
          events: yield* PubSub.unbounded<DesignCanvasEvent>(),
          pagesEntry: { revision: 0, pages: null, text: null },
          pages: new Map(),
          frames: new Map(),
          history: emptyHistory,
          markers: [],
          results: new Map(),
        };
        yield* sync(checkout, { all: true }, "load");
        checkouts.set(root, checkout);
        yield* FiberMap.run(watchers, root, watch(checkout));
        return checkout;
      }),
    );
  });

  const withCheckout = <A, E>(cwd: string, use: (checkout: Checkout) => Effect.Effect<A, E>) =>
    open(cwd).pipe(Effect.flatMap((checkout) => checkout.lock.withPermit(use(checkout))));

  const lockAgainst = (
    checkout: Checkout,
    pageId: string,
    frameId: string,
    threadId: ThreadId,
  ): DesignWorkingOnMarker | undefined =>
    markersOn(checkout, pageId, frameId).find(
      (marker) =>
        marker.locked && (marker.holder.kind === "user" || marker.holder.threadId !== threadId),
    );

  const assertUnlocked = (
    checkout: Checkout,
    actor: Actor,
    pageId: string,
    frameId: string,
  ): Effect.Effect<void, DesignLockedError> => {
    if (actor.kind !== "agent") return Effect.void;
    const marker = lockAgainst(checkout, pageId, frameId, actor.threadId);
    return marker ? Effect.fail(new DesignLockedError({ marker })) : Effect.void;
  };

  const actorFor = Effect.fn("DesignCanvas.actorFor")(function* (
    caller: DesignCaller,
    mutationId: string,
  ) {
    if (caller.kind === "user") return { kind: "user" } as const;
    const turnId = (yield* turns.currentTurn(caller.threadId)) ?? `call:${mutationId}`;
    return { kind: "agent", threadId: caller.threadId, turnId } as const;
  });

  let mutationCounter = 0;
  const newMutationId = Effect.sync(() => `m:${(mutationCounter += 1)}`);

  /** A retry with the same mutationId gets the first answer instead of applying twice. */
  const once = <A, E>(checkout: Checkout, mutationId: string, run: Effect.Effect<A, E>) =>
    Effect.suspend(() => {
      if (checkout.results.has(mutationId))
        return Effect.succeed(checkout.results.get(mutationId) as A);
      return run.pipe(
        Effect.tap((value) =>
          Effect.sync(() => {
            checkout.results.set(mutationId, value);
            if (checkout.results.size > RESULT_MEMORY) {
              checkout.results.delete(checkout.results.keys().next().value!);
            }
          }),
        ),
      );
    });

  const fromStep = <A>(
    step: Result.Result<A, DesignStaleRevisionError | DesignOpError>,
  ): Effect.Effect<A, DesignStaleRevisionError | DesignEditRejectedError> =>
    Result.isSuccess(step)
      ? Effect.succeed(step.success)
      : step.failure._tag === "DesignStaleRevisionError"
        ? Effect.fail(step.failure)
        : Effect.fail(rejected(opFailure(step.failure)));

  const requirePage = (
    tx: Tx,
    pageId: DesignPageId,
  ): Effect.Effect<
    { readonly entry: PageEntry; readonly page: PageFile },
    DesignEditRejectedError
  > => {
    const entry = tx.page(pageId);
    return entry.page === null
      ? Effect.fail(notFound(`No page "${pageId}". Call design_list_pages for current ids.`))
      : Effect.succeed({ entry, page: entry.page });
  };

  const requireFrame = (
    tx: Tx,
    page: PageFile,
    pageId: DesignPageId,
    frameId: DesignFrameId,
  ): Effect.Effect<
    { readonly frame: PageFrame; readonly index: number; readonly entry: FrameEntry },
    DesignEditRejectedError
  > => {
    const index = page.frames.findIndex((frame) => frame.id === frameId);
    if (index === -1) {
      return Effect.fail(
        notFound(
          `No frame "${frameId}" on page "${pageId}". Call design_list_pages for current ids.`,
        ),
      );
    }
    return Effect.succeed({ frame: page.frames[index]!, index, entry: tx.frame(pageId, frameId) });
  };

  const assertReadable = (
    entry: FrameEntry,
    pageId: DesignPageId,
    frameId: DesignFrameId,
  ): Effect.Effect<FrameDoc, DesignUnreadableFileError | DesignEditRejectedError> => {
    if (entry.error !== undefined) {
      return Effect.fail(
        new DesignUnreadableFileError({
          pageId,
          frameId,
          reason: "unparseable",
          issues: [...entry.issues],
        }),
      );
    }
    if (!entry.canRewrite) {
      return Effect.fail(
        new DesignUnreadableFileError({
          pageId,
          frameId,
          reason: "would-drop-content",
          issues: [...entry.issues],
        }),
      );
    }
    return entry.doc === null
      ? Effect.fail(notFound(`design/${pageId}/${frameId}.html is missing.`))
      : Effect.succeed(entry.doc);
  };

  const expectRevision = (
    expected: number,
    actual: number,
  ): Effect.Effect<void, DesignStaleRevisionError> =>
    expected === actual
      ? Effect.void
      : Effect.fail(
          new DesignStaleRevisionError({ expectedRevision: expected, actualRevision: actual }),
        );

  /** Runs one edit as a transaction: idempotent by mutationId, under the checkout lock. */
  const edit = <
    I extends { readonly mutationId?: string | undefined; readonly groupId?: string | undefined },
    A,
  >(
    name: string,
    run: (tx: Tx, input: I) => Effect.Effect<A, DesignCanvasError>,
  ): Edit<I, A> =>
    Effect.fn(`DesignCanvas.${name}`)(function* (cwd: string, caller: DesignCaller, input: I) {
      const mutationId = input.mutationId ?? (yield* newMutationId);
      const actor = yield* actorFor(caller, mutationId);
      return yield* withCheckout(cwd, (checkout) =>
        once(
          checkout,
          mutationId,
          Effect.gen(function* () {
            const tx = new Tx({
              checkout,
              paths: pathsOf(checkout),
              actor,
              mutationId,
              // Agent edits group by turn; Lou's group by groupId, or else are one step each.
              groupId: actor.kind === "agent" ? undefined : (input.groupId ?? mutationId),
              persist: true,
            });
            const result = yield* run(tx, input);
            yield* commit(tx, { kind: "edit" });
            return result;
          }),
        ),
      );
    });

  type FrameEditInput = {
    readonly pageId: DesignPageId;
    readonly frameId: DesignFrameId;
    readonly expectedRevision: number;
    readonly mutationId?: string | undefined;
  };

  const nodeEdit = <I extends FrameEditInput, B, A>(
    name: string,
    build: (doc: FrameDoc, input: I) => Result.Result<FrameEdit<B>, EditFailure>,
    result: (revision: number, built: B) => A,
  ) =>
    edit<I, A>(name, (tx, input) =>
      Effect.gen(function* () {
        const { page } = yield* requirePage(tx, input.pageId);
        const { entry } = yield* requireFrame(tx, page, input.pageId, input.frameId);
        yield* assertUnlocked(tx.checkout, tx.actor, input.pageId, input.frameId);
        yield* expectRevision(input.expectedRevision, entry.revision);
        const doc = yield* assertReadable(entry, input.pageId, input.frameId);
        const built = build(doc, input);
        if (Result.isFailure(built)) return yield* rejected(built.failure);
        const applied = yield* fromStep(
          tx.applyFrame(input.pageId, input.frameId, input.expectedRevision, built.success.ops),
        );
        return result(applied.revision, built.success.result);
      }),
    );

  const writeHtml = nodeEdit<
    DesignWriteHtmlInput,
    ReturnType<typeof writeHtmlEdit> extends Result.Result<FrameEdit<infer B>, EditFailure>
      ? B
      : never,
    DesignWriteHtmlResult
  >("writeHtml", writeHtmlEdit, (revision, built) => ({
    revision,
    createdNodeIds: built.createdNodeIds,
    issues: built.issues,
  }));
  const updateStyles = nodeEdit<DesignUpdateStylesInput, void, DesignFrameEditResult>(
    "updateStyles",
    updateStylesEdit,
    (revision) => ({ revision, issues: [] }),
  );
  const setText = nodeEdit<DesignSetTextInput, void, DesignFrameEditResult>(
    "setText",
    setTextEdit,
    (revision) => ({ revision, issues: [] }),
  );
  const moveNodes = nodeEdit<
    DesignMoveNodesInput,
    DesignMoveNodesResult["moved"],
    DesignMoveNodesResult
  >("moveNodes", moveNodesEdit, (revision, moved) => ({ revision, moved }));
  const duplicateNodes = nodeEdit<
    DesignDuplicateNodesInput,
    DesignDuplicateNodesResult["duplicates"],
    DesignDuplicateNodesResult
  >("duplicateNodes", duplicateNodesEdit, (revision, duplicates) => ({ revision, duplicates }));
  const deleteNodes = nodeEdit<DesignDeleteNodesInput, void, DesignFrameEditResult>(
    "deleteNodes",
    deleteNodesEdit,
    (revision) => ({ revision, issues: [] }),
  );

  const createFrame = edit<DesignCreateFrameInput, DesignCreateFrameResult>(
    "createFrame",
    (tx, input) =>
      Effect.gen(function* () {
        const { entry: pageEntry, page } = yield* requirePage(tx, input.pageId);
        yield* expectRevision(input.expectedPageRevision, pageEntry.revision);
        const taken = new Set(page.frames.map((frame) => frame.id));
        const frameId = input.frameId ?? (slugify(input.name, taken, "frame") as DesignFrameId);
        if (taken.has(frameId))
          return yield* invalidEdit(`Frame "${frameId}" already exists on this page.`);
        const parsed = parseFrameFile(input.html ?? DEFAULT_FRAME_HTML);
        if (Result.isFailure(parsed)) return yield* invalidEdit(parsed.failure.message);
        if (!parsed.success.canRewrite) {
          return yield* rejected({
            code: "invalid_edit",
            message: "Part of this HTML can't be kept. Fix it and retry.",
            issues: parsed.success.issues.filter((issue) => issue.kind === "dropped"),
          });
        }
        const right = page.frames.reduce(
          (max, frame) => Math.max(max, frame.x + frame.width + FRAME_GAP),
          0,
        );
        const frame: PageFrame = {
          id: frameId,
          name: input.name,
          x: input.x ?? right,
          y: input.y ?? 0,
          width: input.width,
          height: input.height,
        };
        const frameEntry = tx.frame(input.pageId, frameId);
        const applied = yield* fromStep(
          tx.applyFrame(input.pageId, frameId, frameEntry.revision, [
            { type: "replaceFrame", doc: parsed.success.doc },
          ]),
        );
        const pageApplied = yield* fromStep(
          tx.applyPage(input.pageId, pageEntry.revision, [
            { type: "putFrame", frame, index: page.frames.length },
          ]),
        );
        return {
          pageId: input.pageId,
          frameId,
          revision: applied.revision,
          pageRevision: pageApplied.revision,
          rootNodeId: parsed.success.doc.root.id,
          issues: parsed.success.issues,
        };
      }),
  );

  const updateFrame = edit<DesignUpdateFrameInput, DesignPageEditResult>(
    "updateFrame",
    (tx, input) =>
      Effect.gen(function* () {
        const { entry: pageEntry, page } = yield* requirePage(tx, input.pageId);
        const { frame, index } = yield* requireFrame(tx, page, input.pageId, input.frameId);
        yield* assertUnlocked(tx.checkout, tx.actor, input.pageId, input.frameId);
        yield* expectRevision(input.expectedPageRevision, pageEntry.revision);
        const next: PageFrame = {
          ...frame,
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.width === undefined ? {} : { width: input.width }),
          ...(input.height === undefined ? {} : { height: input.height }),
          ...(input.x === undefined ? {} : { x: input.x }),
          ...(input.y === undefined ? {} : { y: input.y }),
        };
        const applied = yield* fromStep(
          tx.applyPage(input.pageId, pageEntry.revision, [
            { type: "putFrame", frame: next, index },
          ]),
        );
        return { pageRevision: applied.revision };
      }),
  );

  /** Removing a frame must be undoable, so a file we can't hold in full is left alone. */
  const removeFrameOps = Effect.fn("DesignCanvas.removeFrameOps")(function* (
    tx: Tx,
    pageId: DesignPageId,
    frameId: DesignFrameId,
  ) {
    const entry = tx.frame(pageId, frameId);
    if (entry.text === null && entry.doc === null) return;
    yield* assertReadable(entry, pageId, frameId);
    yield* fromStep(
      tx.applyFrame(pageId, frameId, entry.revision, [{ type: "replaceFrame", doc: null }]),
    );
  });

  const deleteFrame = edit<DesignDeleteFrameInput, DesignPageEditResult>(
    "deleteFrame",
    (tx, input) =>
      Effect.gen(function* () {
        const { entry: pageEntry, page } = yield* requirePage(tx, input.pageId);
        const { entry } = yield* requireFrame(tx, page, input.pageId, input.frameId);
        yield* assertUnlocked(tx.checkout, tx.actor, input.pageId, input.frameId);
        yield* expectRevision(input.expectedPageRevision, pageEntry.revision);
        yield* expectRevision(input.expectedRevision, entry.revision);
        yield* removeFrameOps(tx, input.pageId, input.frameId);
        const applied = yield* fromStep(
          tx.applyPage(input.pageId, pageEntry.revision, [
            { type: "removeFrame", frameId: input.frameId },
          ]),
        );
        return { pageRevision: applied.revision };
      }),
  );

  const currentOrder = (tx: Tx) => {
    const folders = new Set<DesignPageId>();
    for (const [pageId, entry] of tx.checkout.pages) {
      if (entry.page !== null || entry.error !== undefined) folders.add(pageId);
    }
    for (const [pageId, entry] of tx.pages) {
      if (entry.page !== null || entry.error !== undefined) folders.add(pageId);
      else folders.delete(pageId);
    }
    return orderPageIds(tx.pagesState().pages, [...folders]);
  };

  const writeOrder = (tx: Tx, order: ReadonlyArray<DesignPageId>) => {
    const entry = tx.pagesState();
    return fromStep(
      tx.applyPages(entry.revision, [
        { type: "replacePages", pages: { version: 1, pages: [...order] } },
      ]),
    );
  };

  const createPage = edit<DesignCreatePageInput, DesignCreatePageResult>(
    "createPage",
    (tx, input) =>
      Effect.gen(function* () {
        yield* expectRevision(input.expectedPagesRevision, tx.pagesState().revision);
        const order = currentOrder(tx);
        const taken = new Set<string>([...order, ...tx.checkout.pages.keys()]);
        const pageId = input.pageId ?? (slugify(input.name, taken, "page") as DesignPageId);
        if (order.includes(pageId) || tx.page(pageId).page !== null) {
          return yield* invalidEdit(`Page "${pageId}" already exists.`);
        }
        const pageApplied = yield* fromStep(
          tx.applyPage(pageId, tx.page(pageId).revision, [
            { type: "replacePage", page: { version: 1, name: input.name, frames: [] } },
          ]),
        );
        const index = Math.min(input.index ?? order.length, order.length);
        const pagesApplied = yield* writeOrder(tx, order.toSpliced(index, 0, pageId));
        return { pageId, pageRevision: pageApplied.revision, pagesRevision: pagesApplied.revision };
      }),
  );

  const renamePage = edit<DesignRenamePageInput, DesignPageEditResult>("renamePage", (tx, input) =>
    Effect.gen(function* () {
      const { entry, page } = yield* requirePage(tx, input.pageId);
      yield* expectRevision(input.expectedPageRevision, entry.revision);
      const applied = yield* fromStep(
        tx.applyPage(input.pageId, entry.revision, [
          { type: "replacePage", page: { ...page, name: input.name } },
        ]),
      );
      return { pageRevision: applied.revision };
    }),
  );

  const deletePage = edit<DesignDeletePageInput, DesignPagesEditResult>("deletePage", (tx, input) =>
    Effect.gen(function* () {
      const { entry, page } = yield* requirePage(tx, input.pageId);
      yield* expectRevision(input.expectedPageRevision, entry.revision);
      yield* expectRevision(input.expectedPagesRevision, tx.pagesState().revision);
      for (const frame of page.frames) {
        yield* assertUnlocked(tx.checkout, tx.actor, input.pageId, frame.id);
        yield* removeFrameOps(tx, input.pageId, frame.id);
      }
      yield* fromStep(
        tx.applyPage(input.pageId, entry.revision, [{ type: "replacePage", page: null }]),
      );
      const applied = yield* writeOrder(
        tx,
        currentOrder(tx).filter((pageId) => pageId !== input.pageId),
      );
      return { pagesRevision: applied.revision };
    }),
  );

  const reorderPages = edit<DesignReorderPagesInput, DesignPagesEditResult>(
    "reorderPages",
    (tx, input) =>
      Effect.gen(function* () {
        yield* expectRevision(input.expectedPagesRevision, tx.pagesState().revision);
        const order = currentOrder(tx);
        const proposed = new Set(input.pageIds);
        if (
          proposed.size !== input.pageIds.length ||
          order.length !== proposed.size ||
          order.some((id) => !proposed.has(id))
        ) {
          return yield* invalidEdit(`List every page id once. Current pages: ${order.join(", ")}.`);
        }
        const applied = yield* writeOrder(tx, input.pageIds);
        return { pagesRevision: applied.revision };
      }),
  );

  const applyUserMutation: DesignCanvas["Service"]["applyUserMutation"] = Effect.fn(
    "DesignCanvas.applyUserMutation",
  )(function* (cwd, input) {
    const run = edit<DesignUserMutationInput, { readonly revision: number }>("userMutation", (tx) =>
      Effect.gen(function* () {
        if (input.scope === "frame") {
          if (input.pageId === undefined || input.frameId === undefined) {
            return yield* invalidEdit("A frame mutation names its page and frame.");
          }
          const ops = decodeFrameOps(input.ops);
          if (Result.isFailure(ops)) return yield* invalidEdit("The ops aren't valid frame ops.");
          yield* assertReadable(
            tx.frame(input.pageId, input.frameId),
            input.pageId,
            input.frameId,
          ).pipe(Effect.catchTags({ DesignEditRejectedError: () => Effect.void }));
          const applied = yield* fromStep(
            tx.applyFrame(input.pageId, input.frameId, input.expectedRevision, ops.success),
          );
          return { revision: applied.revision };
        }
        if (input.scope === "page") {
          if (input.pageId === undefined)
            return yield* invalidEdit("A page mutation names its page.");
          const ops = decodePageOps(input.ops);
          if (Result.isFailure(ops)) return yield* invalidEdit("The ops aren't valid page ops.");
          const applied = yield* fromStep(
            tx.applyPage(input.pageId, input.expectedRevision, ops.success),
          );
          return { revision: applied.revision };
        }
        const ops = decodePagesOps(input.ops);
        if (Result.isFailure(ops)) return yield* invalidEdit("The ops aren't valid pages ops.");
        const applied = yield* fromStep(tx.applyPages(input.expectedRevision, ops.success));
        return { revision: applied.revision };
      }),
    );
    return yield* run(cwd, { kind: "user" }, input);
  });

  const replay = (direction: "undo" | "redo") =>
    Effect.fn(`DesignCanvas.${direction}`)(function* (cwd: string) {
      return yield* withCheckout(cwd, (checkout) =>
        Effect.gen(function* () {
          const taken =
            direction === "undo" ? takeUndo(checkout.history) : takeRedo(checkout.history);
          if (!taken) return { applied: false, history: historyState(checkout) };
          const mutationId = yield* newMutationId;
          const tx = new Tx({
            checkout: checkout,
            paths: pathsOf(checkout),
            actor: taken.step.actor,
            mutationId: mutationId,
            groupId: mutationId,
            persist: true,
          });
          for (const entry of taken.step.entries) {
            if (entry.scope === "frame") {
              const { revision } = tx.frame(entry.pageId, entry.frameId);
              yield* fromStep(tx.applyFrame(entry.pageId, entry.frameId, revision, entry.ops));
            } else if (entry.scope === "page") {
              yield* fromStep(
                tx.applyPage(entry.pageId, tx.page(entry.pageId).revision, entry.ops),
              );
            } else if (entry.scope === "pages") {
              yield* fromStep(tx.applyPages(tx.pagesState().revision, entry.ops));
            }
            // Theme steps are recorded once the theme service lands (step 2 Phase B).
          }
          checkout.history = taken.history;
          yield* commit(tx, { kind: direction, step: taken.step });
          return { applied: true, history: historyState(checkout) };
        }),
      );
    });

  const listPages: DesignCanvas["Service"]["listPages"] = Effect.fn("DesignCanvas.listPages")(
    function* (cwd) {
      return yield* withCheckout(cwd, (checkout) => Effect.succeed(pageList(checkout)));
    },
  );

  const readPage: DesignCanvas["Service"]["readPage"] = Effect.fn("DesignCanvas.readPage")(
    function* (cwd, pageId) {
      return yield* withCheckout(cwd, (checkout) => {
        const entry = checkout.pages.get(pageId);
        if (!entry || (entry.page === null && entry.error === undefined)) {
          return Effect.fail(notFound(`No page "${pageId}".`));
        }
        return Effect.succeed({
          page: pageSnapshot(checkout, pageId),
          frames: (entry.page?.frames ?? []).map((frame) =>
            frameSnapshot(checkout, pageId, frame.id),
          ),
          markers: checkout.markers.filter((marker) => marker.pageId === pageId),
        });
      });
    },
  );

  const readFrame: DesignCanvas["Service"]["readFrame"] = Effect.fn("DesignCanvas.readFrame")(
    function* (cwd, input) {
      return yield* withCheckout(cwd, (checkout) =>
        Effect.gen(function* () {
          const tx = new Tx({
            checkout: checkout,
            paths: pathsOf(checkout),
            actor: { kind: "user" },
            mutationId: "read",
            groupId: undefined,
            persist: false,
          });
          const { page } = yield* requirePage(tx, input.pageId);
          const { frame, entry } = yield* requireFrame(tx, page, input.pageId, input.frameId);
          if (entry.error !== undefined || entry.doc === null) {
            yield* assertReadable(entry, input.pageId, input.frameId);
          }
          const doc = entry.doc!;
          const node = input.nodeId === undefined ? doc.root : findElement(doc.root, input.nodeId);
          if (!node) return yield* notFound(`No node "${input.nodeId}" in this frame.`);
          const base = {
            pageId: input.pageId,
            frameId: input.frameId,
            revision: entry.revision,
            name: frame.name,
            width: frame.width,
            height: frame.height,
            issues: [...entry.issues],
          };
          if (input.mode === "outline") return { ...base, outline: outlineOf(node) };
          const html =
            input.nodeId === undefined
              ? (entry.text ?? serializeFrameFile(doc))
              : serializeFrameFile({ root: node, raw: [] });
          return { ...base, html };
        }),
      );
    },
  );

  const frameRevision: DesignCanvas["Service"]["frameRevision"] = Effect.fn(
    "DesignCanvas.frameRevision",
  )(function* (cwd, pageId, frameId) {
    return yield* withCheckout(cwd, (checkout) =>
      Effect.succeed((checkout.frames.get(frameKey(pageId, frameId)) ?? EMPTY_FRAME).revision),
    );
  });

  const now = DateTime.now.pipe(Effect.map(DateTime.formatIso));

  const setWorkingOn: DesignCanvas["Service"]["setWorkingOn"] = Effect.fn(
    "DesignCanvas.setWorkingOn",
  )(function* (cwd, threadId, input) {
    const since = yield* now;
    return yield* withCheckout(cwd, (checkout) =>
      Effect.gen(function* () {
        const tx = new Tx({
          checkout: checkout,
          paths: pathsOf(checkout),
          actor: { kind: "user" },
          mutationId: "markers",
          groupId: undefined,
          persist: false,
        });
        const { page } = yield* requirePage(tx, input.pageId);
        for (const frameId of input.frameIds) {
          yield* requireFrame(tx, page, input.pageId, frameId);
          if (input.lock) {
            const marker = lockAgainst(checkout, input.pageId, frameId, threadId);
            if (marker) return yield* new DesignLockedError({ marker });
          }
        }
        const named = new Set<string>(input.frameIds);
        const mine = (marker: DesignWorkingOnMarker) =>
          marker.holder.kind === "thread" && marker.holder.threadId === threadId;
        checkout.markers = [
          ...checkout.markers.filter(
            (marker) =>
              !(mine(marker) && marker.pageId === input.pageId && named.has(marker.frameId)),
          ),
          ...input.frameIds.map((frameId) => ({
            pageId: input.pageId,
            frameId,
            holder: { kind: "thread" as const, threadId },
            locked: input.lock ?? false,
            ...(input.note === undefined ? {} : { note: input.note }),
            since,
          })),
        ];
        yield* publishMarkers(checkout);
        return {
          markers: checkout.markers.filter(
            (marker) => marker.pageId === input.pageId && named.has(marker.frameId),
          ),
        };
      }),
    );
  });

  const clearWorkingOn: DesignCanvas["Service"]["clearWorkingOn"] = Effect.fn(
    "DesignCanvas.clearWorkingOn",
  )(function* (cwd, threadId, input) {
    return yield* withCheckout(cwd, (checkout) =>
      Effect.gen(function* () {
        const named =
          input.frames &&
          new Set(input.frames.map((frame) => frameKey(frame.pageId, frame.frameId)));
        const before = checkout.markers.length;
        checkout.markers = checkout.markers.filter(
          (marker) =>
            !(
              marker.holder.kind === "thread" &&
              marker.holder.threadId === threadId &&
              (named === undefined || named.has(frameKey(marker.pageId, marker.frameId)))
            ),
        );
        if (checkout.markers.length !== before) yield* publishMarkers(checkout);
        return { markers: [...checkout.markers] };
      }),
    );
  });

  const setUserLock: DesignCanvas["Service"]["setUserLock"] = Effect.fn("DesignCanvas.setUserLock")(
    function* (cwd, input) {
      const since = yield* now;
      return yield* withCheckout(cwd, (checkout) =>
        Effect.gen(function* () {
          const named = new Set<string>(input.frameIds);
          const isTarget = (marker: DesignWorkingOnMarker) =>
            marker.holder.kind === "user" &&
            marker.pageId === input.pageId &&
            named.has(marker.frameId);
          checkout.markers = [
            ...checkout.markers.filter((marker) => !isTarget(marker)),
            ...(input.locked
              ? input.frameIds.map((frameId) => ({
                  pageId: input.pageId,
                  frameId,
                  holder: { kind: "user" as const },
                  locked: true,
                  ...(input.note === undefined ? {} : { note: input.note }),
                  since,
                }))
              : []),
          ];
          yield* publishMarkers(checkout);
          return {
            markers: checkout.markers.filter(
              (marker) => marker.pageId === input.pageId && named.has(marker.frameId),
            ),
          };
        }),
      );
    },
  );

  const clearThreadMarkers: DesignCanvas["Service"]["clearThreadMarkers"] = Effect.fn(
    "DesignCanvas.clearThreadMarkers",
  )(function* (threadId) {
    for (const checkout of checkouts.values()) {
      yield* checkout.lock.withPermit(
        Effect.gen(function* () {
          const before = checkout.markers.length;
          checkout.markers = checkout.markers.filter(
            (marker) => !(marker.holder.kind === "thread" && marker.holder.threadId === threadId),
          );
          if (checkout.markers.length !== before) yield* publishMarkers(checkout);
        }),
      );
    }
  });

  const changes: DesignCanvas["Service"]["changes"] = (cwd) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const checkout = yield* open(cwd);
        return yield* checkout.lock.withPermit(
          Effect.gen(function* () {
            const subscription = yield* PubSub.subscribe(checkout.events);
            const initial: DesignCanvasEvent[] = [
              { type: "pages", list: pageList(checkout) },
              { type: "markers", markers: [...checkout.markers] },
              { type: "history", history: historyState(checkout) },
            ];
            return Stream.concat(
              Stream.fromIterable(initial),
              Stream.fromSubscription(subscription),
            );
          }),
        );
      }),
    );

  yield* forkParked(Stream.runForEach(turns.turnEnds, clearThreadMarkers));

  return DesignCanvas.of({
    listPages,
    readPage,
    readFrame,
    frameRevision,
    createPage,
    renamePage,
    deletePage,
    reorderPages,
    createFrame,
    updateFrame,
    deleteFrame,
    writeHtml,
    updateStyles,
    setText,
    moveNodes,
    duplicateNodes,
    deleteNodes,
    applyUserMutation,
    undo: replay("undo"),
    redo: replay("redo"),
    setWorkingOn,
    clearWorkingOn,
    setUserLock,
    clearThreadMarkers,
    changes,
  });
});

export const layer = Layer.effect(DesignCanvas, make);
