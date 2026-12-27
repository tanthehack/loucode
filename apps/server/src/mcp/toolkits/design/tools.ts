import { OrchestratorMcpFailure } from "@t3tools/contracts";
import {
  DesignClearWorkingOnInput,
  DesignCreateFrameInput,
  DesignCreateFrameResult,
  DesignCreatePageInput,
  DesignCreatePageResult,
  DesignDeleteFrameInput,
  DesignDeleteNodesInput,
  DesignDeletePageInput,
  DesignDuplicateNodesInput,
  DesignDuplicateNodesResult,
  DesignEditTokensInput,
  DesignEditTokensResult,
  DesignFrameEditResult,
  DesignGetGuideInput,
  DesignGetGuideResult,
  DesignGetSelectionResult,
  DesignListPagesResult,
  DesignListTokensInput,
  DesignListTokensResult,
  DesignMoveNodesInput,
  DesignMoveNodesResult,
  DesignPageEditResult,
  DesignPagesEditResult,
  DesignReadFrameInput,
  DesignReadFrameResult,
  DesignRenamePageInput,
  DesignReorderPagesInput,
  DesignScreenshotInput,
  DesignScreenshotResult,
  DesignSetModesInput,
  DesignSetTextInput,
  DesignSetWorkingOnInput,
  DesignToolError,
  DesignUpdateFrameInput,
  DesignUpdateStylesInput,
  DesignWorkingOnResult,
  DesignWriteHtmlInput,
  DesignWriteHtmlResult,
} from "@t3tools/contracts/designCanvas";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { Tool, Toolkit } from "effect/ai";

import * as DesignCanvas from "../../../design/DesignCanvas.ts";
import * as DesignClientBridge from "../../../design/DesignClientBridge.ts";
import * as DesignScreenshot from "../../../design/DesignScreenshot.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../../../project/ProjectService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const dependencies = [
  McpInvocationContext.McpInvocationContext,
  ThreadManagementService.ThreadManagementService,
  ProjectService.ProjectService,
  DesignCanvas.DesignCanvas,
];

const failure = Schema.Union([DesignToolError, OrchestratorMcpFailure]);

const DesignGetGuideTool = Tool.make("design_get_guide", {
  description:
    "How the design canvas works: files, ids, styles, revisions, which tool to use when. Read it before your first design edit in a thread.",
  parameters: DesignGetGuideInput,
  success: DesignGetGuideResult,
  failure,
  dependencies: [McpInvocationContext.McpInvocationContext, FileSystem.FileSystem, Path.Path],
})
  .annotate(Tool.Title, "Read design canvas guide")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const DesignListPagesTool = Tool.make("design_list_pages", {
  description:
    "List this checkout's design pages in order, each with its frames, revisions and working-on markers.",
  // No `parameters`: an empty Schema.Struct serializes to an invalid MCP input schema.
  success: DesignListPagesResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "List design pages")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const DesignCreatePageTool = Tool.make("design_create_page", {
  description: "Add a page (a folder under design/).",
  parameters: DesignCreatePageInput,
  success: DesignCreatePageResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Create design page")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignRenamePageTool = Tool.make("design_rename_page", {
  description: "Rename a page. Its id stays.",
  parameters: DesignRenamePageInput,
  success: DesignPageEditResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Rename design page")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignDeletePageTool = Tool.make("design_delete_page", {
  description: "Delete a page with all its frames. Lou can undo it.",
  parameters: DesignDeletePageInput,
  success: DesignPagesEditResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Delete design page")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignReorderPagesTool = Tool.make("design_reorder_pages", {
  description: "Set the page order.",
  parameters: DesignReorderPagesInput,
  success: DesignPagesEditResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Reorder design pages")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignReadFrameTool = Tool.make("design_read_frame", {
  description: "Read a frame's HTML or node outline, with its revision and any file issues.",
  parameters: DesignReadFrameInput,
  success: DesignReadFrameResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Read design frame")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const DesignCreateFrameTool = Tool.make("design_create_frame", {
  description: "Add a frame to a page, optionally with its first HTML.",
  parameters: DesignCreateFrameInput,
  success: DesignCreateFrameResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Create design frame")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignUpdateFrameTool = Tool.make("design_update_frame", {
  description: "Change a frame's name, size or position.",
  parameters: DesignUpdateFrameInput,
  success: DesignPageEditResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Update design frame")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignDeleteFrameTool = Tool.make("design_delete_frame", {
  description: "Delete a frame. Lou can undo it.",
  parameters: DesignDeleteFrameInput,
  success: DesignPageEditResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Delete design frame")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignWriteHtmlTool = Tool.make("design_write_html", {
  description: "Insert or replace HTML at a node in a frame.",
  parameters: DesignWriteHtmlInput,
  success: DesignWriteHtmlResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Write design HTML")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignUpdateStylesTool = Tool.make("design_update_styles", {
  description:
    "Set or remove CSS properties on nodes, for the base style, a state or a breakpoint.",
  parameters: DesignUpdateStylesInput,
  success: DesignFrameEditResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Update design styles")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignSetTextTool = Tool.make("design_set_text", {
  description: "Replace nodes' contents with plain text.",
  parameters: DesignSetTextInput,
  success: DesignFrameEditResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Set design text")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignMoveNodesTool = Tool.make("design_move_nodes", {
  description: "Move nodes within a frame.",
  parameters: DesignMoveNodesInput,
  success: DesignMoveNodesResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Move design nodes")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignDuplicateNodesTool = Tool.make("design_duplicate_nodes", {
  description: "Copy nodes with their styles. Copies get new ids.",
  parameters: DesignDuplicateNodesInput,
  success: DesignDuplicateNodesResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Duplicate design nodes")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignDeleteNodesTool = Tool.make("design_delete_nodes", {
  description: "Delete nodes and their styles from a frame.",
  parameters: DesignDeleteNodesInput,
  success: DesignFrameEditResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Delete design nodes")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

export const DesignScreenshotTool = Tool.make("design_screenshot", {
  description: "Get a PNG of a frame as the canvas renders it.",
  parameters: DesignScreenshotInput,
  success: DesignScreenshotResult,
  failure,
  dependencies: [
    ...dependencies,
    DesignClientBridge.DesignClientBridge,
    DesignScreenshot.DesignFrameRenderer,
  ],
})
  .annotate(Tool.Title, "Screenshot design frame")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const DesignSetWorkingOnTool = Tool.make("design_set_working_on", {
  description:
    "Show Lou and other threads which frames you're changing. lock: true refuses other threads' edits. Clears when your turn ends.",
  parameters: DesignSetWorkingOnInput,
  success: DesignWorkingOnResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Mark design frames")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignClearWorkingOnTool = Tool.make("design_clear_working_on", {
  description: "Clear this thread's working-on markers.",
  parameters: DesignClearWorkingOnInput,
  success: DesignWorkingOnResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Clear design markers")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignGetSelectionTool = Tool.make("design_get_selection", {
  description: "Get what Lou has selected on the open canvas.",
  success: DesignGetSelectionResult,
  failure,
  dependencies: [...dependencies, DesignClientBridge.DesignClientBridge],
})
  .annotate(Tool.Title, "Get design selection")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const DesignListTokensTool = Tool.make("design_list_tokens", {
  description:
    "List the design system's tokens (the theme CSS custom properties) with their value per mode, plus collections, modes and the theme revision.",
  parameters: DesignListTokensInput,
  success: DesignListTokensResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "List design tokens")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const DesignEditTokensTool = Tool.make("design_edit_tokens", {
  description:
    "Edit the theme's tokens and modes in its CSS, as one undo step. A rename also updates design frames and returns code files still using the old name.",
  parameters: DesignEditTokensInput,
  success: DesignEditTokensResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Edit design tokens")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const DesignSetModesTool = Tool.make("design_set_modes", {
  description:
    "Set or clear theme modes (dark, a brand theme) on a frame's nodes. Children inherit them.",
  parameters: DesignSetModesInput,
  success: DesignFrameEditResult,
  failure,
  dependencies,
})
  .annotate(Tool.Title, "Set design modes")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

export const DesignStandardToolkit = Toolkit.make(
  DesignGetGuideTool,
  DesignListPagesTool,
  DesignCreatePageTool,
  DesignRenamePageTool,
  DesignDeletePageTool,
  DesignReorderPagesTool,
  DesignReadFrameTool,
  DesignCreateFrameTool,
  DesignUpdateFrameTool,
  DesignDeleteFrameTool,
  DesignWriteHtmlTool,
  DesignUpdateStylesTool,
  DesignSetTextTool,
  DesignMoveNodesTool,
  DesignDuplicateNodesTool,
  DesignDeleteNodesTool,
  DesignSetWorkingOnTool,
  DesignClearWorkingOnTool,
  DesignGetSelectionTool,
  DesignListTokensTool,
  DesignEditTokensTool,
  DesignSetModesTool,
);

export const DesignScreenshotToolkit = Toolkit.make(DesignScreenshotTool);
