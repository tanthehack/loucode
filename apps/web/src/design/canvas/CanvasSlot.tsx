import type { DesignFrameId, DesignModeKey, DesignPageId } from "@t3tools/contracts/designCanvas";
import type { FrameDoc } from "@t3tools/design-core/model";
import type { PageFile } from "@t3tools/design-core/pageFile";
import type { Theme } from "@t3tools/design-core/theme";
import { useEffect, useRef } from "react";

import type { DesignCanvasEdit, DesignCanvasHandle } from "./CanvasController";
import type { DesignFrameEdit } from "./canvasGestures";
import type { DesignCanvasPage, LoadedFrame } from "./canvasStore";
import { DesignCanvas, type DesignCanvasFrame } from "./DesignCanvas";
import { isSameSelectionList, type CanvasSelection } from "./selection";
import {
  canvasSelectionFor,
  nodeRefFromCanvas,
  useDesignSelectionStore,
  type DesignNodeRef,
  type DesignSelectionState,
} from "./selectionStore";

export interface DesignCanvasMountProps {
  readonly page: DesignCanvasPage;
  /** Parsed frame files by frame id; missing while a frame loads. */
  readonly loaded: Readonly<Record<string, LoadedFrame>>;
  /** The project's token values; keep the object stable while they don't change. */
  readonly tokens: { readonly [name: string]: string };
  /** The project's theme; frames draw with it once it's read. */
  readonly theme?: Theme | null;
  /** System-only modes pinned on for every frame ("Preview as dark"). */
  readonly previewModes?: ReadonlyArray<DesignModeKey>;
  /** Edits from canvas gestures and keys; the canvas is read-only without it. */
  readonly onEdit?: (edit: DesignCanvasEdit) => void;
  readonly onPreview?: (frameId: DesignFrameId, doc: FrameDoc | null) => void;
  /** Frame moves and resizes, for page.json. */
  readonly onFrameEdit?: (edit: DesignFrameEdit) => void;
  readonly onTargetWidthChange?: (width: number) => void;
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

const NO_SELECTION: ReadonlyArray<CanvasSelection> = [];

/** A node's size in frame pixels, for the inspector: layout size ignores the canvas zoom. */
export function measureCanvasNode(frameId: DesignFrameId, nodeId: string) {
  const host = document.querySelector(
    `[data-design-canvas-slot] [data-canvas-frame="${CSS.escape(frameId)}"]:not([data-canvas-view])`,
  );
  const element = host?.shadowRoot?.querySelector(`[data-id="${CSS.escape(nodeId)}"]`);
  if (!(element instanceof HTMLElement)) return null;
  return { width: element.offsetWidth, height: element.offsetHeight };
}

const selectionOnPage = (
  state: Pick<DesignSelectionState, "pageId" | "nodes">,
  pageId: DesignPageId,
  docs: (frameId: DesignFrameId) => FrameDoc | null,
) => (state.pageId === pageId ? canvasSelectionFor(state.nodes, docs) : NO_SELECTION);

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

function PageCanvas({
  page,
  loaded,
  tokens,
  theme,
  previewModes,
  onEdit,
  onPreview,
  onFrameEdit,
  onTargetWidthChange,
}: DesignCanvasMountProps) {
  const canvas = useRef<DesignCanvasHandle>(null);
  const target = useDesignSelectionStore((state) => state.target);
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

  // The place's store is the one selection; the canvas draws and edits all of it.
  const onSelectionChange = (selection: ReadonlyArray<CanvasSelection>) => {
    const store = useDesignSelectionStore.getState();
    if (isSameSelectionList(selection, selectionOnPage(store, pageId, docs))) return;
    const refs = selection.flatMap((entry): DesignNodeRef[] => {
      const ref = nodeRefFromCanvas(entry, docs);
      return ref ? [ref] : [];
    });
    if (refs.length > 0) store.setNodes(pageId, refs);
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
        {...(theme ? { theme } : {})}
        {...(previewModes ? { previewModes } : {})}
        onSelectionChange={onSelectionChange}
        editTarget={target}
        {...(onEdit ? { onEdit } : {})}
        {...(onPreview ? { onPreview } : {})}
        {...(onFrameEdit ? { onFrameEdit } : {})}
        {...(onTargetWidthChange ? { onTargetWidthChange } : {})}
      />
    </div>
  );
}
