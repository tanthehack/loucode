import type { DesignTokenEdit } from "@t3tools/contracts/designCanvas";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import type { CollectionOverride } from "./designFile.ts";
import { BRAND_CSS, LOUCODE_CSS, PLAIN_CSS, SHADCN_CSS } from "./fixtures/themes.ts";
import { parseTheme, type ThemeSource } from "./theme.ts";
import { applySplices, applyThemeMutation, planThemeEdits } from "./themeEdits.ts";

/** The edited text of a one-file theme, after checking the inverse restores it byte for byte. */
function edited(
  text: string,
  edits: ReadonlyArray<DesignTokenEdit>,
  overrides: ReadonlyArray<CollectionOverride> = [],
) {
  const theme = parseTheme([{ path: "theme.css", text }]);
  const { files } = Result.getOrThrow(planThemeEdits(theme, edits, overrides));
  expect(files.map((file) => file.path)).toEqual(["theme.css"]);
  const applied = Result.getOrThrow(applySplices(text, files[0]!.splices));
  expect(Result.getOrThrow(applySplices(applied.text, applied.inverse)).text).toBe(text);
  return applied.text;
}

function refusal(sources: string | ReadonlyArray<ThemeSource>, edit: DesignTokenEdit) {
  const theme = parseTheme(
    typeof sources === "string" ? [{ path: "theme.css", text: sources }] : sources,
  );
  const result = planThemeEdits(theme, [edit]);
  return Result.isFailure(result) ? [result.failure.reason, result.failure.subject] : "applied";
}

/** `text` with `find` replaced once, failing loudly if `find` isn't there. */
function replaced(text: string, find: string, replacement: string) {
  expect(text).toContain(find);
  return text.replace(find, replacement);
}

describe("setValue", () => {
  it("changes only the value text, in @theme inline and in a multi-line value", () => {
    expect(
      edited(LOUCODE_CSS, [
        { type: "setValue", name: "--shadow-composer", value: "0 8px 20px -12px rgb(0 0 0 / 30%)" },
        { type: "setValue", name: "--font-sans", value: '"Inter Variable", system-ui, sans-serif' },
      ]),
    ).toBe(
      replaced(
        replaced(
          LOUCODE_CSS,
          "--shadow-composer: 0 12px 28px -18px rgb(0 0 0 / 40%);",
          "--shadow-composer: 0 8px 20px -12px rgb(0 0 0 / 30%);",
        ),
        '--font-sans:\n    -apple-system, BlinkMacSystemFont, "Inter Variable", "Segoe UI", system-ui, sans-serif;',
        '--font-sans:\n    "Inter Variable", system-ui, sans-serif;',
      ),
    );
  });

  it("edits a mode value where it is, including inside a nested @variant dark", () => {
    expect(
      edited(LOUCODE_CSS, [
        {
          type: "setValue",
          name: "--app-scrollbar-thumb",
          mode: ".dark",
          value: "rgb(255 255 255 / 10%)",
        },
      ]),
    ).toBe(
      replaced(
        LOUCODE_CSS,
        "  @variant dark {\n    --app-scrollbar-thumb: rgb(255 255 255 / 8%);",
        "  @variant dark {\n    --app-scrollbar-thumb: rgb(255 255 255 / 10%);",
      ),
    );
  });

  it("adds a first mode value after the last token of its collection in that scope", () => {
    expect(
      edited(LOUCODE_CSS, [
        { type: "setValue", name: "--accent", mode: ".dark", value: "#ffffff0d" },
      ]),
    ).toBe(
      replaced(LOUCODE_CSS, "  --card: #1a1a1a;\n", "  --card: #1a1a1a;\n  --accent: #ffffff0d;\n"),
    );
  });

  it("keeps a prefers-color-scheme copy in step with its mode", () => {
    const after = edited(BRAND_CSS, [
      { type: "setValue", name: "--text", mode: ".dark", value: "#fafafa" },
      { type: "setValue", name: "--accent", mode: ".dark", value: "#5c8dff" },
    ]);
    expect(after).toBe(`:root {
  --surface: #ffffff;
  --text: #111111;
  --accent: #2f6fed;
}

[data-theme="brand"] {
  --accent: #e8590c;
}

[data-theme='ocean'] {
  --accent: #0b7285;
  --surface: #f1fbfc;
}

.dark {
  --surface: #121212;
  --text: #fafafa;
  --accent: #5c8dff;
}

@media (prefers-color-scheme: dark) {
  :root:not(.light) {
    --surface: #121212;
    --text: #fafafa;
    --accent: #5c8dff;
  }
}
`);
  });

  it("refuses unknown tokens and modes and values that would escape the declaration", () => {
    expect(refusal(SHADCN_CSS, { type: "setValue", name: "--nope", value: "red" })).toEqual([
      "token-missing",
      "--nope",
    ]);
    expect(
      refusal(SHADCN_CSS, { type: "setValue", name: "--ring", mode: ".hc", value: "red" }),
    ).toEqual(["mode-missing", ".hc"]);
    expect(
      refusal(SHADCN_CSS, { type: "setValue", name: "--ring", value: "red; } body { color: blue" }),
    ).toEqual(["invalid-value", "--ring"]);
  });
});

describe("clearValue", () => {
  it("removes the mode's own value with its line", () => {
    expect(
      edited(BRAND_CSS, [{ type: "clearValue", name: "--surface", mode: "[data-theme=ocean]" }]),
    ).toBe(
      replaced(
        BRAND_CSS,
        "  --accent: #0b7285;\n  --surface: #f1fbfc;\n",
        "  --accent: #0b7285;\n",
      ),
    );
  });
});

describe("createToken", () => {
  it("puts base and mode values after the last token of the collection in each scope", () => {
    expect(
      edited(SHADCN_CSS, [
        {
          type: "createToken",
          name: "--accent",
          value: "oklch(0.97 0 0)",
          modeValues: { ".dark": "oklch(0.269 0 0)" },
        },
      ]),
    ).toBe(
      replaced(
        replaced(
          SHADCN_CSS,
          "  --ring: oklch(0.708 0 0);\n",
          "  --ring: oklch(0.708 0 0);\n  --accent: oklch(0.97 0 0);\n",
        ),
        "  --ring: oklch(0.556 0 0);\n",
        "  --ring: oklch(0.556 0 0);\n  --accent: oklch(0.269 0 0);\n",
      ),
    );
  });

  it("puts a Tailwind-namespaced token in @theme and honours a chosen collection", () => {
    expect(
      edited(SHADCN_CSS, [
        { type: "createToken", name: "--radius-xl", value: "calc(var(--radius) + 4px)" },
      ]),
    ).toBe(
      replaced(
        SHADCN_CSS,
        "  --radius-lg: var(--radius);\n",
        "  --radius-lg: var(--radius);\n  --radius-xl: calc(var(--radius) + 4px);\n",
      ),
    );
    expect(
      edited(SHADCN_CSS, [
        { type: "createToken", name: "--chart-4", value: "oklch(0.8 0.1 90)", collection: "chart" },
      ]),
    ).toBe(
      replaced(
        SHADCN_CSS,
        "  --chart-3: oklch(0.398 0.07 227.392);\n",
        "  --chart-3: oklch(0.398 0.07 227.392);\n  --chart-4: oklch(0.8 0.1 90);\n",
      ),
    );
  });

  it("ends the base block when the collection is new, and adds :root when there is none", () => {
    expect(edited(PLAIN_CSS, [{ type: "createToken", name: "--motion", value: "200ms" }])).toBe(
      replaced(
        PLAIN_CSS,
        "  --focus: var(--brand) !important;\n",
        "  --focus: var(--brand) !important;\n  --motion: 200ms;\n",
      ),
    );
    expect(
      edited(".card { color: red; }\n", [{ type: "createToken", name: "--gap", value: "4px" }]),
    ).toBe(".card { color: red; }\n\n:root {\n  --gap: 4px;\n}\n");
    expect(refusal(SHADCN_CSS, { type: "createToken", name: "--ring", value: "red" })).toEqual([
      "token-exists",
      "--ring",
    ]);
  });
});

describe("renameToken", () => {
  it("renames declarations and references, not tokens that only share the prefix", () => {
    expect(
      edited(SHADCN_CSS, [{ type: "renameToken", name: "--primary", newName: "--brand" }]),
    ).toBe(
      SHADCN_CSS.replace("var(--primary);", "var(--brand);")
        .replace("  --primary: oklch(0.205 0 0);", "  --brand: oklch(0.205 0 0);")
        .replace("  --primary: oklch(0.922 0 0);", "  --brand: oklch(0.922 0 0);"),
    );
  });

  it("takes Tailwind's companion tokens along and leaves comments alone", () => {
    const text =
      "/* --text-2xs is 11px */\n@theme { --text-2xs: 11px; --text-2xs--line-height: 1.4; }\n";
    expect(
      edited(text, [{ type: "renameToken", name: "--text-2xs", newName: "--text-micro" }]),
    ).toBe(
      "/* --text-2xs is 11px */\n@theme { --text-micro: 11px; --text-micro--line-height: 1.4; }\n",
    );
    expect(
      refusal(SHADCN_CSS, { type: "renameToken", name: "--ring", newName: "--border" }),
    ).toEqual(["token-exists", "--border"]);
  });
});

describe("deleteToken", () => {
  it("refuses while another token points at it, unless given a replacement", () => {
    expect(refusal(SHADCN_CSS, { type: "deleteToken", name: "--ring" })).toEqual([
      "aliased",
      "--color-ring",
    ]);
    const after = edited(SHADCN_CSS, [
      { type: "deleteToken", name: "--ring", replaceWith: "--border" },
    ]);
    expect(after).toBe(
      SHADCN_CSS.replace("--color-ring: var(--ring);", "--color-ring: var(--border);")
        .replace("\n  --ring: oklch(0.708 0 0);", "")
        .replace("\n  --ring: oklch(0.556 0 0);", ""),
    );
  });

  it("removes every declaration with its line", () => {
    expect(edited(PLAIN_CSS, [{ type: "deleteToken", name: "--line" }])).toBe(
      replaced(PLAIN_CSS, "\n  --line: 1.5;", ""),
    );
  });
});

describe("aliases", () => {
  it("makes an alias, refusing a loop, and detaches one to the value it resolves to", () => {
    expect(
      edited(SHADCN_CSS, [
        { type: "setAlias", name: "--ring", mode: ".dark", target: "--primary" },
      ]),
    ).toBe(replaced(SHADCN_CSS, "--ring: oklch(0.556 0 0);", "--ring: var(--primary);"));
    expect(
      refusal(SHADCN_CSS, { type: "setAlias", name: "--primary", target: "--color-primary" }),
    ).toEqual(["alias-cycle", "--color-primary"]);
    expect(edited(SHADCN_CSS, [{ type: "detachAlias", name: "--color-primary" }])).toBe(
      replaced(
        SHADCN_CSS,
        "--color-primary: var(--primary);",
        "--color-primary: oklch(0.205 0 0);",
      ),
    );
    expect(refusal(SHADCN_CSS, { type: "detachAlias", name: "--primary" })).toEqual([
      "not-an-alias",
      "--primary",
    ]);
  });
});

describe("modes", () => {
  it("adds an empty scope beside the others, which later edits in the same batch fill", () => {
    expect(
      edited(SHADCN_CSS, [
        { type: "addMode", mode: "[data-theme=brand]" },
        {
          type: "setValue",
          name: "--primary",
          mode: "[data-theme=brand]",
          value: "oklch(0.6 0.2 30)",
        },
      ]),
    ).toBe(
      replaced(
        SHADCN_CSS,
        "  --chart-1: oklch(0.488 0.243 264.376);\n}\n",
        '  --chart-1: oklch(0.488 0.243 264.376);\n}\n\n[data-theme="brand"] {\n  --primary: oklch(0.6 0.2 30);\n}\n',
      ),
    );
    expect(edited(PLAIN_CSS, [{ type: "addMode", mode: ".dark" }])).toBe(
      replaced(PLAIN_CSS, "!important;\n}\n", "!important;\n}\n\n.dark {\n}\n"),
    );
  });

  it("writes a new scope in the form its siblings use", () => {
    expect(edited(LOUCODE_CSS, [{ type: "addMode", mode: ".contrast" }])).toBe(
      replaced(
        LOUCODE_CSS,
        "  --dialog-shadow: 0 16px 40px #000000a0;\n}\n",
        "  --dialog-shadow: 0 16px 40px #000000a0;\n}\n\n:root.contrast {\n}\n",
      ),
    );
  });

  it("removes a mode's blocks, refusing a block whose selector also styles something else", () => {
    expect(edited(BRAND_CSS, [{ type: "removeMode", mode: "[data-theme=ocean]" }])).toBe(
      replaced(
        BRAND_CSS,
        "\n\n[data-theme='ocean'] {\n  --accent: #0b7285;\n  --surface: #f1fbfc;\n}",
        "",
      ),
    );
    expect(refusal(LOUCODE_CSS, { type: "removeMode", mode: ".dark" })).toEqual([
      "shared-scope",
      ":root.dark, :root.black-chrome [data-chrome-scope]",
    ]);
    expect(refusal(SHADCN_CSS, { type: "addMode", mode: ".dark" })).toEqual([
      "mode-exists",
      ".dark",
    ]);
  });
});

describe("read-only design systems", () => {
  const sources: ReadonlyArray<ThemeSource> = [
    {
      path: "node_modules/@acme/ui/theme.css",
      text: ":root {\n  --accent: blue;\n}\n",
      readOnly: true,
    },
    { path: "src/theme.css", text: ":root {\n  --page: white;\n}\n" },
  ];

  it("refuses to edit an installed theme, and writes an override into the project's", () => {
    expect(refusal(sources, { type: "setValue", name: "--accent", value: "red" })).toEqual([
      "read-only",
      "--accent",
    ]);
    expect(refusal(sources, { type: "renameToken", name: "--accent", newName: "--brand" })).toEqual(
      ["read-only", "--accent"],
    );
    const { files, theme } = Result.getOrThrow(
      planThemeEdits(parseTheme(sources), [
        { type: "setValue", name: "--accent", value: "red", override: true },
      ]),
    );
    expect(files).toEqual([
      { path: "src/theme.css", splices: [{ at: 24, remove: "", insert: "\n  --accent: red;" }] },
    ]);
    expect(theme.tokens.get("--accent")?.values.get(null)?.value).toBe("red");
  });
});

describe("applyThemeMutation", () => {
  const state = { revision: 3, texts: new Map([["theme.css", ":root { --a: 1px; }"]]) };
  const mutation = {
    expectedRevision: 3,
    mutationId: "m1",
    actor: { kind: "user" as const },
    files: [
      { path: "theme.css", splices: [{ at: 13, remove: "1px", insert: "2px" }] },
      {
        path: "design/design.json",
        splices: [{ at: 0, remove: "", insert: '{ "version": 1 }\n' }],
      },
    ],
  };

  it("applies every file's splices and returns an inverse that restores them", () => {
    const { state: next, applied } = Result.getOrThrow(applyThemeMutation(state, mutation));
    expect(next.revision).toBe(4);
    expect(next.texts.get("theme.css")).toBe(":root { --a: 2px; }");
    const undone = Result.getOrThrow(
      applyThemeMutation(next, {
        ...mutation,
        mutationId: "m2",
        expectedRevision: 4,
        files: applied.inverse,
      }),
    );
    expect(undone.state.texts.get("theme.css")).toBe(":root { --a: 1px; }");
    expect(undone.state.texts.get("design/design.json")).toBe("");
  });

  it("refuses a stale revision and text that changed under the splices", () => {
    const stale = applyThemeMutation(state, { ...mutation, expectedRevision: 2 });
    expect(Result.isFailure(stale) && stale.failure._tag).toBe("DesignStaleRevisionError");
    const moved = applyThemeMutation(
      { revision: 3, texts: new Map([["theme.css", ":root { --a: 9px; }"]]) },
      mutation,
    );
    expect(
      Result.isFailure(moved) && moved.failure._tag === "ThemeEditError" && moved.failure.reason,
    ).toBe("text-mismatch");
  });
});
