// Keeps the selection store's edit target in step with the canvas: the breakpoint list (the
// theme's names plus widths the loaded frames use) and the selected frame's width, which the
// target follows until the canvas reports the width of the view Lou edits in.
import {
  canvasBreakpoints,
  themeBreakpoints,
  type Breakpoint,
} from "@t3tools/design-core/breakpoints";
import type { FrameDoc } from "@t3tools/design-core/model";
import type { StoreApi } from "zustand";

import type { DesignCanvasState } from "../canvasStore";
import type { DesignSelectionState } from "../selectionStore";

const sameBreakpoints = (a: ReadonlyArray<Breakpoint>, b: ReadonlyArray<Breakpoint>) =>
  a.length === b.length &&
  a.every((entry, index) => entry.width === b[index]!.width && entry.name === b[index]!.name);

/** Starts following; returns the stop function. */
export function followEditContext(
  canvas: StoreApi<DesignCanvasState>,
  selection: StoreApi<DesignSelectionState>,
  tokens: { readonly [name: string]: string },
): () => void {
  const named = themeBreakpoints(tokens);
  let framesSeen: DesignCanvasState["frames"] | null = null;
  let breakpoints = selection.getState().breakpoints;

  const sync = () => {
    const state = canvas.getState();
    // Walking every frame is only worth it when the server's copy changed, not per preview.
    if (state.frames !== framesSeen) {
      framesSeen = state.frames;
      const docs = Object.values(state.frames).flatMap((frame): FrameDoc[] =>
        frame.doc ? [frame.doc] : [],
      );
      const next = canvasBreakpoints(named, docs);
      if (!sameBreakpoints(next, breakpoints)) breakpoints = next;
    }
    const current = selection.getState();
    const frameId = current.nodes.at(-1)?.frameId;
    const page = state.pages.find((entry) => entry.pageId === current.pageId);
    const frameWidth = page?.frames.find((frame) => frame.frameId === frameId)?.width ?? null;
    if (current.breakpoints !== breakpoints || current.frameWidth !== frameWidth) {
      current.setEditContext({ breakpoints, frameWidth });
    }
  };

  sync();
  const stopCanvas = canvas.subscribe(sync);
  const stopSelection = selection.subscribe(sync);
  return () => {
    stopCanvas();
    stopSelection();
  };
}
