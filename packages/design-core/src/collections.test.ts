import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { themeCollections } from "./collections.ts";
import { decodeDesignFile, encodeDesignFile, renameTokenInDesignFile } from "./designFile.ts";
import { LOUCODE_CSS, SHADCN_CSS } from "./fixtures/themes.ts";
import { parseTheme } from "./theme.ts";

const shadcn = parseTheme([{ path: "app.css", text: SHADCN_CSS }]);
const summary = (collections: ReturnType<typeof themeCollections>) =>
  collections.map((collection) => [collection.id, collection.name, collection.tokens.length]);

describe("themeCollections", () => {
  it("groups by Tailwind namespace, then a shared prefix, then type", () => {
    expect(summary(themeCollections(shadcn))).toEqual([
      ["radius", "Radius", 4],
      ["color", "Colour", 15],
      ["chart", "Chart", 3],
    ]);
    const loucode = themeCollections(parseTheme([{ path: "index.css", text: LOUCODE_CSS }]));
    expect(loucode.find((collection) => collection.id === "sidebar")?.tokens).toEqual([
      "--sidebar-content-inset",
      "--sidebar-row-content-inset",
      "--sidebar-icon-control-inset",
    ]);
  });

  it("puts override collections first, moves their tokens, and renames an automatic one", () => {
    const collections = themeCollections(shadcn, [
      { id: "brand", name: "Brand", tokens: ["--primary", "--primary-foreground", "--gone"] },
      { id: "empty" },
      { id: "chart", name: "Charts" },
    ]);
    expect(summary(collections)).toEqual([
      ["brand", "Brand", 2],
      ["empty", "Empty", 0],
      ["chart", "Charts", 3],
      ["radius", "Radius", 4],
      ["color", "Colour", 13],
    ]);
    expect(collections.map((collection) => collection.automatic)).toEqual([
      false,
      false,
      false,
      true,
      true,
    ]);
  });
});

describe("design.json", () => {
  it("round-trips, keeps library settings and refuses unknown keys", () => {
    const text = `{
  "version": 1,
  "themes": ["apps/web/src/index.css", "node_modules/@acme/ui/theme.css"],
  "collections": [{ "id": "brand", "tokens": ["--primary"] }],
  "library": { "tag": "{name}@{version}", "changelog": "CHANGELOG.md" }
}`;
    const file = Result.getOrThrow(decodeDesignFile(text));
    expect(Result.getOrThrow(decodeDesignFile(encodeDesignFile(file)))).toEqual(file);
    expect(Result.isFailure(decodeDesignFile('{ "version": 1, "extra": true }'))).toBe(true);
    expect(Result.isFailure(decodeDesignFile('{ "version": 1, "library": { "tag": "v1" } }'))).toBe(
      true,
    );
    expect(
      Result.isFailure(decodeDesignFile('{ "version": 1, "themes": ["../outside.css"] }')),
    ).toBe(true);
  });

  it("follows a rename and drops a deleted token from overrides", () => {
    const file = { version: 1, collections: [{ id: "brand", tokens: ["--a", "--b"] }] } as const;
    expect(renameTokenInDesignFile(file, "--a", "--z").collections?.[0]?.tokens).toEqual([
      "--z",
      "--b",
    ]);
    expect(renameTokenInDesignFile(file, "--a", null).collections?.[0]?.tokens).toEqual(["--b"]);
  });
});
