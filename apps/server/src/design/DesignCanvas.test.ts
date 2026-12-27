import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { ThreadId, type DesignCanvasEvent, type DesignFrameSnapshot } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Result from "effect/Result";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import { applySplices } from "@t3tools/design-core/themeEdits";

import * as DesignCanvas from "./DesignCanvas.ts";
import * as DesignTurns from "./DesignTurns.ts";

const threadA = ThreadId.make("thread-a");
const agent = { kind: "agent", threadId: threadA } as const;
const user = { kind: "user" } as const;

// A real checkout on disk with a scripted watcher and turn source, so tests decide when the
// canvas sees a file change and when a turn ends. `files` are written before the canvas opens.
const makeHarness = (files: Readonly<Record<string, string>>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* fs.makeTempDirectoryScoped({ prefix: "t3-design-canvas-" });
    const designDir = path.join(root, "design");
    yield* fs.makeDirectory(designDir);
    for (const [file, text] of Object.entries(files)) {
      yield* fs.makeDirectory(path.dirname(path.join(root, file)), { recursive: true });
      yield* fs.writeFileString(path.join(root, file), text);
    }
    // design/ has its own watcher; theme folders share the other queue.
    const watchEvents = yield* Queue.unbounded<FileSystem.WatchEvent>();
    const themeEvents = yield* Queue.unbounded<FileSystem.WatchEvent>();
    const turnEnds = yield* Queue.unbounded<ThreadId>();
    const context = yield* Layer.build(
      DesignCanvas.layer.pipe(
        Layer.provide(
          Layer.succeed(DesignTurns.DesignTurns, {
            currentTurn: () => Effect.succeed("turn-1"),
            activeTurnsIn: () => Effect.succeed([]),
            turnEnds: Stream.fromQueue(turnEnds),
          }),
        ),
        Layer.provide(
          Layer.succeed(FileSystem.FileSystem, {
            ...fs,
            watch: (dir) => Stream.fromQueue(dir === designDir ? watchEvents : themeEvents),
          }),
        ),
      ),
    );
    const canvas = Context.get(context, DesignCanvas.DesignCanvas);
    const events = yield* Queue.unbounded<DesignCanvasEvent>();
    yield* canvas.changes(root).pipe(
      Stream.runForEach((event) => Queue.offer(events, event)),
      Effect.forkScoped,
    );
    // The first four events are the subscription's snapshot: pages, markers, history, theme.
    yield* Queue.takeN(events, 4);

    const framePath = (pageId: string, frameId: string) =>
      path.join(designDir, pageId, `${frameId}.html`);
    const fileChanged = (...files: ReadonlyArray<string>) =>
      Effect.gen(function* () {
        for (const file of files) {
          const queue = file.startsWith(designDir + path.sep) ? watchEvents : themeEvents;
          yield* Queue.offer(queue, { _tag: "Update", path: file });
        }
        yield* TestClock.adjust("100 millis");
      });
    // Skips the events earlier edits published until the one the test is about.
    const nextEvent = <T extends DesignCanvasEvent["type"]>(
      type: T,
      matches: (event: Extract<DesignCanvasEvent, { type: T }>) => boolean = () => true,
    ) =>
      Effect.gen(function* () {
        while (true) {
          const event = yield* Queue.take(events);
          if (event.type !== type) continue;
          const typed = event as Extract<DesignCanvasEvent, { type: T }>;
          if (matches(typed)) return typed;
        }
      });
    const createFrame = Effect.gen(function* () {
      const page = yield* canvas.createPage(root, agent, {
        expectedPagesRevision: 0,
        name: "Home",
      });
      const frame = yield* canvas.createFrame(root, agent, {
        pageId: page.pageId,
        expectedPageRevision: page.pageRevision,
        name: "Hero",
        width: 800,
        height: "auto",
        html: '<div data-id="hero"><p data-id="title">Hi</p></div>',
      });
      return frame;
    });
    return {
      fs,
      path,
      root,
      designDir,
      canvas,
      turnEnds,
      framePath,
      fileChanged,
      nextEvent,
      createFrame,
    };
  });

const harness = <A, E>(
  test: (
    h: Effect.Success<ReturnType<typeof makeHarness>>,
  ) => Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
  files: Readonly<Record<string, string>> = {},
) =>
  makeHarness(files).pipe(Effect.flatMap(test), Effect.scoped, Effect.provide(NodeServices.layer));

it.effect("refuses a stale revision and applies a retried mutation once", () =>
  harness(({ root, canvas, createFrame }) =>
    Effect.gen(function* () {
      const frame = yield* createFrame;
      const edit = {
        pageId: frame.pageId,
        frameId: frame.frameId,
        expectedRevision: frame.revision,
        mutationId: "m-1",
        updates: [{ nodeId: "title", text: "Hello" }],
      };
      const first = yield* canvas.setText(root, agent, edit);
      const retry = yield* canvas.setText(root, agent, edit);
      assert.deepStrictEqual(retry, first);
      assert.strictEqual(first.revision, frame.revision + 1);
      assert.strictEqual(
        yield* canvas.frameRevision(root, frame.pageId, frame.frameId),
        first.revision,
      );

      const stale = yield* canvas
        .setText(root, agent, { ...edit, mutationId: "m-2" })
        .pipe(Effect.flip);
      assert.strictEqual(stale._tag, "DesignStaleRevisionError");
      assert.include(
        yield* canvas
          .readFrame(root, { pageId: frame.pageId, frameId: frame.frameId })
          .pipe(Effect.map((read) => read.html ?? "")),
        "Hello",
      );
    }),
  ),
);

it.effect(
  "turns a direct file edit into a revision and a change event, ignoring its own writes",
  () =>
    harness(({ fs, root, canvas, createFrame, framePath, fileChanged, nextEvent }) =>
      Effect.gen(function* () {
        const hero = yield* createFrame;
        const second = yield* canvas.createFrame(root, agent, {
          pageId: hero.pageId,
          expectedPageRevision: hero.pageRevision,
          name: "Footer",
          width: 800,
          height: 200,
        });
        const footerPath = framePath(second.pageId, second.frameId);
        const heroPath = framePath(hero.pageId, hero.frameId);
        const heroText = yield* fs.readFileString(heroPath);
        yield* fs.writeFileString(heroPath, heroText.replace(">Hi<", ">Hey<"));

        // The footer file is exactly what the canvas wrote, so its event changes nothing.
        yield* fileChanged(footerPath, heroPath);
        const event = yield* nextEvent("frame", ({ frame }) => frame.revision > hero.revision);
        assert.strictEqual(event.frame.frameId, hero.frameId);
        assert.strictEqual(event.frame.revision, hero.revision + 1);
        assert.include(event.frame.html ?? "", ">Hey<");
        assert.strictEqual(
          yield* canvas.frameRevision(root, second.pageId, second.frameId),
          second.revision,
        );
      }),
    ),
);

it.effect("never rewrites a frame file that would lose content, and refuses tool edits to it", () =>
  harness(({ fs, root, canvas, createFrame, framePath, fileChanged, nextEvent }) =>
    Effect.gen(function* () {
      const frame = yield* createFrame;
      const file = framePath(frame.pageId, frame.frameId);
      const text = `${yield* fs.readFileString(file)}\nstray note outside the root\n`;
      yield* fs.writeFileString(file, text);

      yield* fileChanged(file);
      const event = yield* nextEvent("frame", ({ frame: read }) => read.revision > frame.revision);
      assert.isFalse(event.frame.canRewrite);
      assert.isTrue(event.frame.issues.some((issue) => issue.kind === "dropped"));

      const refused = yield* canvas
        .setText(root, agent, {
          pageId: frame.pageId,
          frameId: frame.frameId,
          expectedRevision: event.frame.revision,
          updates: [{ nodeId: "title", text: "Hello" }],
        })
        .pipe(Effect.flip);
      assert.strictEqual(refused._tag, "DesignUnreadableFileError");
      assert.strictEqual(yield* fs.readFileString(file), text);
    }),
  ),
);

it.effect("Lou's lock refuses agent edits, and a thread's markers clear when its turn ends", () =>
  harness(({ root, canvas, createFrame, turnEnds, nextEvent }) =>
    Effect.gen(function* () {
      const frame = yield* createFrame;
      yield* canvas.setUserLock(root, {
        pageId: frame.pageId,
        frameIds: [frame.frameId],
        locked: true,
      });
      const refused = yield* canvas
        .writeHtml(root, agent, {
          pageId: frame.pageId,
          frameId: frame.frameId,
          expectedRevision: frame.revision,
          targetNodeId: "hero",
          mode: "insert-children",
          html: '<p data-id="extra">More</p>',
        })
        .pipe(Effect.flip);
      assert.strictEqual(refused._tag, "DesignLockedError");
      assert.deepStrictEqual(
        refused._tag === "DesignLockedError" ? refused.marker.holder : undefined,
        { kind: "user" },
      );

      yield* canvas.setWorkingOn(root, threadA, {
        pageId: frame.pageId,
        frameIds: [frame.frameId],
      });
      yield* Queue.offer(turnEnds, threadA);
      // Markers events arrive in order: Lou's lock, the thread's marker, then the clear.
      yield* nextEvent("markers");
      yield* nextEvent("markers");
      const cleared = yield* nextEvent("markers");
      assert.deepStrictEqual(
        cleared.markers.map((marker) => marker.holder.kind),
        ["user"],
      );
    }),
  ),
);

it.effect("undoes a page delete, restoring its files", () =>
  harness(({ fs, path, root, designDir, canvas, createFrame, framePath }) =>
    Effect.gen(function* () {
      const frame = yield* createFrame;
      const frameFile = framePath(frame.pageId, frame.frameId);
      const pageFile = path.join(designDir, frame.pageId, "page.json");
      const before = {
        frame: yield* fs.readFileString(frameFile),
        page: yield* fs.readFileString(pageFile),
      };
      const listed = yield* canvas.listPages(root);
      yield* canvas.deletePage(root, user, {
        pageId: frame.pageId,
        expectedPageRevision: frame.pageRevision,
        expectedPagesRevision: listed.pagesRevision,
      });
      assert.isFalse(yield* fs.exists(path.join(designDir, frame.pageId)));
      assert.deepStrictEqual((yield* canvas.listPages(root)).pages, []);

      const undone = yield* canvas.undo(root);
      assert.isTrue(undone.applied);
      assert.deepStrictEqual(
        { frame: yield* fs.readFileString(frameFile), page: yield* fs.readFileString(pageFile) },
        before,
      );
      assert.deepStrictEqual(
        (yield* canvas.listPages(root)).pages.map((page) => page.pageId),
        [frame.pageId],
      );
    }),
  ),
);

it.effect("frame events say who changed the frame, and an undo names the step it replays", () =>
  harness(({ root, canvas, createFrame, nextEvent }) =>
    Effect.gen(function* () {
      const frame = yield* createFrame;
      const ofFrame = (after: number) => (event: { frame: DesignFrameSnapshot }) =>
        event.frame.frameId === frame.frameId && event.frame.revision > after;
      const created = yield* nextEvent("frame", ofFrame(-1));
      assert.deepStrictEqual(created.change, { kind: "edit", actor: "agent", turnId: "turn-1" });

      yield* canvas.applyUserMutation(root, {
        scope: "frame",
        pageId: frame.pageId,
        frameId: frame.frameId,
        expectedRevision: frame.revision,
        mutationId: "lou-1",
        ops: [{ type: "setStyles", nodeId: "title", target: {}, set: { color: "red" } }],
      });
      const edited = yield* nextEvent("frame", ofFrame(frame.revision));
      assert.deepStrictEqual(edited.change, { kind: "edit", actor: "user" });

      yield* canvas.undo(root);
      const undone = yield* nextEvent("frame", ofFrame(edited.frame.revision));
      assert.deepStrictEqual(undone.change, { kind: "undo", actor: "user" });

      yield* canvas.undo(root);
      const turnUndone = yield* nextEvent("frame", ofFrame(undone.frame.revision));
      assert.deepStrictEqual(turnUndone.change, { kind: "undo", actor: "agent", turnId: "turn-1" });
    }),
  ),
);

it.effect("lists pages in pages.json order, then unlisted page folders by name", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* fs.makeTempDirectoryScoped({ prefix: "t3-design-canvas-" });
    const designDir = path.join(root, "design");
    for (const pageId of ["mid", "zeta", "beta", "alpha"]) {
      yield* fs.makeDirectory(path.join(designDir, pageId), { recursive: true });
      yield* fs.writeFileString(
        path.join(designDir, pageId, "page.json"),
        JSON.stringify({ version: 1, name: pageId, frames: [] }),
      );
    }
    yield* fs.writeFileString(
      path.join(designDir, "pages.json"),
      JSON.stringify({ version: 1, pages: ["zeta", "alpha"] }),
    );
    const listed = yield* DesignCanvas.DesignCanvas.use((canvas) => canvas.listPages(root)).pipe(
      Effect.provide(
        DesignCanvas.layer.pipe(
          Layer.provide(
            Layer.succeed(DesignTurns.DesignTurns, {
              currentTurn: () => Effect.succeed(null),
              activeTurnsIn: () => Effect.succeed([]),
              turnEnds: Stream.never,
            }),
          ),
        ),
      ),
    );
    assert.deepStrictEqual(
      listed.pages.map((page) => page.pageId),
      ["zeta", "alpha", "beta", "mid"],
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

const THEME_FILE = "src/index.css";
const THEME = `:root {
  --primary: oklch(0.205 0 0);
  --ring: oklch(0.708 0 0);
}

.dark {
  --primary: oklch(0.922 0 0);
}
`;
const themeFiles = { [THEME_FILE]: THEME };

it.effect("theme edits undo and redo byte for byte, refuse a stale revision, and retry once", () =>
  harness(
    ({ fs, path, root, canvas, nextEvent }) =>
      Effect.gen(function* () {
        const file = path.join(root, THEME_FILE);
        const read = yield* canvas.readTheme(root);
        assert.isFalse(read.confirmed);
        assert.deepStrictEqual(
          read.files.map((theme) => [theme.path, theme.origin]),
          [[THEME_FILE, "project"]],
        );
        const edit = {
          expectedRevision: read.revision,
          mutationId: "t-1",
          edits: [
            { type: "setValue", name: "--primary", mode: ".dark", value: "oklch(0.7 0.15 250)" },
            { type: "createToken", name: "--chart-4", value: "oklch(0.8 0.1 90)" },
          ] as const,
        };
        const first = yield* canvas.applyThemeEdit(root, user, edit);
        assert.deepStrictEqual(yield* canvas.applyThemeEdit(root, user, edit), first);
        assert.strictEqual(first.revision, read.revision + 1);
        const after = yield* fs.readFileString(file);
        assert.include(after, "--primary: oklch(0.7 0.15 250);");
        assert.include(after, "--chart-4: oklch(0.8 0.1 90);");

        // Other views get the change as splices on the text they hold.
        const event = yield* nextEvent("theme", (theme) => theme.revision === first.revision);
        assert.deepStrictEqual(event.change, { kind: "edit", actor: "user" });
        const applied = applySplices(THEME, event.splices?.[0]?.splices ?? []);
        assert.strictEqual(Result.isSuccess(applied) ? applied.success.text : null, after);

        const stale = yield* canvas
          .applyThemeEdit(root, user, { ...edit, mutationId: "t-2" })
          .pipe(Effect.flip);
        assert.strictEqual(stale._tag, "DesignStaleRevisionError");

        assert.isTrue((yield* canvas.undo(root)).applied);
        assert.strictEqual(yield* fs.readFileString(file), THEME);
        const undone = yield* nextEvent("theme", (theme) => theme.revision === first.revision + 1);
        assert.deepStrictEqual(undone.change, { kind: "undo", actor: "user" });
        yield* canvas.redo(root);
        assert.strictEqual(yield* fs.readFileString(file), after);
      }),
    themeFiles,
  ),
);

const frameUsing = (canvas: DesignCanvas.DesignCanvas["Service"], root: string, value: string) =>
  Effect.gen(function* () {
    const page = yield* canvas.createPage(root, user, { expectedPagesRevision: 0, name: "Home" });
    return yield* canvas.createFrame(root, user, {
      pageId: page.pageId,
      expectedPageRevision: page.pageRevision,
      name: "Hero",
      width: 800,
      height: "auto",
      html: `<style>[data-id="hero"] { color: ${value}; }</style><div data-id="hero"><p data-id="title">Hi</p></div>`,
    });
  });

it.effect(
  "a rename rewrites the theme, design.json and frames as one undo step, and lists code to fix",
  () =>
    harness(
      ({ fs, path, root, designDir, canvas, framePath }) =>
        Effect.gen(function* () {
          const frame = yield* frameUsing(canvas, root, "var(--primary)");
          const files = {
            theme: path.join(root, THEME_FILE),
            design: path.join(designDir, "design.json"),
            frame: framePath(frame.pageId, frame.frameId),
          };
          const before = {
            theme: yield* fs.readFileString(files.theme),
            design: yield* fs.readFileString(files.design),
            frame: yield* fs.readFileString(files.frame),
          };
          const { revision } = yield* canvas.readTheme(root);
          const result = yield* canvas.applyThemeEdit(root, agent, {
            expectedRevision: revision,
            edits: [{ type: "renameToken", name: "--primary", newName: "--brand" }],
          });
          assert.deepStrictEqual(result.codeFiles, ["src/button.tsx"]);
          assert.deepStrictEqual(
            result.framesChanged.map((changed) => changed.frameId),
            [frame.frameId],
          );
          assert.include(yield* fs.readFileString(files.frame), "var(--brand)");
          assert.include(yield* fs.readFileString(files.design), '"--brand"');
          assert.notInclude(yield* fs.readFileString(files.theme), "--primary");

          assert.isTrue((yield* canvas.undo(root)).applied);
          assert.deepStrictEqual(
            {
              theme: yield* fs.readFileString(files.theme),
              design: yield* fs.readFileString(files.design),
              frame: yield* fs.readFileString(files.frame),
            },
            before,
          );
        }),
      {
        ...themeFiles,
        "design/design.json": `${JSON.stringify({
          version: 1,
          collections: [{ id: "brand", name: "Brand", tokens: ["--primary", "--ring"] }],
        })}\n`,
        "src/button.tsx": 'export const style = { color: "var(--primary)" };\n',
        "src/other.tsx": 'export const style = { color: "var(--primary-foreground)" };\n',
      },
    ),
);

it.effect("refuses to delete a token frames use, unless it names a replacement", () =>
  harness(
    ({ fs, root, canvas, framePath }) =>
      Effect.gen(function* () {
        const frame = yield* frameUsing(canvas, root, "var(--primary)");
        const { revision } = yield* canvas.readTheme(root);
        const refused = yield* canvas
          .applyThemeEdit(root, agent, {
            expectedRevision: revision,
            edits: [{ type: "deleteToken", name: "--primary" }],
          })
          .pipe(Effect.flip);
        assert.strictEqual(refused._tag, "DesignTokenInUseError");
        assert.deepStrictEqual(refused._tag === "DesignTokenInUseError" ? refused.usages : [], [
          { pageId: frame.pageId, frameId: frame.frameId, nodeIds: ["hero"] },
        ]);

        const replaced = yield* canvas.applyThemeEdit(root, agent, {
          expectedRevision: revision,
          edits: [{ type: "deleteToken", name: "--primary", replaceWith: "--ring" }],
        });
        assert.strictEqual(replaced.revision, revision + 1);
        assert.include(
          yield* fs.readFileString(framePath(frame.pageId, frame.frameId)),
          "var(--ring)",
        );
      }),
    themeFiles,
  ),
);

it.effect("refuses edits to an installed design system; override writes the project's theme", () =>
  harness(
    ({ fs, path, root, canvas }) =>
      Effect.gen(function* () {
        const read = yield* canvas.readTheme(root);
        assert.deepStrictEqual(
          read.files.map(({ path: file, origin, packageName, packageVersion }) => ({
            file,
            origin,
            packageName,
            packageVersion,
          })),
          [
            {
              file: "node_modules/@acme/ui/theme.css",
              origin: "package",
              packageName: "@acme/ui",
              packageVersion: "2.1.0",
            },
            {
              file: THEME_FILE,
              origin: "project",
              packageName: undefined,
              packageVersion: undefined,
            },
          ],
        );
        const setBrand = {
          type: "setValue",
          name: "--brand",
          value: "oklch(0.5 0.2 140)",
        } as const;
        const refused = yield* canvas
          .applyThemeEdit(root, user, { expectedRevision: read.revision, edits: [setBrand] })
          .pipe(Effect.flip);
        assert.strictEqual(
          refused._tag === "DesignEditRejectedError" ? refused.code : null,
          "read_only",
        );

        yield* canvas.applyThemeEdit(root, user, {
          expectedRevision: read.revision,
          edits: [{ ...setBrand, override: true }],
        });
        assert.include(
          yield* fs.readFileString(path.join(root, THEME_FILE)),
          "--brand: oklch(0.5 0.2 140);",
        );
        assert.strictEqual(
          yield* fs.readFileString(path.join(root, "node_modules/@acme/ui/theme.css")),
          ":root {\n  --brand: oklch(0.6 0.2 30);\n}\n",
        );
      }),
    {
      [THEME_FILE]: `@import "@acme/ui/theme.css";\n\n${THEME}`,
      "node_modules/@acme/ui/package.json": '{ "name": "@acme/ui", "version": "2.1.0" }\n',
      "node_modules/@acme/ui/theme.css": ":root {\n  --brand: oklch(0.6 0.2 30);\n}\n",
    },
  ),
);

it.effect("a theme file changed on disk bumps the revision and tells clients to re-read", () =>
  harness(
    ({ fs, path, root, canvas, fileChanged, nextEvent }) =>
      Effect.gen(function* () {
        const { revision } = yield* canvas.readTheme(root);
        const file = path.join(root, THEME_FILE);
        const edited = THEME.replace("oklch(0.708 0 0)", "oklch(0.5 0 0)");
        yield* fs.writeFileString(file, edited);
        yield* fileChanged(file);
        const event = yield* nextEvent("theme", (theme) => theme.revision === revision + 1);
        assert.isUndefined(event.splices);
        const read = yield* canvas.readTheme(root);
        assert.strictEqual(read.revision, revision + 1);
        assert.strictEqual(read.files[0]?.text, edited);
        // The change is an undo step like any other, so earlier theme steps still undo in order.
        yield* canvas.undo(root);
        assert.strictEqual(yield* fs.readFileString(file), THEME);
      }),
    themeFiles,
  ),
);

it.effect("sets a mode on a node as the theme's class, and clears it again", () =>
  harness(
    ({ root, canvas }) =>
      Effect.gen(function* () {
        const frame = yield* frameUsing(canvas, root, "var(--primary)");
        const target = { pageId: frame.pageId, frameId: frame.frameId };
        const set = yield* canvas.setModes(root, agent, {
          ...target,
          expectedRevision: frame.revision,
          updates: [{ nodeIds: ["hero"], set: [".dark"] }],
        });
        assert.include(
          (yield* canvas.readFrame(root, target)).html ?? "",
          '<div data-id="hero" class="dark">',
        );
        yield* canvas.setModes(root, agent, {
          ...target,
          expectedRevision: set.revision,
          updates: [{ nodeIds: ["hero"], clear: [".dark"] }],
        });
        assert.notInclude((yield* canvas.readFrame(root, target)).html ?? "", "dark");
      }),
    themeFiles,
  ),
);
