// @effect-diagnostics nodeBuiltinImport:off - plain Node script run by hand after editing the icon table.
/**
 * Writes the Solar glyphs the app uses, and the lucide-react / lucide compat modules that draw
 * them, from src/design/icons/lucideToSolar.ts and the pinned @iconify-json/solar package.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import solarIcons from "@iconify-json/solar/icons.json" with { type: "json" };
import solarPackage from "@iconify-json/solar/package.json" with { type: "json" };

import {
  EXTRA_SOLAR_ICONS,
  LUCIDE_TO_SOLAR,
  SOLAR_BOLD_ICONS,
} from "../src/design/icons/lucideToSolar.ts";

const webRoot = NodePath.dirname(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)));
const iconsDir = NodePath.join(webRoot, "src/design/icons");

interface IconifySet {
  readonly icons: Record<string, { readonly body: string }>;
  readonly aliases?: Record<string, { readonly parent: string }>;
}
const solar = solarIcons as IconifySet;
const solarVersion = solarPackage.version;

// Paths are rewritten as absolute segments, then printed as the shortest 2dp text that parses.

type Segment = [string, ...number[]];
const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

function parsePath(d: string): Segment[] {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  const out: Segment[] = [];
  let i = 0;
  let cmd = "";
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i]!)) cmd = tokens[i++]!;
    else if (cmd === "M") cmd = "L";
    else if (cmd === "m") cmd = "l";
    const upper = cmd.toUpperCase();
    const relative = cmd !== upper;
    if (upper === "Z") {
      out.push(["Z"]);
      x = startX;
      y = startY;
      continue;
    }
    const args: number[] = [];
    for (let k = 0; k < ARGS[upper]!; k++) args.push(Number(tokens[i++]));
    if (upper === "H") {
      x = relative ? x + args[0]! : args[0]!;
      out.push(["L", x, y]);
      continue;
    }
    if (upper === "V") {
      y = relative ? y + args[0]! : args[0]!;
      out.push(["L", x, y]);
      continue;
    }
    if (upper === "A") {
      if (relative) {
        args[5]! += x;
        args[6]! += y;
      }
      out.push(["A", ...args]);
      x = args[5]!;
      y = args[6]!;
      continue;
    }
    if (relative) {
      for (let k = 0; k < args.length; k += 2) {
        args[k]! += x;
        args[k + 1]! += y;
      }
    }
    out.push([upper, ...args]);
    x = args[args.length - 2]!;
    y = args[args.length - 1]!;
    if (upper === "M") {
      startX = x;
      startY = y;
    }
  }
  return out;
}

const round = (value: number) => Math.round(value * 100) / 100;
const formatNumber = (value: number) => String(round(value) || 0).replace(/^(-?)0\./, "$1.");

function joinNumbers(parts: ReadonlyArray<string>, tail: string): [string, string] {
  let out = "";
  for (const part of parts) {
    const needsSpace =
      (tail === "int" && /^[\d.]/.test(part)) || (tail === "dot" && /^\d/.test(part));
    out += (needsSpace ? " " : "") + part;
    tail = part.includes(".") ? "dot" : "int";
  }
  return [out, tail];
}

function minifyPath(d: string): string {
  let out = "";
  let last = "";
  let tail = "cmd";
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  for (const [cmd, ...raw] of parsePath(d)) {
    if (cmd === "Z") {
      out += "z";
      last = "z";
      tail = "cmd";
      x = startX;
      y = startY;
      continue;
    }
    const args = raw.map((value, k) =>
      cmd === "A" && (k === 3 || k === 4) ? value : round(value),
    );
    const endX = cmd === "A" ? args[5]! : args[args.length - 2]!;
    const endY = cmd === "A" ? args[6]! : args[args.length - 1]!;
    const relative = (values: number[]) =>
      values.map((value, k) =>
        cmd === "A" ? (k === 5 ? value - x : k === 6 ? value - y : value) : value - (k % 2 ? y : x),
      );
    const candidates: Array<[string, number[]]> =
      cmd === "L" && endY === y
        ? [
            ["H", [endX]],
            ["h", [endX - x]],
          ]
        : cmd === "L" && endX === x
          ? [
              ["V", [endY]],
              ["v", [endY - y]],
            ]
          : [
              [cmd, args],
              [cmd.toLowerCase(), relative(args)],
            ];
    let best: [string, string, string] | null = null;
    for (const [letter, values] of candidates) {
      const strings = values.map((value, k) =>
        letter.toUpperCase() === "A" && (k === 3 || k === 4) ? String(value) : formatNumber(value),
      );
      const implicit = letter === last && letter.toUpperCase() !== "M";
      const [body, nextTail] = joinNumbers(strings, implicit ? tail : "cmd");
      const text = (implicit ? "" : letter) + body;
      if (!best || text.length < best[0].length) best = [text, nextTail, letter];
    }
    out += best![0];
    tail = best![1];
    last = best![2] === "m" ? "l" : best![2] === "M" ? "L" : best![2];
    x = endX;
    y = endY;
    if (cmd === "M") {
      startX = x;
      startY = y;
    }
  }
  return out;
}

// A plain string shape is a 1.5 stroked path with miter joins.

type Shape =
  | string
  | {
      readonly d: string;
      readonly fill?: true;
      readonly evenodd?: true;
      readonly join?: "round";
      readonly width?: number;
      readonly opacity?: number;
    };

const attributes = (source: string) =>
  Object.fromEntries([...source.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));

function elementPath(tag: string, a: Record<string, string>, name: string): string {
  const n = (key: string) => Number(a[key] ?? 0);
  if (a.transform) throw new Error(`${name}: transformed <${tag}> is not supported`);
  switch (tag) {
    case "path":
      return a.d!;
    case "circle":
    case "ellipse": {
      const rx = tag === "circle" ? n("r") : n("rx");
      const ry = tag === "circle" ? n("r") : n("ry");
      return `M${n("cx") - rx} ${n("cy")}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z`;
    }
    case "rect": {
      const [x, y, w, h, r] = [n("x"), n("y"), n("width"), n("height"), n("rx") || n("ry")];
      if (!r) return `M${x} ${y}h${w}v${h}h${-w}z`;
      return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
    }
    default:
      throw new Error(`${name}: <${tag}> is not supported`);
  }
}

function solarShapes(name: string): Shape[] {
  const icon = solar.icons[name] ?? solar.icons[solar.aliases?.[name]?.parent ?? ""];
  if (!icon) throw new Error(`Solar has no icon named ${name}`);
  const shapes: Shape[] = [];
  const stack: Array<Record<string, string>> = [{}];
  for (const match of icon.body.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>/g)) {
    const [, close, tag, rest, selfClosing] = match as unknown as [
      string,
      string,
      string,
      string,
      string,
    ];
    if (close) {
      stack.pop();
      continue;
    }
    const a = { ...stack[stack.length - 1], ...attributes(rest) };
    if (tag === "g") {
      if (!selfClosing) stack.push(a);
      continue;
    }
    const d = minifyPath(elementPath(tag, a, name));
    const filled = a.fill !== undefined && a.fill !== "none";
    const stroked = a.stroke !== undefined && a.stroke !== "none";
    const width =
      stroked && a["stroke-width"] !== "1.5" ? Number(a["stroke-width"] ?? 1) : undefined;
    const opacity = a.opacity && a.opacity !== "1" ? Number(a.opacity) : undefined;
    const shape = {
      d,
      ...(filled && !stroked ? { fill: true as const } : {}),
      ...(filled && a["fill-rule"] === "evenodd" ? { evenodd: true as const } : {}),
      ...(stroked && a["stroke-linejoin"] === "round" ? { join: "round" as const } : {}),
      ...(width !== undefined ? { width } : {}),
      ...(opacity !== undefined ? { opacity } : {}),
    };
    if (filled && stroked) throw new Error(`${name}: filled and stroked shapes are not supported`);
    shapes.push(Object.keys(shape).length === 1 ? d : shape);
  }
  // Adjacent strokes with the same style draw identically as one path.
  const style = (shape: Shape) =>
    typeof shape === "string" ? "" : JSON.stringify({ ...shape, d: undefined });
  return shapes.reduce<Shape[]>((merged, shape) => {
    const previous = merged[merged.length - 1];
    if (
      previous === undefined ||
      style(previous) !== style(shape) ||
      (typeof shape !== "string" && shape.fill)
    ) {
      merged.push(shape);
    } else if (typeof previous === "string") {
      merged[merged.length - 1] = previous + (shape as string);
    } else {
      merged[merged.length - 1] = {
        ...previous,
        d: previous.d + (shape as Exclude<Shape, string>).d,
      };
    }
    return merged;
  }, []);
}

// Read lucide export names from the installed packages so every alias is covered.

function lucideAliases(indexPath: string): Map<string, string[]> {
  const source = NodeFS.readFileSync(NodePath.join(webRoot, "node_modules", indexPath), "utf8");
  const byIcon = new Map<string, string[]>();
  for (const match of source.matchAll(/export \{([^}]*)\} from '\.\/icons\/([a-z0-9-]+)\.js'/g)) {
    const names = match[1]!.split(",").map((part) => part.trim().split(/\s+as\s+/)[1]!);
    byIcon.set(match[2]!, [...(byIcon.get(match[2]!) ?? []), ...names]);
  }
  return byIcon;
}

const reactAliases = lucideAliases("lucide-react/dist/esm/lucide-react.js");
const vanillaAliases = lucideAliases("lucide/dist/esm/lucide/src/lucide.js");
const mapped = Object.entries(LUCIDE_TO_SOLAR as Record<string, string | null>).filter(
  (entry): entry is [string, string] => entry[1] !== null,
);
for (const [lucide] of Object.entries(LUCIDE_TO_SOLAR)) {
  if (!reactAliases.has(lucide)) throw new Error(`lucide-react has no icon named ${lucide}`);
}

const linearNames = [...new Set([...mapped.map(([, s]) => s), ...EXTRA_SOLAR_ICONS])].sort();
const boldNames = [...new Set<string>(SOLAR_BOLD_ICONS)].sort();
const linear = Object.fromEntries(linearNames.map((n) => [n, solarShapes(`${n}-linear`)]));
const bold = Object.fromEntries(boldNames.map((n) => [n, solarShapes(`${n}-bold`)]));
for (const n of boldNames)
  if (!linear[n]) throw new Error(`${n} is bold-only; add it to EXTRA_SOLAR_ICONS`);

const header = (what: string) =>
  `// Generated by apps/web/scripts/generate-solar-icons.ts from src/design/icons/lucideToSolar.ts${what}.\n// Do not edit: change the table, then run \`vp run icons:generate\` in apps/web.\n`;
const dump = (data: Record<string, Shape[]>) =>
  Object.entries(data)
    .map(([n, shapes]) => `  ${JSON.stringify(n)}: ${JSON.stringify(shapes)},`)
    .join("\n");

const iconsFile = `${header(` and @iconify-json/solar ${solarVersion}`)}// Solar icons by 480 Design, CC BY 4.0: https://www.figma.com/community/file/1166831539721848736
export type SolarShape =
  | string
  | {
      readonly d: string;
      readonly fill?: true;
      readonly evenodd?: true;
      readonly join?: "round";
      readonly width?: number;
      readonly opacity?: number;
    };

export const SOLAR_LINEAR = {
${dump(linear)}
} satisfies Record<string, ReadonlyArray<SolarShape>>;

export const SOLAR_BOLD: Partial<Record<SolarIconName, ReadonlyArray<SolarShape>>> = {
${dump(bold)}
};

export type SolarIconName = keyof typeof SOLAR_LINEAR;
`;

const pascal = (kebab: string) =>
  kebab.replace(/(^|-)([a-z0-9])/g, (_m, _dash, c: string) => c.toUpperCase());
const reactCompat = `${header("")}export * from "lucide-react/dist/esm/lucide-react.js";
import { createSolarLucideIcon } from "./SolarIcon";

${mapped
  .map(([lucide, s]) => {
    const local = `${pascal(lucide)}Icon`;
    const aliases = (reactAliases.get(lucide) ?? []).filter((alias) => alias !== local);
    return `const ${local} = /* @__PURE__ */ createSolarLucideIcon(${JSON.stringify(lucide)}, ${JSON.stringify(s)});\nexport { ${[local, ...aliases.map((alias) => `${local} as ${alias}`)].join(", ")} };`;
  })
  .join("\n")}
`;

const vanillaCompat = `${header("")}export * from "lucide/dist/esm/lucide/src/lucide.js";
import { solarIconNode } from "./solarIconNode";

${mapped
  .filter(([lucide]) => vanillaAliases.has(lucide))
  .map(([lucide, s]) => {
    const local = `${pascal(lucide)}IconNode`;
    const aliases = vanillaAliases.get(lucide)!.map((alias) => `${local} as ${alias}`);
    return `const ${local} = /* @__PURE__ */ solarIconNode(${JSON.stringify(s)});\nexport { ${aliases.join(", ")} };`;
  })
  .join("\n")}
`;

const outputs = {
  "solarIcons.generated.ts": iconsFile,
  "lucide-compat.ts": reactCompat,
  "lucide-data-compat.ts": vanillaCompat,
};
for (const [file, content] of Object.entries(outputs)) {
  NodeFS.writeFileSync(NodePath.join(iconsDir, file), content);
}
NodeChildProcess.execFileSync(
  NodePath.join(webRoot, "node_modules/.bin/vp"),
  ["fmt", ...Object.keys(outputs).map((file) => NodePath.join(iconsDir, file))],
  { stdio: "inherit" },
);

const fallbacks = Object.entries(LUCIDE_TO_SOLAR).filter(([, s]) => s === null);
console.log(
  `Solar ${solarVersion}: ${linearNames.length} linear and ${boldNames.length} bold glyphs; ${mapped.length} lucide icons drawn with Solar, ${fallbacks.length} kept as lucide.`,
);
