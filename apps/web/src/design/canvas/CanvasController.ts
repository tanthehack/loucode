// Pan, zoom, hover and selection for one canvas, outside React so a gesture costs one transform
// write per animation frame and nothing runs while the canvas is idle.
import type {
  DesignFrameId,
  DesignGetSelectionResult,
  DesignNodeId,
  DesignPageId,
} from "@t3tools/contracts/designCanvas";
import type { FrameDoc } from "@t3tools/design-core/model";
import type { PageFile, PageFrame } from "@t3tools/design-core/pageFile";

import {
  fitBounds,
  panBy,
  unionRects,
  wheelPixels,
  wheelZoomFactor,
  zoomAt,
  type Camera,
  type Point,
  type Rect,
} from "./camera";
import { observeResize } from "../../lib/observeResize";
import {
  createTokenSheet,
  findNodeElement,
  frameHostStyle,
  renderFrame,
  writeTokenSheet,
  type ForcedState,
} from "./frameDom";
import {
  describeSelection,
  hitFromPath,
  isSameSelection,
  pruneSelection,
  type CanvasSelection,
} from "./selection";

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

/** What the place mounting the canvas can ask of it. */
export interface DesignCanvasHandle {
  readonly getSelection: () => CanvasSelection | null;
  readonly setSelection: (selection: CanvasSelection | null) => void;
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

export class CanvasController implements DesignCanvasHandle {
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

  private outlineRects: { hover: Rect | null; selected: Rect | null } = {
    hover: null,
    selected: null,
  };
  private selection: CanvasSelection | null = null;
  private hover: CanvasSelection | null = null;
  private readonly listeners = new Set<() => void>();

  private spaceHeld = false;
  private pan: { pointerId: number; last: Point; moved: number } | null = null;
  private press: { at: Point } | null = null;
  private suppressClick = false;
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
      ["pointercancel", this.onPointerUp as EventListener, options],
      ["pointerleave", this.onPointerLeave, {}],
      ["click", this.onClick as EventListener, options],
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
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.settleTimer);
      this.frameId = 0;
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

  registerFrame(frameId: string, host: HTMLElement) {
    this.hosts.set(frameId, host);
    return () => {
      if (this.hosts.get(frameId) === host) this.hosts.delete(frameId);
    };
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
    this.hover = pruneSelection(this.hover, this.docs);
    const pruned = pruneSelection(this.selection, this.docs);
    if (pruned !== this.selection) this.setSelection(pruned);
    else this.syncOutlines();
    this.fitPageOnce();
  }

  setTokens(tokens: { readonly [name: string]: string }) {
    const css = JSON.stringify(tokens);
    if (css === this.tokensCss) return;
    this.tokensCss = css;
    writeTokenSheet(this.tokenSheet, tokens);
  }

  // Selection store (useSyncExternalStore-shaped).

  getSelection = () => this.selection;

  setSelection = (selection: CanvasSelection | null) => {
    if (isSameSelection(selection, this.selection)) return;
    this.selection = selection;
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
    if (!viewport) return;
    // Nothing inside a frame takes focus, selects text or follows a link on the canvas.
    event.preventDefault();
    viewport.focus({ preventScroll: true });
    if (event.button === 1 || (event.button === 0 && this.spaceHeld)) {
      this.pan = { pointerId: event.pointerId, last: this.pointerIn(event), moved: 0 };
      viewport.setPointerCapture(event.pointerId);
      viewport.dataset.panning = "";
      this.setHover(null);
      return;
    }
    if (event.button === 0) this.press = { at: this.pointerIn(event) };
  };

  private onPointerMove = (event: PointerEvent) => {
    const pan = this.pan;
    if (pan && event.pointerId === pan.pointerId) {
      const at = this.pointerIn(event);
      const dx = at.x - pan.last.x;
      const dy = at.y - pan.last.y;
      this.pan = { ...pan, last: at, moved: pan.moved + Math.abs(dx) + Math.abs(dy) };
      this.setCamera(panBy(this.camera, dx, dy));
      return;
    }
    if (event.buttons === 0) this.setHover(hitFromPath(event.composedPath() as Element[]));
  };

  private onPointerUp = (event: PointerEvent) => {
    const pan = this.pan;
    if (pan && event.pointerId === pan.pointerId) {
      this.pan = null;
      delete this.viewport?.dataset.panning;
      this.suppressClick = true;
      return;
    }
    const press = this.press;
    this.press = null;
    if (press) {
      const at = this.pointerIn(event);
      this.suppressClick = Math.hypot(at.x - press.at.x, at.y - press.at.y) > CLICK_SLOP_PX;
    }
  };

  private onPointerLeave = (event: Event) => {
    if (event.target === this.viewport) this.setHover(null);
  };

  private onClick = (event: MouseEvent) => {
    event.preventDefault();
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    this.setSelection(hitFromPath(event.composedPath() as Element[]));
  };

  private onFocusIn = (event: Event) => {
    if (event.target !== this.viewport) this.viewport?.focus({ preventScroll: true });
  };

  private onKeyDown = (event: KeyboardEvent) => {
    if (event.key === " ") {
      event.preventDefault();
      if (!this.spaceHeld) {
        this.spaceHeld = true;
        if (this.viewport) this.viewport.dataset.space = "";
      }
      return;
    }
    if (event.key === "Escape") {
      this.setSelection(null);
      return;
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const command =
      event.key === "=" || event.key === "+"
        ? this.zoomIn
        : event.key === "-"
          ? this.zoomOut
          : event.key === "0"
            ? this.zoomToFit
            : event.key === "1"
              ? this.zoomToActualSize
              : null;
    if (!command) return;
    event.preventDefault();
    command();
  };

  private onKeyUp = (event: KeyboardEvent) => {
    if (event.key === " ") this.releaseSpace();
  };

  private onBlur = () => this.releaseSpace();

  private releaseSpace() {
    this.spaceHeld = false;
    if (this.viewport) delete this.viewport.dataset.space;
  }

  // Outlines are measured in world units once, on change, and drawn in screen space so their
  // 1px border stays 1px at any zoom.

  private setHover(hover: CanvasSelection | null) {
    if (isSameSelection(hover, this.hover)) return;
    this.hover = hover;
    this.syncOutlines();
  }

  private syncOutlines() {
    const hover = this.hover && !isSameSelection(this.hover, this.selection) ? this.hover : null;
    this.outlineRects = {
      hover: hover ? this.worldRectOf(hover) : null,
      selected: this.selection ? this.worldRectOf(this.selection) : null,
    };
    const size = this.viewport?.querySelector("[data-canvas-size]");
    const selected = this.outlineRects.selected;
    if (size && selected) {
      size.textContent = `${Math.round(selected.width)} × ${Math.round(selected.height)}`;
    }
    this.placeOutlines();
  }

  private placeOutlines() {
    const viewport = this.viewport;
    if (!viewport) return;
    const { hover, selected } = this.outlineRects;
    placeOutline(viewport.querySelector<HTMLElement>("[data-canvas-hover]"), hover, this.camera);
    placeOutline(
      viewport.querySelector<HTMLElement>("[data-canvas-selected]"),
      selected,
      this.camera,
    );
  }

  private worldRectOf(target: CanvasSelection): Rect | null {
    const element = this.getFrameElement(target.frameId, target.nodeId ?? undefined);
    const viewport = this.viewport;
    const camera = this.applied;
    if (!element || !viewport || !camera) return null;
    if (target.nodeId === null && element instanceof HTMLElement) return hostRect(element);
    const box = element.getBoundingClientRect();
    const origin = viewport.getBoundingClientRect();
    return {
      x: (box.left - origin.left - camera.x) / camera.zoom,
      y: (box.top - origin.top - camera.y) / camera.zoom,
      width: box.width / camera.zoom,
      height: box.height / camera.zoom,
    };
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
