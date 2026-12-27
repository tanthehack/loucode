import type { DesignScreenshotInput } from "@t3tools/contracts/designCanvas";
import { emitTokenCss } from "@t3tools/design-core/frameCss";
import { parseFrameFile } from "@t3tools/design-core/frameFile";
import { decodePageFile } from "@t3tools/design-core/pageFile";
import type { Theme } from "@t3tools/design-core/theme";
import { emitThemeCss } from "@t3tools/design-core/themeCss";
import * as Result from "effect/Result";

import type { DesignCanvasSource } from "../canvasSource";
import {
  createDesignScreenshotHandler,
  readDesktopDesignCapture,
  type DesignScreenshotOutcome,
} from "./screenshotBridge";

/**
 * Answers one `design_screenshot` for a checkout. Reads the frame fresh, so it works for any
 * page, not just the one on screen. The frame file already carries its rules; the token values
 * come from the same emitter the canvas uses, as `:root` variables for a whole document, with
 * the theme's modes as rules a frame's class or attribute turns on.
 */
export function captureDesignScreenshot(
  source: DesignCanvasSource,
  request: DesignScreenshotInput,
  tokens: { readonly [name: string]: string },
  theme: Theme | null = null,
): Promise<DesignScreenshotOutcome> {
  const handler = createDesignScreenshotHandler({
    capture: readDesktopDesignCapture(),
    canvasCss: () => (theme ? emitThemeCss(theme, "document") : emitTokenCss(tokens, "document")),
    frames: {
      readFrame: async ({ pageId, frameId }) => {
        const read = await source.readPage(pageId).catch(() => null);
        const snapshot = read?.frames.find((frame) => frame.frameId === frameId);
        const page = read?.page.pageJson ? decodePageFile(read.page.pageJson) : null;
        const frame =
          page && Result.isSuccess(page)
            ? page.success.frames.find((entry) => entry.id === frameId)
            : undefined;
        if (!snapshot || snapshot.html === null || !frame) return null;
        const parsed = parseFrameFile(snapshot.html);
        return {
          revision: snapshot.revision,
          width: frame.width,
          height: frame.height,
          doc: Result.isSuccess(parsed) ? parsed.success.doc : null,
          error: Result.isFailure(parsed) ? parsed.failure.message : (snapshot.error ?? null),
        };
      },
    },
  });
  return handler.capture(request);
}
