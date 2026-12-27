// Pan, zoom, hover, selection and editing gestures for one canvas, outside React so a gesture
// costs a few style writes per pointermove and nothing runs while the canvas is idle.
import type {
  DesignFrameId,
  DesignGetSelectionResult,
  DesignModeKey,
  DesignNodeId,
  DesignPageId,
  DesignStyleTarget,
} from "@t3tools/contracts/designCanvas";
import { targetForWidth, type Breakpoint } from "@t3tools/design-core/breakpoints";
import { findElement, type FrameDoc } from "@t3tools/design-core/model";
import type { FrameOp } from "@t3tools/design-core/ops";
import type { PageFile, PageFrame } from "@t3tools/design-core/pageFile";
import type { Theme } from "@t3tools/design-core/theme";

import {
  fitBounds,
  panBy,
  screenToWorld,
  unionRects,
  wheelPixels,
  wheelZoomFactor,
  zoomAt,
  type Camera,
  type Point,
  type Rect,
} from "./camera";
import { commandForKey, runCanvasCommand, type CommandHost } from "./canvasCommands";
import {
  startFrameMove,
  startFrameResize,
  startMarquee,
  startMove,
  startNodeResize,
  type DesignFrameEdit,
  type Gesture,
} from "./canvasGestures";
import type { DropIndicator } from "./dropTarget";
import { observeResize } from "../../lib/observeResize";
import {
  createTokenSheet,
  findNodeElement,
  frameHostStyle,
  renderFrame,
  writeThemeSheet,
  writeTokenSheet,
  type ForcedState,
} from "./frameDom";
import { layoutBoxOf, worldRect } from "./measure";
import type { ResizeHandle } from "./resizeMath";
import {
  describeSelection,
  isSameSelection,
  isSameSelectionList,
  pointerTarget,
  pruneSelection,
  pruneSelectionList,
  type CanvasSelection,
  type PointerTarget,
} from "./selection";
import { pickNode, stepInto, toggleIn } from "./selectionRules";

export interface FrameCaptureRequest {
  readonly frameId: DesignFrameId;
  readonly nodeId?: DesignNodeId;
  /** Draw the frame at this width instead of its page.json width, to see a breakpoint. */
  readonly width?: number;
  readonly forceStates?: ReadonlyArray<ForcedState>;
}

export interface FrameCaptureTarget {
  /** The frame host, drawn in full (no content-visibility skipping) inside the given container. */
  readonly host: HTMLElement;
  /** What to capture: the node inside the shadow root, or the host. */
  readonly element: Element;
  readonly dispose: () => void;
}

/** One frame mutation from a canvas gesture or key; `groupId` ties a gesture's edits together. */
export interface DesignCanvasEdit {
  readonly frameId: DesignFrameId;
  readonly ops: ReadonlyArray<FrameOp>;
  readonly groupId?: string;
}

/** What the canvas may edit, and where its edits go. Without `onEdit` it's read-only. */
export interface CanvasEditing {
  readonly onEdit?: (edit: DesignCanvasEdit) => void;
  readonly onPreview?: (frameId: DesignFrameId, doc: FrameDoc | null) => void;
  readonly onFrameEdit?: (edit: DesignFrameEdit) => void;
  readonly onTargetWidthChange?: (width: number) => void;
  /** Where gestures write (the context bar's target). Without it, the view's width decides. */
  readonly editTarget?: DesignStyleTarget;
  readonly breakpoints: ReadonlyArray<Breakpoint>;
}

/** What the place mounting the canvas can ask of it. */
export interface DesignCanvasHandle {
  /** The selected nodes in the order picked; a frame is `nodeId: null`. */
  readonly getSelection: () => ReadonlyArray<CanvasSelection>;
  readonly setSelection: (selection: ReadonlyArray<CanvasSelection>) => void;
  readonly subscribeSelection: (listener: () => void) => () => void;
  /** The answer to `design_get_selection`. */
  readonly describeSelection: () => DesignGetSelectionResult;
  readonly zoomIn: () => void;
  readonly zoomOut: () => void;
  readonly zoomToFit: () => void;
  readonly zoomToActualSize: () => void;
  /** The live element on the canvas: the frame host, or a node inside its shadow root. */
  readonly getFrameElement: (frameId: DesignFrameId, nodeId?: DesignNodeId) => Element | null;
  /**
   * Draws a fresh copy of a frame into `container` for a screenshot, at another width or with
   * states forced if asked, once document fonts are ready. Null when the frame isn't loaded.
   */
  readonly mountForCapture: (
    request: FrameCaptureRequest,
    container: HTMLElement,
  ) => Promise<FrameCaptureTarget | null>;
}

const GESTURE_SETTLE_MS = 150;
const CLICK_SLOP_PX = 4;
const KEY_ZOOM_STEP = 2;
const INVERSE_ZOOM_VAR = "--canvas-inverse-zoom";
/** How long a moved or resized frame keeps its preview waiting for page.json to follow. */
const FRAME_PREVIEW_HOLD_MS = 3000;

const NO_SELECTION: ReadonlyArray<CanvasSelection> = [];

/** A frame's own view has no width key; an extra live width is keyed by its width. */
const viewKey = (frameId: string, view: number | null) =>
  view === null ? frameId : `${frameId}@${view}`;

interface Press {
  readonly pointerId: number;
  readonly at: Point;
  /** Zero for resize handles, which start on the first movement. */
  readonly slop: number;
  start: (() => Gesture | null) | null;
  readonly click: () => void;
}

const isEditable = (event: Event) => {
  const origin = event.composedPath()[0];
  return (
    origin instanceof HTMLElement &&
    (origin.isContentEditable || origin.localName === "input" || origin.localName === "textarea")
  );
};

export class CanvasController implements DesignCanvasHandle, CommandHost {
  readonly tokenSheet = createTokenSheet();

  private camera: Camera = { x: 0, y: 0, zoom: 1 };
  private applied: Camera | null = null;
  private viewport: HTMLElement | null = null;
  private frameId = 0;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly hosts = new Map<string, HTMLElement>();
  private pageId: DesignPageId | null = null;
  private pageFrames: ReadonlyArray<PageFrame> = [];
  private docs: ReadonlyMap<string, FrameDoc | null> = new Map();
  private fittedPageId: DesignPageId | null = null;
  private tokensCss: string | null = null;
  private sheetTheme: Theme | null = null;
  private sheetMedia = "";
  private editing: CanvasEditing = { breakpoints: [] };

  private outlineRects: {
    hover: Rect | null;
    box: Rect | null;
    nodes: ReadonlyArray<Rect>;
  } = { hover: null, box: null, nodes: [] };
  /** Set while a gesture draws the selection box itself. */
  private gestureBox: Rect | null = null;
  private indicator: DropIndicator | null = null;
  private marquee: Rect | null = null;
  private selection: ReadonlyArray<CanvasSelection> = NO_SELECTION;
  private hover: CanvasSelection | null = null;
  private readonly listeners = new Set<() => void>();
  /** The view Lou last pressed in; its width is where edits land. */
  private active: { frameId: DesignFrameId; view: number | null } | null = null;
  private reportedWidth: number | null = null;

  private spaceHeld = false;
  private pan: { pointerId: number; last: Point } | null = null;
  private press: Press | null = null;
  private gesture: { pointerId: number; gesture: Gesture } | null = null;
  /** Docs this canvas handed to `onPreview`: already drawn by the gesture, so not redrawn. */
  private readonly ownPreviews = new Map<string, FrameDoc>();
  private readonly pendingPreviews = new Map<string, FrameDoc>();
  private previewFrame = 0;
  private readonly heldFrames = new Map<
    string,
    { frame: PageFrame; settle: () => void; timer: ReturnType<typeof setTimeout> }
  >();
  private textInput: Element | null = null;

  attach = (viewport: HTMLDivElement) => {
    this.viewport = viewport;
    this.applied = null;
    this.apply();
    const options = { capture: true } as const;
    const listeners: Array<[string, EventListener, AddEventListenerOptions]> = [
      ["wheel", this.onWheel as EventListener, { passive: false }],
      ["pointerdown", this.onPointerDown as EventListener, options],
      ["pointermove", this.onPointerMove as EventListener, options],
      ["pointerup", this.onPointerUp as EventListener, options],
      ["pointercancel", this.onPointerCancel as EventListener, options],
      ["pointerleave", this.onPointerLeave, {}],
      ["click", this.onClick as EventListener, options],
      ["dblclick", this.onDoubleClick as EventListener, options],
      ["auxclick", this.preventDefault, options],
      ["dragstart", this.preventDefault, options],
      ["submit", this.preventDefault, options],
      ["focusin", this.onFocusIn, options],
      ["keydown", this.onKeyDown as EventListener, options],
      ["keyup", this.onKeyUp as EventListener, options],
      ["blur", this.onBlur, {}],
    ];
    // While text is edited in place, input inside the editor is the editor's (ADR 0014).
    for (const entry of listeners) {
      if (entry[0] !== "wheel") entry[1] = this.outsideTextInput(entry[1]);
    }
    for (const [type, listener, listenerOptions] of listeners) {
      viewport.addEventListener(type, listener, listenerOptions);
    }
    const stopObserving = observeResize(viewport, () => this.fitPageOnce());
    return () => {
      for (const [type, listener, listenerOptions] of listeners) {
        viewport.removeEventListener(type, listener, listenerOptions);
      }
      stopObserving();
      this.gesture?.gesture.cancel();
      this.gesture = null;
      this.press = null;
      cancelAnimationFrame(this.frameId);
      cancelAnimationFrame(this.previewFrame);
      clearTimeout(this.settleTimer);
      this.frameId = 0;
      this.previewFrame = 0;
      this.viewport = null;
    };
  };

  /** The element being edited as text, whose input the canvas leaves alone. */
  setTextInput = (element: Element | null) => {
    this.textInput = element;
  };

  /** Re-measures the outlines, as when typing changes the edited node's size. */
  refreshOutlines = () => this.syncOutlines();

  private outsideTextInput =
    (listener: EventListener): EventListener =>
    (event) => {
      if (this.textInput && event.composedPath().includes(this.textInput)) return;
      listener(event);
    };

  registerFrame(frameId: string, host: HTMLElement, view: number | null = null) {
    const key = viewKey(frameId, view);
    this.hosts.set(key, host);
    return () => {
      if (this.hosts.get(key) !== host) return;
      this.hosts.delete(key);
      if (view === null) return;
      // Closing the view Lou was working in hands the frame back to its own width. A redraw
      // registers the same view again straight away, so this waits to see if it's really gone.
      queueMicrotask(() => {
        if (this.hosts.has(key) || this.active?.frameId !== frameId || this.active.view !== view) {
          return;
        }
        this.active = { frameId, view: null };
        this.syncOutlines();
      });
    };
  }

  /** True for a doc this canvas previewed itself: the live DOM already shows it. */
  isOwnPreview(frameId: string, doc: FrameDoc | null) {
    return doc !== null && this.ownPreviews.get(frameId) === doc;
  }

  /** After React commits new frames: drop a selection that no longer exists, redraw outlines. */
  syncFrames(
    pageId: DesignPageId,
    page: PageFile,
    frames: ReadonlyMap<string, { readonly doc: FrameDoc | null }>,
  ) {
    this.pageId = pageId;
    this.pageFrames = page.frames;
    this.docs = new Map(page.frames.map((frame) => [frame.id, frames.get(frame.id)?.doc ?? null]));
    this.settleHeldFrames();
    this.hover = pruneSelection(this.hover, this.docs);
    const pruned = pruneSelectionList(this.selection, this.docs);
    if (pruned !== this.selection) this.setSelection(pruned);
    else this.syncOutlines();
    this.fitPageOnce();
  }

  setTokens(tokens: { readonly [name: string]: string }) {
    const css = JSON.stringify(tokens);
    if (css === this.tokensCss && this.sheetTheme === null) return;
    this.tokensCss = css;
    this.sheetTheme = null;
    writeTokenSheet(this.tokenSheet, tokens);
  }

  /** Rebuilds the shared token sheet only when the theme or the pinned system modes change. */
  setTheme(theme: Theme, media: ReadonlyArray<DesignModeKey>) {
    const key = media.join(" ");
    if (theme === this.sheetTheme && key === this.sheetMedia) return;
    this.sheetTheme = theme;
    this.sheetMedia = key;
    this.tokensCss = null;
    writeThemeSheet(this.tokenSheet, theme, media);
  }

  setEditing(editing: CanvasEditing) {
    const handles = Boolean(editing.onEdit) !== Boolean(this.editing.onEdit);
    const frames = Boolean(editing.onFrameEdit) !== Boolean(this.editing.onFrameEdit);
    this.editing = editing;
    if (handles || frames) this.syncOutlines();
  }

  // Selection store (useSyncExternalStore-shaped).

  getSelection = () => this.selection;

  setSelection = (selection: ReadonlyArray<CanvasSelection>) => {
    if (isSameSelectionList(selection, this.selection)) return;
    this.selection = selection.length === 0 ? NO_SELECTION : selection;
    this.syncOutlines();
    for (const listener of this.listeners) listener();
  };

  subscribeSelection = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  describeSelection = () => describeSelection(this.selection, this.pageId, this.docs);

  // Zoom commands.

  zoomIn = () => this.zoomAboutCentre(this.camera.zoom * KEY_ZOOM_STEP);
  zoomOut = () => this.zoomAboutCentre(this.camera.zoom / KEY_ZOOM_STEP);
  zoomToActualSize = () => this.zoomAboutCentre(1);

  zoomToFit = () => {
    const viewport = this.viewport;
    const bounds = unionRects([...this.hosts.values()].map(hostRect));
    if (!viewport || !bounds) return;
    this.setCamera(fitBounds(bounds, viewportSize(viewport)));
  };

  // Capture.

  getFrameElement = (frameId: DesignFrameId, nodeId?: DesignNodeId) => {
    const host = this.hosts.get(frameId);
    if (!host || nodeId === undefined) return host ?? null;
    return host.shadowRoot ? findNodeElement(host.shadowRoot, nodeId) : null;
  };

  mountForCapture = async (request: FrameCaptureRequest, container: HTMLElement) => {
    const frame = this.pageFrames.find((entry) => entry.id === request.frameId);
    const doc = this.docs.get(request.frameId);
    if (!frame || !doc) return null;
    const host = document.createElement("div");
    Object.assign(host.style, frameHostStyle(request.width ?? frame.width, frame.height), {
      contentVisibility: "visible",
    });
    container.append(host);
    const root = renderFrame(host, doc, this.tokenSheet, request.forceStates);
    await document.fonts.ready;
    const element =
      request.nodeId === undefined ? host : (findNodeElement(root, request.nodeId) ?? host);
    return { host, element, dispose: () => host.remove() };
  };

  // What gestures and commands read and write (GestureHost, CommandHost).

  zoom = () => this.applied?.zoom ?? this.camera.zoom;
  frameDoc = (frameId: DesignFrameId) => this.docs.get(frameId) ?? null;
  pageFrame = (frameId: DesignFrameId) => this.pageFrames.find((frame) => frame.id === frameId);
  primaryHost = (frameId: DesignFrameId) => this.hosts.get(frameId) ?? null;
  activeFrame = () => this.active?.frameId ?? this.pageFrames[0]?.id ?? null;

  viewRoot = (frameId: DesignFrameId) => this.viewHost(frameId)?.shadowRoot ?? null;

  frameChrome = (frameId: DesignFrameId) => [
    ...this.viewHosts(frameId),
    ...this.labelsOf(frameId, () => true),
  ];

  viewsRightOf = (frameId: DesignFrameId) => [
    ...this.viewHosts(frameId).filter((host) => host !== this.hosts.get(frameId)),
    ...this.labelsOf(frameId, (label) => label.hasAttribute("data-canvas-view")),
  ];

  worldRect = (element: Element) =>
    this.viewport && this.applied
      ? worldRect(element, this.viewport, this.applied)
      : { x: 0, y: 0, width: 0, height: 0 };

  layoutBox = (element: Element, frameId: DesignFrameId, nodeId: string) => {
    const node = this.docs.get(frameId)?.root;
    const model = node ? findElement(node, nodeId) : undefined;
    return model && this.viewport && this.applied
      ? layoutBoxOf(element, model, this.viewport, this.applied)
      : null;
  };

  editContext = (frameId: DesignFrameId) => {
    const width = this.viewWidth(frameId);
    const target = this.editing.editTarget ?? targetForWidth(this.editing.breakpoints, width);
    return { target, view: { width, state: target.state ?? null } };
  };

  showBox = (rect: Rect | null) => {
    this.gestureBox = rect;
    if (rect) this.writeSize(rect);
    else this.syncOutlines();
    this.placeOutlines();
  };

  showIndicator = (indicator: DropIndicator | null) => {
    this.indicator = indicator;
    this.placeOutlines();
  };

  showMarquee = (rect: Rect | null) => {
    this.marquee = rect;
    this.placeOutlines();
  };

  /** Previews go out at most once per animation frame; clearing one goes out at once. */
  preview = (frameId: DesignFrameId, doc: FrameDoc | null) => {
    const onPreview = this.editing.onPreview;
    if (!onPreview) return;
    if (doc === null) {
      this.pendingPreviews.delete(frameId);
      if (this.ownPreviews.delete(frameId)) onPreview(frameId, null);
      return;
    }
    this.pendingPreviews.set(frameId, doc);
    if (this.previewFrame !== 0) return;
    this.previewFrame = requestAnimationFrame(() => {
      this.previewFrame = 0;
      for (const [pending, next] of this.pendingPreviews) {
        this.ownPreviews.set(pending, next);
        this.editing.onPreview?.(pending, next);
      }
      this.pendingPreviews.clear();
    });
  };

  edit = (frameId: DesignFrameId, ops: ReadonlyArray<FrameOp>, groupId: string) =>
    this.editing.onEdit?.({ frameId, ops, groupId });

  frameEdit = (edit: DesignFrameEdit) => this.editing.onFrameEdit?.(edit);

  holdFramePreview = (frameId: DesignFrameId, settle: () => void, restore: () => void) => {
    const frame = this.pageFrame(frameId);
    if (!frame) return restore();
    const held = this.heldFrames.get(frameId);
    if (held) clearTimeout(held.timer);
    const timer = setTimeout(() => {
      this.heldFrames.delete(frameId);
      restore();
      this.syncOutlines();
    }, FRAME_PREVIEW_HOLD_MS);
    this.heldFrames.set(frameId, { frame, settle, timer });
  };

  private settleHeldFrames() {
    for (const [frameId, held] of this.heldFrames) {
      const now = this.pageFrame(frameId);
      const same =
        now !== undefined &&
        now.x === held.frame.x &&
        now.y === held.frame.y &&
        now.width === held.frame.width &&
        now.height === held.frame.height;
      if (same) continue;
      clearTimeout(held.timer);
      this.heldFrames.delete(frameId);
      held.settle();
    }
  }

  private viewHosts(frameId: DesignFrameId) {
    return [...this.hosts].flatMap(([key, host]) =>
      key === frameId || key.startsWith(`${frameId}@`) ? [host] : [],
    );
  }

  private labelsOf(frameId: DesignFrameId, keep: (label: HTMLElement) => boolean) {
    const labels =
      this.viewport?.querySelectorAll<HTMLElement>(`[data-canvas-frame-label="${frameId}"]`) ?? [];
    return [...labels].filter(keep);
  }

  private viewHost(frameId: DesignFrameId) {
    const view = this.active?.frameId === frameId ? this.active.view : null;
    return this.hosts.get(viewKey(frameId, view)) ?? this.hosts.get(frameId) ?? null;
  }

  private viewWidth(frameId: DesignFrameId) {
    const view = this.active?.frameId === frameId ? this.active.view : null;
    return view ?? this.pageFrame(frameId)?.width ?? 0;
  }

  /** Pressing in a view makes it the one edits land in, and tells the context bar its width. */
  private activate(frameId: DesignFrameId, view: number | null) {
    const changed = this.active?.frameId !== frameId || this.active.view !== view;
    this.active = { frameId, view };
    if (changed) this.syncOutlines();
    const width = this.viewWidth(frameId);
    if (width !== this.reportedWidth) {
      this.reportedWidth = width;
      this.editing.onTargetWidthChange?.(width);
    }
  }

  // Camera.

  private zoomAboutCentre(zoom: number) {
    if (!this.viewport) return;
    const { width, height } = viewportSize(this.viewport);
    this.setCamera(zoomAt(this.camera, { x: width / 2, y: height / 2 }, zoom));
  }

  private setCamera(camera: Camera) {
    this.camera = camera;
    this.markGesture();
    if (this.frameId === 0) {
      this.frameId = requestAnimationFrame(() => {
        this.frameId = 0;
        this.apply();
      });
    }
  }

  private apply() {
    const viewport = this.viewport;
    const cameraLayer = viewport?.querySelector<HTMLElement>("[data-canvas-camera]");
    if (!viewport || !cameraLayer) return;
    const { x, y, zoom } = this.camera;
    cameraLayer.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    // Only the labels read it: set higher, every frame would inherit it and restyle.
    if (this.applied?.zoom !== zoom) {
      viewport
        .querySelector<HTMLElement>("[data-canvas-labels]")
        ?.style.setProperty(INVERSE_ZOOM_VAR, String(1 / zoom));
    }
    this.applied = this.camera;
    this.placeOutlines();
  }

  /** `will-change` only while moving: left on, it rasterizes text blurry at other zooms. */
  private markGesture() {
    const cameraLayer = this.viewport?.querySelector<HTMLElement>("[data-canvas-camera]");
    if (!cameraLayer) return;
    cameraLayer.style.willChange = "transform";
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => {
      cameraLayer.style.willChange = "";
    }, GESTURE_SETTLE_MS);
  }

  private fitPageOnce() {
    const viewport = this.viewport;
    if (!viewport || this.pageId === null || this.fittedPageId === this.pageId) return;
    const { width, height } = viewportSize(viewport);
    const bounds = unionRects([...this.hosts.values()].map(hostRect));
    if (width === 0 || height === 0 || !bounds) return;
    this.fittedPageId = this.pageId;
    this.camera = fitBounds(bounds, { width, height });
    this.apply();
    this.syncOutlines();
  }

  private pointerIn(event: { clientX: number; clientY: number }): Point {
    const rect = this.viewport!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private worldAt(event: { clientX: number; clientY: number }): Point {
    return screenToWorld(this.applied ?? this.camera, this.pointerIn(event));
  }

  // Input.

  private preventDefault = (event: Event) => event.preventDefault();

  private onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const viewport = this.viewport;
    if (!viewport) return;
    const delta = wheelPixels(event, viewport.clientHeight);
    if (event.ctrlKey || event.metaKey) {
      const anchor = this.pointerIn(event);
      this.setCamera(zoomAt(this.camera, anchor, this.camera.zoom * wheelZoomFactor(delta.y)));
      return;
    }
    // A mouse wheel with shift scrolls sideways where the OS doesn't swap the axes itself.
    const horizontal = event.shiftKey && delta.x === 0;
    this.setCamera(panBy(this.camera, horizontal ? -delta.y : -delta.x, horizontal ? 0 : -delta.y));
  };

  private onPointerDown = (event: PointerEvent) => {
    const viewport = this.viewport;
    if (!viewport || isEditable(event)) return;
    const target = pointerTarget(event.composedPath() as Element[]);
    if (target?.kind === "control") return;
    // Nothing inside a frame takes focus, selects text or follows a link on the canvas.
    event.preventDefault();
    viewport.focus({ preventScroll: true });
    if (event.button === 1 || (event.button === 0 && this.spaceHeld)) {
      this.pan = { pointerId: event.pointerId, last: this.pointerIn(event) };
      viewport.setPointerCapture(event.pointerId);
      viewport.dataset.panning = "";
      this.setHover(null);
      return;
    }
    if (event.button !== 0 || this.gesture) return;
    const world = this.worldAt(event);
    const press = (start: Press["start"], click: () => void, slop = CLICK_SLOP_PX) => {
      this.press = { pointerId: event.pointerId, at: this.pointerIn(event), slop, start, click };
    };
    const shift = event.shiftKey;
    const noop = () => {};

    if (target?.kind === "handle") {
      press(() => this.startResize(target.handle, world), noop, 0);
      return;
    }
    if (target?.kind === "label") {
      this.activate(target.frameId, target.view);
      const frame: CanvasSelection = { frameId: target.frameId, nodeId: null };
      const canMove = this.editing.onFrameEdit !== undefined;
      press(canMove ? () => startFrameMove(this, target.frameId, world) : null, () =>
        this.setSelection(shift ? toggleIn(this.selection, frame, isSameSelection) : [frame]),
      );
      if (!shift && !this.selection.some((entry) => isSameSelection(entry, frame))) {
        this.setSelection([frame]);
      }
      return;
    }
    if (target?.kind !== "node") {
      press(
        () => startMarquee(this, this.frameCandidates(), world, shift),
        () => {
          if (!shift) this.setSelection([]);
        },
      );
      return;
    }
    this.activate(target.frameId, target.view);
    const picked = this.pick(target, event.metaKey || event.ctrlKey);
    if (picked === null) return;
    if (picked.nodeId === null) {
      // The frame's background: a click selects the frame, a drag selects its children.
      press(
        () => startMarquee(this, this.childCandidates(picked.frameId), world, shift),
        () =>
          this.setSelection(shift ? toggleIn(this.selection, picked, isSameSelection) : [picked]),
      );
      return;
    }
    const selected = this.selection.some((entry) => isSameSelection(entry, picked));
    const drag = this.editing.onEdit ? () => startMove(this, picked.frameId, world) : null;
    if (shift) {
      this.setSelection(toggleIn(this.selection, picked, isSameSelection));
      press(selected ? null : drag, noop);
      return;
    }
    if (!selected) this.setSelection([picked]);
    // Pressing on a node already in a multi-selection drags them all; a click picks just it.
    press(drag, () => this.setSelection([picked]));
  };

  private onPointerMove = (event: PointerEvent) => {
    const pan = this.pan;
    if (pan && event.pointerId === pan.pointerId) {
      const at = this.pointerIn(event);
      this.pan = { ...pan, last: at };
      this.setCamera(panBy(this.camera, at.x - pan.last.x, at.y - pan.last.y));
      return;
    }
    const modifiers = { shift: event.shiftKey, alt: event.altKey };
    const gesture = this.gesture;
    if (gesture && event.pointerId === gesture.pointerId) {
      gesture.gesture.move(this.worldAt(event), modifiers);
      return;
    }
    const press = this.press;
    if (press && event.pointerId === press.pointerId) {
      const at = this.pointerIn(event);
      if (Math.hypot(at.x - press.at.x, at.y - press.at.y) <= press.slop && press.slop > 0) return;
      const start = press.start;
      press.start = null;
      const started = start?.() ?? null;
      if (!started) return;
      this.press = null;
      this.gesture = { pointerId: event.pointerId, gesture: started };
      this.viewport?.setPointerCapture(event.pointerId);
      this.viewport?.setAttribute("data-gesture", "");
      this.setHover(null);
      started.move(this.worldAt(event), modifiers);
      return;
    }
    if (event.buttons !== 0) return;
    const target = pointerTarget(event.composedPath() as Element[]);
    if (target?.kind === "label") this.setHover({ frameId: target.frameId, nodeId: null });
    else if (target?.kind === "node")
      this.setHover(this.pick(target, event.metaKey || event.ctrlKey));
    else this.setHover(null);
  };

  private onPointerUp = (event: PointerEvent) => {
    const pan = this.pan;
    if (pan && event.pointerId === pan.pointerId) {
      this.pan = null;
      delete this.viewport?.dataset.panning;
      return;
    }
    const gesture = this.gesture;
    if (gesture && event.pointerId === gesture.pointerId) {
      this.gesture = null;
      this.viewport?.removeAttribute("data-gesture");
      gesture.gesture.end();
      return;
    }
    const press = this.press;
    if (press && event.pointerId === press.pointerId) {
      this.press = null;
      press.click();
    }
  };

  private onPointerCancel = (event: PointerEvent) => {
    if (this.gesture?.pointerId === event.pointerId) this.cancelGesture();
    this.press = null;
    this.onPointerUp(event);
  };

  private cancelGesture() {
    const gesture = this.gesture;
    if (!gesture) return false;
    this.gesture = null;
    this.viewport?.removeAttribute("data-gesture");
    gesture.gesture.cancel();
    return true;
  }

  private onPointerLeave = (event: Event) => {
    if (event.target === this.viewport) this.setHover(null);
  };

  // Selection happens on press; a click only stops links and buttons inside frames.
  private onClick = (event: MouseEvent) => {
    if (pointerTarget(event.composedPath() as Element[])?.kind === "control") return;
    event.preventDefault();
  };

  /** Steps into the focused node toward the pointer; a leaf is left for text editing. */
  private onDoubleClick = (event: MouseEvent) => {
    if (isEditable(event)) return;
    const target = pointerTarget(event.composedPath() as Element[]);
    if (target?.kind !== "node") return;
    const doc = this.docs.get(target.frameId);
    if (!doc) return;
    const focus = this.focusIn(target.frameId) ?? doc.root.id;
    const next = stepInto(doc, focus, target.nodeId ?? doc.root.id);
    if (next === null) return;
    event.preventDefault();
    this.setSelection([{ frameId: target.frameId, nodeId: next }]);
  };

  private onFocusIn = (event: Event) => {
    if (isEditable(event)) return;
    const target = pointerTarget(event.composedPath() as Element[]);
    if (target?.kind === "control") return;
    if (event.target !== this.viewport) this.viewport?.focus({ preventScroll: true });
  };

  private onKeyDown = (event: KeyboardEvent) => {
    if (isEditable(event)) return;
    if (event.key === " ") {
      event.preventDefault();
      if (!this.spaceHeld) {
        this.spaceHeld = true;
        if (this.viewport) this.viewport.dataset.space = "";
      }
      return;
    }
    if (event.key === "Escape" && this.cancelGesture()) {
      event.preventDefault();
      return;
    }
    if (this.gesture) return;
    const command = commandForKey(event, this.editing.onEdit !== undefined);
    if (command) {
      if (runCanvasCommand(this, command)) event.preventDefault();
      return;
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const zoom =
      event.key === "=" || event.key === "+"
        ? this.zoomIn
        : event.key === "-"
          ? this.zoomOut
          : event.key === "0"
            ? this.zoomToFit
            : event.key === "1"
              ? this.zoomToActualSize
              : null;
    if (!zoom) return;
    event.preventDefault();
    zoom();
  };

  private onKeyUp = (event: KeyboardEvent) => {
    if (event.key === " ") this.releaseSpace();
  };

  private onBlur = () => this.releaseSpace();

  private releaseSpace() {
    this.spaceHeld = false;
    if (this.viewport) delete this.viewport.dataset.space;
  }

  // Picking and gesture starts.

  /** The node in this frame selected last: where a plain click works from. */
  private focusIn(frameId: DesignFrameId): string | null {
    const last = this.selection.findLast((entry) => entry.frameId === frameId);
    if (!last) return null;
    return last.nodeId ?? this.docs.get(frameId)?.root.id ?? null;
  }

  private pick(
    target: Extract<PointerTarget, { kind: "node" }>,
    deep: boolean,
  ): CanvasSelection | null {
    const doc = this.docs.get(target.frameId);
    if (!doc) return { frameId: target.frameId, nodeId: null };
    const nodeId = pickNode(doc, target.nodeId ?? doc.root.id, this.focusIn(target.frameId), deep);
    if (nodeId === null) return null;
    return { frameId: target.frameId, nodeId: nodeId === doc.root.id ? null : nodeId };
  }

  private startResize(handle: ResizeHandle, world: Point): Gesture | null {
    const only = this.selection.length === 1 ? this.selection[0]! : null;
    if (!only) return null;
    if (only.nodeId === null) {
      return this.editing.onFrameEdit ? startFrameResize(this, only.frameId, handle, world) : null;
    }
    if (!this.editing.onEdit) return null;
    return startNodeResize(this, { frameId: only.frameId, nodeId: only.nodeId }, handle, world);
  }

  private frameCandidates() {
    return this.pageFrames.flatMap((frame) => {
      const host = this.hosts.get(frame.id);
      return host ? [{ selection: { frameId: frame.id, nodeId: null }, rect: hostRect(host) }] : [];
    });
  }

  private childCandidates(frameId: DesignFrameId) {
    const doc = this.docs.get(frameId);
    const root = this.viewRoot(frameId);
    if (!doc || !root) return [];
    return doc.root.children.flatMap((child) => {
      if (child.kind !== "element") return [];
      const element = findNodeElement(root, child.id);
      return element
        ? [{ selection: { frameId, nodeId: child.id }, rect: this.worldRect(element) }]
        : [];
    });
  }

  // Outlines are measured in world units once, on change, and drawn in screen space so their
  // 1px border stays 1px at any zoom.

  private setHover(hover: CanvasSelection | null) {
    if (isSameSelection(hover, this.hover)) return;
    this.hover = hover;
    this.syncOutlines();
  }

  private syncOutlines() {
    const hover =
      this.hover && !this.selection.some((entry) => isSameSelection(entry, this.hover))
        ? this.hover
        : null;
    const nodes = this.selection.flatMap((entry) => {
      const rect = this.worldRectOf(entry);
      return rect ? [rect] : [];
    });
    this.outlineRects = {
      hover: hover ? this.worldRectOf(hover) : null,
      box: unionRects(nodes),
      nodes: nodes.length > 1 ? nodes : [],
    };
    const box = this.gestureBox ?? this.outlineRects.box;
    if (box) this.writeSize(box);
    const selected = this.viewport?.querySelector<HTMLElement>("[data-canvas-selected]");
    if (selected) {
      const only = this.selection.length === 1 ? this.selection[0]! : null;
      const resizable =
        only !== null &&
        (only.nodeId === null ? this.editing.onFrameEdit : this.editing.onEdit) !== undefined;
      selected.toggleAttribute("data-resizable", resizable);
    }
    this.placeOutlines();
  }

  private writeSize(rect: Rect) {
    const size = this.viewport?.querySelector("[data-canvas-size]");
    if (size) size.textContent = `${Math.round(rect.width)} × ${Math.round(rect.height)}`;
  }

  private placeOutlines() {
    const viewport = this.viewport;
    if (!viewport) return;
    const camera = this.camera;
    const { hover, box, nodes } = this.outlineRects;
    placeOutline(viewport.querySelector<HTMLElement>("[data-canvas-hover]"), hover, camera);
    placeOutline(
      viewport.querySelector<HTMLElement>("[data-canvas-selected]"),
      this.gestureBox ?? box,
      camera,
    );
    const layer = viewport.querySelector<HTMLElement>("[data-canvas-outlines]");
    if (layer) {
      // During a gesture the box stands for the whole selection.
      const shown = this.gestureBox ? [] : nodes;
      while (layer.children.length > shown.length) layer.lastElementChild!.remove();
      while (layer.children.length < shown.length) {
        const outline = document.createElement("div");
        outline.className = "absolute top-0 left-0 border border-selection";
        layer.append(outline);
      }
      shown.forEach((rect, index) =>
        placeOutline(layer.children[index] as HTMLElement, rect, camera),
      );
    }
    placeIndicator(
      viewport.querySelector<HTMLElement>("[data-canvas-insertion]"),
      this.indicator,
      camera,
    );
    placeOutline(
      viewport.querySelector<HTMLElement>("[data-canvas-marquee]"),
      this.marquee,
      camera,
    );
  }

  private worldRectOf(target: CanvasSelection): Rect | null {
    const host = this.viewHost(target.frameId);
    if (!host) return null;
    if (target.nodeId === null) return hostRect(host);
    const element = host.shadowRoot ? findNodeElement(host.shadowRoot, target.nodeId) : null;
    if (!element || !this.viewport || !this.applied) return null;
    return worldRect(element, this.viewport, this.applied);
  }
}

/** Hosts sit at their page.json position in the camera layer, so offsets are world units. */
const hostRect = (host: HTMLElement): Rect => ({
  x: host.offsetLeft,
  y: host.offsetTop,
  width: host.offsetWidth,
  height: host.offsetHeight,
});

const viewportSize = (viewport: HTMLElement) => ({
  width: viewport.clientWidth,
  height: viewport.clientHeight,
});

function placeOutline(outline: HTMLElement | null, rect: Rect | null, camera: Camera) {
  if (!outline) return;
  outline.hidden = rect === null;
  if (!rect) return;
  outline.style.transform = `translate(${rect.x * camera.zoom + camera.x}px, ${rect.y * camera.zoom + camera.y}px)`;
  outline.style.width = `${rect.width * camera.zoom}px`;
  outline.style.height = `${rect.height * camera.zoom}px`;
}

/** The blue insertion line (2px, centred on the gap), or an empty container's outline. */
function placeIndicator(
  element: HTMLElement | null,
  indicator: DropIndicator | null,
  camera: Camera,
) {
  if (!element) return;
  element.toggleAttribute("data-box", indicator?.kind === "box");
  if (indicator?.kind === "box") return placeOutline(element, indicator.rect, camera);
  if (!indicator) return placeOutline(element, null, camera);
  const vertical = indicator.from.x === indicator.to.x;
  const thickness = 2 / camera.zoom;
  placeOutline(
    element,
    vertical
      ? {
          x: indicator.from.x - thickness / 2,
          y: indicator.from.y,
          width: thickness,
          height: indicator.to.y - indicator.from.y,
        }
      : {
          x: indicator.from.x,
          y: indicator.from.y - thickness / 2,
          width: indicator.to.x - indicator.from.x,
          height: thickness,
        },
    camera,
  );
}
