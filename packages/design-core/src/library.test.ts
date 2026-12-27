import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { parseFrameFile, serializeFrameFile } from "./frameFile.ts";
import {
  breakingTokens,
  compareVersions,
  diffThemes,
  framesUsingTokens,
  nextVersion,
  planTokenReplacements,
  releaseTag,
  suggestReleaseBump,
  suggestedReplacements,
} from "./library.ts";
import { DESIGN_SYSTEM_V1_4_CSS, DESIGN_SYSTEM_V2_0_CSS } from "./fixtures/themes.ts";
import { applyFrameOps } from "./ops.ts";
import { parseTheme } from "./theme.ts";

const theme = (text: string) => parseTheme([{ path: "theme.css", text }]);
const before = theme(DESIGN_SYSTEM_V1_4_CSS);
const after = theme(DESIGN_SYSTEM_V2_0_CSS);

describe("diffThemes", () => {
  it("lists renames, removals, additions and per-mode changes, ignoring changes a rename explains", () => {
    const diff = diffThemes(before, after);
    expect(diff.renamed).toEqual([
      { from: "--primary", to: "--brand", collection: "Colour", source: "values", changes: [] },
    ]);
    expect(diff.removed.map((token) => token.name)).toEqual([
      "--radius-xl",
      "--text-xs",
      "--text-xs--line-height",
    ]);
    expect(diff.added).toEqual([
      {
        name: "--brand-soft",
        collection: "Colour",
        values: { base: "oklch(0.93 0.03 250)" },
      },
      { name: "--text-sm", collection: "Text", values: { base: "0.875rem" } },
      { name: "--text-sm--line-height", collection: "Text", values: { base: "1.25rem" } },
    ]);
    // `--accent`'s base only gained spaces, and `--ring: var(--brand)` follows the rename.
    expect(diff.changed).toEqual([
      {
        name: "--accent",
        collection: "Colour",
        changes: [
          {
            mode: ".dark",
            before: "oklch(0.269 0 0)",
            after: "oklch(0.3 0.02 250)",
            kind: "value",
          },
        ],
      },
      {
        name: "--ring",
        collection: "Colour",
        changes: [{ mode: ".dark", before: null, after: "var(--accent)", kind: "alias" }],
      },
      {
        name: "--radius-lg",
        collection: "Radius",
        changes: [{ mode: null, before: "0.625rem", after: "0.75rem", kind: "value" }],
      },
    ]);
    expect(diff.modes).toEqual({ added: [], removed: [".sepia"] });
  });

  it("takes renames from the changelog, keeping value changes, and skips pairs it can't tell apart", () => {
    const old = theme(":root { --a: 1px; --b: 1px; --c: red; }");
    const next = theme(":root { --x: 1px; --y: 1px; --z: blue; }");
    const diff = diffThemes(old, next, { renameHints: new Map([["--c", "--z"]]) });
    expect(diff.renamed).toEqual([
      {
        from: "--c",
        to: "--z",
        collection: "Colour",
        source: "changelog",
        changes: [{ mode: null, before: "red", after: "blue", kind: "value" }],
      },
    ]);
    expect(diff.removed.map((token) => token.name)).toEqual(["--a", "--b"]);
    expect(diff.added.map((token) => token.name)).toEqual(["--x", "--y"]);
  });

  it("marks what the project's own theme sets, since its value wins", () => {
    const project = theme(
      ":root { --accent: white; --radius-xl: 2rem; }\n.dark { --accent: hotpink; }",
    );
    const diff = diffThemes(before, after, { project });
    expect(diff.changed.find((token) => token.name === "--accent")?.changes[0]?.overridden).toBe(
      true,
    );
    expect(diff.removed.find((token) => token.name === "--radius-xl")?.overridden).toBe(true);
    expect(breakingTokens(diff)).toEqual(["--text-xs", "--text-xs--line-height", "--primary"]);
  });
});

describe("releases", () => {
  it.each([
    [DESIGN_SYSTEM_V1_4_CSS, DESIGN_SYSTEM_V2_0_CSS, "major"],
    [":root { --a: 1px; }", ":root { --a: 1px; --b: 2px; }", "minor"],
    [":root { --a: 1px; }", ":root { --a: 2px; }", "patch"],
    [":root { --a: 1px; }", ":root {\n  --a:  1px;\n}", null],
  ] as const)("suggests a bump from the token changes", (old, next, bump) => {
    expect(suggestReleaseBump(diffThemes(theme(old), theme(next)))).toBe(bump);
  });

  it.each([
    ["1.4.0", "major", "2.0.0"],
    ["1.4.0", "minor", "1.5.0"],
    ["1.4.0", "patch", "1.4.1"],
    ["0.9.3", "major", "1.0.0"],
    ["2.0.0-beta.2", "major", "2.0.0"],
    ["1.5.0-rc.1", "minor", "1.5.0"],
    ["1.5.1-rc.1", "minor", "1.6.0"],
    ["1.4.1-rc.1", "patch", "1.4.1"],
    ["latest", "patch", null],
  ] as const)("bumps %s by %s to %s", (current, bump, next) => {
    expect(nextVersion(current, bump)).toBe(next);
  });

  it("orders versions as semver does", () => {
    const sorted = [
      "2.0.0",
      "1.10.0",
      "2.0.0-rc.1",
      "1.9.9",
      "2.0.0-beta.10",
      "2.0.0-beta.2",
    ].toSorted(compareVersions);
    expect(sorted).toEqual([
      "1.9.9",
      "1.10.0",
      "2.0.0-beta.2",
      "2.0.0-beta.10",
      "2.0.0-rc.1",
      "2.0.0",
    ]);
  });

  it("names the tag from the pattern, or the default for the checkout or a workspace package", () => {
    expect(releaseTag(undefined, "@acme/design", "2.0.0", true)).toBe("v2.0.0");
    expect(releaseTag(undefined, "@acme/design", "2.0.0", false)).toBe("@acme/design@2.0.0");
    expect(releaseTag("design-{version}", "@acme/design", "2.0.0", false)).toBe("design-2.0.0");
  });
});

const FRAME = `<style>
[data-id="root"] {
  background: var(--primary);
  border-radius: var(--radius-xl);
}
[data-id="label"] {
  font-size: var(--text-xs);
  line-height: var(--text-xs--line-height);
  color: var(--accent);
}
</style>
<main data-id="root">
  <p data-id="label">Hi</p>
</main>
`;

describe("planTokenReplacements", () => {
  const doc = Result.getOrThrow(parseFrameFile(FRAME)).doc;
  const frames = [{ pageId: "home", frameId: "hero", doc }];
  const diff = diffThemes(before, after);
  const available = (name: string) => after.tokens.has(name);

  it("pre-fills renames and changelog replacements that will exist", () => {
    const hints = new Map([
      ["--radius-xl", "--radius-lg"],
      ["--text-xs", "--text-tiny"],
    ]);
    expect(suggestedReplacements(diff, hints, available)).toEqual({
      "--radius-xl": "--radius-lg",
      "--primary": "--brand",
    });
  });

  it("says which frames each changed token touches", () => {
    expect(framesUsingTokens(frames, ["--accent", "--brand-soft"])).toEqual(
      new Map([
        ["--accent", [{ pageId: "home", frameId: "hero", nodeIds: ["label"] }]],
        ["--brand-soft", []],
      ]),
    );
  });

  it("lists breaking tokens frames still use and replacements that can't apply", () => {
    const plan = planTokenReplacements({
      diff,
      replacements: { "--primary": "--brand", "--accent": "--brand", "--text-xs": "--text-tiny" },
      available,
      frames,
    });
    expect(plan.unmapped).toEqual([
      { name: "--radius-xl", usages: [{ pageId: "home", frameId: "hero", nodeIds: ["root"] }] },
      { name: "--text-xs", usages: [{ pageId: "home", frameId: "hero", nodeIds: ["label"] }] },
      {
        name: "--text-xs--line-height",
        usages: [{ pageId: "home", frameId: "hero", nodeIds: ["label"] }],
      },
    ]);
    expect(plan.invalid).toEqual([
      { from: "--accent", to: "--brand", reason: "not-breaking" },
      { from: "--text-xs", to: "--text-tiny", reason: "missing-target" },
    ]);
  });

  it("rewrites frames to the replacements in one set of ops, companions included", () => {
    const plan = planTokenReplacements({
      diff,
      replacements: {
        "--primary": "--brand",
        "--radius-xl": "--radius-lg",
        "--text-xs": "--text-sm",
      },
      available,
      frames,
    });
    expect(plan.unmapped).toEqual([]);
    expect(plan.frames.map((frame) => frame.frameId)).toEqual(["hero"]);
    const { doc: next, inverse } = Result.getOrThrow(applyFrameOps(doc, plan.frames[0]!.ops));
    const html = serializeFrameFile(next!);
    expect(html).toContain("background: var(--brand);\n  border-radius: var(--radius-lg);");
    expect(html).toContain(
      "font-size: var(--text-sm);\n  line-height: var(--text-sm--line-height);\n  color: var(--accent);",
    );
    expect(serializeFrameFile(Result.getOrThrow(applyFrameOps(next, inverse)).doc!)).toBe(
      serializeFrameFile(doc),
    );
  });
});
