// Design canvas screenshots (step 0). The renderer builds a standalone page for one frame; this
// renders it in an offscreen window, so a capture never depends on what the canvas is showing
// (its zoom, scroll, overlays) and works when the canvas isn't open.
import {
  DesktopDesignCaptureInputSchema,
  DesktopDesignCaptureResultSchema,
  type DesktopDesignCaptureInput,
  type DesktopDesignCaptureResult,
} from "@t3tools/contracts";
import * as Electron from "electron";
import * as Effect from "effect/Effect";
import * as Semaphore from "effect/Semaphore";

import { DESIGN_CAPTURE_HTML_CHANNEL } from "../ipc/channels.ts";
import * as DesktopIpc from "../ipc/DesktopIpc.ts";

const CAPTURE_TIMEOUT = "15 seconds";
const MAX_CAPTURE_PX = 16_384;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

// Runs in the capture page. Waits for fonts and two frames so layout and images have settled.
const measureScript = (nodeId: string | null) => `(async () => {
  await document.fonts.ready;
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const frame = document.getElementById("frame");
  const target = ${nodeId === null ? "frame" : `frame && frame.querySelector('[data-id="${nodeId}"]')`};
  if (!frame || !target) return null;
  const box = target.getBoundingClientRect();
  return { x: box.x, y: box.y, width: box.width, height: box.height, frameHeight: frame.scrollHeight };
})()`;

const settleScript =
  "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))";

function openCaptureWindow(input: DesktopDesignCaptureInput): Electron.BrowserWindow {
  const window = new Electron.BrowserWindow({
    show: false,
    width: Math.ceil(input.width * input.scale),
    height: Math.ceil((input.height ?? 800) * input.scale),
    useContentSize: true,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    skipTaskbar: true,
    webPreferences: {
      offscreen: true,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      zoomFactor: input.scale,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  return window;
}

async function renderAndCapture(
  window: Electron.BrowserWindow,
  input: DesktopDesignCaptureInput,
): Promise<DesktopDesignCaptureResult> {
  const { scale } = input;
  const contents = window.webContents;
  await window.loadURL(
    `data:text/html;charset=utf-8;base64,${Buffer.from(input.html, "utf8").toString("base64")}`,
  );
  let measured = (await contents.executeJavaScript(measureScript(input.nodeId))) as
    | (Box & { readonly frameHeight: number })
    | null;
  if (measured === null) return { ok: false, message: "The node isn't in the rendered frame." };
  if (input.height === null) {
    const height = Math.min(Math.max(1, Math.ceil(measured.frameHeight)), MAX_CAPTURE_PX);
    window.setContentSize(Math.ceil(input.width * scale), Math.ceil(height * scale));
    await contents.executeJavaScript(settleScript);
    measured = (await contents.executeJavaScript(measureScript(input.nodeId))) as typeof measured;
    if (measured === null) return { ok: false, message: "The frame went away while capturing." };
  }
  const rect = {
    x: Math.max(0, Math.floor(measured.x * scale)),
    y: Math.max(0, Math.floor(measured.y * scale)),
    width: Math.max(1, Math.ceil(measured.width * scale)),
    height: Math.max(1, Math.ceil(measured.height * scale)),
  };
  const image = await contents.capturePage(rect);
  if (image.isEmpty()) return { ok: false, message: "The capture came back empty." };
  // The offscreen surface can paint at the display's scale; normalise to the asked-for size.
  const sized =
    image.getSize().width === rect.width
      ? image
      : image.resize({ width: rect.width, height: rect.height, quality: "best" });
  return {
    ok: true,
    data: sized.toPNG().toString("base64"),
    width: rect.width,
    height: rect.height,
  };
}

const captureHtml = (input: DesktopDesignCaptureInput) =>
  Effect.acquireUseRelease(
    Effect.sync(() => openCaptureWindow(input)),
    (window) =>
      Effect.tryPromise({
        try: () => renderAndCapture(window, input),
        catch: (cause) => (cause instanceof Error ? cause.message : "The capture failed."),
      }).pipe(Effect.timeout(CAPTURE_TIMEOUT)),
    (window) =>
      Effect.sync(() => {
        if (!window.isDestroyed()) window.destroy();
      }),
  ).pipe(
    Effect.catch((error) =>
      Effect.succeed<DesktopDesignCaptureResult>({
        ok: false,
        message: typeof error === "string" ? error : "The capture timed out.",
      }),
    ),
  );

export const installDesignCapture = Effect.fn("desktop.ipc.installDesignCapture")(function* () {
  const ipc = yield* DesktopIpc.DesktopIpc;
  // One capture at a time: each is a whole offscreen renderer.
  const permit = yield* Semaphore.make(1);
  yield* ipc.handle(
    DesktopIpc.makeIpcMethod({
      channel: DESIGN_CAPTURE_HTML_CHANNEL,
      payload: DesktopDesignCaptureInputSchema,
      result: DesktopDesignCaptureResultSchema,
      handler: (input) => permit.withPermits(1)(captureHtml(input)),
    }),
  );
});
