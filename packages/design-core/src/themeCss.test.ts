import { describe, expect, it } from "vite-plus/test";

import { BRAND_CSS, SHADCN_CSS } from "./fixtures/themes.ts";
import { parseTheme } from "./theme.ts";
import { emitThemeCss } from "./themeCss.ts";

const theme = (text: string) => parseTheme([{ path: "theme.css", text }]);

describe("emitThemeCss", () => {
  it("turns each mode into a rule on its class or attribute and drops the prefers-color-scheme copy", () => {
    expect(emitThemeCss(theme(BRAND_CSS), "canvas")).toBe(`:host {
  --lc-surface: #ffffff;
  --lc-text: #111111;
  --lc-accent: #2f6fed;
}
[data-theme="brand"] {
  --lc-accent: #e8590c;
}
[data-theme="ocean"] {
  --lc-surface: #f1fbfc;
  --lc-accent: #0b7285;
}
.dark {
  --lc-surface: #121212;
  --lc-text: #f1f1f1;
}`);
  });

  it("declares values built from other tokens again on mode elements, unless the mode sets them", () => {
    const css = emitThemeCss(
      theme(`@theme inline { --color-bg: var(--bg); --color-ring: var(--ring); }
:root { --bg: white; --ring: var(--bg); }
.dark { --bg: black; --ring: gray; }`),
      "document",
    );
    expect(css).toBe(`:root {
  --color-bg: var(--bg);
  --color-ring: var(--ring);
  --bg: white;
  --ring: var(--bg);
}
.dark {
  --color-bg: var(--bg);
  --color-ring: var(--ring);
}
.dark {
  --bg: black;
  --ring: gray;
}`);
    expect(emitThemeCss(theme(SHADCN_CSS), "canvas")).toContain(
      ".dark {\n  --lc-radius-sm: calc(var(--lc-radius) - 4px);",
    );
  });

  it("keeps a prefers-color-scheme-only mode as a media query, or pins it on or off", () => {
    const system = theme(
      ":root { --bg: #fff; } @media (prefers-color-scheme: dark) { :root { --bg: #000; } }",
    );
    expect(emitThemeCss(system, "canvas", { media: [] })).toBe(":host {\n  --lc-bg: #fff;\n}");
    expect(emitThemeCss(system, "canvas", { media: ["(prefers-color-scheme: dark)"] })).toBe(
      ":host {\n  --lc-bg: #fff;\n}\n:host {\n  --lc-bg: #000;\n}",
    );
    expect(emitThemeCss(system, "canvas")).toBe(`:host {
  --lc-bg: #fff;
}
@media (prefers-color-scheme: dark) {
  :host {
    --lc-bg: #000;
  }
}`);
  });
});
