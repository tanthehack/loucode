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
  /**
   * Deleting a token frames still use. Delete it with `replaceWith` instead. Accepting a library
   * update also refuses this way while frames use a removed token with no replacement.
   */
  Schema.Struct({
    code: Schema.Literal("token_in_use"),
    message: Schema.String,
    usages: Schema.Array(DesignTokenUsage),
  }),
  /** The package manager, npm or git failed. `output` is the end of what it printed. */
  Schema.Struct({
    code: Schema.Literal("command_failed"),
    message: Schema.String,
    command: Schema.String,
    output: Schema.String,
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

// Library flow (ADR 0038): publishing a design system is a package release, accepting an update
// is a dependency upgrade.

export const DesignPackageName = Schema.String.check(
  Schema.isPattern(/^(@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/),
  Schema.isMaxLength(214),
).annotate({ description: "npm package name, e.g. `@acme/design`." });
export type DesignPackageName = typeof DesignPackageName.Type;

/** An exact version, not a range: `1.4.0`, `2.0.0-beta.1`. */
export const DesignPackageVersion = Schema.String.check(
  Schema.isPattern(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/),
  Schema.isMaxLength(256),
).annotate({ description: "Exact version, e.g. `2.0.0`." });
export type DesignPackageVersion = typeof DesignPackageVersion.Type;

export const DesignReleaseBump = Schema.Literals(["major", "minor", "patch"]);
export type DesignReleaseBump = typeof DesignReleaseBump.Type;

/** `base` and each mode that sets its own value, as written. */
const DesignModeValues = Schema.Record(Schema.String, Schema.String);

/** One mode's value before and after. Null: that mode doesn't set the token (base shows). */
export const DesignTokenValueChange = Schema.Struct({
  /** Null is the base value. */
  mode: Schema.NullOr(DesignModeKey),
  before: Schema.NullOr(Schema.String),
  after: Schema.NullOr(Schema.String),
  /** `alias` when either side points at another token (`var(--x)`). */
  kind: Schema.Literals(["value", "alias"]),
  /** The project's own theme sets this token in this mode, so its value still wins. */
  overridden: Schema.optionalKey(Schema.Boolean),
});
export type DesignTokenValueChange = typeof DesignTokenValueChange.Type;

/**
 * What changed between two versions of a design system's theme. `collection` is the collection's
 * name. Changes that only follow a rename (`var(--old)` to `var(--new)`) aren't listed.
 */
export const DesignTokenDiff = Schema.Struct({
  added: Schema.Array(
    Schema.Struct({
      name: DesignTokenName,
      collection: Schema.String,
      values: DesignModeValues,
      overridden: Schema.optionalKey(Schema.Boolean),
    }),
  ),
  removed: Schema.Array(
    Schema.Struct({
      name: DesignTokenName,
      collection: Schema.String,
      values: DesignModeValues,
      /** The project sets it too, so it keeps working after the update. */
      overridden: Schema.optionalKey(Schema.Boolean),
    }),
  ),
  /** Same values in every mode under a new name, or a rename the changelog names. */
  renamed: Schema.Array(
    Schema.Struct({
      from: DesignTokenName,
      to: DesignTokenName,
      collection: Schema.String,
      source: Schema.Literals(["values", "changelog"]),
      changes: Schema.Array(DesignTokenValueChange),
    }),
  ),
  changed: Schema.Array(
    Schema.Struct({
      name: DesignTokenName,
      collection: Schema.String,
      changes: Schema.Array(DesignTokenValueChange),
    }),
  ),
  modes: Schema.Struct({
    added: Schema.Array(DesignModeKey),
    removed: Schema.Array(DesignModeKey),
  }),
});
export type DesignTokenDiff = typeof DesignTokenDiff.Type;

/** Frames using one token. */
export const DesignTokenFrames = Schema.Struct({
  name: DesignTokenName,
  frames: Schema.Array(DesignTokenUsage),
});
export type DesignTokenFrames = typeof DesignTokenFrames.Type;

const PackageFolder = Schema.String.annotate({
  description: "The package folder, relative to the checkout. Empty for the checkout itself.",
});

/** A design system this checkout can release: a theme file in a package that isn't private. */
export const DesignPublishablePackage = Schema.Struct({
  packageName: DesignPackageName,
  path: PackageFolder,
  version: DesignPackageVersion,
  /** Null before the first release (no tag for this version, nothing published). */
  lastRelease: Schema.NullOr(
    Schema.Struct({
      version: DesignPackageVersion,
      /** Its git tag, else the published package. */
      source: Schema.Literals(["git-tag", "registry"]),
      tag: Schema.optionalKey(Schema.String),
    }),
  ),
  /** Token changes since the last release; every token is "added" before the first one. */
  unreleased: DesignTokenDiff,
  /** Null when nothing changed. */
  suggestedBump: Schema.NullOr(DesignReleaseBump),
  /** The branch a release would be committed and tagged on. Null when detached. */
  branch: Schema.NullOr(Schema.String),
  error: Schema.optionalKey(Schema.String),
});
export type DesignPublishablePackage = typeof DesignPublishablePackage.Type;

/** An installed design system: the theme comes from node_modules (read-only). */
export const DesignInstalledPackage = Schema.Struct({
  packageName: DesignPackageName,
  /** As package.json asks for it: `^1.4.0`, `github:acme/design#v1.4.0`. */
  requested: Schema.String,
  source: Schema.Literals(["registry", "git"]),
  installedVersion: DesignPackageVersion,
  /** Null until checked, or when the check failed (see `error`). */
  latestVersion: Schema.NullOr(DesignPackageVersion),
  checkedAt: Schema.NullOr(IsoDateTime),
  error: Schema.optionalKey(Schema.String),
});
export type DesignInstalledPackage = typeof DesignInstalledPackage.Type;

/** A design system in this checkout's workspace. Edits reach every app at once; no releases. */
export const DesignWorkspacePackage = Schema.Struct({
  packageName: DesignPackageName,
  path: PackageFolder,
  /** Workspace packages that depend on it: the apps an edit reaches. */
  usedBy: Schema.Array(Schema.Struct({ packageName: Schema.String, path: PackageFolder })),
});
export type DesignWorkspacePackage = typeof DesignWorkspacePackage.Type;

// design_library_status

export const DesignLibraryStatusInput = Schema.Struct({
  checkForUpdates: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Ask the registry (or git tags) for the latest versions. Off: last known.",
    }),
  ),
});
export type DesignLibraryStatusInput = typeof DesignLibraryStatusInput.Type;

export const DesignLibraryStatus = Schema.Struct({
  /** From the lockfile. Null when there's none. */
  packageManager: Schema.NullOr(Schema.Literals(["npm", "pnpm", "yarn", "bun"])),
  publishable: Schema.Array(DesignPublishablePackage),
  installed: Schema.Array(DesignInstalledPackage),
  workspace: Schema.Array(DesignWorkspacePackage),
});
export type DesignLibraryStatus = typeof DesignLibraryStatus.Type;

// design_preview_update

/**
 * The server reads that version's theme files from a temporary copy: `npm pack` for a registry
 * package (the project's npm config, so private registries work), a shallow clone of the tag
 * for a git dependency. The files are found by the same import the project uses.
 */
export const DesignPreviewUpdateInput = Schema.Struct({
  packageName: DesignPackageName,
  version: DesignPackageVersion,
});
export type DesignPreviewUpdateInput = typeof DesignPreviewUpdateInput.Type;

export const DesignUpdatePreview = Schema.Struct({
  packageName: DesignPackageName,
  fromVersion: DesignPackageVersion,
  toVersion: DesignPackageVersion,
  /** The theme revision this was made against. Accepting sends it back. */
  revision: DesignRevision,
  diff: DesignTokenDiff,
  /** Frames using each removed, renamed or changed token. */
  usages: Schema.Array(DesignTokenFrames),
  /** Old name to new: renames, and replacements the package's changelog names. Editable. */
  replacements: Schema.Record(DesignTokenName, DesignTokenName),
  /** Code outside design/ that uses a removed or renamed token. */
  codeFiles: Schema.Array(Schema.String),
  /** The package's changelog entries after the installed version, as written. */
  changelog: Schema.NullOr(Schema.String),
});
export type DesignUpdatePreview = typeof DesignUpdatePreview.Type;

// design_accept_update

export const DesignAcceptUpdateInput = Schema.Struct({
  packageName: DesignPackageName,
  version: DesignPackageVersion,
  expectedRevision: DesignRevision.annotate({
    description: "The theme revision from design_preview_update.",
  }),
  mutationId: Schema.optionalKey(DesignMutationId),
  replacements: Schema.optionalKey(
    Schema.Record(DesignTokenName, DesignTokenName).annotate({
      description:
        "Removed or renamed token to the token frames use instead. Frames using a removed token need one.",
    }),
  ),
});
export type DesignAcceptUpdateInput = typeof DesignAcceptUpdateInput.Type;

const FramesChanged = Schema.Array(
  Schema.Struct({ pageId: DesignPageId, frameId: DesignFrameId, revision: DesignRevision }),
);

/**
 * `upgraded`: the dependency is at the new version. `handed-to-agent`: the update removes or
 * renames tokens, so frames were rewritten and the thread's agent does the upgrade and the code.
 * An agent accepting a breaking update gets `upgraded` with `codeFiles` left to fix itself.
 */
export const DesignAcceptUpdateResult = Schema.Union([
  Schema.Struct({
    outcome: Schema.Literal("upgraded"),
    version: DesignPackageVersion,
    revision: DesignRevision,
    framesChanged: FramesChanged,
    codeFiles: Schema.Array(Schema.String),
  }),
  Schema.Struct({
    outcome: Schema.Literal("handed-to-agent"),
    threadId: ThreadId,
    framesChanged: FramesChanged,
    codeFiles: Schema.Array(Schema.String),
  }),
]);
export type DesignAcceptUpdateResult = typeof DesignAcceptUpdateResult.Type;

// design_prepare_release

export const DesignPrepareReleaseInput = Schema.Struct({
  packageName: DesignPackageName,
  bump: Schema.optionalKey(
    DesignReleaseBump.annotate({
      description: "Omit both this and version for the suggested bump.",
    }),
  ),
  version: Schema.optionalKey(DesignPackageVersion),
  expectedRevision: DesignRevision.annotate({
    description: "The theme revision the release notes describe.",
  }),
  notes: Schema.optionalKey(
    Schema.String.check(Schema.isMaxLength(2000)).annotate({
      description: "A few words for the top of the changelog entry.",
    }),
  ),
});
export type DesignPrepareReleaseInput = typeof DesignPrepareReleaseInput.Type;

/** Committed and tagged locally. Pushing and publishing stay with Lou or CI. */
export const DesignPrepareReleaseResult = Schema.Struct({
  packageName: DesignPackageName,
  version: DesignPackageVersion,
  previousVersion: DesignPackageVersion,
  tag: Schema.String,
  commit: Schema.String,
  changelogPath: Schema.String,
  /** The entry added to the changelog. */
  changelog: Schema.String,
});
export type DesignPrepareReleaseResult = typeof DesignPrepareReleaseResult.Type;
