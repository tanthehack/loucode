import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { resolveThemeFiles } from "./themeFiles.ts";

const TOKENS = ":root {\n  --primary: oklch(0.2 0 0);\n  --ring: oklch(0.7 0 0);\n}\n";

// A monorepo: the web app's theme imports a workspace design system, Tailwind and a local file;
// another app has a smaller theme of its own.
const CHECKOUT: Readonly<Record<string, string>> = {
  "package.json": '{ "name": "acme", "workspaces": ["apps/*", "packages/*"] }\n',
  "apps/web/package.json": '{ "name": "@acme/web" }\n',
  "apps/web/src/index.css": `@import "tailwindcss";
@import "@acme/brand/tokens.css";
@import "./extra.css";

:root {
  --surface: #fff;
  --text: #111;
  --muted: #666;
}
.dark {
  --surface: #111;
}
`,
  "apps/web/src/extra.css": ":root {\n  --gap: 8px;\n}\n",
  "apps/docs/package.json": '{ "name": "@acme/docs" }\n',
  "apps/docs/src/index.css": ":root {\n  --docs-width: 70ch;\n}\n",
  "packages/brand/package.json": '{ "name": "@acme/brand", "version": "0.3.0" }\n',
  "packages/brand/tokens.css": TOKENS,
  "node_modules/tailwindcss/package.json": '{ "name": "tailwindcss", "version": "4.1.0" }\n',
  "node_modules/tailwindcss/index.css": "@theme default {\n  --color-red-500: red;\n}\n",
};

const withCheckout = <A, E>(
  test: (root: string) => Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* fs.makeTempDirectoryScoped({ prefix: "t3-design-theme-" });
    for (const [file, text] of Object.entries(CHECKOUT)) {
      yield* fs.makeDirectory(path.dirname(path.join(root, file)), { recursive: true });
      yield* fs.writeFileString(path.join(root, file), text);
    }
    return yield* test(root);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

it.effect("finds the main theme and the theme files it imports, in cascade order", () =>
  withCheckout((root) =>
    Effect.gen(function* () {
      const found = yield* resolveThemeFiles(root, null);
      assert.isFalse(found.confirmed);
      assert.deepStrictEqual(found.files, [
        {
          path: "packages/brand/tokens.css",
          origin: "workspace-package",
          packageName: "@acme/brand",
          packageVersion: "0.3.0",
        },
        { path: "apps/web/src/extra.css", origin: "project" },
        { path: "apps/web/src/index.css", origin: "project" },
      ]);
    }),
  ),
);

it.effect("classifies the theme files design.json lists, and counts them as confirmed", () =>
  withCheckout((root) =>
    Effect.gen(function* () {
      const listed = yield* resolveThemeFiles(root, {
        version: 1,
        themes: [
          "node_modules/tailwindcss/index.css",
          "packages/brand/tokens.css",
          "apps/web/src/index.css",
        ],
      });
      assert.isTrue(listed.confirmed);
      assert.deepStrictEqual(listed.files, [
        {
          path: "node_modules/tailwindcss/index.css",
          origin: "package",
          packageName: "tailwindcss",
          packageVersion: "4.1.0",
        },
        {
          path: "packages/brand/tokens.css",
          origin: "workspace-package",
          packageName: "@acme/brand",
          packageVersion: "0.3.0",
        },
        { path: "apps/web/src/index.css", origin: "project" },
      ]);
    }),
  ),
);
