// `design_screenshot` from anywhere. An open desktop canvas that can capture answers first; with
// none (no client, or only web and mobile ones) or when it fails, the server renders the frame in
// its headless browser from the same capture document the desktop app loads.
import type { DesignClientCapture } from "@t3tools/contracts";
import type { DesignScreenshotInput } from "@t3tools/contracts/designCanvas";
import { buildCaptureDocument } from "@t3tools/design-core/captureDocument";
import { parseFrameFile } from "@t3tools/design-core/frameFile";
import { findElement } from "@t3tools/design-core/model";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as Path from "effect/Path";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import type * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as HeadlessChrome from "../htmlRender/headlessChrome.ts";
import * as PreviewBrowser from "../preview/PreviewBrowser.ts";
import * as PreviewBrowserHost from "../preview/PreviewBrowserHost.ts";
import * as DesignCanvas from "./DesignCanvas.ts";
import * as DesignClientBridge from "./DesignClientBridge.ts";

export class DesignCaptureError extends Schema.TaggedError<DesignCaptureError>()(
  "DesignCaptureError",
  { explanation: Schema.String },
) {
  override get message(): string {
    return this.explanation;
  }
}

export class DesignFrameRenderer extends Context.Service<
  DesignFrameRenderer,
  {
    readonly render: (
      cwd: string,
      input: DesignScreenshotInput,
    ) => Effect.Effect<DesignClientCapture, DesignCanvas.DesignCanvasError | DesignCaptureError>;
  }
>()("t3/design/DesignScreenshot/DesignFrameRenderer") {}

/** Width and height from a base64 PNG's IHDR chunk. */
const pngSize = (data: string) => {
  const header = Buffer.from(data.slice(0, 44), "base64");
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
};

const make = Effect.gen(function* () {
  const canvas = yield* DesignCanvas.DesignCanvas;
  const previewBrowser = yield* PreviewBrowser.PreviewBrowser;
  const noSandbox = PreviewBrowserHost.sandboxDisabled(yield* HostProcess.Environment);
  const services = yield* Effect.context<
    FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
  >();
  // One headless browser at a time, as the desktop app runs one offscreen capture at a time.
  const permit = yield* Semaphore.make(1);
  const failed = (error: { readonly message: string }) =>
    new DesignCaptureError({ explanation: error.message });

  const render: DesignFrameRenderer["Service"]["render"] = Effect.fn("DesignFrameRenderer.render")(
    function* (cwd, input) {
      const frame = yield* canvas.readFrame(cwd, { pageId: input.pageId, frameId: input.frameId });
      const parsed = parseFrameFile(frame.html ?? "");
      if (Result.isFailure(parsed)) return yield* failed(parsed.failure);
      const { doc } = parsed.success;
      if (input.nodeId !== undefined && !findElement(doc.root, input.nodeId)) {
        return yield* new DesignCanvas.DesignEditRejectedError({
          code: "not_found",
          explanation: `No node "${input.nodeId}" in this frame.`,
        });
      }
      const page = buildCaptureDocument({
        doc,
        width: input.width ?? frame.width,
        height: input.width === undefined ? frame.height : "auto",
        forceStates: input.forceStates ?? [],
      });
      // An install takes minutes on a slow link, so say so at once rather than hold the call.
      const executable = yield* previewBrowser.executableNoWait.pipe(
        Effect.mapError((error) =>
          error._tag === "PreviewBrowserInstallingError"
            ? new DesignCaptureError({
                explanation: `${error.message} A canvas open in the T3 desktop app can take the screenshot now.`,
              })
            : failed(error),
        ),
      );
      const data = yield* permit
        .withPermits(1)(
          HeadlessChrome.captureDesignPage({
            executable,
            noSandbox,
            html: page.html,
            width: page.width,
            height: page.height,
            scale: input.scale ?? 1,
            nodeId: input.nodeId ?? null,
          }),
        )
        .pipe(Effect.provideContext(services), Effect.mapError(failed));
      return { mimeType: "image/png", ...pngSize(data), data } as const;
    },
  );

  return DesignFrameRenderer.of({ render });
});

export const layer = Layer.effect(DesignFrameRenderer, make);

export const screenshotFrame = Effect.fn("DesignScreenshot.screenshotFrame")(function* (
  cwd: string,
  input: DesignScreenshotInput,
) {
  const bridge = yield* DesignClientBridge.DesignClientBridge;
  const renderer = yield* DesignFrameRenderer;
  return yield* bridge.captureFrame(cwd, input).pipe(
    Effect.catchTags({
      DesignNoCanvasOpenError: () => renderer.render(cwd, input),
      DesignClientRequestError: () => renderer.render(cwd, input),
    }),
  );
});
