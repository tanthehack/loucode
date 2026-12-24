import type { DesignFrameId, DesignPageId } from "@t3tools/contracts/designCanvas";
import type { FrameDoc } from "@t3tools/design-core/model";
import type { PageFile, PageFrame } from "@t3tools/design-core/pageFile";
import { type Ref, useEffect, useImperativeHandle, useState, useSyncExternalStore } from "react";

import { Text } from "../../components/ui/text";
import { CanvasController, type DesignCanvasHandle } from "./CanvasController";
import { registerDesignFonts, type DesignFontFace } from "./fonts";
import { frameHostStyle, renderFrame } from "./frameDom";
import type { CanvasSelection } from "./selection";
import { TextEditNoticeView, useTextEditing, type TextEdit } from "./text/TextEditing";

export interface DesignCanvasFrame {
  /** Null while loading or when the file can't be read; the frame draws empty. */
  readonly doc: FrameDoc | null;
  readonly revision: number;
}

export interface DesignCanvasProps {
  readonly pageId: DesignPageId;
  readonly page: PageFile;
  /** Keyed by frame id. Pass a new entry only for a frame that changed: the rest keep their DOM. */
  readonly frames: ReadonlyMap<DesignFrameId, DesignCanvasFrame>;
  /** The project's token values by name, e.g. `{ "--surface": "#fff" }`. */
  readonly tokens?: { readonly [name: string]: string };
  readonly fonts?: ReadonlyArray<DesignFontFace>;
  readonly onSelectionChange?: (selection: CanvasSelection | null) => void;
  /** Edits made on the canvas. Without it the canvas is read-only. */
  readonly onEdit?: (edit: TextEdit) => void;
  readonly ref?: Ref<DesignCanvasHandle>;
}

const NO_TOKENS: { readonly [name: string]: string } = {};
const NO_FONTS: ReadonlyArray<DesignFontFace> = [];

/** An infinite canvas drawing one page's frames, each in its own shadow root. */
export function DesignCanvas({
  pageId,
  page,
  frames,
  tokens = NO_TOKENS,
  fonts = NO_FONTS,
  onSelectionChange,
  onEdit,
  ref,
}: DesignCanvasProps) {
  const [controller] = useState(() => new CanvasController());
  useImperativeHandle(ref, () => controller, [controller]);
  const selection = useSyncExternalStore(controller.subscribeSelection, controller.getSelection);
  const textEditing = useTextEditing(controller, frames, onEdit);
  const attachViewport = (viewport: HTMLDivElement) => {
    const detachController = controller.attach(viewport);
    const detachText = textEditing.attach(viewport);
    return () => {
      detachText();
      detachController();
    };
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the committed frames to the imperative controller, which prunes the selection and measures outlines in the DOM
  useEffect(() => {
    controller.syncFrames(pageId, page, frames);
  }, [controller, pageId, page, frames]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- writes token values into the constructable sheet every frame's shadow root adopts
  useEffect(() => {
    controller.setTokens(tokens);
  }, [controller, tokens]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers FontFace objects on document.fonts, outside React
  useEffect(() => {
    registerDesignFonts(fonts);
  }, [fonts]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- forwards selection changes from the controller's store to the parent
  useEffect(() => {
    if (!onSelectionChange) return;
    return controller.subscribeSelection(() => onSelectionChange(controller.getSelection()));
  }, [controller, onSelectionChange]);

  return (
    <div
      ref={attachViewport}
      data-canvas-viewport=""
      tabIndex={0}
      aria-label={`${page.name} canvas`}
      className="relative size-full touch-none overflow-hidden bg-background outline-none select-none data-[space]:cursor-grab data-[panning]:cursor-grabbing"
    >
      <div data-canvas-camera className="absolute top-0 left-0 origin-top-left">
        {page.frames.map((frame) => (
          <CanvasFrame
            key={frame.id}
            frame={frame}
            doc={frames.get(frame.id)?.doc ?? null}
            revision={frames.get(frame.id)?.revision ?? 0}
            controller={controller}
          />
        ))}
        <div data-canvas-labels className="absolute top-0 left-0">
          {page.frames.map((frame) => (
            <FrameLabel key={frame.id} frame={frame} selected={selection?.frameId === frame.id} />
          ))}
        </div>
      </div>
      <div
        data-canvas-hover
        hidden
        className="pointer-events-none absolute top-0 left-0 border border-selection"
      />
      <div
        data-canvas-selected
        hidden
        className="pointer-events-none absolute top-0 left-0 border border-selection"
      >
        <div className="absolute top-full left-1/2 mt-1.5 flex h-4 -translate-x-1/2 items-center rounded-sm bg-selection px-1.5 text-white">
          <Text variant="micro" tone="inherit" numeric>
            <span data-canvas-size />
          </Text>
        </div>
      </div>
      <TextEditNoticeView editing={textEditing} />
    </div>
  );
}

function CanvasFrame({
  frame,
  doc,
  revision,
  controller,
}: {
  frame: PageFrame;
  doc: FrameDoc | null;
  revision: number;
  controller: CanvasController;
}) {
  // Runs again only when this frame's model changes, so other frames keep their DOM.
  const attach = (host: HTMLDivElement) => {
    renderFrame(host, doc, controller.tokenSheet);
    return controller.registerFrame(frame.id, host);
  };
  return (
    <div
      ref={attach}
      data-canvas-frame={frame.id}
      data-revision={revision}
      className="absolute"
      style={{ left: frame.x, top: frame.y, ...frameHostStyle(frame.width, frame.height) }}
    />
  );
}

/** Above the frame's top-left corner, kept at screen size whatever the zoom. */
function FrameLabel({ frame, selected }: { frame: PageFrame; selected: boolean }) {
  return (
    <div
      data-canvas-frame-label={frame.id}
      className="absolute flex origin-top-left cursor-default items-center gap-2 overflow-hidden whitespace-nowrap [transform:scale(var(--canvas-inverse-zoom))_translateY(calc(-100%_-_6px))]"
      style={{
        left: frame.x,
        top: frame.y,
        maxWidth: `calc(${frame.width}px / var(--canvas-inverse-zoom))`,
      }}
    >
      <Text variant="caption" tone={selected ? "strong" : "muted"} truncate>
        {frame.name}
      </Text>
      <Text variant="caption" tone="dim" numeric>
        {frame.width}
      </Text>
    </div>
  );
}
