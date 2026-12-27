// Design canvas: shared primitives and the agent tool signatures (ADRs 0005, 0020).
// The document model, ops and file format live in `@t3tools/design-core`.
import * as Schema from "effect/Schema";

import { IsoDateTime, NonNegativeInt, PositiveInt, ThreadId } from "./baseSchemas.ts";

/** A page is a folder under `design/`; its id is the folder name. */
export const DesignPageId = Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9-]{0,63}$/));
export type DesignPageId = typeof DesignPageId.Type;

/** A frame is `<frameId>.html` inside its page folder. */
export const DesignFrameId = Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9-]{0,63}$/));
export type DesignFrameId = typeof DesignFrameId.Type;

/** The `data-id` of an element. Unique within its frame. */
export const DesignNodeId = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{1,64}$/));
export type DesignNodeId = typeof DesignNodeId.Type;

/** Counts every applied change to one frame, one page.json, or pages.json. */
export const DesignRevision = NonNegativeInt;
export type DesignRevision = typeof DesignRevision.Type;

export const DesignMutationId = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(128),
).annotate({ description: "Reuse it to retry the same call. A new call gets a new id." });
export type DesignMutationId = typeof DesignMutationId.Type;

export const DESIGN_STYLE_STATES = ["hover", "focus-visible", "active", "disabled"] as const;
export const DesignStyleState = Schema.Literals(DESIGN_STYLE_STATES);
export type DesignStyleState = typeof DesignStyleState.Type;

/** A breakpoint is a min-width in CSS pixels: `@container (min-width: 768px)`. */
export const DesignBreakpoint = PositiveInt.check(Schema.isLessThanOrEqualTo(8192));
export type DesignBreakpoint = typeof DesignBreakpoint.Type;

/** Where a style edit lands. Omitted fields mean Base. */
export const DesignStyleTarget = Schema.Struct({
  breakpoint: Schema.optionalKey(DesignBreakpoint),
  state: Schema.optionalKey(DesignStyleState),
});
export type DesignStyleTarget = typeof DesignStyleTarget.Type;

export const DesignFrameWidth = PositiveInt.check(Schema.isLessThanOrEqualTo(8192));
export const DesignFrameHeight = Schema.Union([
  PositiveInt.check(Schema.isLessThanOrEqualTo(32768)),
  Schema.Literal("auto"),
]).annotate({ description: "Pixels, or 'auto' to hug the content." });
export type DesignFrameHeight = typeof DesignFrameHeight.Type;
export const DesignCanvasCoordinate = Schema.Finite.check(
  Schema.isBetween({ minimum: -1_000_000, maximum: 1_000_000 }),
);

/**
 * What the frame file parser noticed.
 * - normalised: rewritten to the canonical form; renders the same.
 * - kept: kept verbatim, but the canvas can't edit it with its controls.
 * - dropped: rewriting the file would lose it. Never rewrite silently.
 */
export const DesignFrameIssueKind = Schema.Literals(["normalised", "kept", "dropped"]);
export type DesignFrameIssueKind = typeof DesignFrameIssueKind.Type;

export const DesignFrameIssueCode = Schema.Literals([
  "assigned-id",
  "duplicate-id",
  "invalid-id",
  "inline-style-moved",
  "media-to-container",
  "merged-rules",
  "merged-style-blocks",
  "declaration-order",
  "document-wrapper",
  "unterminated-css",
  "unsupported-css",
  "orphan-style",
  "css-comment",
  "script",
  "top-level-content",
]);
export type DesignFrameIssueCode = typeof DesignFrameIssueCode.Type;

export const DesignFrameIssue = Schema.Struct({
  kind: DesignFrameIssueKind,
  code: DesignFrameIssueCode,
  message: Schema.String,
  nodeId: Schema.optionalKey(DesignNodeId),
});
export type DesignFrameIssue = typeof DesignFrameIssue.Type;

/** The canvas belongs to the checkout, so a marker names a thread, or the user (Lou). */
export const DesignMarkerHolder = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("thread"), threadId: ThreadId }),
  Schema.Struct({ kind: Schema.Literal("user") }),
]);
export type DesignMarkerHolder = typeof DesignMarkerHolder.Type;

/**
 * Who is working on a frame. A thread's lock refuses edits from every other thread. The user's
 * lock refuses every agent's edits, and only the user can clear it.
 */
export const DesignWorkingOnMarker = Schema.Struct({
  pageId: DesignPageId,
  frameId: DesignFrameId,
  holder: DesignMarkerHolder,
  locked: Schema.Boolean,
  note: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(200))),
  since: IsoDateTime,
});
export type DesignWorkingOnMarker = typeof DesignWorkingOnMarker.Type;

/** A custom property the theme declares, with its dashes: `--color-primary`. */
export const DesignTokenName = Schema.String.check(
  Schema.isPattern(/^--[A-Za-z_][A-Za-z0-9_-]*$/),
  Schema.isMaxLength(128),
).annotate({ description: "Custom property name with its dashes, e.g. `--color-primary`." });
export type DesignTokenName = typeof DesignTokenName.Type;

/**
 * A mode is a scope in the theme (ADR 0037): a class (`.dark`), an attribute value
 * (`[data-theme=brand]`), or, when the theme has neither, `(prefers-color-scheme: dark)`.
 */
export const DesignModeKey = Schema.String.check(
  Schema.isPattern(
    /^(\.[A-Za-z_][A-Za-z0-9_-]*|\[[A-Za-z_][A-Za-z0-9_-]*=[A-Za-z0-9_-]+\]|\(prefers-color-scheme: (dark|light)\))$/,
  ),
).annotate({ description: "`.dark`, `[data-theme=brand]` or `(prefers-color-scheme: dark)`." });
export type DesignModeKey = typeof DesignModeKey.Type;

/**
 * Modes that replace each other. A class is its own group (`.dark`: on or off); an attribute's
 * values share one (`[data-theme]`).
 */
export const DesignModeGroupKey = Schema.String.check(
  Schema.isPattern(
    /^(\.[A-Za-z_][A-Za-z0-9_-]*|\[[A-Za-z_][A-Za-z0-9_-]*\]|\(prefers-color-scheme\))$/,
  ),
).annotate({ description: "`.dark` or `[data-theme]`." });
export type DesignModeGroupKey = typeof DesignModeGroupKey.Type;

export const DESIGN_TOKEN_TYPES = ["color", "length", "number", "font", "shadow", "other"] as const;
export const DesignTokenType = Schema.Literals(DESIGN_TOKEN_TYPES);
export type DesignTokenType = typeof DesignTokenType.Type;

/**
 * One text change in a file: at offset `at`, `remove` is replaced by `insert`. Splices in a list
 * apply in order, each to the text the previous one left. Swapping `remove` and `insert`
 * undoes one.
 */
export const DesignTextSplice = Schema.Struct({
  at: NonNegativeInt,
  remove: Schema.String,
  insert: Schema.String,
});
export type DesignTextSplice = typeof DesignTextSplice.Type;

const TokenValue = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4096)).annotate({
  description: "CSS value as written in the theme, e.g. `oklch(0.6 0.2 250)` or `var(--blue-500)`.",
});

const ModeField = Schema.optionalKey(
  DesignModeKey.annotate({ description: "Omit for the base value." }),
);

/** An edit to the theme CSS (ADR 0037). Every edit changes only the text it has to. */
export const DesignTokenEdit = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("setValue"),
    name: DesignTokenName,
    mode: ModeField,
    value: TokenValue,
    override: Schema.optionalKey(
      Schema.Boolean.annotate({
        description:
          "The token comes from a read-only design system: write the value into the project's theme instead.",
      }),
    ),
  }),
  /** Removes a mode's own value so the base value shows in that mode again. */
  Schema.Struct({
    type: Schema.Literal("clearValue"),
    name: DesignTokenName,
    mode: DesignModeKey,
  }),
  Schema.Struct({
    type: Schema.Literal("createToken"),
    name: DesignTokenName,
    value: TokenValue,
    modeValues: Schema.optionalKey(Schema.Record(DesignModeKey, TokenValue)),
    collection: Schema.optionalKey(
      Schema.String.check(Schema.isMaxLength(64)).annotate({
        description: "Collection id to place it in. Defaults to the one its name implies.",
      }),
    ),
  }),
  Schema.Struct({
    type: Schema.Literal("renameToken"),
    name: DesignTokenName,
    newName: DesignTokenName,
  }),
  Schema.Struct({
    type: Schema.Literal("deleteToken"),
    name: DesignTokenName,
    replaceWith: Schema.optionalKey(
      DesignTokenName.annotate({ description: "Point everything that uses it at this token." }),
    ),
  }),
  Schema.Struct({
    type: Schema.Literal("setAlias"),
    name: DesignTokenName,
    mode: ModeField,
    target: DesignTokenName,
  }),
  /** Replaces an alias with the value it resolves to in that mode. */
  Schema.Struct({
    type: Schema.Literal("detachAlias"),
    name: DesignTokenName,
    mode: ModeField,
  }),
  /** Adds an empty scope block, so every token shows its base value until set. */
  Schema.Struct({ type: Schema.Literal("addMode"), mode: DesignModeKey }),
  Schema.Struct({ type: Schema.Literal("removeMode"), mode: DesignModeKey }),
]);
export type DesignTokenEdit = typeof DesignTokenEdit.Type;

export const DesignThemeIssueCode = Schema.Literals([
  "unterminated-css",
  /** Custom properties in a selector that isn't the theme base or one mode scope. */
  "unrecognised-scope",
  /** Custom properties under a breakpoint, `@supports` or a variant that isn't a mode. */
  "conditional-value",
  /** `--color-*: initial` in `@theme`. */
  "namespace-reset",
  /** A declaration whose name the canvas can't edit, e.g. one with an escape. */
  "unsupported-name",
  /** A `prefers-color-scheme` block gives a token a different value than its mode scope. */
  "mirror-differs",
]);
export type DesignThemeIssueCode = typeof DesignThemeIssueCode.Type;

/** Something in a theme file the token model leaves as written (ADR 0035: nothing silent). */
export const DesignThemeIssue = Schema.Struct({
  code: DesignThemeIssueCode,
  message: Schema.String,
  path: Schema.String,
  line: PositiveInt,
});
export type DesignThemeIssue = typeof DesignThemeIssue.Type;

/** Nodes in one frame whose styles use a token. */
export const DesignTokenUsage = Schema.Struct({
  pageId: DesignPageId,
  frameId: DesignFrameId,
  nodeIds: Schema.Array(DesignNodeId),
});
export type DesignTokenUsage = typeof DesignTokenUsage.Type;

export const DesignToolError = Schema.Union([
  Schema.Struct({
    code: Schema.Literal("stale_revision"),
    message: Schema.String,
    expectedRevision: DesignRevision,
    currentRevision: DesignRevision,
  }),
  Schema.Struct({
    code: Schema.Literal("locked"),
    message: Schema.String,
    marker: DesignWorkingOnMarker,
  }),
  /**
   * unreadable_file also covers a file with "dropped" issues: it isn't rewritten until fixed.
   * read_only: the token lives in an installed design system; `override` writes it here.
   */
  Schema.Struct({
    code: Schema.Literals(["not_found", "invalid_edit", "unreadable_file", "read_only"]),
    message: Schema.String,
    issues: Schema.optionalKey(Schema.Array(DesignFrameIssue)),
  }),
  /** Deleting a token frames still use. Delete it with `replaceWith` instead. */
  Schema.Struct({
    code: Schema.Literal("token_in_use"),
    message: Schema.String,
    usages: Schema.Array(DesignTokenUsage),
  }),
]);
export type DesignToolError = typeof DesignToolError.Type;

const FrameRef = {
  pageId: DesignPageId,
  frameId: DesignFrameId,
};

/** Every frame edit names the revision it read. A newer revision refuses the edit. */
const FrameEdit = {
  ...FrameRef,
  expectedRevision: DesignRevision,
  mutationId: Schema.optionalKey(DesignMutationId),
};

const FrameEditResult = Schema.Struct({
  revision: DesignRevision,
  issues: Schema.Array(DesignFrameIssue),
});

const PageEdit = {
  pageId: DesignPageId,
  expectedPageRevision: DesignRevision,
  mutationId: Schema.optionalKey(DesignMutationId),
};

/** pages.json edits name the revision they read, like frame and page edits. */
const PagesEdit = {
  expectedPagesRevision: DesignRevision,
  mutationId: Schema.optionalKey(DesignMutationId),
};

const PageName = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(120));

const Html = Schema.String.check(Schema.isMaxLength(512 * 1024));

/** Values are CSS as written in the file (`var(--surface)`, `16px`). Null removes it. */
const StylePatch = Schema.Record(
  Schema.String.check(Schema.isPattern(/^(--[A-Za-z0-9_-]+|-?[a-z][a-z0-9-]*)$/)).annotate({
    description: "CSS property in kebab-case (`background-color`) or a custom property.",
  }),
  Schema.NullOr(Schema.String.check(Schema.isMaxLength(16 * 1024))),
);

// design_list_pages

export const DesignListPagesInput = Schema.Struct({});
export type DesignListPagesInput = typeof DesignListPagesInput.Type;

export const DesignFrameSummary = Schema.Struct({
  frameId: DesignFrameId,
  name: Schema.String,
  x: DesignCanvasCoordinate,
  y: DesignCanvasCoordinate,
  width: DesignFrameWidth,
  height: DesignFrameHeight,
  revision: DesignRevision,
  /** A thread's marker and the user's lock can both be on one frame. */
  workingOn: Schema.optionalKey(Schema.Array(DesignWorkingOnMarker)),
  /** Present when the file has something the canvas couldn't read cleanly. */
  issueCount: Schema.optionalKey(NonNegativeInt),
});
export type DesignFrameSummary = typeof DesignFrameSummary.Type;

export const DesignListPagesResult = Schema.Struct({
  pagesRevision: DesignRevision,
  /** In pages.json order. */
  pages: Schema.Array(
    Schema.Struct({
      pageId: DesignPageId,
      name: Schema.String,
      revision: DesignRevision,
      frames: Schema.Array(DesignFrameSummary),
    }),
  ),
});
export type DesignListPagesResult = typeof DesignListPagesResult.Type;

// design_create_page / design_rename_page / design_delete_page / design_reorder_pages

export const DesignCreatePageInput = Schema.Struct({
  ...PagesEdit,
  pageId: Schema.optionalKey(
    DesignPageId.annotate({ description: "Folder name. Derived from name if omitted." }),
  ),
  name: PageName,
  index: Schema.optionalKey(NonNegativeInt.annotate({ description: "Omit to add at the end." })),
});
export type DesignCreatePageInput = typeof DesignCreatePageInput.Type;

export const DesignCreatePageResult = Schema.Struct({
  pageId: DesignPageId,
  pageRevision: DesignRevision,
  pagesRevision: DesignRevision,
});
export type DesignCreatePageResult = typeof DesignCreatePageResult.Type;

/** The name lives in the page's page.json; the id (folder name) never changes. */
export const DesignRenamePageInput = Schema.Struct({
  ...PageEdit,
  name: PageName,
});
export type DesignRenamePageInput = typeof DesignRenamePageInput.Type;

/** Removes the page folder with its frames. Both revisions must match, so nothing goes unseen. */
export const DesignDeletePageInput = Schema.Struct({
  ...PageEdit,
  expectedPagesRevision: DesignRevision,
});
export type DesignDeletePageInput = typeof DesignDeletePageInput.Type;

export const DesignReorderPagesInput = Schema.Struct({
  ...PagesEdit,
  pageIds: Schema.Array(DesignPageId).annotate({
    description: "Every page id, in the new order.",
  }),
});
export type DesignReorderPagesInput = typeof DesignReorderPagesInput.Type;

export const DesignPagesEditResult = Schema.Struct({
  pagesRevision: DesignRevision,
});
export type DesignPagesEditResult = typeof DesignPagesEditResult.Type;

// design_read_frame

export const DesignReadFrameInput = Schema.Struct({
  ...FrameRef,
  nodeId: Schema.optionalKey(
    DesignNodeId.annotate({ description: "Read only this node and its subtree." }),
  ),
  mode: Schema.optionalKey(
    Schema.Literals(["html", "outline"]).annotate({
      description: "'html' (default) returns the file text; 'outline' a compact node tree.",
    }),
  ),
});
export type DesignReadFrameInput = typeof DesignReadFrameInput.Type;

export interface DesignOutlineNode {
  readonly nodeId: DesignNodeId;
  readonly tag: string;
  readonly text?: string;
  readonly children: ReadonlyArray<DesignOutlineNode>;
}
export const DesignOutlineNode = Schema.Struct({
  nodeId: DesignNodeId,
  tag: Schema.String,
  text: Schema.optionalKey(Schema.String),
  children: Schema.Array(Schema.suspend((): Schema.Codec<DesignOutlineNode> => DesignOutlineNode)),
});

export const DesignReadFrameResult = Schema.Struct({
  ...FrameRef,
  revision: DesignRevision,
  name: Schema.String,
  width: DesignFrameWidth,
  height: DesignFrameHeight,
  html: Schema.optionalKey(Html),
  outline: Schema.optionalKey(DesignOutlineNode),
  issues: Schema.Array(DesignFrameIssue),
});
export type DesignReadFrameResult = typeof DesignReadFrameResult.Type;

// design_create_frame / design_update_frame / design_delete_frame

export const DesignCreateFrameInput = Schema.Struct({
  ...PageEdit,
  frameId: Schema.optionalKey(
    DesignFrameId.annotate({
      description: "File name without .html. Derived from name if omitted.",
    }),
  ),
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(120)),
  width: DesignFrameWidth,
  height: DesignFrameHeight,
  x: Schema.optionalKey(DesignCanvasCoordinate),
  y: Schema.optionalKey(DesignCanvasCoordinate),
  html: Schema.optionalKey(
    Html.annotate({
      description:
        "Initial content: one root element, optionally after one <style> block. Defaults to an empty flex column.",
    }),
  ),
});
export type DesignCreateFrameInput = typeof DesignCreateFrameInput.Type;

export const DesignCreateFrameResult = Schema.Struct({
  ...FrameRef,
  revision: DesignRevision,
  pageRevision: DesignRevision,
  rootNodeId: DesignNodeId,
  issues: Schema.Array(DesignFrameIssue),
});
export type DesignCreateFrameResult = typeof DesignCreateFrameResult.Type;

export const DesignUpdateFrameInput = Schema.Struct({
  ...PageEdit,
  frameId: DesignFrameId,
  name: Schema.optionalKey(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(120))),
  width: Schema.optionalKey(DesignFrameWidth),
  height: Schema.optionalKey(DesignFrameHeight),
  x: Schema.optionalKey(DesignCanvasCoordinate),
  y: Schema.optionalKey(DesignCanvasCoordinate),
});
export type DesignUpdateFrameInput = typeof DesignUpdateFrameInput.Type;

export const DesignDeleteFrameInput = Schema.Struct({
  ...PageEdit,
  frameId: DesignFrameId,
  expectedRevision: DesignRevision,
});
export type DesignDeleteFrameInput = typeof DesignDeleteFrameInput.Type;

export const DesignPageEditResult = Schema.Struct({
  pageRevision: DesignRevision,
});
export type DesignPageEditResult = typeof DesignPageEditResult.Type;

// design_write_html

export const DesignWriteHtmlInput = Schema.Struct({
  ...FrameEdit,
  targetNodeId: DesignNodeId,
  mode: Schema.Literals(["insert-children", "replace-children", "replace"]).annotate({
    description:
      "'insert-children' adds inside the target, 'replace-children' swaps its contents, 'replace' swaps the target itself.",
  }),
  index: Schema.optionalKey(
    NonNegativeInt.annotate({ description: "insert-children only. Omit to append." }),
  ),
  html: Html.annotate({
    description:
      'Elements, text, and optionally one <style> with `[data-id="…"] {…}` rules for nodes in this HTML. Inline style attributes move into those rules.',
  }),
});
export type DesignWriteHtmlInput = typeof DesignWriteHtmlInput.Type;

export const DesignWriteHtmlResult = Schema.Struct({
  revision: DesignRevision,
  createdNodeIds: Schema.Array(DesignNodeId),
  issues: Schema.Array(DesignFrameIssue),
});
export type DesignWriteHtmlResult = typeof DesignWriteHtmlResult.Type;

// design_update_styles

export const DesignUpdateStylesInput = Schema.Struct({
  ...FrameEdit,
  updates: Schema.Array(
    Schema.Struct({
      nodeIds: Schema.Array(DesignNodeId).check(Schema.isMinLength(1)),
      target: Schema.optionalKey(DesignStyleTarget),
      styles: StylePatch,
    }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(200)),
});
export type DesignUpdateStylesInput = typeof DesignUpdateStylesInput.Type;

// design_set_text

export const DesignSetTextInput = Schema.Struct({
  ...FrameEdit,
  updates: Schema.Array(
    Schema.Struct({
      nodeId: DesignNodeId,
      text: Schema.String.check(Schema.isMaxLength(64 * 1024)).annotate({
        description:
          "Plain text. Replaces the node's children. For rich text use design_write_html.",
      }),
    }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(200)),
});
export type DesignSetTextInput = typeof DesignSetTextInput.Type;

// design_move_nodes

export const DesignMove = Schema.Union([
  Schema.Struct({ nodeId: DesignNodeId, before: DesignNodeId }),
  Schema.Struct({ nodeId: DesignNodeId, after: DesignNodeId }),
  Schema.Struct({
    nodeId: DesignNodeId,
    parentId: DesignNodeId,
    index: Schema.optionalKey(NonNegativeInt),
  }),
]);
export type DesignMove = typeof DesignMove.Type;

export const DesignMoveNodesInput = Schema.Struct({
  ...FrameEdit,
  moves: Schema.Array(DesignMove).check(Schema.isMinLength(1), Schema.isMaxLength(200)),
});
export type DesignMoveNodesInput = typeof DesignMoveNodesInput.Type;

export const DesignMoveNodesResult = Schema.Struct({
  revision: DesignRevision,
  moved: Schema.Array(
    Schema.Struct({ nodeId: DesignNodeId, parentId: DesignNodeId, index: NonNegativeInt }),
  ),
});
export type DesignMoveNodesResult = typeof DesignMoveNodesResult.Type;

// design_duplicate_nodes

export const DesignDuplicateNodesInput = Schema.Struct({
  ...FrameEdit,
  nodes: Schema.Array(
    Schema.Struct({
      nodeId: DesignNodeId,
      parentId: Schema.optionalKey(
        DesignNodeId.annotate({ description: "Defaults to right after the original." }),
      ),
      index: Schema.optionalKey(NonNegativeInt),
    }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(100)),
});
export type DesignDuplicateNodesInput = typeof DesignDuplicateNodesInput.Type;

export const DesignDuplicateNodesResult = Schema.Struct({
  revision: DesignRevision,
  duplicates: Schema.Array(
    Schema.Struct({
      sourceId: DesignNodeId,
      newId: DesignNodeId,
      /** Every original id in the subtree mapped to its copy. */
      idMap: Schema.Record(DesignNodeId, DesignNodeId),
    }),
  ),
});
export type DesignDuplicateNodesResult = typeof DesignDuplicateNodesResult.Type;

// design_delete_nodes

export const DesignDeleteNodesInput = Schema.Struct({
  ...FrameEdit,
  nodeIds: Schema.Array(DesignNodeId).check(Schema.isMinLength(1), Schema.isMaxLength(500)),
});
export type DesignDeleteNodesInput = typeof DesignDeleteNodesInput.Type;

export const DesignFrameEditResult = FrameEditResult;
export type DesignFrameEditResult = typeof DesignFrameEditResult.Type;

// design_screenshot

export const DesignScreenshotInput = Schema.Struct({
  ...FrameRef,
  nodeId: Schema.optionalKey(DesignNodeId),
  scale: Schema.optionalKey(
    Schema.Finite.check(Schema.isBetween({ minimum: 0.5, maximum: 2 })).annotate({
      description: "0.5 overview, 1 default, 2 for small text.",
    }),
  ),
  width: Schema.optionalKey(
    DesignFrameWidth.annotate({
      description: "Render the frame at this width to see a breakpoint.",
    }),
  ),
  forceStates: Schema.optionalKey(
    Schema.Array(Schema.Struct({ nodeId: DesignNodeId, state: DesignStyleState })).check(
      Schema.isMaxLength(50),
    ),
  ),
});
export type DesignScreenshotInput = typeof DesignScreenshotInput.Type;

export const DesignScreenshotResult = Schema.Struct({
  ...FrameRef,
  revision: DesignRevision,
  mimeType: Schema.Literal("image/png"),
  width: PositiveInt,
  height: PositiveInt,
  /** Base64 PNG. MCP returns it as image content. */
  data: Schema.String,
});
export type DesignScreenshotResult = typeof DesignScreenshotResult.Type;

// design_set_working_on / design_clear_working_on

export const DesignSetWorkingOnInput = Schema.Struct({
  pageId: DesignPageId,
  frameIds: Schema.Array(DesignFrameId).check(Schema.isMinLength(1), Schema.isMaxLength(50)),
  lock: Schema.optionalKey(Schema.Boolean),
  note: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(200))),
});
export type DesignSetWorkingOnInput = typeof DesignSetWorkingOnInput.Type;

export const DesignClearWorkingOnInput = Schema.Struct({
  frames: Schema.optionalKey(
    Schema.Array(Schema.Struct(FrameRef)).annotate({
      description: "Omit to clear every marker this thread holds. The user's locks stay.",
    }),
  ),
});
export type DesignClearWorkingOnInput = typeof DesignClearWorkingOnInput.Type;

/** The canvas UI sets and clears the user's lock. Not an agent tool. */
export const DesignSetUserLockInput = Schema.Struct({
  pageId: DesignPageId,
  frameIds: Schema.Array(DesignFrameId).check(Schema.isMinLength(1), Schema.isMaxLength(50)),
  locked: Schema.Boolean,
  note: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(200))),
});
export type DesignSetUserLockInput = typeof DesignSetUserLockInput.Type;

export const DesignWorkingOnResult = Schema.Struct({
  markers: Schema.Array(DesignWorkingOnMarker),
});
export type DesignWorkingOnResult = typeof DesignWorkingOnResult.Type;

// design_get_selection

export const DesignGetSelectionInput = Schema.Struct({});
export type DesignGetSelectionInput = typeof DesignGetSelectionInput.Type;

export const DesignGetSelectionResult = Schema.Struct({
  pageId: Schema.NullOr(DesignPageId),
  nodes: Schema.Array(
    Schema.Struct({
      frameId: DesignFrameId,
      nodeId: DesignNodeId,
      tag: Schema.String,
      text: Schema.optionalKey(Schema.String),
    }),
  ),
  /** Where Lou's edits land right now (the inspector's context bar). */
  target: DesignStyleTarget,
});
export type DesignGetSelectionResult = typeof DesignGetSelectionResult.Type;

// design_get_guide

export const DesignGetGuideInput = Schema.Struct({
  topic: Schema.optionalKey(
    Schema.String.check(Schema.isMaxLength(64)).annotate({
      description: "Omit for the overview, which lists the topics.",
    }),
  ),
});
export type DesignGetGuideInput = typeof DesignGetGuideInput.Type;

/** The canvas guide for agents (ADR 0018). */
export const DesignGetGuideResult = Schema.Struct({
  markdown: Schema.String,
});
export type DesignGetGuideResult = typeof DesignGetGuideResult.Type;

// design_list_tokens

export const DesignListTokensInput = Schema.Struct({
  query: Schema.optionalKey(
    Schema.String.check(Schema.isMaxLength(128)).annotate({
      description: "Only tokens whose name contains this text.",
    }),
  ),
  collection: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(64))),
  type: Schema.optionalKey(DesignTokenType),
});
export type DesignListTokensInput = typeof DesignListTokensInput.Type;

export const DesignTokenSummary = Schema.Struct({
  name: DesignTokenName,
  type: DesignTokenType,
  /** `base` and each mode that sets its own value, as written (`var(--x)` is an alias). */
  values: Schema.Record(Schema.String, Schema.String),
  /** Comes from an installed design system. */
  readOnly: Schema.optionalKey(Schema.Boolean),
});
export type DesignTokenSummary = typeof DesignTokenSummary.Type;

export const DesignListTokensResult = Schema.Struct({
  /** The theme's revision: every theme file and design/design.json together. */
  revision: DesignRevision,
  /** In cascade order: later files win. */
  files: Schema.Array(Schema.Struct({ path: Schema.String, readOnly: Schema.Boolean })),
  modeGroups: Schema.Array(
    Schema.Struct({ group: DesignModeGroupKey, modes: Schema.Array(DesignModeKey) }),
  ),
  collections: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      tokens: Schema.Array(DesignTokenSummary),
    }),
  ),
  issues: Schema.Array(DesignThemeIssue),
  /** Set when the list was cut short; narrow it with `query` or `collection`. */
  truncated: Schema.optionalKey(Schema.Boolean),
});
export type DesignListTokensResult = typeof DesignListTokensResult.Type;

// design_edit_tokens

export const DesignEditTokensInput = Schema.Struct({
  expectedRevision: DesignRevision.annotate({
    description: "The theme revision from design_list_tokens.",
  }),
  mutationId: Schema.optionalKey(DesignMutationId),
  edits: Schema.Array(DesignTokenEdit).check(Schema.isMinLength(1), Schema.isMaxLength(100)),
});
export type DesignEditTokensInput = typeof DesignEditTokensInput.Type;

export const DesignEditTokensResult = Schema.Struct({
  revision: DesignRevision,
  /** Frames a rename or a delete with `replaceWith` rewrote. */
  framesChanged: Schema.Array(
    Schema.Struct({ pageId: DesignPageId, frameId: DesignFrameId, revision: DesignRevision }),
  ),
  /** Files outside design/ that still use an old name. Fix them in code. */
  codeFiles: Schema.Array(Schema.String),
});
export type DesignEditTokensResult = typeof DesignEditTokensResult.Type;

// design_set_modes

export const DesignSetModesInput = Schema.Struct({
  ...FrameEdit,
  updates: Schema.Array(
    Schema.Struct({
      nodeIds: Schema.Array(DesignNodeId).check(Schema.isMinLength(1)),
      set: Schema.optionalKey(
        Schema.Array(DesignModeKey).annotate({
          description: "Modes to put on these nodes. Use the frame's root node for the frame.",
        }),
      ),
      clear: Schema.optionalKey(
        Schema.Array(DesignModeGroupKey).annotate({
          description: "Groups to take off, so the nodes follow their parent again.",
        }),
      ),
    }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(200)),
});
export type DesignSetModesInput = typeof DesignSetModesInput.Type;
