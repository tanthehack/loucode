// @effect-diagnostics nodeBuiltinImport:off - reads the app's lucide imports from source.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as RealLucideData from "lucide/dist/esm/lucide/src/lucide.js";
import * as RealLucide from "lucide-react/dist/esm/lucide-react.js";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import * as LucideDataCompat from "./lucide-data-compat";
import * as LucideCompat from "./lucide-compat";
import { LUCIDE_TO_SOLAR } from "./lucideToSolar";

const srcDir = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "../..");

function importedNames(module: string): string[] {
  const names = new Set<string>();
  const pattern = new RegExp(`import\\s+(?!type\\b)\\{([^}]*)\\}\\s+from\\s+"${module}"`, "g");
  for (const file of NodeFS.readdirSync(srcDir, { recursive: true }).map(String)) {
    if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
    const source = NodeFS.readFileSync(NodePath.join(srcDir, file), "utf8");
    for (const match of source.matchAll(pattern)) {
      for (const part of match[1]!.split(",")) {
        const name = part.trim().split(/\s+as\s+/)[0]!;
        if (name && !name.startsWith("type ")) names.add(name);
      }
    }
  }
  return [...names];
}

const exportsOf = (module: object) => module as Record<string, unknown>;
const pascal = (kebab: string) =>
  kebab.replace(/(^|-)([a-z0-9])/g, (_m, _dash, c: string) => c.toUpperCase());

describe("lucide compat", () => {
  it("resolves every icon the app imports from lucide-react and lucide", () => {
    const react = importedNames("lucide-react");
    const data = importedNames("lucide");
    expect(react.length).toBeGreaterThan(100);
    expect(data.length).toBeGreaterThan(10);
    expect(react.filter((name) => exportsOf(LucideCompat)[name] === undefined)).toEqual([]);
    expect(data.filter((name) => exportsOf(LucideDataCompat)[name] === undefined)).toEqual([]);
  });

  it("draws mapped icons with Solar and keeps unmapped icons as real lucide", () => {
    for (const [lucide, solar] of Object.entries(LUCIDE_TO_SOLAR)) {
      const name = `${pascal(lucide)}Icon`;
      const replaced = exportsOf(LucideCompat)[name] !== exportsOf(RealLucide)[name];
      expect({ lucide, replaced }).toEqual({ lucide, replaced: solar !== null });
      const dataName = pascal(lucide);
      if (dataName in RealLucideData) {
        const dataReplaced =
          exportsOf(LucideDataCompat)[dataName] !== exportsOf(RealLucideData)[dataName];
        expect({ lucide, dataReplaced }).toEqual({ lucide, dataReplaced: solar !== null });
      }
    }
  });

  it("maps lucide stroke widths onto Solar's thinner stroke", () => {
    const { XIcon } = LucideCompat;
    expect(renderToStaticMarkup(<XIcon />)).toContain('stroke-width="1.5"');
    expect(renderToStaticMarkup(<XIcon strokeWidth={1} />)).toContain('stroke-width="0.75"');
    expect(renderToStaticMarkup(<XIcon size={12} absoluteStrokeWidth />)).toContain(
      'stroke-width="3"',
    );
    expect(renderToStaticMarkup(<XIcon className="size-4" />)).toContain(
      'class="lucide lucide-x size-4"',
    );
  });
});
