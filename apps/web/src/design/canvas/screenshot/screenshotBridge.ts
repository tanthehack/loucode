import type { DesktopDesignCaptureInput, DesktopDesignCaptureResult } from "@t3tools/contracts";
import type {
  DesignFrameHeight,
  DesignRevision,
  DesignScreenshotInput,
  DesignScreenshotResult,
} from "@t3tools/contracts/designCanvas";
import { buildCaptureDocument } from "@t3tools/design-core/captureDocument";
import type { FrameDoc } from "@t3tools/design-core/model";
import { findElement } from "@t3tools/design-core/model";

/** Why a client couldn't answer. The server maps these onto its tool errors. */
export type DesignScreenshotFailureCode =
  | "not_found"
  | "unreadable_file"
  /** This client can't capture (a web or mobile client); ask another, or render on the server. */
  | "unsupported"
  | "capture_failed";

export type DesignScreenshotOutcome =
  | { readonly ok: true; readonly result: DesignScreenshotResult }
  | {
      readonly ok: false;
      readonly error: { readonly code: DesignScreenshotFailureCode; readonly message: string };
    };

/**
 * Hookup point: the server agent's DesignClientBridge calls `capture` when an agent runs
 * `design_screenshot` and this client is the one asked.
 */
export interface DesignScreenshotHandler {
  readonly canCapture: boolean;
  readonly capture: (request: DesignScreenshotInput) => Promise<DesignScreenshotOutcome>;
}

export interface CaptureFrameSource {
  /** The frame as the canvas has it, or null when the page or frame doesn't exist. */
  readonly readFrame: (request: Pick<DesignScreenshotInput, "pageId" | "frameId">) => Promise<{
    readonly revision: DesignRevision;
    readonly width: number;
    readonly height: DesignFrameHeight;
    readonly doc: FrameDoc | null;
    readonly error: string | null;
  } | null>;
}

export type DesktopDesignCapture = (
  input: DesktopDesignCaptureInput,
) => Promise<DesktopDesignCaptureResult>;

/** The Electron main process's offscreen capture, or null outside the desktop app. */
export function readDesktopDesignCapture(): DesktopDesignCapture | null {
  return window.desktopBridge?.captureDesignHtml ?? null;
}

const failure = (code: DesignScreenshotFailureCode, message: string): DesignScreenshotOutcome => ({
  ok: false,
  error: { code, message },
});

export function createDesignScreenshotHandler(deps: {
  readonly frames: CaptureFrameSource;
  readonly capture: DesktopDesignCapture | null;
  readonly canvasCss?: () => string;
}): DesignScreenshotHandler {
  const { capture } = deps;
  return {
    canCapture: capture !== null,
    capture: async (request) => {
      if (capture === null) {
        return failure("unsupported", "Screenshots need the T3 Code desktop app.");
      }
      const frame = await deps.frames.readFrame(request);
      if (frame === null) {
        return failure("not_found", `No frame ${request.pageId}/${request.frameId}.`);
      }
      if (frame.doc === null) {
        return failure("unreadable_file", frame.error ?? "The frame file couldn't be read.");
      }
      if (request.nodeId !== undefined && !findElement(frame.doc.root, request.nodeId)) {
        return failure("not_found", `No node ${request.nodeId} in ${request.frameId}.`);
      }
      const document = buildCaptureDocument({
        doc: frame.doc,
        width: request.width ?? frame.width,
        height: request.width === undefined ? frame.height : "auto",
        forceStates: request.forceStates ?? [],
        ...(deps.canvasCss ? { canvasCss: deps.canvasCss() } : {}),
      });
      const result = await capture({
        html: document.html,
        width: document.width,
        height: document.height,
        scale: request.scale ?? 1,
        nodeId: request.nodeId ?? null,
      }).catch((error: unknown): DesktopDesignCaptureResult => ({
        ok: false,
        message: error instanceof Error ? error.message : "The capture failed.",
      }));
      if (!result.ok) return failure("capture_failed", result.message);
      return {
        ok: true,
        result: {
          pageId: request.pageId,
          frameId: request.frameId,
          revision: frame.revision,
          mimeType: "image/png",
          width: result.width,
          height: result.height,
          data: result.data,
        },
      };
    },
  };
}
