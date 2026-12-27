import { describe, expect, it } from "vite-plus/test";

import { BRAND_CSS, LOUCODE_CSS, PLAIN_CSS, SHADCN_CSS } from "./fixtures/themes.ts";
import { parseTheme, resolveToken, themeTokenType, type Theme } from "./theme.ts";

const theme = (text: string, path = "theme.css") => parseTheme([{ path, text }]);

const valueOf = (parsed: Theme, name: string, mode: string | null = null) =>
  parsed.tokens.get(name)?.values.get(mode)?.value;

describe("parseTheme", () => {
  it("reads loucode's theme: @theme, @theme inline, a nested @variant dark and a shared dark scope", () => {
    const parsed = theme(LOUCODE_CSS);

    expect(valueOf(parsed, "--font-mono")).toBe(
      'ui-monospace, "SF Mono", "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace',
    );
    expect(valueOf(parsed, "--color-accent")).toBe("var(--accent)");
    expect(valueOf(parsed, "--text-2xs--line-height")).toBe("calc(1 / 0.6875)");
    expect(valueOf(parsed, "--app-scrollbar-thumb", ".dark")).toBe("rgb(255 255 255 / 8%)");
    expect(valueOf(parsed, "--background", ".dark")).toBe("#151515");
    // `@variant sm` is a breakpoint, not a mode: the base keeps its own value.
    expect(valueOf(parsed, "--type-title")).toBe("1.5rem");

    // `.wco` only sets a variable of its own, so it isn't a mode.
    expect(parsed.groups.map((group) => [group.key, group.colorScheme])).toEqual([[".dark", true]]);
    const darkBlocks = parsed.blocks.filter((block) => block.mode === ".dark");
    expect(darkBlocks.map((block) => [block.prelude, block.nested, block.shared])).toEqual([
      ["@variant dark", true, false],
      [":root.dark, :root.black-chrome [data-chrome-scope]", false, true],
    ]);
    expect(parsed.issues.map((issue) => [issue.code, issue.line])).toEqual([
      ["conditional-value", 29],
      ["unrecognised-scope", 102],
      ["unrecognised-scope", 111],
      ["unrecognised-scope", 39],
    ]);
  });

  it("points every declaration's spans at its own text, leaving `!important` outside the value", () => {
    for (const text of [LOUCODE_CSS, SHADCN_CSS, PLAIN_CSS, BRAND_CSS]) {
      for (const token of theme(text).tokens.values()) {
        for (const declaration of token.declarations) {
          expect(text.slice(declaration.valueStart, declaration.valueEnd)).toBe(declaration.value);
          expect(text.slice(declaration.start, declaration.end)).toMatch(
            new RegExp(`^${token.name}\\s*:[\\s\\S]*;$`),
          );
        }
      }
    }
    expect(valueOf(theme(PLAIN_CSS), "--focus")).toBe("var(--brand)");
  });

  it("files a prefers-color-scheme block under the mode it copies and reports a differing value", () => {
    const parsed = theme(BRAND_CSS);

    expect(parsed.groups.map((group) => [group.key, group.modes.map((mode) => mode.key)])).toEqual([
      ["[data-theme]", ["[data-theme=brand]", "[data-theme=ocean]"]],
      [".dark", [".dark"]],
    ]);
    const text = parsed.tokens.get("--text")!;
    expect(text.values.get(".dark")?.value).toBe("#f1f1f1");
    expect(
      text.declarations.filter((declaration) => declaration.mirror).map((d) => d.value),
    ).toEqual(["#eeeeee"]);
    expect(parsed.issues).toEqual([
      {
        code: "mirror-differs",
        message: "`--text` is `#eeeeee` here but `#f1f1f1` in `.dark`.",
        path: "theme.css",
        line: 24,
      },
    ]);
  });

  it("makes prefers-color-scheme a mode of its own when no class or attribute names dark", () => {
    const parsed = theme(`:root { --bg: white; }
@media (prefers-color-scheme: dark) {
  :root { --bg: black; }
}
:root { @variant dark { --fg: white; } }`);

    expect(parsed.groups).toEqual([
      {
        key: "(prefers-color-scheme)",
        label: "color scheme",
        kind: "media",
        attribute: null,
        colorScheme: true,
        modes: [
          {
            key: "(prefers-color-scheme: dark)",
            group: "(prefers-color-scheme)",
            label: "dark",
            kind: "media",
            selector: null,
          },
        ],
      },
    ]);
    expect(valueOf(parsed, "--bg", "(prefers-color-scheme: dark)")).toBe("black");
    expect(valueOf(parsed, "--fg", "(prefers-color-scheme: dark)")).toBe("white");
  });

  it("lets a later file win, and a plain rule win over @theme wherever it is", () => {
    const parsed = parseTheme([
      {
        path: "node_modules/@acme/ui/theme.css",
        text: "@theme { --color-brand: red; --radius-md: 4px; }",
        readOnly: true,
      },
      { path: "src/theme.css", text: ":root { --radius-md: 6px; }\n@theme { --radius-md: 8px; }" },
    ]);

    const radius = parsed.tokens.get("--radius-md")!;
    expect(radius.values.get(null)).toMatchObject({ value: "6px", path: "src/theme.css" });
    expect(radius.declarations.map((declaration) => declaration.value)).toEqual([
      "4px",
      "6px",
      "8px",
    ]);
    expect(parsed.blocks[0]).toMatchObject({ readOnly: true, kind: "theme" });
  });

  it("reads @layer, :host, unquoted attributes and nested &.dark, and reports what it leaves", () => {
    const parsed = theme(`@layer base {
  :root, :host { --gap: 4px; }
  [data-density=compact] { --gap: 2px; }
}
:root {
  &.dark { --gap: 3px; }
  &:hover { --gap: 9px; }
}
@theme {
  --color-*: initial;
  --color-ink: black;
}
:root { --a\\.b: 1px; }
@media (width >= 40rem) { :root { --gap: 8px; } }
.card .title { --gap: 1px; }
.card { color: red; }`);

    expect(valueOf(parsed, "--gap")).toBe("4px");
    expect(valueOf(parsed, "--gap", "[data-density=compact]")).toBe("2px");
    expect(valueOf(parsed, "--gap", ".dark")).toBe("3px");
    expect(parsed.issues.map((issue) => [issue.code, issue.line])).toEqual([
      ["conditional-value", 7],
      ["namespace-reset", 10],
      ["unsupported-name", 13],
      ["conditional-value", 14],
      ["unrecognised-scope", 15],
    ]);
  });

  it("follows aliases in a mode, falls back to the base, and stops on a loop", () => {
    const parsed = theme(SHADCN_CSS);
    expect(resolveToken(parsed, "--color-primary", ".dark")).toEqual({
      value: "oklch(0.922 0 0)",
      chain: ["--color-primary", "--primary"],
    });
    expect(resolveToken(parsed, "--color-chart-2", ".dark")?.value).toBe(
      "oklch(0.6 0.118 184.704)",
    );
    expect(themeTokenType(parsed, "--color-primary")).toBe("color");

    const looped = theme(":root { --a: var(--b); --b: var(--a); --c: var(--missing, 2px); }");
    expect(resolveToken(looped, "--a", null)).toBeNull();
    expect(resolveToken(looped, "--c", null)?.value).toBe("2px");
  });
});
