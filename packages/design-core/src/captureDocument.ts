import type {
  DesignFrameHeight,
  DesignNodeId,
  DesignStyleState,
} from "@t3tools/contracts/designCanvas";

import { serializeFrameFile } from "./frameFile.ts";
import { compareBlocks, findElement, type FrameDoc } from "./model.ts";

export interface ForcedState {
  readonly nodeId: DesignNodeId;
  readonly state: DesignStyleState;
}

/**
 * CSS that applies each forced state's declarations as if the state were on. The doubled
 * attribute selector, written after the frame's own rules, wins over Base at every breakpoint,
 * and the breakpoint blocks keep their order so a wider breakpoint's state still wins.
 */
export function forcedStateCss(doc: FrameDoc, forced: ReadonlyArray<ForcedState>): string {
  const rules: string[] = [];
  for (const { nodeId, state } of forced) {
    const element = findElement(doc.root, nodeId);
    if (!element) continue;
    const blocks = element.style.blocks
      .filter((block) => block.state === state && block.declarations.length > 0)
      .toSorted(compareBlocks);
    if (blocks.length === 0) continue;
    const lines = [`[data-id="${nodeId}"][data-id="${nodeId}"] {`];
    for (const block of blocks) {
      const declarations = block.declarations.map(
        (declaration) => `${declaration.property}: ${declaration.value};`,
      );
      if (block.breakpoint === null) {
        lines.push(...declarations.map((line) => `  ${line}`));
      } else {
        lines.push(`  @container (min-width: ${block.breakpoint}px) {`);
        lines.push(...declarations.map((line) => `    ${line}`));
        lines.push("  }");
      }
    }
    lines.push("}");
    rules.push(lines.join("\n"));
  }
  return rules.join("\n");
}

export interface CaptureDocumentInput {
  readonly doc: FrameDoc;
  /** CSS pixels the frame is laid out at: the request's width, else the frame's. */
  readonly width: number;
  readonly height: DesignFrameHeight;
  readonly forceStates?: ReadonlyArray<ForcedState>;
  /**
   * The canvas's own CSS for frames: namespaced tokens, fonts, the reset. The renderer's CSS
   * emitter supplies it (hookup point) so a capture looks like the canvas.
   */
  readonly canvasCss?: string;
}

export interface CaptureDocument {
  /** A standalone page. `#frame` is the frame box and the container its breakpoints query. */
  readonly html: string;
  readonly width: number;
  /** Null hugs the content. */
  readonly height: number | null;
}

// Frame files can carry kept `<script>`s; a capture must never run them.
const CAPTURE_CSP =
  "default-src 'none'; style-src 'unsafe-inline' data: http: https:; img-src data: blob: http: https:; font-src data: http: https:; media-src data: blob: http: https:";

/**
 * The page a capture loads, in the desktop app or the server's headless browser: the frame
 * alone, at one width, with states forced.
 */
export function buildCaptureDocument(input: CaptureDocumentInput): CaptureDocument {
  const height = input.height === "auto" ? null : input.height;
  const forced = forcedStateCss(input.doc, input.forceStates ?? []);
  const frameBox = [
    `width: ${input.width}px`,
    height === null ? "" : `height: ${height}px`,
    "container-type: inline-size",
    "overflow: hidden",
  ]
    .filter(Boolean)
    .join("; ");
  const html = [
    "<!doctype html>",
    '<html><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${CAPTURE_CSP}">`,
    "<style>html, body { margin: 0; background: transparent; }",
    `#frame { ${frameBox}; }`,
    "#frame > [data-id] { box-sizing: border-box; width: 100%; min-height: 100%; }</style>",
    input.canvasCss ? `<style>${input.canvasCss}</style>` : "",
    "</head><body>",
    `<div id="frame">${serializeFrameFile(input.doc)}</div>`,
    forced ? `<style>${forced}</style>` : "",
    "</body></html>",
  ].join("");
  return { html, width: input.width, height };
}
