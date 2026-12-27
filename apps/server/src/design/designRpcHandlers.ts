// WebSocket handlers for the canvas client. Each checks the checkout is a known workspace,
// calls one service method, and maps its failure to `DesignCanvasRpcError`.
import {
  DesignCanvasRpcError,
  WS_METHODS,
  type DesignApplyMutationInput,
  type DesignApplyThemeEditInput,
  type DesignCheckoutInput,
  type DesignClientConnectInput,
  type DesignReadPageInput,
  type DesignUpdateDesignFileInput,
} from "@t3tools/contracts";
import type {
  DesignCreatePageInput,
  DesignDeletePageInput,
  DesignRenamePageInput,
  DesignReorderPagesInput,
  DesignSetUserLockInput,
} from "@t3tools/contracts/designCanvas";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import * as KnownWorkspaces from "../workspace/KnownWorkspaces.ts";
import * as DesignCanvas from "./DesignCanvas.ts";
import * as DesignClientBridge from "./DesignClientBridge.ts";
import { toDesignToolError } from "./designToolError.ts";

const toRpcError = (
  error:
    | DesignCanvas.DesignCanvasError
    | DesignClientBridge.DesignClientBridgeError
    | KnownWorkspaces.UnknownWorkspaceError,
) =>
  new DesignCanvasRpcError({
    failure:
      error._tag === "UnknownWorkspaceError"
        ? { code: "not_found", message: error.message }
        : toDesignToolError(error),
  });

export const make = Effect.gen(function* () {
  const canvas = yield* DesignCanvas.DesignCanvas;
  const bridge = yield* DesignClientBridge.DesignClientBridge;
  const knownWorkspaces = yield* KnownWorkspaces.KnownWorkspaces;

  const inCheckout = <A, E extends Parameters<typeof toRpcError>[0]>(
    cwd: string,
    run: Effect.Effect<A, E>,
  ) => knownWorkspaces.assertContains(cwd).pipe(Effect.andThen(run), Effect.mapError(toRpcError));

  const streamInCheckout = <A, E extends Parameters<typeof toRpcError>[0]>(
    cwd: string,
    stream: Stream.Stream<A, E>,
  ) =>
    Stream.unwrap(knownWorkspaces.assertContains(cwd).pipe(Effect.as(stream))).pipe(
      Stream.mapError(toRpcError),
    );

  // Phase A of the library flow defines its RPCs; the service that answers them comes next.
  const libraryNotBuilt = () =>
    Effect.fail(
      new DesignCanvasRpcError({
        failure: { code: "not_found", message: "Library flow isn't built yet." },
      }),
    );

  return {
    [WS_METHODS.designListPages]: (input: DesignCheckoutInput) =>
      inCheckout(input.cwd, canvas.listPages(input.cwd)),
    [WS_METHODS.designReadPage]: ({ cwd, pageId }: DesignReadPageInput) =>
      inCheckout(cwd, canvas.readPage(cwd, pageId)),
    [WS_METHODS.designCreatePage]: ({
      cwd,
      ...input
    }: DesignCheckoutInput & DesignCreatePageInput) =>
      inCheckout(cwd, canvas.createPage(cwd, { kind: "user" }, input)),
    [WS_METHODS.designRenamePage]: ({
      cwd,
      ...input
    }: DesignCheckoutInput & DesignRenamePageInput) =>
      inCheckout(cwd, canvas.renamePage(cwd, { kind: "user" }, input)),
    [WS_METHODS.designDeletePage]: ({
      cwd,
      ...input
    }: DesignCheckoutInput & DesignDeletePageInput) =>
      inCheckout(cwd, canvas.deletePage(cwd, { kind: "user" }, input)),
    [WS_METHODS.designReorderPages]: ({
      cwd,
      ...input
    }: DesignCheckoutInput & DesignReorderPagesInput) =>
      inCheckout(cwd, canvas.reorderPages(cwd, { kind: "user" }, input)),
    [WS_METHODS.designApplyMutation]: ({ cwd, ...input }: DesignApplyMutationInput) =>
      inCheckout(cwd, canvas.applyUserMutation(cwd, input)),
    [WS_METHODS.designUndo]: (input: DesignCheckoutInput) =>
      inCheckout(input.cwd, canvas.undo(input.cwd)),
    [WS_METHODS.designRedo]: (input: DesignCheckoutInput) =>
      inCheckout(input.cwd, canvas.redo(input.cwd)),
    [WS_METHODS.designSetUserLock]: ({
      cwd,
      ...input
    }: DesignCheckoutInput & DesignSetUserLockInput) =>
      inCheckout(cwd, canvas.setUserLock(cwd, input)),
    [WS_METHODS.designReadTheme]: (input: DesignCheckoutInput) =>
      inCheckout(input.cwd, canvas.readTheme(input.cwd)),
    [WS_METHODS.designApplyThemeEdit]: ({ cwd, ...input }: DesignApplyThemeEditInput) =>
      inCheckout(cwd, canvas.applyThemeEdit(cwd, { kind: "user" }, input)),
    [WS_METHODS.designUpdateDesignFile]: ({ cwd, ...input }: DesignUpdateDesignFileInput) =>
      inCheckout(cwd, canvas.updateDesignFile(cwd, input)),
    [WS_METHODS.designReadLibrary]: libraryNotBuilt,
    [WS_METHODS.designPreviewLibraryUpdate]: libraryNotBuilt,
    [WS_METHODS.designAcceptLibraryUpdate]: libraryNotBuilt,
    [WS_METHODS.designPrepareLibraryRelease]: libraryNotBuilt,
    [WS_METHODS.designRespondClientRequest]: bridge.respond,
    [WS_METHODS.subscribeDesignCanvas]: (input: DesignCheckoutInput) =>
      streamInCheckout(input.cwd, canvas.changes(input.cwd)),
    [WS_METHODS.subscribeDesignClientRequests]: (input: DesignClientConnectInput) =>
      streamInCheckout(
        input.cwd,
        bridge.connect(input.cwd, { canCapture: input.canCapture ?? false }),
      ),
  };
});
