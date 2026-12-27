import type { DesignToolError } from "@t3tools/contracts/designCanvas";
import * as Effect from "effect/Effect";

import * as DesignCanvas from "../../../design/DesignCanvas.ts";
import * as DesignClientBridge from "../../../design/DesignClientBridge.ts";
import * as DesignScreenshot from "../../../design/DesignScreenshot.ts";
import { readDesignGuide } from "../../../design/designGuide.ts";
import { toDesignToolError } from "../../../design/designToolError.ts";
import { threadWorkspaceRoot } from "../../../project/threadWorkspaceRoot.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { DesignScreenshotToolkit, DesignStandardToolkit } from "./tools.ts";

interface Checkout {
  readonly cwd: string;
  readonly caller: DesignCanvas.DesignCaller & { readonly kind: "agent" };
}

// The canvas a thread edits is its own checkout's (ADR 0034).
const checkout = Effect.fn("DesignToolkit.checkout")(function* () {
  const scope = yield* McpInvocationContext.McpInvocationContext;
  const { thread } = yield* McpInvocationContext.requireThreadScope(scope, "Design tools");
  const cwd = yield* threadWorkspaceRoot(thread.threadId);
  if (cwd === undefined) {
    return yield* Effect.fail<DesignToolError>({
      code: "not_found",
      message: "This thread has no checkout, so it has no design canvas.",
    });
  }
  return { cwd, caller: { kind: "agent", threadId: thread.threadId } } satisfies Checkout;
});

const inCheckout = <A, R>(
  run: (
    context: Checkout,
  ) => Effect.Effect<
    A,
    | DesignCanvas.DesignCanvasError
    | DesignClientBridge.DesignClientBridgeError
    | DesignScreenshot.DesignCaptureError,
    R
  >,
) =>
  checkout().pipe(
    Effect.flatMap((context) => run(context).pipe(Effect.mapError(toDesignToolError))),
  );

const canvasEdit =
  <I, A>(pick: (canvas: DesignCanvas.DesignCanvas["Service"]) => DesignCanvas.Edit<I, A>) =>
  (input: I) =>
    inCheckout(({ cwd, caller }) =>
      DesignCanvas.DesignCanvas.use((canvas) => pick(canvas)(cwd, caller, input)),
    );

const handlers = {
  design_get_guide: McpToolAccess.readsAsCaller((input) => readDesignGuide(input.topic)),
  design_list_pages: McpToolAccess.readsAsCaller(() =>
    inCheckout(({ cwd }) => DesignCanvas.DesignCanvas.use((canvas) => canvas.listPages(cwd))),
  ),
  design_create_page: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.createPage)),
  design_rename_page: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.renamePage)),
  design_delete_page: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.deletePage)),
  design_reorder_pages: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.reorderPages)),
  design_read_frame: McpToolAccess.readsAsCaller((input) =>
    inCheckout(({ cwd }) =>
      DesignCanvas.DesignCanvas.use((canvas) => canvas.readFrame(cwd, input)),
    ),
  ),
  design_create_frame: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.createFrame)),
  design_update_frame: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.updateFrame)),
  design_delete_frame: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.deleteFrame)),
  design_write_html: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.writeHtml)),
  design_update_styles: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.updateStyles)),
  design_set_text: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.setText)),
  design_move_nodes: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.moveNodes)),
  design_duplicate_nodes: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.duplicateNodes)),
  design_delete_nodes: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.deleteNodes)),
  design_set_working_on: McpToolAccess.actsAsCaller((input) =>
    inCheckout(({ cwd, caller }) =>
      DesignCanvas.DesignCanvas.use((canvas) => canvas.setWorkingOn(cwd, caller.threadId, input)),
    ),
  ),
  design_clear_working_on: McpToolAccess.actsAsCaller((input) =>
    inCheckout(({ cwd, caller }) =>
      DesignCanvas.DesignCanvas.use((canvas) => canvas.clearWorkingOn(cwd, caller.threadId, input)),
    ),
  ),
  design_get_selection: McpToolAccess.readsAsCaller(() =>
    inCheckout(({ cwd }) =>
      DesignClientBridge.DesignClientBridge.use((bridge) => bridge.getSelection(cwd)),
    ),
  ),
  design_list_tokens: McpToolAccess.readsAsCaller((input) =>
    inCheckout(({ cwd }) =>
      DesignCanvas.DesignCanvas.use((canvas) => canvas.listTokens(cwd, input)),
    ),
  ),
  design_edit_tokens: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.applyThemeEdit)),
  design_set_modes: McpToolAccess.actsAsCaller(canvasEdit((canvas) => canvas.setModes)),
} satisfies McpToolAccess.Handlers<typeof DesignStandardToolkit.tools>;

const screenshotHandlers = {
  design_screenshot: McpToolAccess.readsAsCaller((input) =>
    inCheckout(({ cwd }) =>
      Effect.gen(function* () {
        const canvas = yield* DesignCanvas.DesignCanvas;
        const revision = yield* canvas.frameRevision(cwd, input.pageId, input.frameId);
        const capture = yield* DesignScreenshot.screenshotFrame(cwd, input);
        return { pageId: input.pageId, frameId: input.frameId, revision, ...capture };
      }),
    ),
  ),
} satisfies McpToolAccess.Handlers<typeof DesignScreenshotToolkit.tools>;

export const layerStandard = McpToolAccess.toLayer(DesignStandardToolkit, handlers);

export const layerScreenshot = McpToolAccess.toLayer(DesignScreenshotToolkit, screenshotHandlers);
