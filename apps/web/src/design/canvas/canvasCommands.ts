// Keyboard editing on the canvas: nudge, delete, duplicate, copy and paste, ⌥P, wrap and
// unwrap, Enter and Escape. A selection spanning frames makes one edit per frame; they share a
// groupId so they undo as one step, and every key press is a step of its own (ADR 0036).
import type { DesignFrameId } from "@t3tools/contracts/designCanvas";
import {
  makeAbsoluteEdit,
  makeFlowEdit,
  moveAbsoluteEdit,
  moveEdit,
} from "@t3tools/design-core/edits";
import { findElement, findParent, type ElementNode } from "@t3tools/design-core/model";
import type { FrameOp } from "@t3tools/design-core/ops";
import * as Result from "effect/Result";

import { newSessionId, type GestureHost } from "./canvasGestures";
import { findNodeElement } from "./frameDom";
import { measuredBox } from "./measure";
import {
  deleteEdit,
  duplicateEdit,
  pasteDestination,
  pasteEdit,
  unwrapEdit,
  wrapEdit,
} from "./nodeEdits";
import { flowOf, isAbsolute, isArrowKey, nudgePlan, type ArrowKey } from "./nudge";
import type { CanvasSelection } from "./selection";
import { childrenOfSelection, parentsOfSelection, topLevelNodes } from "./selectionRules";

export type CanvasCommand =
  | { readonly kind: "nudge"; readonly key: ArrowKey; readonly large: boolean }
  | { readonly kind: "delete" }
  | { readonly kind: "duplicate" }
  | { readonly kind: "copy" }
  | { readonly kind: "cut" }
  | { readonly kind: "paste" }
  | { readonly kind: "toggle-absolute" }
  | { readonly kind: "wrap" }
  | { readonly kind: "unwrap" }
  | { readonly kind: "select-children" }
  | { readonly kind: "select-parent" };

type KeyInput = Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">;

/** The command a key press on the canvas runs, or null to leave the key alone. */
export function commandForKey(event: KeyInput, editable: boolean): CanvasCommand | null {
  const mod = event.metaKey || event.ctrlKey;
  if (!mod && !event.altKey) {
    if (event.key === "Escape") return { kind: "select-parent" };
    if (event.key === "Enter")
      return { kind: event.shiftKey ? "select-parent" : "select-children" };
  }
  if (!editable) return null;
  if (!mod && !event.altKey && isArrowKey(event.key)) {
    return { kind: "nudge", key: event.key, large: event.shiftKey };
  }
  if (!mod && !event.altKey && (event.key === "Backspace" || event.key === "Delete")) {
    return { kind: "delete" };
  }
  // ⌥ changes the character macOS reports, so ⌥P is read from the physical key.
  if (!mod && event.altKey && !event.shiftKey && event.code === "KeyP")
    return { kind: "toggle-absolute" };
  if (!mod) return null;
  const key = event.code.startsWith("Key")
    ? event.code.slice(3).toLowerCase()
    : event.key.toLowerCase();
  if (event.shiftKey) return key === "g" && !event.altKey ? { kind: "unwrap" } : null;
  if (key === "g") return { kind: "wrap" };
  if (event.altKey) return null;
  if (key === "d") return { kind: "duplicate" };
  if (key === "c") return { kind: "copy" };
  if (key === "x") return { kind: "cut" };
  if (key === "v") return { kind: "paste" };
  return null;
}

export interface CommandHost extends GestureHost {
  /** The frame ⌘V goes to when nothing is selected: the one last worked in. */
  readonly activeFrame: () => DesignFrameId | null;
}

// One clipboard for the app, so nodes paste between frames and pages.
let clipboard: ReadonlyArray<ElementNode> = [];

const commandGroupId = (kind: string) => `${kind}:${newSessionId()}`;

const successOf = (result: Result.Result<ReadonlyArray<FrameOp>, unknown> | null) =>
  result && Result.isSuccess(result) ? result.success : null;

/** The selection as node ids per frame, a selected frame as its root. */
function byFrame(host: GestureHost, selection: ReadonlyArray<CanvasSelection>) {
  const frames = new Map<DesignFrameId, string[]>();
  for (const entry of selection) {
    const doc = host.frameDoc(entry.frameId);
    if (!doc) continue;
    const ids = frames.get(entry.frameId) ?? [];
    ids.push(entry.nodeId ?? doc.root.id);
    frames.set(entry.frameId, ids);
  }
  return frames;
}

const toSelection = (
  host: GestureHost,
  frameId: DesignFrameId,
  nodeId: string,
): CanvasSelection => ({
  frameId,
  nodeId: host.frameDoc(frameId)?.root.id === nodeId ? null : nodeId,
});

function measure(host: GestureHost, frameId: DesignFrameId, nodeIds: ReadonlyArray<string>) {
  const root = host.viewRoot(frameId);
  const boxes = nodeIds.flatMap((nodeId) => {
    const element = root ? findNodeElement(root, nodeId) : null;
    return element ? [{ nodeId, box: measuredBox(element, host.zoom()) }] : [];
  });
  return boxes.length === nodeIds.length ? boxes : null;
}

/** Runs a command; false when it didn't apply, so the key can do whatever else it does. */
export function runCanvasCommand(host: CommandHost, command: CanvasCommand): boolean {
  const selection = host.getSelection();
  const frames = byFrame(host, selection);
  const groupId = commandGroupId(command.kind);
  const emit = (frameId: DesignFrameId, ops: ReadonlyArray<FrameOp> | null | undefined) => {
    if (!ops || ops.length === 0) return false;
    host.edit(frameId, ops, groupId);
    return true;
  };

  switch (command.kind) {
    case "select-children": {
      const next = [...frames].flatMap(([frameId, ids]) => {
        const doc = host.frameDoc(frameId)!;
        return (childrenOfSelection(doc, ids) ?? []).map((id) => toSelection(host, frameId, id));
      });
      if (next.length === 0) return false;
      host.setSelection(next);
      return true;
    }
    case "select-parent": {
      if (selection.length === 0) return false;
      host.setSelection(
        [...frames].flatMap(([frameId, ids]) =>
          parentsOfSelection(host.frameDoc(frameId)!, ids).map((id) =>
            toSelection(host, frameId, id),
          ),
        ),
      );
      return true;
    }
    case "nudge": {
      let applied = false;
      for (const [frameId, ids] of frames) {
        const doc = host.frameDoc(frameId)!;
        const { target, view } = host.editContext(frameId);
        const nodeIds = topLevelNodes(doc, ids);
        const plan = nudgePlan(doc, nodeIds, command.key, command.large, view);
        if (!plan) continue;
        if (plan.kind === "absolute") {
          const boxes = measure(host, frameId, nodeIds);
          const ops = boxes ? moveAbsoluteEdit(doc, boxes, plan.delta, target, view) : null;
          applied = emit(frameId, successOf(ops)) || applied;
        } else {
          const ops = moveEdit(doc, nodeIds, { parentId: plan.parentId, beforeId: plan.beforeId });
          applied = emit(frameId, successOf(ops)) || applied;
        }
      }
      // Arrow keys always belong to the canvas while something is selected.
      return applied || selection.length > 0;
    }
    case "delete": {
      let applied = false;
      for (const [frameId, ids] of frames) {
        applied = emit(frameId, deleteEdit(host.frameDoc(frameId)!, ids)?.ops) || applied;
      }
      if (applied) host.setSelection([]);
      return applied;
    }
    case "duplicate": {
      const next: CanvasSelection[] = [];
      for (const [frameId, ids] of frames) {
        const edit = duplicateEdit(host.frameDoc(frameId)!, ids);
        if (emit(frameId, edit?.ops))
          next.push(...edit!.select.map((id) => toSelection(host, frameId, id)));
      }
      if (next.length > 0) host.setSelection(next);
      return selection.length > 0;
    }
    case "copy":
    case "cut": {
      const nodes = [...frames].flatMap(([frameId, ids]) => {
        const doc = host.frameDoc(frameId)!;
        return topLevelNodes(doc, ids).map((id) => findElement(doc.root, id)!);
      });
      if (nodes.length === 0) return false;
      clipboard = nodes;
      if (command.kind === "cut") return runCanvasCommand(host, { kind: "delete" });
      return true;
    }
    case "paste": {
      if (clipboard.length === 0) return false;
      const last = selection.at(-1);
      const frameId = last?.frameId ?? host.activeFrame();
      const doc = frameId ? host.frameDoc(frameId) : null;
      if (!frameId || !doc) return false;
      const edit = pasteEdit(doc, clipboard, pasteDestination(doc, frames.get(frameId) ?? []));
      if (!emit(frameId, edit?.ops)) return false;
      host.setSelection(edit!.select.map((id) => toSelection(host, frameId, id)));
      return true;
    }
    case "toggle-absolute": {
      let applied = false;
      for (const [frameId, ids] of frames) {
        const doc = host.frameDoc(frameId)!;
        const { target, view } = host.editContext(frameId);
        const nodeIds = topLevelNodes(doc, ids);
        if (nodeIds.length === 0) continue;
        const flow = nodeIds.filter((id) => !isAbsolute(findElement(doc.root, id)!, view));
        const boxes = flow.length > 0 ? measure(host, frameId, flow) : null;
        const ops =
          flow.length === 0
            ? makeFlowEdit(doc, nodeIds, target)
            : boxes
              ? makeAbsoluteEdit(doc, boxes, target, view)
              : null;
        applied = emit(frameId, successOf(ops)) || applied;
      }
      return applied;
    }
    case "wrap": {
      const next: CanvasSelection[] = [];
      for (const [frameId, ids] of frames) {
        const doc = host.frameDoc(frameId)!;
        const first = topLevelNodes(doc, ids)[0];
        const parent = first === undefined ? undefined : findParent(doc.root, first);
        if (!parent) continue;
        const { view } = host.editContext(frameId);
        const edit = wrapEdit(doc, ids, flowOf(parent, view).axis);
        if (emit(frameId, edit?.ops))
          next.push(...edit!.select.map((id) => toSelection(host, frameId, id)));
      }
      if (next.length > 0) host.setSelection(next);
      return next.length > 0;
    }
    case "unwrap": {
      const next: CanvasSelection[] = [];
      for (const [frameId, ids] of frames) {
        if (ids.length !== 1) continue;
        const edit = unwrapEdit(host.frameDoc(frameId)!, ids[0]!);
        if (emit(frameId, edit?.ops))
          next.push(...edit!.select.map((id) => toSelection(host, frameId, id)));
      }
      if (next.length > 0) host.setSelection(next);
      return next.length > 0;
    }
  }
}
