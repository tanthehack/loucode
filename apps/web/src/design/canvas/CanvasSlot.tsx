import type { DesignFrameId, DesignPageId } from "@t3tools/contracts/designCanvas";
import type { FrameDoc } from "@t3tools/design-core/model";
import type { PageFile } from "@t3tools/design-core/pageFile";
import { useEffect, useRef } from "react";

import type { DesignCanvasHandle } from "./CanvasController";
import type { DesignCanvasPage, LoadedFrame } from "./canvasStore";
import { DesignCanvas, type DesignCanvasFrame } from "./DesignCanvas";
import { isSameSelection, type CanvasSelection } from "./selection";
import {
  canvasSelectionFor,
  nodeRefFromCanvas,
  useDesignSelectionStore,
  type DesignSelectionState,
} from "./selectionStore";

export interface DesignCanvasMountProps {
  readonly page: DesignCanvasPage;
  /** Parsed frame files by frame id; missing while a frame loads. */
  readonly loaded: Readonly<Record<string, LoadedFrame>>;
  /** The project's token values; keep the object stable while they don't change. */
  readonly tokens: { readonly [name: string]: string };
}

const canvasEntries = new WeakMap<LoadedFrame, DesignCanvasFrame>();
const canvasEntry = (loaded: LoadedFrame): DesignCanvasFrame => {
  let entry = canvasEntries.get(loaded);
  if (!entry) {
    entry = { doc: loaded.doc, revision: loaded.revision };
    canvasEntries.set(loaded, entry);
  }
  return entry;
};

const selectionOnPage = (
  state: Pick<DesignSelectionState, "pageId" | "nodes">,
  pageId: DesignPageId,
  docs: (frameId: DesignFrameId) => FrameDoc | null,
) => (state.pageId === pageId ? canvasSelectionFor(state.nodes, docs) : null);

/** The middle of the place: the current page drawn by the canvas renderer. */
export function CanvasSlot(props: DesignCanvasMountProps | { readonly page: null }) {
  if (props.page === null) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-meta text-muted-foreground">
        No pages yet. An agent creates the first one with design_create_page.
      </div>
    );
  }
  return <PageCanvas {...(props as DesignCanvasMountProps)} />;
}

function PageCanvas({ page, loaded, tokens }: DesignCanvasMountProps) {
  const canvas = useRef<DesignCanvasHandle>(null);
  const pageId: DesignPageId = page.pageId;
  const pageFile: PageFile = {
    version: 1,
    name: page.name,
    frames: page.frames.map(({ frameId, name, x, y, width, height }) => ({
      id: frameId,
      name,
      x,
      y,
      width,
      height,
    })),
  };
  const frames = new Map<DesignFrameId, DesignCanvasFrame>();
  for (const [frameId, entry] of Object.entries(loaded)) frames.set(frameId, canvasEntry(entry));
  const docs = (frameId: DesignFrameId): FrameDoc | null => loaded[frameId]?.doc ?? null;

  // The place's store is the one selection; the canvas outlines one node of it.
  const onSelectionChange = (selection: CanvasSelection | null) => {
    const store = useDesignSelectionStore.getState();
    if (isSameSelection(selection, selectionOnPage(store, pageId, docs))) return;
    const ref = selection ? nodeRefFromCanvas(selection, docs) : null;
    if (ref) store.select(pageId, ref);
    else store.clear();
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives the renderer's imperative selection from the place's store, which the layer tree also writes
  useEffect(() => {
    const frameDoc = (frameId: DesignFrameId) => loaded[frameId]?.doc ?? null;
    const show = (state: DesignSelectionState) =>
      canvas.current?.setSelection(selectionOnPage(state, pageId, frameDoc));
    show(useDesignSelectionStore.getState());
    return useDesignSelectionStore.subscribe(show);
  }, [pageId, loaded]);

  return (
    <div data-design-canvas-slot="" className="flex min-h-0 flex-1 flex-col">
      <DesignCanvas
        ref={canvas}
        pageId={pageId}
        page={pageFile}
        frames={frames}
        tokens={tokens}
        onSelectionChange={onSelectionChange}
      />
    </div>
  );
}
