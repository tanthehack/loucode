// A small CSS block parser for frame files. It understands structure (blocks, declarations,
// comments, strings, parentheses), not meaning, and keeps each item's source text so anything
// the model can't represent is re-emitted verbatim.
import type { DesignStyleState } from "@t3tools/contracts/designCanvas";
import { DESIGN_STYLE_STATES } from "@t3tools/contracts/designCanvas";

import { compareBlocks, type Declaration, type NodeStyle } from "./model.ts";

/** Where an item sits in the parsed source: `raw` is `source.slice(start, end)`. */
interface CssSpan {
  readonly start: number;
  readonly end: number;
}

export type CssItem =
  | (CssSpan & {
      readonly type: "declaration";
      readonly property: string;
      readonly value: string;
      readonly raw: string;
      /** `value` is `source.slice(valueStart, valueEnd)`. */
      readonly valueStart: number;
      readonly valueEnd: number;
    })
  | (CssSpan & {
      readonly type: "block";
      readonly prelude: string;
      readonly body: ReadonlyArray<CssItem>;
      readonly raw: string;
      /** Just after `{`, and at `}` (the source's end when unterminated). */
      readonly bodyStart: number;
      readonly bodyEnd: number;
    })
  | (CssSpan & { readonly type: "other"; readonly raw: string })
  | (CssSpan & { readonly type: "comment"; readonly raw: string });

export interface CssParseResult {
  readonly items: ReadonlyArray<CssItem>;
  readonly unterminated: boolean;
}

const PROPERTY = /^(--[A-Za-z0-9_-]+|-?[A-Za-z][A-Za-z0-9-]*)$/;

export const isValidProperty = (property: string) => PROPERTY.test(property);

/** Index of the first `;`, `{` or `}` outside strings, comments and parentheses, else length. */
function scanToBoundary(source: string, from: number): number {
  let depth = 0;
  let index = from;
  while (index < source.length) {
    const char = source[index]!;
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === '"' || char === "'") {
      index = skipString(source, index);
      continue;
    }
    if (char === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      index = end === -1 ? source.length : end + 2;
      continue;
    }
    if (char === "(") depth += 1;
    else if (char === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0 && (char === ";" || char === "{" || char === "}")) return index;
    index += 1;
  }
  return index;
}

function skipString(source: string, start: number): number {
  const quote = source[start];
  let index = start + 1;
  while (index < source.length) {
    const char = source[index];
    if (char === "\\") index += 2;
    else if (char === quote || char === "\n") return index + 1;
    else index += 1;
  }
  return index;
}

/** True when a declaration value can't escape its declaration (no stray `;`, `{`, `}`). */
export const isContainedValue = (value: string) => scanToBoundary(value, 0) === value.length;

function toLeaf(text: string, raw: string, start: number): CssItem {
  const end = start + raw.length;
  const colon = text.indexOf(":");
  if (!text.startsWith("@") && colon > 0) {
    const property = text.slice(0, colon).trim();
    const afterColon = text.slice(colon + 1);
    const value = afterColon.trim();
    if (PROPERTY.test(property) && value.length > 0) {
      const valueStart = start + colon + 1 + (afterColon.length - afterColon.trimStart().length);
      return {
        type: "declaration",
        property,
        value,
        raw,
        start,
        end,
        valueStart,
        valueEnd: valueStart + value.length,
      };
    }
  }
  return { type: "other", raw, start, end };
}

function parseList(
  source: string,
  start: number,
  nested: boolean,
): { items: CssItem[]; end: number; unterminated: boolean } {
  const items: CssItem[] = [];
  let unterminated = false;
  let index = start;
  while (true) {
    while (index < source.length && /\s/.test(source[index]!)) index += 1;
    if (index >= source.length) {
      unterminated = nested;
      break;
    }
    if (source.startsWith("/*", index)) {
      const close = source.indexOf("*/", index + 2);
      const end = close === -1 ? source.length : close + 2;
      items.push({ type: "comment", raw: source.slice(index, end), start: index, end });
      unterminated ||= close === -1;
      index = end;
      continue;
    }
    if (source[index] === "}") {
      if (nested) return { items, end: index + 1, unterminated };
      items.push({ type: "other", raw: "}", start: index, end: index + 1 });
      index += 1;
      continue;
    }
    const itemStart = index;
    const boundary = scanToBoundary(source, index);
    const char = source[boundary];
    if (char === "{") {
      const inner = parseList(source, boundary + 1, true);
      const raw = source.slice(itemStart, inner.end).trim();
      items.push({
        type: "block",
        prelude: source.slice(itemStart, boundary).trim().replace(/\s+/g, " "),
        body: inner.items,
        raw,
        start: itemStart,
        end: itemStart + raw.length,
        bodyStart: boundary + 1,
        bodyEnd: inner.unterminated ? source.length : inner.end - 1,
      });
      unterminated ||= inner.unterminated;
      index = inner.end;
    } else if (char === ";") {
      items.push(
        toLeaf(
          source.slice(itemStart, boundary).trim(),
          source.slice(itemStart, boundary + 1).trim(),
          itemStart,
        ),
      );
      index = boundary + 1;
    } else {
      const text = source.slice(itemStart, boundary).trim();
      items.push(toLeaf(text, text, itemStart));
      index = boundary;
    }
  }
  return { items, end: source.length, unterminated };
}

export function parseCss(source: string): CssParseResult {
  const { items, unterminated } = parseList(source, 0, false);
  return { items, unterminated };
}

// Selector and prelude recognisers for the canonical frame format (ADR 0020).

const NODE_SELECTOR = /^\[\s*data-id\s*=\s*(?:"([^"]*)"|'([^']*)'|([A-Za-z0-9_-]+))\s*\]$/;

export function nodeIdOfSelector(prelude: string): string | null {
  const match = NODE_SELECTOR.exec(prelude);
  return match ? (match[1] ?? match[2] ?? match[3] ?? null) : null;
}

export function stateOfPrelude(prelude: string): DesignStyleState | null {
  const match = /^&\s*:([a-z-]+)$/.exec(prelude);
  const state = match?.[1];
  return DESIGN_STYLE_STATES.find((candidate) => candidate === state) ?? null;
}

export function breakpointOfPrelude(
  prelude: string,
): { readonly width: number; readonly fromMedia: boolean } | null {
  const match = /^@(container|media)\s*\(\s*min-width\s*:\s*(\d{1,4})px\s*\)$/i.exec(prelude);
  if (!match) return null;
  const width = Number(match[2]);
  if (width < 1 || width > 8192) return null;
  return { width, fromMedia: match[1]!.toLowerCase() === "media" };
}

export type BreakpointQuery = "container" | "media";

const indent = (depth: number) => "  ".repeat(depth);

const emitDeclarations = (declarations: ReadonlyArray<Declaration>, depth: number) =>
  declarations.map(
    (declaration) => `${indent(depth)}${declaration.property}: ${declaration.value};`,
  );

export interface NodeRuleOptions {
  /** Names the container that breakpoints query, so a node's own container can't capture them. */
  readonly containerName?: string;
  /** Each state also matches when this attribute lists it: `&:hover, &[attr~="hover"]`. */
  readonly forceStateAttribute?: string;
}

/**
 * One node's rule in canonical form, or null when it has no styles. The canvas emits
 * `@container` breakpoints; play mode and export emit `@media` (ADR 0007).
 */
export function emitNodeRule(
  id: string,
  style: NodeStyle,
  query: BreakpointQuery = "container",
  options: NodeRuleOptions = {},
): string | null {
  const queryPrefix =
    query === "container" && options.containerName
      ? `@container ${options.containerName}`
      : `@${query}`;
  const stateSelector = (state: DesignStyleState) =>
    options.forceStateAttribute
      ? `&:${state}, &[${options.forceStateAttribute}~="${state}"]`
      : `&:${state}`;
  const blocks = style.blocks
    .filter((block) => block.declarations.length > 0)
    .toSorted(compareBlocks);
  if (blocks.length === 0 && style.raw.length === 0) return null;
  const lines = [`[data-id="${id}"] {`];
  let openBreakpoint: number | null = null;
  for (const block of blocks) {
    if (block.breakpoint !== openBreakpoint) {
      if (openBreakpoint !== null) lines.push(`${indent(1)}}`);
      lines.push(`${indent(1)}${queryPrefix} (min-width: ${block.breakpoint}px) {`);
      openBreakpoint = block.breakpoint;
    }
    const depth = openBreakpoint === null ? 1 : 2;
    if (block.state === null) {
      lines.push(...emitDeclarations(block.declarations, depth));
    } else {
      lines.push(`${indent(depth)}${stateSelector(block.state)} {`);
      lines.push(...emitDeclarations(block.declarations, depth + 1));
      lines.push(`${indent(depth)}}`);
    }
  }
  if (openBreakpoint !== null) lines.push(`${indent(1)}}`);
  for (const raw of style.raw) lines.push(`${indent(1)}${raw}`);
  lines.push("}");
  return lines.join("\n");
}
