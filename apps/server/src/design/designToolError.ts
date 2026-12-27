// The one shape agents and the canvas get for every design failure (`DesignToolError`).
import type { DesignToolError } from "@t3tools/contracts/designCanvas";

import type { DesignCanvasError } from "./DesignCanvas.ts";
import type { DesignClientBridgeError } from "./DesignClientBridge.ts";
import type { DesignCaptureError } from "./DesignScreenshot.ts";

export function toDesignToolError(
  error: DesignCanvasError | DesignClientBridgeError | DesignCaptureError,
): DesignToolError {
  switch (error._tag) {
    case "DesignStaleRevisionError":
      return {
        code: "stale_revision",
        message: error.message,
        expectedRevision: error.expectedRevision,
        currentRevision: error.actualRevision,
      };
    case "DesignLockedError":
      return { code: "locked", message: error.message, marker: error.marker };
    case "DesignEditRejectedError":
      return {
        code: error.code,
        message: error.message,
        ...(error.issues === undefined ? {} : { issues: error.issues }),
      };
    case "DesignUnreadableFileError":
      return { code: "unreadable_file", message: error.message, issues: error.issues };
    case "DesignFileError":
      return { code: "unreadable_file", message: error.message };
    case "DesignTokenInUseError":
      return { code: "token_in_use", message: error.message, usages: error.usages };
    case "DesignNoCanvasOpenError":
    case "DesignClientRequestError":
    case "DesignCaptureError":
      return { code: "not_found", message: error.message };
  }
}
