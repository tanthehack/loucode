// Where a checkout's theme lives (ADRs 0009, 0037): the theme files design.json lists, or the
// ones found here when it lists none, each marked as the project's own, a workspace package's,
// or an installed package's (read-only). Also finds code files that still use a token name.
// These run on canvas open and on a rename, so every walk reads a bounded set of places.
import type { DesignThemeFileSnapshot } from "@t3tools/contracts";
import type { DesignFile } from "@t3tools/design-core/designFile";
import { parseTheme } from "@t3tools/design-core/theme";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

export type ThemeFileRef = Omit<DesignThemeFileSnapshot, "text" | "error">;

/** The usual homes of an app's theme, relative to a package folder. */
const CANDIDATES = [
  "src/index.css",
  "src/styles.css",
  "src/style.css",
  "src/globals.css",
  "src/global.css",
  "src/app.css",
  "src/main.css",
  "src/theme.css",
  "src/tokens.css",
  "src/app/globals.css",
  "app/globals.css",
  "app/global.css",
  "app/app.css",
  "index.css",
  "styles.css",
  "globals.css",
  "theme.css",
  "tokens.css",
];
/** Folders whose own `.css` files are candidates too. */
const STYLE_DIRS = ["styles", "src/styles", "app/styles", "src/css", "css"];
/** Tailwind's own sheets declare `@theme` tokens but aren't the project's design system. */
const NOT_A_DESIGN_SYSTEM = /^(tailwindcss|@tailwindcss\/.*|tw-animate-css)$/;
const MAX_PACKAGES = 64;
const MAX_STYLE_DIR_FILES = 20;
const MAX_IMPORT_DEPTH = 4;
const MAX_THEME_FILES = 16;
const MAX_CSS_BYTES = 2 * 1024 * 1024;

const CODE_EXTENSIONS = new Set([
  "css",
  "scss",
  "sass",
  "less",
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "html",
  "vue",
  "svelte",
  "astro",
  "mdx",
]);
const SKIPPED_DIRS = new Set(["node_modules", "dist", "build", "out", "coverage", "vendor"]);
const MAX_SEARCH_DIRS = 2000;
const MAX_SEARCH_FILES = 4000;
const MAX_CODE_FILES = 50;

interface PackageDir {
  /** Absolute. */
  readonly dir: string;
  readonly name?: string;
  readonly version?: string;
}

interface PackageJson {
  readonly name?: unknown;
  readonly version?: unknown;
  readonly workspaces?: unknown;
  readonly exports?: unknown;
  readonly style?: unknown;
}

const asString = (value: unknown) => (typeof value === "string" ? value : undefined);

const readOptional = (file: string) =>
  FileSystem.FileSystem.use((fs) => fs.readFileString(file)).pipe(
    Effect.map((text): string | null => (text.length > MAX_CSS_BYTES ? null : text)),
    Effect.orElseSucceed(() => null),
  );

const decodeJson = Schema.decodeUnknownResult(Schema.fromJsonString(Schema.Unknown));

// The helpers below run inside `DesignThemeFiles.resolve`'s span, once per file or package, so
// they don't open spans of their own.

const readPackageJson = Effect.fnUntraced(function* (dir: string) {
  const path = yield* Path.Path;
  const text = yield* readOptional(path.join(dir, "package.json"));
  const parsed = text === null ? null : decodeJson(text);
  return parsed !== null && Result.isSuccess(parsed) && typeof parsed.success === "object"
    ? (parsed.success as PackageJson | null)
    : null;
});

const packageDir = (dir: string, json: PackageJson | null): PackageDir => {
  const name = asString(json?.name);
  const version = asString(json?.version);
  return {
    dir,
    ...(name === undefined ? {} : { name }),
    ...(version === undefined ? {} : { version }),
  };
};

/** `packages:` entries of pnpm-workspace.yaml, read line by line (no YAML dependency). */
function pnpmWorkspacePatterns(text: string): ReadonlyArray<string> {
  const patterns: string[] = [];
  let inPackages = false;
  for (const line of text.split("\n")) {
    if (/^packages:\s*$/.test(line)) {
      inPackages = true;
      continue;
    }
    if (!inPackages) continue;
    const item = /^\s+-\s+["']?([^"'#]+?)["']?\s*(?:#.*)?$/.exec(line);
    if (item) patterns.push(item[1]!);
    else if (/^\S/.test(line)) break;
  }
  return patterns;
}

/** The checkout's own package first, then its workspace packages (`dir`, `dir/*`). */
const workspacePackages = Effect.fnUntraced(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const rootJson = yield* readPackageJson(root);
  const workspaces = rootJson?.workspaces;
  const listed = Array.isArray(workspaces)
    ? workspaces
    : typeof workspaces === "object" && workspaces !== null
      ? (workspaces as { packages?: unknown }).packages
      : undefined;
  const patterns = [
    ...(Array.isArray(listed) ? listed.filter((item) => typeof item === "string") : []),
    ...pnpmWorkspacePatterns((yield* readOptional(path.join(root, "pnpm-workspace.yaml"))) ?? ""),
  ];
  const dirs = new Set<string>();
  for (const pattern of patterns) {
    if (pattern.startsWith("!") || pattern.includes("..")) continue;
    const wild = /^(.*?)\/\*\*?$/.exec(pattern);
    if (wild === null) {
      if (!/[*?{]/.test(pattern)) dirs.add(path.join(root, pattern));
      continue;
    }
    if (/[*?{]/.test(wild[1]!)) continue;
    const parent = path.join(root, wild[1]!);
    const entries = yield* fs.readDirectory(parent).pipe(Effect.orElseSucceed(() => []));
    for (const entry of entries.toSorted()) {
      if (!entry.startsWith(".") && entry !== "node_modules") dirs.add(path.join(parent, entry));
    }
  }
  const packages: PackageDir[] = [packageDir(root, rootJson)];
  for (const dir of [...dirs].slice(0, MAX_PACKAGES)) {
    if (dir === root) continue;
    const json = yield* readPackageJson(dir);
    if (json !== null) packages.push(packageDir(dir, json));
  }
  return packages;
});

const tokenCount = (path: string, text: string) => parseTheme([{ path, text }]).tokens.size;

/** `@import` targets, in order, outside comments. */
function importsOf(text: string): ReadonlyArray<string> {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...code.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/g)].map((match) => match[1]!);
}

/** A package's file for a subpath, through its `exports` (or `style`) when it has them. */
function packageFile(json: PackageJson | null, subpath: string): string {
  const key = subpath === "" ? "." : `./${subpath}`;
  const exportsField = json?.exports;
  const entry =
    typeof exportsField === "string" && key === "."
      ? exportsField
      : typeof exportsField === "object" && exportsField !== null
        ? (exportsField as Record<string, unknown>)[key]
        : undefined;
  const conditions =
    typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>) : undefined;
  const target =
    asString(entry) ??
    asString(conditions?.style) ??
    asString(conditions?.import) ??
    asString(conditions?.default);
  if (target !== undefined) return target;
  return subpath === "" ? (asString(json?.style) ?? "index.css") : subpath;
}

interface Found {
  readonly abs: string;
  readonly ref: ThemeFileRef;
}

const isInside = (path: Path.Path, root: string, file: string) => {
  const relative = path.relative(root, file);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
};

const relativePath = (path: Path.Path, root: string, file: string) =>
  path.relative(root, file).split(path.sep).join("/");

/** Where an `@import` in `from` leads, and whose file it is. */
const resolveImport = Effect.fnUntraced(function* (
  root: string,
  from: Found,
  specifier: string,
  packages: ReadonlyArray<PackageDir>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  if (/^[a-z]+:/i.test(specifier) || specifier.startsWith("/")) return null;
  if (specifier.startsWith(".")) {
    let abs = path.resolve(path.dirname(from.abs), specifier);
    if (path.extname(abs) === "") abs = `${abs}.css`;
    if (!isInside(path, root, abs)) return null;
    return { abs, ref: { ...from.ref, path: relativePath(path, root, abs) } } satisfies Found;
  }
  const parts = specifier.split("/");
  const nameLength = specifier.startsWith("@") ? 2 : 1;
  const name = parts.slice(0, nameLength).join("/");
  const subpath = parts.slice(nameLength).join("/");
  if (NOT_A_DESIGN_SYSTEM.test(name)) return null;
  const workspace = packages.find((candidate) => candidate.dir !== root && candidate.name === name);
  let dir = workspace?.dir;
  if (dir === undefined) {
    for (let at = path.dirname(from.abs); isInside(path, root, at) || at === root;) {
      const candidate = path.join(at, "node_modules", name);
      if (yield* fs.exists(candidate).pipe(Effect.orElseSucceed(() => false))) {
        dir = candidate;
        break;
      }
      if (at === root) break;
      at = path.dirname(at);
    }
  }
  if (dir === undefined) return null;
  const json = yield* readPackageJson(dir);
  const abs = path.resolve(dir, packageFile(json, subpath));
  if (!isInside(path, root, abs)) return null;
  const version = asString(json?.version);
  return {
    abs,
    ref: {
      path: relativePath(path, root, abs),
      origin: workspace === undefined ? "package" : "workspace-package",
      packageName: name,
      ...(version === undefined ? {} : { packageVersion: version }),
    },
  } satisfies Found;
});

/**
 * The project's main theme (the candidate file with the most tokens) and the theme files it
 * imports, imported ones first so the cascade matches the browser's.
 */
const discoverThemeFiles = Effect.fnUntraced(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const packages = yield* workspacePackages(root);
  const candidates = new Set<string>();
  for (const pkg of packages) {
    for (const candidate of CANDIDATES) candidates.add(path.join(pkg.dir, candidate));
    for (const styleDir of STYLE_DIRS) {
      const dir = path.join(pkg.dir, styleDir);
      const entries = yield* fs.readDirectory(dir).pipe(Effect.orElseSucceed(() => []));
      for (const entry of entries
        .filter((name) => name.endsWith(".css"))
        .toSorted()
        .slice(0, MAX_STYLE_DIR_FILES)) {
        candidates.add(path.join(dir, entry));
      }
    }
  }
  const read = yield* Effect.forEach(
    [...candidates],
    (abs) => readOptional(abs).pipe(Effect.map((text) => ({ abs, text }))),
    { concurrency: 16 },
  );
  let main: { readonly abs: string; readonly text: string; readonly count: number } | undefined;
  for (const { abs, text } of read) {
    if (text === null || !text.includes("--")) continue;
    const count = tokenCount(relativePath(path, root, abs), text);
    if (count > 0 && (main === undefined || count > main.count)) main = { abs, text, count };
  }
  if (main === undefined) return [];

  const found: ThemeFileRef[] = [];
  const seen = new Set<string>();
  const visit = Effect.fnUntraced(function* (
    file: Found,
    text: string,
    depth: number,
  ): Effect.fn.Return<void, never, FileSystem.FileSystem | Path.Path> {
    if (seen.has(file.abs) || seen.size >= MAX_THEME_FILES * 4) return;
    seen.add(file.abs);
    if (depth < MAX_IMPORT_DEPTH) {
      for (const specifier of importsOf(text)) {
        const next = yield* resolveImport(root, file, specifier, packages);
        if (next === null) continue;
        const nextText = yield* readOptional(next.abs);
        if (nextText !== null) yield* visit(next, nextText, depth + 1);
      }
    }
    if (found.length < MAX_THEME_FILES && tokenCount(file.ref.path, text) > 0) found.push(file.ref);
  });
  yield* visit(
    { abs: main.abs, ref: { path: relativePath(path, root, main.abs), origin: "project" } },
    main.text,
    0,
  );
  return found;
});

/**
 * Origins for the files design.json lists: inside node_modules is an installed package; inside a
 * workspace package another listed file imports by name is that package's; the rest are the
 * project's own.
 */
const classifyThemeFiles = Effect.fnUntraced(function* (
  root: string,
  paths: ReadonlyArray<string>,
) {
  const path = yield* Path.Path;
  const packages = yield* workspacePackages(root);
  const imported = new Set<string>();
  for (const file of paths) {
    for (const specifier of importsOf((yield* readOptional(path.join(root, file))) ?? "")) {
      if (specifier.startsWith(".") || /^[a-z]+:/i.test(specifier)) continue;
      const parts = specifier.split("/");
      imported.add(parts.slice(0, specifier.startsWith("@") ? 2 : 1).join("/"));
    }
  }
  const refs: ThemeFileRef[] = [];
  for (const file of paths) {
    const segments = file.split("/");
    const modules = segments.lastIndexOf("node_modules");
    if (modules !== -1 && modules + 1 < segments.length) {
      const nameLength = segments[modules + 1]!.startsWith("@") ? 2 : 1;
      const json = yield* readPackageJson(
        path.join(root, ...segments.slice(0, modules + 1 + nameLength)),
      );
      const name =
        asString(json?.name) ?? segments.slice(modules + 1, modules + 1 + nameLength).join("/");
      const version = asString(json?.version);
      refs.push({
        path: file,
        origin: "package",
        packageName: name,
        ...(version === undefined ? {} : { packageVersion: version }),
      });
      continue;
    }
    const abs = path.join(root, file);
    const owner = packages.filter((pkg) => pkg.dir !== root && isInside(path, pkg.dir, abs)).at(0);
    if (owner?.name !== undefined && imported.has(owner.name)) {
      refs.push({
        path: file,
        origin: "workspace-package",
        packageName: owner.name,
        ...(owner.version === undefined ? {} : { packageVersion: owner.version }),
      });
      continue;
    }
    refs.push({ path: file, origin: "project" });
  }
  return refs;
});

/** The listed theme files when design.json has `themes` (confirmed), else the ones found here. */
export const resolveThemeFiles = Effect.fn("DesignThemeFiles.resolve")(function* (
  root: string,
  designFile: DesignFile | null,
) {
  if (designFile?.themes !== undefined) {
    return { confirmed: true, files: yield* classifyThemeFiles(root, designFile.themes) };
  }
  return { confirmed: false, files: yield* discoverThemeFiles(root) };
});

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Code files outside `design/` (and `skip`) that mention any of `names`, so an agent can fix them
 * after a rename. Skips node_modules, build output and dot folders; stops after a bounded walk.
 */
export const findCodeFilesUsing = Effect.fn("DesignThemeFiles.findCodeFiles")(function* (
  root: string,
  names: ReadonlyArray<string>,
  skip: ReadonlySet<string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  if (names.length === 0) return [];
  const pattern = new RegExp(
    `(?<![A-Za-z0-9_-])(?:${names.map(escapeRegExp).join("|")})(?![A-Za-z0-9_-])`,
  );
  const found: string[] = [];
  const dirs = [root];
  let dirCount = 0;
  let fileCount = 0;
  while (dirs.length > 0 && dirCount < MAX_SEARCH_DIRS && found.length < MAX_CODE_FILES) {
    const dir = dirs.shift()!;
    dirCount += 1;
    const entries = (yield* fs.readDirectory(dir).pipe(Effect.orElseSucceed(() => []))).toSorted();
    const files: string[] = [];
    for (const entry of entries) {
      if (entry.startsWith(".")) continue;
      const abs = path.join(dir, entry);
      const extension = entry.includes(".") ? entry.slice(entry.lastIndexOf(".") + 1) : null;
      // Names without a dot are treated as folders, so the walk needs no stat per entry.
      if (extension === null) {
        if (!SKIPPED_DIRS.has(entry) && !(dir === root && entry === "design")) dirs.push(abs);
      } else if (CODE_EXTENSIONS.has(extension) && !skip.has(relativePath(path, root, abs))) {
        files.push(abs);
      }
    }
    const batch = files.slice(0, Math.max(0, MAX_SEARCH_FILES - fileCount));
    fileCount += batch.length;
    const matches = yield* Effect.forEach(
      batch,
      (abs) =>
        readOptional(abs).pipe(
          Effect.map((text) => (text !== null && pattern.test(text) ? abs : null)),
        ),
      { concurrency: 16 },
    );
    for (const abs of matches) {
      if (abs !== null && found.length < MAX_CODE_FILES) found.push(relativePath(path, root, abs));
    }
    if (fileCount >= MAX_SEARCH_FILES) break;
  }
  return found;
});
