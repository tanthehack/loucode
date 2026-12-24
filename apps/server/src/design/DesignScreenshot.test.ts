import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import {
  ThreadId,
  type DesignClientCapture,
  type DesignClientRequest,
  type DesignClientResponse,
} from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as PreviewBrowser from "../preview/PreviewBrowser.ts";
import * as DesignCanvas from "./DesignCanvas.ts";
import * as DesignClientBridge from "./DesignClientBridge.ts";
import * as DesignScreenshot from "./DesignScreenshot.ts";
import * as DesignTurns from "./DesignTurns.ts";

const TEST_BROWSER_ENV = "T3CODE_TEST_HEADLESS_SHELL";

const cwd = "/work/checkout";
const input = { pageId: "home", frameId: "hero" };
const capture = (data: string): DesignClientCapture => ({
  mimeType: "image/png",
  width: 1,
  height: 1,
  data,
});

const layerTest = (rendered: Array<string>) =>
  Layer.mergeAll(
    DesignClientBridge.layer,
    Layer.succeed(
      DesignScreenshot.DesignFrameRenderer,
      DesignScreenshot.DesignFrameRenderer.of({
        render: (renderCwd) =>
          Effect.sync(() => {
            rendered.push(renderCwd);
            return capture("server");
          }),
      }),
    ),
  ).pipe(Layer.provide(NodeServices.layer));

// An open canvas for the checkout, recording what it's asked and answering with `answer`.
const openCanvas = (
  canCapture: boolean,
  answer: (request: DesignClientRequest) => DesignClientResponse["result"],
) =>
  Effect.gen(function* () {
    const bridge = yield* DesignClientBridge.DesignClientBridge;
    const asked: Array<DesignClientRequest["kind"]> = [];
    yield* bridge.connect(cwd, { canCapture }).pipe(
      Stream.runForEach((request) => {
        asked.push(request.kind);
        return bridge.respond({ requestId: request.requestId, result: answer(request) });
      }),
      Effect.forkScoped({ startImmediately: true }),
    );
    return asked;
  });

describe("DesignScreenshot.screenshotFrame", () => {
  it.effect("asks a desktop canvas first, and renders on the server when none can answer", () =>
    Effect.gen(function* () {
      const rendered: Array<string> = [];
      yield* Effect.gen(function* () {
        // No canvas open: the server renders.
        assert.deepStrictEqual(
          yield* DesignScreenshot.screenshotFrame(cwd, input),
          capture("server"),
        );

        // A web canvas can't capture: it isn't asked, but it still answers for the selection.
        const web = yield* openCanvas(false, () => ({ kind: "error", message: "web canvas" }));
        assert.deepStrictEqual(
          yield* DesignScreenshot.screenshotFrame(cwd, input),
          capture("server"),
        );
        const selection = yield* DesignClientBridge.DesignClientBridge.use((bridge) =>
          bridge.getSelection(cwd),
        ).pipe(Effect.flip);
        assert.strictEqual(selection.message, "The canvas couldn't do it: web canvas.");
        assert.deepStrictEqual(web, ["selection"]);

        // A desktop canvas answers, even when a web canvas opened after it.
        const failing = { current: false };
        const desktop = yield* openCanvas(true, () =>
          failing.current
            ? { kind: "error", message: "The capture came back empty." }
            : { kind: "screenshot", capture: capture("desktop") },
        );
        yield* openCanvas(false, () => ({ kind: "error", message: "unused" }));
        assert.deepStrictEqual(
          yield* DesignScreenshot.screenshotFrame(cwd, input),
          capture("desktop"),
        );

        // The desktop canvas fails: the server renders instead.
        failing.current = true;
        assert.deepStrictEqual(
          yield* DesignScreenshot.screenshotFrame(cwd, input),
          capture("server"),
        );
        assert.deepStrictEqual(desktop, ["screenshot", "screenshot"]);
      }).pipe(Effect.scoped, Effect.provide(layerTest(rendered)));
      assert.deepStrictEqual(rendered, [cwd, cwd, cwd]);
    }),
  );
});

describe("DesignScreenshot.DesignFrameRenderer", () => {
  it.live("renders a frame, or one node in it, to a PNG at the asked-for scale", (ctx) =>
    Effect.gen(function* () {
      const executable = (yield* HostProcess.Environment)[TEST_BROWSER_ENV];
      if (!executable) return ctx.skip(`Set ${TEST_BROWSER_ENV} to run this test.`);
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped({ prefix: "t3-design-screenshot-" });
      const context = yield* Layer.build(
        DesignScreenshot.layer.pipe(
          Layer.provideMerge(DesignCanvas.layer),
          Layer.provide(
            Layer.succeed(DesignTurns.DesignTurns, {
              currentTurn: () => Effect.succeed("turn-1"),
              activeTurnsIn: () => Effect.succeed([]),
              turnEnds: Stream.never,
            }),
          ),
          Layer.provide(
            Layer.succeed(
              PreviewBrowser.PreviewBrowser,
              PreviewBrowser.PreviewBrowser.of({
                executable: Effect.succeed(executable),
                executableNoWait: Effect.succeed(executable),
                installed: Effect.succeedSome(executable),
              }),
            ),
          ),
          Layer.provide(Layer.succeed(FileSystem.FileSystem, { ...fs, watch: () => Stream.never })),
        ),
      );
      const canvas = Context.get(context, DesignCanvas.DesignCanvas);
      const renderer = Context.get(context, DesignScreenshot.DesignFrameRenderer);
      const agent = { kind: "agent", threadId: ThreadId.make("thread-a") } as const;
      const page = yield* canvas.createPage(root, agent, {
        expectedPagesRevision: 0,
        name: "Home",
      });
      const frame = yield* canvas.createFrame(root, agent, {
        pageId: page.pageId,
        expectedPageRevision: page.pageRevision,
        name: "Hero",
        width: 320,
        height: "auto",
        html: [
          '<style>[data-id="hero"] { padding: 20px; background: #1d4ed8; }',
          '[data-id="cta"] { display: block; width: 100px; height: 40px; }</style>',
          '<div data-id="hero"><button data-id="cta">Start</button></div>',
        ].join(""),
      });
      const ref = { pageId: page.pageId, frameId: frame.frameId };

      const whole = yield* renderer.render(root, { ...ref, scale: 2 });
      const node = yield* renderer.render(root, { ...ref, nodeId: "cta" });
      const png = Buffer.from(whole.data, "base64");
      assert.deepStrictEqual([...png.subarray(1, 4)], [0x50, 0x4e, 0x47]);
      assert.deepStrictEqual(
        [whole.width, whole.height, node.width, node.height],
        [640, 160, 100, 40],
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
