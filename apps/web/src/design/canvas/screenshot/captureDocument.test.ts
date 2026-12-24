import type { DesktopDesignCaptureInput } from "@t3tools/contracts";
import { parseFrameFile } from "@t3tools/design-core/frameFile";
import * as Result from "effect/Result";
import { describe, expect, it, vi } from "vite-plus/test";

import { forcedStateCss } from "./captureDocument";
import { createDesignScreenshotHandler } from "./screenshotBridge";

const doc = Result.getOrThrow(
  parseFrameFile(`<style>
[data-id="cta"] {
  background: var(--accent);
  &:hover {
    background: var(--accent-hover);
  }
  @container (min-width: 768px) {
    padding: 12px;
    &:hover {
      transform: translateY(-1px);
    }
  }
}
</style>
<main data-id="root"><button data-id="cta">Start</button></main>`),
).doc;

describe("forcedStateCss", () => {
  it("applies a state's blocks unconditionally, keeping breakpoints in order", () => {
    expect(
      forcedStateCss(doc, [
        { nodeId: "cta", state: "hover" },
        { nodeId: "cta", state: "active" },
        { nodeId: "missing", state: "hover" },
      ]),
    ).toBe(
      [
        '[data-id="cta"][data-id="cta"] {',
        "  background: var(--accent-hover);",
        "  @container (min-width: 768px) {",
        "    transform: translateY(-1px);",
        "  }",
        "}",
      ].join("\n"),
    );
  });
});

describe("createDesignScreenshotHandler", () => {
  const frames = {
    readFrame: async ({ frameId }: { frameId: string }) =>
      frameId === "welcome"
        ? { revision: 4, width: 390, height: 844 as const, doc, error: null }
        : null,
  };
  const request = { pageId: "onboarding", frameId: "welcome" };

  it("says a web client can't capture instead of failing silently", async () => {
    const handler = createDesignScreenshotHandler({ frames, capture: null });
    expect(await handler.capture(request)).toEqual({
      ok: false,
      error: { code: "unsupported", message: "Screenshots need the T3 Code desktop app." },
    });
  });

  it("refuses a missing frame or node before rendering", async () => {
    const capture = vi.fn();
    const handler = createDesignScreenshotHandler({ frames, capture });
    expect((await handler.capture({ ...request, frameId: "nope" })).ok).toBe(false);
    expect(await handler.capture({ ...request, nodeId: "nope" })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(capture).not.toHaveBeenCalled();
  });

  it("renders at the frame's size, or hugs the content at another width", async () => {
    const inputs: DesktopDesignCaptureInput[] = [];
    const handler = createDesignScreenshotHandler({
      frames,
      capture: async (input) => {
        inputs.push(input);
        return { ok: true, data: "cG5n", width: input.width, height: 10 };
      },
    });
    expect(await handler.capture({ ...request, nodeId: "cta", scale: 2 })).toEqual({
      ok: true,
      result: {
        pageId: "onboarding",
        frameId: "welcome",
        revision: 4,
        mimeType: "image/png",
        width: 390,
        height: 10,
        data: "cG5n",
      },
    });
    await handler.capture({ ...request, width: 1024 });
    expect(
      inputs.map(({ width, height, scale, nodeId }) => ({ width, height, scale, nodeId })),
    ).toEqual([
      { width: 390, height: 844, scale: 2, nodeId: "cta" },
      { width: 1024, height: null, scale: 1, nodeId: null },
    ]);
  });
});
