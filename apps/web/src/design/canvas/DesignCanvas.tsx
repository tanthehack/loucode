import type {
  DesignFrameId,
  DesignModeKey,
  DesignPageId,
  DesignStyleState,
  DesignStyleTarget,
} from "@t3tools/contracts/designCanvas";
import { canvasBreakpoints, themeBreakpoints } from "@t3tools/design-core/breakpoints";
import type { FrameDoc } from "@t3tools/design-core/model";
import type { PageFile, PageFrame } from "@t3tools/design-core/pageFile";
import type { Theme } from "@t3tools/design-core/theme";
import { PlusIcon, XIcon } from "lucide-react";
import {
  type Ref,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";

import { Button } from "../../components/ui/button";
import {
  Menu,
  MenuGroupLabel,
  MenuItem,
  MenuItemDetail,
  MenuPopup,
  MenuTrigger,
} from "../../components/ui/menu";
import { Text } from "../../components/ui/text";
import {
  CanvasController,
  type DesignCanvasEdit,
  type DesignCanvasHandle,
} from "./CanvasController";
import type { DesignFrameEdit } from "./canvasGestures";
import { registerDesignFonts, type DesignFontFace } from "./fonts";
import { frameHostStyle, renderFrame } from "./frameDom";
import {
  liveWidthsKey,
  useLiveWidthsStore,
  viewLabel,
  viewOffsets,
  widthPresets,
  type WidthPreset,
} from "./liveWidths";
import { RESIZE_HANDLES, type ResizeHandle } from "./resizeMath";
import type { CanvasSelection } from "./selection";
import { TextEditNoticeView, useTextEditing } from "./text/TextEditing";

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
  /** The project's theme (ADR 0037). When set, frames draw with it instead of `tokens`. */
  readonly theme?: Theme | null;
  /** System-only modes (`prefers-color-scheme`) pinned on for every frame; not saved anywhere. */
  readonly previewModes?: ReadonlyArray<DesignModeKey>;
  readonly fonts?: ReadonlyArray<DesignFontFace>;
  /** The whole selection, in the order picked; a frame is `nodeId: null`. */
  readonly onSelectionChange?: (selection: ReadonlyArray<CanvasSelection>) => void;
  /**
   * One frame mutation per gesture or key press, sent on release. Without it the canvas is
   * read-only: it selects but doesn't move, resize or delete.
   */
  readonly onEdit?: (edit: DesignCanvasEdit) => void;
  /**
   * The frame as a running gesture would leave it, or null when the gesture ends. A doc passed
   * here and handed back in `frames` isn't redrawn: the gesture already shows it.
   */
  readonly onPreview?: (frameId: DesignFrameId, doc: FrameDoc | null) => void;
  /** Moving or resizing a frame: its page.json place and size. Without it frames stay put. */
  readonly onFrameEdit?: (edit: DesignFrameEdit) => void;
  /** The width of the view Lou is working in, so the context bar follows it (ADR 0036). */
  readonly onTargetWidthChange?: (width: number) => void;
  /** Where gestures write, from the context bar. Without it, the view's width decides. */
  readonly editTarget?: DesignStyleTarget;
  readonly ref?: Ref<DesignCanvasHandle>;
}

const NO_TOKENS: { readonly [name: string]: string } = {};
const NO_FONTS: ReadonlyArray<DesignFontFace> = [];
const NO_MODES: ReadonlyArray<DesignModeKey> = [];
const NO_WIDTHS: ReadonlyArray<number> = [];

/** An infinite canvas drawing one page's frames, each in its own shadow root, and editing them. */
export function DesignCanvas({
  pageId,
  page,
  frames,
  tokens = NO_TOKENS,
  theme = null,
  previewModes = NO_MODES,
  fonts = NO_FONTS,
  onSelectionChange,
  onEdit,
  onPreview,
  onFrameEdit,
  onTargetWidthChange,
  editTarget,
  ref,
}: DesignCanvasProps) {
  const [controller] = useState(() => new CanvasController());
  useImperativeHandle(ref, () => controller, [controller]);
  const selection = useSyncExternalStore(controller.subscribeSelection, controller.getSelection);
  const liveWidths = useLiveWidthsStore((state) => state.widths);
  const addWidth = useLiveWidthsStore((state) => state.add);
  const removeWidth = useLiveWidthsStore((state) => state.remove);
  const docs = [...frames.values()].flatMap((frame) => (frame.doc ? [frame.doc] : []));
  const breakpoints = canvasBreakpoints(themeBreakpoints(tokens), docs);
  const textEditing = useTextEditing(controller, frames, onEdit);
  const attachViewport = (viewport: HTMLDivElement) => {
    const detachController = controller.attach(viewport);
    const detachText = textEditing.attach(viewport);
    return () => {
      detachText();
      detachController();
    };
  };
  const widthsOf = (frameId: string) => liveWidths[liveWidthsKey(pageId, frameId)] ?? NO_WIDTHS;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the committed frames to the imperative controller, which prunes the selection and measures outlines in the DOM before paint
  useLayoutEffect(() => {
    controller.syncFrames(pageId, page, frames);
  }, [controller, pageId, page, frames]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the imperative controller reads the edit callbacks and target when a gesture or key needs them
  useEffect(() => {
    controller.setEditing({
      ...(onEdit ? { onEdit } : {}),
      ...(onPreview ? { onPreview } : {}),
      ...(onFrameEdit ? { onFrameEdit } : {}),
      ...(onTargetWidthChange ? { onTargetWidthChange } : {}),
      ...(editTarget ? { editTarget } : {}),
      breakpoints,
    });
  }, [controller, onEdit, onPreview, onFrameEdit, onTargetWidthChange, editTarget, breakpoints]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- writes token values into the constructable sheet every frame's shadow root adopts
  useEffect(() => {
    if (theme) controller.setTheme(theme, previewModes);
    else controller.setTokens(tokens);
  }, [controller, tokens, theme, previewModes]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers FontFace objects on document.fonts, outside React
  useEffect(() => {
    registerDesignFonts(fonts);
  }, [fonts]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- forwards selection changes from the controller's store to the parent
  useEffect(() => {
    if (!onSelectionChange) return;
    return controller.subscribeSelection(() => onSelectionChange(controller.getSelection()));
  }, [controller, onSelectionChange]);

  // The context bar's forced state shows on the selected nodes (ADR 0036).
  const forcedState = editTarget?.state;
  const forcedNodesIn = (frameId: string) =>
    forcedState
      ? selection
          .flatMap((entry) => (entry.frameId === frameId && entry.nodeId ? [entry.nodeId] : []))
          .join(" ")
      : "";

  return (
    <div
      ref={attachViewport}
      data-canvas-viewport=""
      tabIndex={0}
      aria-label={`${page.name} canvas`}
      className="relative size-full touch-none overflow-hidden bg-background outline-none select-none data-[space]:cursor-grab data-[panning]:cursor-grabbing"
    >
      <div data-canvas-camera className="absolute top-0 left-0 origin-top-left">
        {page.frames.map((frame) => {
          const doc = frames.get(frame.id)?.doc ?? null;
          const revision = frames.get(frame.id)?.revision ?? 0;
          const forced = forcedNodesIn(frame.id);
          const widths = widthsOf(frame.id);
          const offsets = viewOffsets(frame.width, widths);
          return [
            <CanvasFrame
              key={frame.id}
              frame={frame}
              view={null}
              left={frame.x}
              doc={doc}
              revision={revision}
              forcedState={forcedState}
              forcedNodes={forced}
              controller={controller}
            />,
            ...widths.map((width, index) => (
              <CanvasFrame
                key={`${frame.id}@${width}`}
                frame={frame}
                view={width}
                left={frame.x + offsets[index]!}
                doc={doc}
                revision={revision}
                forcedState={forcedState}
                forcedNodes={forced}
                controller={controller}
              />
            )),
          ];
        })}
        <div data-canvas-labels className="absolute top-0 left-0">
          {page.frames.map((frame) => {
            const widths = widthsOf(frame.id);
            const offsets = viewOffsets(frame.width, widths);
            const key = liveWidthsKey(pageId, frame.id);
            const selected = selection.some((entry) => entry.frameId === frame.id);
            return [
              <FrameLabel
                key={frame.id}
                frame={frame}
                left={frame.x}
                width={frame.width}
                selected={selected}
                presets={widthPresets(breakpoints, [frame.width, ...widths])}
                onAddWidth={(width) => addWidth(key, width)}
              />,
              ...widths.map((width, index) => (
                <ViewLabel
                  key={`${frame.id}@${width}`}
                  frame={frame}
                  view={width}
                  left={frame.x + offsets[index]!}
                  label={viewLabel(breakpoints, width)}
                  selected={selected}
                  onRemove={() => removeWidth(key, width)}
                />
              )),
            ];
          })}
        </div>
      </div>
      <div
        data-canvas-hover
        hidden
        className="pointer-events-none absolute top-0 left-0 border border-selection"
      />
      <div data-canvas-outlines className="pointer-events-none absolute top-0 left-0" />
      <div
        data-canvas-insertion
        hidden
        className="pointer-events-none absolute top-0 left-0 bg-selection data-[box]:border-2 data-[box]:border-selection data-[box]:bg-transparent"
      />
      <div
        data-canvas-marquee
        hidden
        className="pointer-events-none absolute top-0 left-0 border border-selection bg-selection/10"
      />
      <div
        data-canvas-selected
        hidden
        className="group pointer-events-none absolute top-0 left-0 border border-selection"
      >
        {RESIZE_HANDLES.map((handle) => (
          <div
            key={handle}
            data-canvas-handle={handle}
            className={`pointer-events-auto absolute hidden group-data-[resizable]:block ${HANDLE_CLASSES[handle]}`}
          />
        ))}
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

const CORNER =
  "size-2 -translate-x-1/2 -translate-y-1/2 rounded-[2px] border border-selection bg-white";
/** Edges are full-length strips under the corner squares, so a frame resizes from any edge. */
const HANDLE_CLASSES: Record<ResizeHandle, string> = {
  n: "top-0 left-0 h-2 w-full -translate-y-1/2 cursor-ns-resize",
  s: "top-full left-0 h-2 w-full -translate-y-1/2 cursor-ns-resize",
  e: "top-0 left-full h-full w-2 -translate-x-1/2 cursor-ew-resize",
  w: "top-0 left-0 h-full w-2 -translate-x-1/2 cursor-ew-resize",
  nw: `top-0 left-0 cursor-nwse-resize ${CORNER}`,
  ne: `top-0 left-full cursor-nesw-resize ${CORNER}`,
  se: `top-full left-full cursor-nwse-resize ${CORNER}`,
  sw: `top-full left-0 cursor-nesw-resize ${CORNER}`,
};

function CanvasFrame({
  frame,
  view,
  left,
  doc,
  revision,
  forcedState,
  forcedNodes,
  controller,
}: {
  frame: PageFrame;
  /** Null for the frame's own width; else the live width this extra view draws at. */
  view: number | null;
  left: number;
  doc: FrameDoc | null;
  revision: number;
  forcedState: DesignStyleState | undefined;
  /** Space-separated node ids shown in `forcedState`; a string so unchanged frames keep their DOM. */
  forcedNodes: string;
  controller: CanvasController;
}) {
  // Runs again only when this frame's model changes, so other frames keep their DOM. A doc the
  // canvas previewed itself is already on screen, so it isn't drawn again.
  const attach = (host: HTMLDivElement) => {
    const forceStates =
      forcedState && forcedNodes
        ? forcedNodes.split(" ").map((nodeId) => ({ nodeId, state: forcedState }))
        : [];
    if (!controller.isOwnPreview(frame.id, doc)) {
      renderFrame(host, doc, controller.tokenSheet, forceStates);
    }
    return controller.registerFrame(frame.id, host, view);
  };
  return (
    <div
      ref={attach}
      data-canvas-frame={frame.id}
      data-canvas-view={view ?? undefined}
      data-revision={revision}
      className="absolute"
      style={{ left, top: frame.y, ...frameHostStyle(view ?? frame.width, frame.height) }}
    />
  );
}

const LABEL_CLASS =
  "absolute flex origin-top-left cursor-default items-center gap-2 overflow-hidden whitespace-nowrap [transform:scale(var(--canvas-inverse-zoom))_translateY(calc(-100%_-_6px))]";

/** Above the frame's top-left corner, kept at screen size whatever the zoom. */
function FrameLabel({
  frame,
  left,
  width,
  selected,
  presets,
  onAddWidth,
}: {
  frame: PageFrame;
  left: number;
  width: number;
  selected: boolean;
  presets: ReadonlyArray<WidthPreset>;
  onAddWidth: (width: number) => void;
}) {
  return (
    <div
      data-canvas-frame-label={frame.id}
      className={LABEL_CLASS}
      style={{ left, top: frame.y, maxWidth: `calc(${width}px / var(--canvas-inverse-zoom))` }}
    >
      <Text variant="caption" tone={selected ? "strong" : "muted"} truncate>
        {frame.name}
      </Text>
      <Text variant="caption" tone="dim" numeric>
        {frame.width}
      </Text>
      {presets.length > 0 ? (
        <Menu>
          <MenuTrigger
            data-canvas-control=""
            render={<Button variant="ghost" size="icon-micro" />}
            aria-label={`Show ${frame.name} at another width`}
          >
            <PlusIcon aria-hidden />
          </MenuTrigger>
          <MenuPopup align="start">
            <MenuGroupLabel>Show at width</MenuGroupLabel>
            {presets.map((preset) => (
              <MenuItem key={preset.width} onClick={() => onAddWidth(preset.width)}>
                {preset.label}
                <MenuItemDetail>{preset.width}</MenuItemDetail>
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      ) : null}
    </div>
  );
}

/** An extra live width's label: where edits in it land, its width, and a way to close it. */
function ViewLabel({
  frame,
  view,
  left,
  label,
  selected,
  onRemove,
}: {
  frame: PageFrame;
  view: number;
  left: number;
  label: string;
  selected: boolean;
  onRemove: () => void;
}) {
  return (
    <div
      data-canvas-frame-label={frame.id}
      data-canvas-view={view}
      className={LABEL_CLASS}
      style={{ left, top: frame.y, maxWidth: `calc(${view}px / var(--canvas-inverse-zoom))` }}
    >
      <Text variant="caption" tone={selected ? "strong" : "muted"} truncate>
        {label}
      </Text>
      <Text variant="caption" tone="dim" numeric>
        {view}
      </Text>
      <Button
        data-canvas-control=""
        variant="ghost"
        size="icon-micro"
        aria-label={`Hide the ${view}px view of ${frame.name}`}
        onClick={onRemove}
      >
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}
