// Design canvas client RPC (web/desktop canvas ↔ server). Frames and page.json travel as file
// text: the client parses them with `@t3tools/design-core` (which depends on contracts, so the
// model schemas can't live here). Mutation ops are decoded by the server the same way.
import * as Rpc from "effect/rpc/Rpc";
import * as Schema from "effect/Schema";

import { EnvironmentAuthorizationError } from "./auth.ts";
import { PositiveInt, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import {
  DesignAcceptUpdateInput,
  DesignAcceptUpdateResult,
  DesignCreatePageInput,
  DesignCreatePageResult,
  DesignDeletePageInput,
  DesignFrameId,
  DesignFrameIssue,
  DesignGetSelectionResult,
  DesignEditTokensResult,
  DesignLibraryStatus,
  DesignLibraryStatusInput,
  DesignListPagesResult,
  DesignMutationId,
  DesignPageId,
  DesignPagesEditResult,
  DesignPrepareReleaseInput,
  DesignPrepareReleaseResult,
  DesignPreviewUpdateInput,
  DesignRenamePageInput,
  DesignReorderPagesInput,
  DesignRevision,
  DesignScreenshotInput,
  DesignSetUserLockInput,
  DesignTextSplice,
  DesignTokenEdit,
  DesignToolError,
  DesignWorkingOnMarker,
  DesignUpdatePreview,
  DesignWorkingOnResult,
  DesignPageEditResult,
} from "./designCanvas.ts";

export const DESIGN_CANVAS_WS_METHODS = {
  designListPages: "design.listPages",
  designReadPage: "design.readPage",
  designCreatePage: "design.createPage",
  designRenamePage: "design.renamePage",
  designDeletePage: "design.deletePage",
  designReorderPages: "design.reorderPages",
  designApplyMutation: "design.applyMutation",
  designUndo: "design.undo",
  designRedo: "design.redo",
  designSetUserLock: "design.setUserLock",
  designReadTheme: "design.readTheme",
  designApplyThemeEdit: "design.applyThemeEdit",
  designUpdateDesignFile: "design.updateDesignFile",
  designReadLibrary: "design.readLibrary",
  designPreviewLibraryUpdate: "design.previewLibraryUpdate",
  designAcceptLibraryUpdate: "design.acceptLibraryUpdate",
  designPrepareLibraryRelease: "design.prepareLibraryRelease",
  designRespondClientRequest: "design.respondClientRequest",
  subscribeDesignCanvas: "subscribeDesignCanvas",
  subscribeDesignClientRequests: "subscribeDesignClientRequests",
} as const;

/**
 * The checkout a canvas belongs to (ADR 0034): its root directory, as the other workspace RPCs
 * name it. Use the thread's `worktreePath`, or the project's `workspaceRoot` when that is null.
 */
const Checkout = { cwd: TrimmedNonEmptyString };
export const DesignCheckoutInput = Schema.Struct(Checkout);
export type DesignCheckoutInput = typeof DesignCheckoutInput.Type;

export class DesignCanvasRpcError extends Schema.TaggedError<DesignCanvasRpcError>()(
  "DesignCanvasRpcError",
  { failure: DesignToolError },
) {
  override get message(): string {
    return this.failure.message;
  }
}

/** One frame as it is now. Parse `html` with design-core's `parseFrameFile`. */
export const DesignFrameSnapshot = Schema.Struct({
  pageId: DesignPageId,
  frameId: DesignFrameId,
  revision: DesignRevision,
  /** The frame file's text. Null once the frame is deleted. */
  html: Schema.NullOr(Schema.String),
  issues: Schema.Array(DesignFrameIssue),
  /** False when the file has "dropped" findings: tools refuse to edit it until it's fixed. */
  canRewrite: Schema.Boolean,
  /** Set when the file can't be read at all (no root element, or several). */
  error: Schema.optionalKey(Schema.String),
});
export type DesignFrameSnapshot = typeof DesignFrameSnapshot.Type;

/** A page's page.json. Decode `pageJson` with design-core's `decodePageFile`. */
export const DesignPageFileSnapshot = Schema.Struct({
  pageId: DesignPageId,
  revision: DesignRevision,
  /** Null once the page is deleted. */
  pageJson: Schema.NullOr(Schema.String),
  /** Set when page.json can't be read; the page keeps its last good content until it's fixed. */
  error: Schema.optionalKey(Schema.String),
});
export type DesignPageFileSnapshot = typeof DesignPageFileSnapshot.Type;

export const DesignReadPageInput = Schema.Struct({ ...Checkout, pageId: DesignPageId });
export type DesignReadPageInput = typeof DesignReadPageInput.Type;

export const DesignReadPageResult = Schema.Struct({
  page: DesignPageFileSnapshot,
  /** Every frame listed in page.json, in paint order. */
  frames: Schema.Array(DesignFrameSnapshot),
  markers: Schema.Array(DesignWorkingOnMarker),
});
export type DesignReadPageResult = typeof DesignReadPageResult.Type;

export const DesignHistoryState = Schema.Struct({
  canUndo: Schema.Boolean,
  canRedo: Schema.Boolean,
});
export type DesignHistoryState = typeof DesignHistoryState.Type;

/**
 * Who changed a frame, and how. An undo or redo names whoever made the step it replays, so
 * undoing an agent's turn arrives as `{ kind: "undo", actor: "agent", turnId }`.
 */
export const DesignFrameChange = Schema.Struct({
  kind: Schema.Literals(["edit", "undo", "redo"]),
  actor: Schema.Literals(["user", "agent", "external"]),
  /** Agent changes only: the turn, which is one undo step. */
  turnId: Schema.optionalKey(Schema.String),
});
export type DesignFrameChange = typeof DesignFrameChange.Type;

/** One theme file. Parse the texts with design-core's `parseTheme`. */
export const DesignThemeFileSnapshot = Schema.Struct({
  /** Relative to the checkout. */
  path: Schema.String,
  /** A `package` theme is an installed design system: read-only (ADR 0009). */
  origin: Schema.Literals(["project", "workspace-package", "package"]),
  packageName: Schema.optionalKey(Schema.String),
  packageVersion: Schema.optionalKey(Schema.String),
  /** Null when the file is missing. */
  text: Schema.NullOr(Schema.String),
  error: Schema.optionalKey(Schema.String),
});
export type DesignThemeFileSnapshot = typeof DesignThemeFileSnapshot.Type;

/** The theme files, in cascade order, and design/design.json. One revision covers them all. */
export const DesignThemeSnapshot = Schema.Struct({
  revision: DesignRevision,
  /**
   * False while the files are the ones the server found and Lou hasn't confirmed them.
   * Confirming saves their paths in design/design.json (ADR 0037).
   */
  confirmed: Schema.Boolean,
  /** Decode with design-core's `decodeDesignFile`. Null when the file doesn't exist. */
  designJson: Schema.NullOr(Schema.String),
  designJsonError: Schema.optionalKey(Schema.String),
  files: Schema.Array(DesignThemeFileSnapshot),
});
export type DesignThemeSnapshot = typeof DesignThemeSnapshot.Type;

/** Theme edits from the Tokens view and the inspector. The server plans them with design-core. */
export const DesignApplyThemeEditInput = Schema.Struct({
  ...Checkout,
  expectedRevision: DesignRevision,
  mutationId: DesignMutationId,
  groupId: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(128))),
  edits: Schema.Array(DesignTokenEdit).check(Schema.isMinLength(1), Schema.isMaxLength(100)),
});
export type DesignApplyThemeEditInput = typeof DesignApplyThemeEditInput.Type;

/** Replaces design/design.json: confirming theme files, regrouping collections. Undoable. */
export const DesignUpdateDesignFileInput = Schema.Struct({
  ...Checkout,
  expectedRevision: DesignRevision,
  mutationId: DesignMutationId,
  /** Encode with design-core's `encodeDesignFile`. */
  designJson: Schema.String.check(Schema.isMaxLength(256 * 1024)),
});
export type DesignUpdateDesignFileInput = typeof DesignUpdateDesignFileInput.Type;

/**
 * Accepting a library update (ADR 0038). A breaking one hands the dependency upgrade and the code
 * fixes to `threadId`'s agent, after the frames are rewritten.
 */
export const DesignAcceptLibraryUpdateInput = Schema.Struct({
  ...Checkout,
  ...DesignAcceptUpdateInput.fields,
  mutationId: DesignMutationId,
  threadId: Schema.optionalKey(ThreadId),
});
export type DesignAcceptLibraryUpdateInput = typeof DesignAcceptLibraryUpdateInput.Type;

/**
 * Live changes to one checkout's canvas. Subscribe before reading so nothing is missed, and
 * ignore frame and page events whose revision is not newer than what you hold.
 * The stream starts with `pages`, `markers`, `history` and `theme` events for the current state.
 */
export const DesignCanvasEvent = Schema.Union([
  /** The page list changed: order, a page added or removed, or a page renamed. */
  Schema.Struct({ type: Schema.Literal("pages"), list: DesignListPagesResult }),
  Schema.Struct({ type: Schema.Literal("page"), page: DesignPageFileSnapshot }),
  Schema.Struct({
    type: Schema.Literal("frame"),
    frame: DesignFrameSnapshot,
    /** Missing for the canvas loading files it hadn't read yet. */
    change: Schema.optionalKey(DesignFrameChange),
  }),
  /** Every marker on the canvas, whenever one changes. */
  Schema.Struct({
    type: Schema.Literal("markers"),
    markers: Schema.Array(DesignWorkingOnMarker),
  }),
  Schema.Struct({ type: Schema.Literal("history"), history: DesignHistoryState }),
  /**
   * The theme changed. When `splices` is present and you hold `revision - 1`, apply them (and
   * `designJson`, when present) to what you hold. Otherwise call `design.readTheme`.
   */
  Schema.Struct({
    type: Schema.Literal("theme"),
    revision: DesignRevision,
    change: Schema.optionalKey(DesignFrameChange),
    splices: Schema.optionalKey(
      Schema.Array(Schema.Struct({ path: Schema.String, splices: Schema.Array(DesignTextSplice) })),
    ),
    designJson: Schema.optionalKey(Schema.NullOr(Schema.String)),
  }),
]);
export type DesignCanvasEvent = typeof DesignCanvasEvent.Type;

/**
 * Lou's edits from the canvas. `ops` are design-core `FrameOp`s, `PageOp`s or `PagesOp`s for
 * the scope; the server decodes them. Edits sharing `groupId` undo together (one drag).
 */
export const DesignApplyMutationInput = Schema.Struct({
  ...Checkout,
  scope: Schema.Literals(["frame", "page", "pages"]),
  pageId: Schema.optionalKey(DesignPageId),
  frameId: Schema.optionalKey(DesignFrameId),
  expectedRevision: DesignRevision,
  mutationId: DesignMutationId,
  groupId: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(128))),
  ops: Schema.Array(Schema.Unknown).check(Schema.isMinLength(1), Schema.isMaxLength(500)),
});
export type DesignApplyMutationInput = typeof DesignApplyMutationInput.Type;

export const DesignApplyMutationResult = Schema.Struct({ revision: DesignRevision });
export type DesignApplyMutationResult = typeof DesignApplyMutationResult.Type;

export const DesignUndoResult = Schema.Struct({
  /** False when there was nothing to undo (or redo). */
  applied: Schema.Boolean,
  history: DesignHistoryState,
});
export type DesignUndoResult = typeof DesignUndoResult.Type;

/** What the server asks an open canvas for, on behalf of an agent tool. */
export const DesignClientRequest = Schema.Union([
  Schema.Struct({ requestId: Schema.String, kind: Schema.Literal("selection") }),
  Schema.Struct({
    requestId: Schema.String,
    kind: Schema.Literal("screenshot"),
    input: DesignScreenshotInput,
  }),
]);
export type DesignClientRequest = typeof DesignClientRequest.Type;

/**
 * A canvas offering to answer agents for its checkout. `canCapture` is false for a client that
 * can't render screenshots (web, mobile), so the server renders them itself without asking.
 */
export const DesignClientConnectInput = Schema.Struct({
  ...Checkout,
  canCapture: Schema.optionalKey(Schema.Boolean),
});
export type DesignClientConnectInput = typeof DesignClientConnectInput.Type;

export const DesignClientCapture = Schema.Struct({
  mimeType: Schema.Literal("image/png"),
  width: PositiveInt,
  height: PositiveInt,
  /** Base64 PNG. */
  data: Schema.String.check(Schema.isMaxLength(32 * 1024 * 1024)),
});
export type DesignClientCapture = typeof DesignClientCapture.Type;

export const DesignClientResponse = Schema.Struct({
  requestId: Schema.String,
  result: Schema.Union([
    Schema.Struct({ kind: Schema.Literal("selection"), selection: DesignGetSelectionResult }),
    Schema.Struct({ kind: Schema.Literal("screenshot"), capture: DesignClientCapture }),
    Schema.Struct({
      kind: Schema.Literal("error"),
      message: Schema.String.check(Schema.isMaxLength(500)),
    }),
  ]),
});
export type DesignClientResponse = typeof DesignClientResponse.Type;

const DesignRpcError = Schema.Union([DesignCanvasRpcError, EnvironmentAuthorizationError]);

export const DesignCanvasRpcs = [
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designListPages, {
    payload: DesignCheckoutInput,
    success: DesignListPagesResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designReadPage, {
    payload: DesignReadPageInput,
    success: DesignReadPageResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designCreatePage, {
    payload: Schema.Struct({ ...Checkout, ...DesignCreatePageInput.fields }),
    success: DesignCreatePageResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designRenamePage, {
    payload: Schema.Struct({ ...Checkout, ...DesignRenamePageInput.fields }),
    success: DesignPageEditResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designDeletePage, {
    payload: Schema.Struct({ ...Checkout, ...DesignDeletePageInput.fields }),
    success: DesignPagesEditResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designReorderPages, {
    payload: Schema.Struct({ ...Checkout, ...DesignReorderPagesInput.fields }),
    success: DesignPagesEditResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designApplyMutation, {
    payload: DesignApplyMutationInput,
    success: DesignApplyMutationResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designUndo, {
    payload: DesignCheckoutInput,
    success: DesignUndoResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designRedo, {
    payload: DesignCheckoutInput,
    success: DesignUndoResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designSetUserLock, {
    payload: Schema.Struct({ ...Checkout, ...DesignSetUserLockInput.fields }),
    success: DesignWorkingOnResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designReadTheme, {
    payload: DesignCheckoutInput,
    success: DesignThemeSnapshot,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designApplyThemeEdit, {
    payload: DesignApplyThemeEditInput,
    success: DesignEditTokensResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designUpdateDesignFile, {
    payload: DesignUpdateDesignFileInput,
    success: DesignApplyMutationResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designReadLibrary, {
    payload: Schema.Struct({ ...Checkout, ...DesignLibraryStatusInput.fields }),
    success: DesignLibraryStatus,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designPreviewLibraryUpdate, {
    payload: Schema.Struct({ ...Checkout, ...DesignPreviewUpdateInput.fields }),
    success: DesignUpdatePreview,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designAcceptLibraryUpdate, {
    payload: DesignAcceptLibraryUpdateInput,
    success: DesignAcceptUpdateResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designPrepareLibraryRelease, {
    payload: Schema.Struct({ ...Checkout, ...DesignPrepareReleaseInput.fields }),
    success: DesignPrepareReleaseResult,
    error: DesignRpcError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.designRespondClientRequest, {
    payload: DesignClientResponse,
    error: EnvironmentAuthorizationError,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.subscribeDesignCanvas, {
    payload: DesignCheckoutInput,
    success: DesignCanvasEvent,
    error: DesignRpcError,
    stream: true,
  }),
  Rpc.make(DESIGN_CANVAS_WS_METHODS.subscribeDesignClientRequests, {
    payload: DesignClientConnectInput,
    success: DesignClientRequest,
    error: DesignRpcError,
    stream: true,
  }),
] as const;
