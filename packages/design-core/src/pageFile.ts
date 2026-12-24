// `design/<pageId>/page.json`: frame metadata for one page (ADR 0020). Frame content lives in
// `design/<pageId>/<frameId>.html`, so moving a frame on the canvas never touches its HTML.
// `design/pages.json` holds the page order.
import {
  DesignCanvasCoordinate,
  DesignFrameHeight,
  DesignFrameId,
  DesignFrameWidth,
  DesignNodeId,
  DesignPageId,
} from "@t3tools/contracts/designCanvas";
import * as Schema from "effect/Schema";

/** Draft until step 3 (prototype mode, ADR 0011) settles the full set. */
export const PrototypeLink = Schema.Struct({
  /** The element that triggers it. Omitted for a frame-level `delay` trigger. */
  nodeId: Schema.optionalKey(DesignNodeId),
  trigger: Schema.Literals(["click", "hover", "press", "delay"]),
  delayMs: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 600_000 }))),
  action: Schema.Union([
    Schema.Struct({
      type: Schema.Literals(["navigate", "overlay"]),
      frameId: DesignFrameId,
      pageId: Schema.optionalKey(DesignPageId),
    }),
    Schema.Struct({ type: Schema.Literal("back") }),
    Schema.Struct({ type: Schema.Literal("scroll"), nodeId: DesignNodeId }),
  ]),
  transition: Schema.optionalKey(
    Schema.Struct({
      type: Schema.Literals(["instant", "dissolve", "slide", "push", "morph"]),
      durationMs: Schema.optionalKey(
        Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10_000 })),
      ),
      easing: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(100))),
    }),
  ),
});
export type PrototypeLink = typeof PrototypeLink.Type;

export const PageFrame = Schema.Struct({
  id: DesignFrameId,
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(120)),
  x: DesignCanvasCoordinate,
  y: DesignCanvasCoordinate,
  width: DesignFrameWidth,
  height: DesignFrameHeight,
  links: Schema.optionalKey(Schema.Array(PrototypeLink)),
});
export type PageFrame = typeof PageFrame.Type;

/**
 * Frames are listed in canvas paint order: later frames draw on top. Side-by-side preview
 * widths (ADR 0015) are app state, not saved here.
 */
export const PageFile = Schema.Struct({
  version: Schema.Literal(1),
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(120)),
  frames: Schema.Array(PageFrame).check(
    Schema.makeFilter((frames) =>
      new Set(frames.map((frame) => frame.id)).size === frames.length
        ? true
        : "Each frame id may appear once.",
    ),
  ),
});
export type PageFile = typeof PageFile.Type;

const PageFileJson = Schema.fromJsonString(PageFile);

/** Unknown keys are an error, not stripped: rewriting the file must not lose them. */
export const decodePageFile = Schema.decodeUnknownResult(PageFileJson, {
  onExcessProperty: "error",
});

const encodePage = Schema.encodeSync(PageFile);

/** Keys come out in schema order so the file diffs cleanly. */
export const encodePageFile = (page: PageFile) => `${JSON.stringify(encodePage(page), null, 2)}\n`;

/** `design/pages.json`: the order pages are listed in. */
export const PagesFile = Schema.Struct({
  version: Schema.Literal(1),
  pages: Schema.Array(DesignPageId).check(
    Schema.makeFilter((pages) =>
      new Set(pages).size === pages.length ? true : "Each page id may appear once.",
    ),
  ),
});
export type PagesFile = typeof PagesFile.Type;

export const decodePagesFile = Schema.decodeUnknownResult(Schema.fromJsonString(PagesFile), {
  onExcessProperty: "error",
});

const encodePages = Schema.encodeSync(PagesFile);

export const encodePagesFile = (pages: PagesFile) =>
  `${JSON.stringify(encodePages(pages), null, 2)}\n`;

/**
 * Page folders in listing order: as `pages.json` orders them, then folders it doesn't name
 * (made by hand or another tool) by id. Ids without a folder are skipped.
 */
export function orderPageIds(
  pages: PagesFile | null,
  folders: ReadonlyArray<DesignPageId>,
): ReadonlyArray<DesignPageId> {
  const present = new Set(folders);
  const listed = (pages?.pages ?? []).filter((id) => present.has(id));
  const named = new Set(listed);
  return [...listed, ...folders.filter((id) => !named.has(id)).toSorted()];
}
