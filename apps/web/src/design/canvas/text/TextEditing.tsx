// In-place text editing (ADR 0014, ADR 0036): double-clicking text mounts ProseMirror on the
// real element inside its frame's shadow root, so it edits with the frame's own styles. Saves go
// out through `onEdit` after 2 seconds idle and on close, all in one undo group per session.
import type { DesignFrameId, DesignNodeId } from "@t3tools/contracts/designCanvas";
import { gestureGroupId } from "@t3tools/design-core/edits";
import { findElement, type FrameDoc } from "@t3tools/design-core/model";
import { applyFrameOps, type FrameOp } from "@t3tools/design-core/ops";
import { textCommitOps, textEditability } from "@t3tools/design-core/textEdit";
import { baseKeymap } from "@tiptap/pm/commands";
import { history, redo, undo } from "@tiptap/pm/history";
import { keymap } from "@tiptap/pm/keymap";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { type Command, EditorState, TextSelection } from "@tiptap/pm/state";
import { EditorView } from "@tiptap/pm/view";
import * as Result from "effect/Result";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";

import { Text } from "../../../components/ui/text";
import { randomUUID } from "../../../lib/utils";
import type { CanvasController } from "../CanvasController";
import { pointerTarget } from "../selection";
import { createTextCommits, type TextCommits } from "./textCommits";
import { textDocOf, textDraftOfDoc, textSchema, toggleInlineTag } from "./textDoc";
import { textTargetOf } from "./textTarget";

export interface TextEdit {
  readonly frameId: DesignFrameId;
  readonly ops: ReadonlyArray<FrameOp>;
  readonly groupId: string;
}

export interface TextEditNotice {
  /** Viewport coordinates of the double-click. */
  readonly x: number;
  readonly y: number;
  readonly message: string;
}

type Frames = ReadonlyMap<DesignFrameId, { readonly doc: FrameDoc | null }>;

/** Enter adds a line break in these; anywhere else (headings, buttons, links) it closes. */
const MULTILINE_TAGS: ReadonlySet<string> = new Set([
  "p",
  "div",
  "blockquote",
  "li",
  "td",
  "th",
  "dd",
  "figcaption",
  "pre",
  "address",
]);
const NOTICE_MS = 4_000;
const COMMENT_NOTICE =
  "This text has an HTML comment inside, so it can't be edited here. An agent can remove the comment.";

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const insertBreak: Command = (state, dispatch) => {
  dispatch?.(state.tr.replaceSelectionWith(textSchema.nodes.hard_break.create()));
  return true;
};

/** One open editor on one element. Saves are computed against `base`, the file as last seen. */
class TextSession {
  readonly groupId = gestureGroupId("text", randomUUID());
  private view: EditorView | null = null;
  private pristine: Element | null = null;
  private mountedDoc: ProseMirrorNode | null = null;
  private saved: ProseMirrorNode;
  private seen: FrameDoc;
  private readonly commits: TextCommits;

  constructor(
    readonly frameId: DesignFrameId,
    readonly nodeId: DesignNodeId,
    private base: FrameDoc,
    element: HTMLElement,
    private readonly canvas: CanvasController,
    private readonly emit: (edit: TextEdit) => void,
    private readonly requestClose: () => void,
  ) {
    this.seen = base;
    const doc = textDocOf(findElement(base.root, nodeId)!);
    this.saved = doc;
    this.commits = createTextCommits({
      commit: () => this.commit(),
      canCommit: () => !this.view?.composing,
    });
    this.mount(element, this.createState(doc));
  }

  get dom(): Element | null {
    return this.view?.dom ?? null;
  }

  /** Puts the caret where Lou double-clicked, else at the end. */
  placeCaret(x: number, y: number) {
    const view = this.view;
    if (!view) return;
    let pos: number | null = null;
    const root = view.dom.getRootNode();
    const caretFromPoint = document.caretPositionFromPoint as
      | ((x: number, y: number, options?: { shadowRoots: ShadowRoot[] }) => CaretPosition | null)
      | undefined;
    const caret =
      root instanceof ShadowRoot
        ? caretFromPoint?.call(document, x, y, { shadowRoots: [root] })
        : null;
    if (caret && view.dom.contains(caret.offsetNode)) {
      try {
        pos = view.posAtDOM(caret.offsetNode, caret.offset);
      } catch {
        pos = null;
      }
    }
    pos ??= view.posAtCoords({ left: x, top: y })?.pos ?? view.state.doc.content.size;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
    view.focus();
  }

  /** The frames changed: follow a redrawn element, or end when the text is gone. */
  sync(doc: FrameDoc | null): "kept" | "gone" {
    if (doc === this.seen) return "kept";
    const model = doc ? findElement(doc.root, this.nodeId) : undefined;
    const element = this.canvas.getFrameElement(this.frameId, this.nodeId);
    if (!doc || !model || !textEditability(model).editable || !(element instanceof HTMLElement)) {
      return "gone";
    }
    this.seen = doc;
    const ours = sameJson(model, findElement(this.base.root, this.nodeId));
    this.base = doc;
    const view = this.view!;
    if (element === view.dom) return "kept";
    let state = view.state;
    // Someone else changed this text: show theirs unless Lou has unsaved typing, which wins.
    if (!ours && state.doc.eq(this.saved)) {
      const fresh = textDocOf(model);
      const at = Math.min(state.selection.from, fresh.content.size);
      state = this.createState(fresh);
      state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)));
      this.saved = fresh;
    }
    // The redraw dropped the old element and its focus; take it back unless Lou moved on.
    const active = document.activeElement;
    const refocus =
      active === null || active === document.body || element.getRootNode() === active.shadowRoot;
    this.unmount();
    this.mount(element, state);
    if (refocus) this.view?.focus();
    return "kept";
  }

  /** Saves what's unsaved, then puts the element back as the frame draws it. */
  close() {
    this.commits.flush();
    this.commits.cancel();
    this.unmount();
  }

  /** Ends without saving, when the text was deleted or the canvas unmounts mid-gesture. */
  discard() {
    this.commits.cancel();
    this.unmount();
  }

  private commit() {
    const view = this.view;
    if (!view || view.state.doc.eq(this.saved)) return;
    const doc = view.state.doc;
    this.saved = doc;
    const ops = textCommitOps(this.base, this.nodeId, textDraftOfDoc(doc));
    if (Result.isFailure(ops)) {
      console.warn("Text edit not saved:", ops.failure.message);
      return;
    }
    if (ops.success.length === 0) return;
    const applied = applyFrameOps(this.base, ops.success);
    if (Result.isSuccess(applied) && applied.success.doc) this.base = applied.success.doc;
    this.emit({ frameId: this.frameId, ops: ops.success, groupId: this.groupId });
  }

  private createState(doc: ProseMirrorNode) {
    const close: Command = () => {
      queueMicrotask(this.requestClose);
      return true;
    };
    const singleLine = !MULTILINE_TAGS.has(findElement(this.base.root, this.nodeId)?.tag ?? "div");
    return EditorState.create({
      doc,
      plugins: [
        history(),
        keymap({
          "Mod-b": toggleInlineTag("strong"),
          "Mod-i": toggleInlineTag("em"),
          "Mod-z": undo,
          "Shift-Mod-z": redo,
          "Mod-y": redo,
          Escape: close,
          "Mod-Enter": close,
          Enter: singleLine ? close : insertBreak,
          "Shift-Enter": insertBreak,
        }),
        keymap(baseKeymap),
      ],
    });
  }

  private mount(element: HTMLElement, state: EditorState) {
    this.pristine = element.cloneNode(true) as Element;
    this.mountedDoc = state.doc;
    const pristine = this.pristine;
    element.style.userSelect = "text";
    element.addEventListener("keydown", stopPropagation);
    this.canvas.setTextInput(element);
    const view: EditorView = new EditorView(
      { mount: element },
      {
        state,
        nodeViews: {
          atom: (node) => {
            const source = pristine.querySelector(`[data-id="${node.attrs.id}"]`);
            const dom =
              (source?.cloneNode(true) as HTMLElement | undefined) ??
              document.createElement("span");
            dom.setAttribute("contenteditable", "false");
            return { dom, ignoreMutation: () => true };
          },
        },
        // The canvas camera places the frame; PM scrolling the viewport would shift it.
        handleScrollToSelection: () => true,
        dispatchTransaction: (tr) => {
          view.updateState(view.state.apply(tr));
          if (!tr.docChanged) return;
          this.commits.changed();
          this.canvas.refreshOutlines();
        },
      },
    );
    this.view = view;
  }

  private unmount() {
    const view = this.view;
    const pristine = this.pristine;
    if (!view || !pristine) return;
    const element = view.dom;
    const edited = !view.state.doc.eq(this.mountedDoc!);
    // Until the saved file redraws the frame, show the edited text rather than an empty element.
    if (edited)
      pristine.replaceChildren(...[...element.childNodes].map((node) => node.cloneNode(true)));
    element.removeEventListener("keydown", stopPropagation);
    view.destroy();
    if (element.isConnected) element.replaceWith(pristine);
    this.view = null;
    this.pristine = null;
    this.canvas.setTextInput(null);
    this.canvas.refreshOutlines();
  }
}

// Keys typed into the editor are its own: the canvas's and the app's shortcuts don't see them.
const stopPropagation = (event: Event) => event.stopPropagation();

/** The canvas's text editing: opens on double-click, follows frame redraws, closes cleanly. */
export class TextEditing {
  private frames: Frames = new Map();
  private onEdit: ((edit: TextEdit) => void) | undefined;
  private session: TextSession | null = null;
  private notice: TextEditNotice | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly canvas: CanvasController) {}

  attach = (viewport: HTMLElement) => {
    const onDoubleClick = (event: MouseEvent) => this.onDoubleClick(viewport, event);
    viewport.addEventListener("dblclick", onDoubleClick);
    return () => {
      viewport.removeEventListener("dblclick", onDoubleClick);
      this.close();
    };
  };

  sync(frames: Frames, onEdit: ((edit: TextEdit) => void) | undefined) {
    this.frames = frames;
    this.onEdit = onEdit;
    const session = this.session;
    if (session && session.sync(frames.get(session.frameId)?.doc ?? null) === "gone") {
      session.discard();
      this.end();
    }
  }

  /** Whether a text editor is open, for the canvas's own shortcuts. */
  isEditing = () => this.session !== null;

  close = () => {
    const session = this.session;
    if (!session) return;
    session.close();
    this.end();
  };

  getNotice = () => this.notice;

  subscribeNotice = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private onDoubleClick(viewport: HTMLElement, event: MouseEvent) {
    // The canvas took this double-click to step into a group (ADR 0036).
    if (event.defaultPrevented) return;
    const path = event.composedPath();
    const dom = this.session?.dom;
    if (dom && path.includes(dom)) return;
    const pointed = pointerTarget(path as Element[]);
    // Text is edited in the frame's own view; extra live widths show the result.
    const hit = pointed?.kind === "node" && pointed.view === null ? pointed : null;
    const doc = hit ? this.frames.get(hit.frameId)?.doc : null;
    if (!hit || hit.nodeId === null || !doc || !this.onEdit) return;
    const target = textTargetOf(doc.root, hit.nodeId);
    if (!target) return;
    if (target.kind === "has-comment") {
      const box = viewport.getBoundingClientRect();
      this.setNotice({
        x: event.clientX - box.left,
        y: event.clientY - box.top,
        message: COMMENT_NOTICE,
      });
      return;
    }
    const element = this.canvas.getFrameElement(hit.frameId, target.nodeId);
    if (!(element instanceof HTMLElement)) return;
    this.close();
    this.setNotice(null);
    this.canvas.setSelection([{ frameId: hit.frameId, nodeId: target.nodeId }]);
    this.session = new TextSession(
      hit.frameId,
      target.nodeId,
      doc,
      element,
      this.canvas,
      (edit) => this.onEdit?.(edit),
      this.close,
    );
    this.session.placeCaret(event.clientX, event.clientY);
    document.addEventListener("pointerdown", this.onPointerDownOutside, { capture: true });
  }

  private onPointerDownOutside = (event: PointerEvent) => {
    const dom = this.session?.dom;
    if (!dom || !event.composedPath().includes(dom)) this.close();
  };

  private end() {
    this.session = null;
    document.removeEventListener("pointerdown", this.onPointerDownOutside, { capture: true });
  }

  private setNotice(notice: TextEditNotice | null) {
    clearTimeout(this.noticeTimer);
    this.notice = notice;
    if (notice) this.noticeTimer = setTimeout(() => this.setNotice(null), NOTICE_MS);
    for (const listener of this.listeners) listener();
  }
}

/** The canvas's text editing, kept in step with the frames it draws. */
export function useTextEditing(
  canvas: CanvasController,
  frames: Frames,
  onEdit: ((edit: TextEdit) => void) | undefined,
) {
  const [editing] = useState(() => new TextEditing(canvas));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- an open editor must remount on the redrawn element before paint, or the caret blinks out
  useLayoutEffect(() => {
    editing.sync(frames, onEdit);
  }, [editing, frames, onEdit]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- saves and closes an open editor when the canvas unmounts
  useEffect(() => editing.close, [editing]);
  return editing;
}

/** Why a double-click didn't open the editor, beside the pointer. */
export function TextEditNoticeView({ editing }: { editing: TextEditing }) {
  const notice = useSyncExternalStore(editing.subscribeNotice, editing.getNotice);
  if (!notice) return null;
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-0 left-0 max-w-64 rounded-md bg-(--tooltip-fill) px-2.25 py-1.25 shadow-(--tooltip-shadow)"
      style={{ transform: `translate(${notice.x}px, ${notice.y + 16}px)` }}
    >
      <Text variant="meta" tone="strong">
        {notice.message}
      </Text>
    </div>
  );
}
