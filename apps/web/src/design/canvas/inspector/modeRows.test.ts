import { BRAND_CSS } from "@t3tools/design-core/fixtures/themes";
import { parseFrameFile, serializeFrameFile } from "@t3tools/design-core/frameFile";
import type { FrameDoc } from "@t3tools/design-core/model";
import { setModesOps } from "@t3tools/design-core/modes";
import { applyFrameOps } from "@t3tools/design-core/ops";
import { parseTheme, type Theme } from "@t3tools/design-core/theme";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import {
  COLOR_SCHEME_ROW,
  LIGHT_UNAVAILABLE_HINT,
  modeRows,
  modesAt,
  systemDarkMode,
  type ModeChange,
  type ModeRow,
} from "./modeRows";

const brand = parseTheme([{ path: "theme.css", text: BRAND_CSS }]);
const withLight = parseTheme([
  { path: "theme.css", text: `${BRAND_CSS}\n.light { --surface: #ffffff; --text: #111111; }` },
]);

const FRAME = Result.getOrThrow(
  parseFrameFile(`<main data-id="root" class="page dark">
  <section data-id="card" data-theme="ocean">
    <p data-id="text">Hi</p>
  </section>
</main>
`),
).doc!;

const row = (theme: Theme, nodeId: string, id: string): ModeRow =>
  modeRows(theme, FRAME, nodeId)!.find((entry) => entry.id === id)!;
const option = (entry: ModeRow, label: string) =>
  entry.options.find((candidate) => candidate.label === label)!;

/** The node's opening tag after the change, as the frame file would hold it. */
function tagAfter(theme: Theme, doc: FrameDoc, nodeId: string, change: ModeChange) {
  const ops = Result.getOrThrow(setModesOps(doc, nodeId, theme, change));
  const html = serializeFrameFile(Result.getOrThrow(applyFrameOps(doc, ops)).doc!);
  return html.match(new RegExp(`<[a-z]+ data-id="${nodeId}"[^>]*>`))![0];
}

describe("modeRows", () => {
  it("sets and clears a frame's colour scheme on its root, keeping its other classes", () => {
    const scheme = row(brand, "root", COLOR_SCHEME_ROW);
    expect(scheme).toMatchObject({ source: "own", from: null });
    expect(option(scheme, "Dark").selected).toBe(true);
    expect(tagAfter(brand, FRAME, "root", option(scheme, "Light").change!)).toBe(
      '<main data-id="root" class="page">',
    );
    expect(tagAfter(brand, FRAME, "root", scheme.clear!)).toBe(
      '<main data-id="root" class="page">',
    );
    const plain = Result.getOrThrow(parseFrameFile(`<main data-id="root">Hi</main>\n`)).doc!;
    const unset = modeRows(brand, plain, "root")!.find((entry) => entry.id === COLOR_SCHEME_ROW)!;
    expect(unset).toMatchObject({ source: "base", clear: null });
    expect(tagAfter(brand, plain, "root", option(unset, "Dark").change!)).toBe(
      '<main data-id="root" class="dark">',
    );
  });

  it("shows an inherited mode's source and offers light inside dark only with a light scope", () => {
    const inherited = row(brand, "card", COLOR_SCHEME_ROW);
    expect(inherited).toMatchObject({
      source: "inherited",
      from: { nodeId: "root", frame: true },
      clear: null,
    });
    expect(option(inherited, "Light")).toMatchObject({
      change: null,
      hint: LIGHT_UNAVAILABLE_HINT,
    });

    const light = row(withLight, "card", COLOR_SCHEME_ROW);
    expect(option(light, "Light").hint).toBeNull();
    expect(tagAfter(withLight, FRAME, "card", option(light, "Light").change!)).toBe(
      '<section data-id="card" data-theme="ocean" class="light">',
    );
  });

  it("picks, inherits and clears an attribute mode, with the base unavailable inside it", () => {
    const own = row(brand, "card", "[data-theme]");
    expect(own).toMatchObject({ label: "theme", source: "own" });
    expect(option(own, "ocean").selected).toBe(true);
    expect(tagAfter(brand, FRAME, "card", option(own, "brand").change!)).toBe(
      '<section data-id="card" data-theme="brand">',
    );
    expect(tagAfter(brand, FRAME, "card", own.clear!)).toBe('<section data-id="card">');

    const child = row(brand, "text", "[data-theme]");
    expect(child).toMatchObject({ source: "inherited", from: { nodeId: "card", frame: false } });
    expect(option(child, "Default").change).toBeNull();
    expect(option(child, "ocean").change).toEqual({ clear: ["[data-theme]"] });
  });

  it("lists the modes on at a node weakest first, after pinned system modes", () => {
    expect(modesAt(brand, FRAME, "text", ["(prefers-color-scheme: dark)"])).toEqual([
      "(prefers-color-scheme: dark)",
      ".dark",
      "[data-theme=ocean]",
    ]);
    expect(modesAt(brand, FRAME, "root")).toEqual([".dark"]);
  });

  it("finds a dark mode that only follows the system", () => {
    const system = parseTheme([
      {
        path: "theme.css",
        text: ":root { --bg: #fff; } @media (prefers-color-scheme: dark) { :root { --bg: #000; } }",
      },
    ]);
    expect(systemDarkMode(system)).toBe("(prefers-color-scheme: dark)");
    expect(systemDarkMode(brand)).toBeNull();
    expect(modeRows(system, FRAME, "root")).toEqual([]);
  });
});
