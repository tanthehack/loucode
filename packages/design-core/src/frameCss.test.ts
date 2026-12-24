import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { emitFrameCss, emitTokenCss, toCanvasCss } from "./frameCss.ts";
import { parseFrameFile } from "./frameFile.ts";

const parse = (source: string) => Result.getOrThrow(parseFrameFile(source)).doc;

const FRAME = parse(`<style>
[data-id="cta"] {
  padding: 8px 16px;
  background: var(--accent);
  min-height: 50vh;
  &:hover {
    background: var(--accent-hover, #222);
  }
  @container (min-width: 768px) {
    padding: 12px 24px;
    &:active {
      --lift: -1px;
      transform: translateY(var(--lift));
    }
  }
  &::before {
    content: "";
    width: 2dvw;
  }
}
:root { --kept: 1px; }
@keyframes pulse { from { opacity: var(--from); } }
</style>
<button data-id="cta" type="button">Start</button>
`);

describe("emitFrameCss", () => {
  it("nests states inside breakpoints, queries the frame and namespaces tokens on the canvas", () => {
    expect(emitFrameCss(FRAME, "canvas")).toBe(`[data-id="cta"] {
  padding: 8px 16px;
  background: var(--lc-accent);
  min-height: 50cqh;
  &:hover, &[data-lc-force~="hover"] {
    background: var(--lc-accent-hover, #222);
  }
  @container lc-frame (min-width: 768px) {
    padding: 12px 24px;
    &:active, &[data-lc-force~="active"] {
      --lc-lift: -1px;
      transform: translateY(var(--lc-lift));
    }
  }
  &::before {
    content: "";
    width: 2cqw;
  }
}
:host { --lc-kept: 1px; }
@keyframes pulse { from { opacity: var(--lc-from); } }`);
  });

  it("emits @media and leaves the CSS as written for a whole document", () => {
    expect(emitFrameCss(FRAME, "document")).toBe(`[data-id="cta"] {
  padding: 8px 16px;
  background: var(--accent);
  min-height: 50vh;
  &:hover {
    background: var(--accent-hover, #222);
  }
  @media (min-width: 768px) {
    padding: 12px 24px;
    &:active {
      --lift: -1px;
      transform: translateY(var(--lift));
    }
  }
  &::before {
    content: "";
    width: 2dvw;
  }
}
:root { --kept: 1px; }
@keyframes pulse { from { opacity: var(--from); } }`);
  });
});

describe("toCanvasCss", () => {
  it.each([
    ["var(--a) var(--b-2,var(--c))", "var(--lc-a) var(--lc-b-2,var(--lc-c))"],
    ["calc(100vh - 2.5svh) 10vmin 3vmax", "calc(100cqh - 2.5cqh) 10cqmin 3cqmax"],
    // Not tokens or units: a double dash inside an identifier, a unit glued to a word.
    ["grid-area: a--b; width: x10vh", "grid-area: a--b; width: x10vh"],
  ])("%s", (input, output) => {
    expect(toCanvasCss(input)).toBe(output);
  });
});

describe("emitTokenCss", () => {
  it("defines namespaced tokens on the frame's host", () => {
    expect(emitTokenCss({ "--surface": "#fff", "--panel": "var(--surface)" }, "canvas")).toBe(
      ":host {\n  --lc-surface: #fff;\n  --lc-panel: var(--lc-surface);\n}",
    );
    expect(emitTokenCss({ "--surface": "#fff" }, "document")).toBe(
      ":root {\n  --surface: #fff;\n}",
    );
  });
});
