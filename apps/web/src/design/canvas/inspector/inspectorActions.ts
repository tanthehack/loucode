// What the inspector's controls do with a value: build the ops for every selected node on its
// frame's committed copy (design-core edits.ts), preview them during a gesture, and send one
// edit per frame through the pipeline. Edits spanning frames share a groupId so they undo as one.
import type {
  DesignFrameId,
  DesignPageId,
  DesignStyleTarget,
} from "@t3tools/contracts/designCanvas";
import type { StyleView } from "@t3tools/design-core/cascade";
import {
  gestureGroupId,
  resetEdit,
  sizingEdit,
  styleEdit,
  type GestureKind,
  type SizingAxis,
  type SizingMode,
  type StylePatch,
} from "@t3tools/design-core/edits";
import type { Declaration, FrameDoc } from "@t3tools/design-core/model";
import { setModesOps } from "@t3tools/design-core/modes";
import type { FrameOp } from "@t3tools/design-core/ops";
import type { Theme } from "@t3tools/design-core/theme";
import * as Result from "effect/Result";

import { randomUUID } from "../../../lib/utils";

import type { DesignEditor, DesignFrameGeometryEdit } from "../editing/editPipeline";
import type { ModeChange } from "./modeRows";
import {
  previewDocs,
  selectionEdits,
  type FrameEdit,
  type SelectedRef,
} from "../editing/selectionEdits";

export interface InspectorActions {
  commit: (patch: StylePatch, groupId?: string) => void;
  /** During a scrub, slider drag or picker drag. */
  preview: (patch: StylePatch) => void;
  endPreview: () => void;
  reset: (properties: ReadonlyArray<string>) => void;
  sizing: (axis: SizingAxis, mode: SizingMode) => void;
  /** W, H, X and Y of a selected frame itself live in page.json. */
  frameGeometry: (frameId: DesignFrameId, edit: Omit<DesignFrameGeometryEdit, "frameId">) => void;
  replaceBlock: (target: DesignStyleTarget, declarations: ReadonlyArray<Declaration>) => void;
  /** Puts modes on, or takes groups off, every selected node (ADR 0037). */
  setModes: (theme: Theme, change: ModeChange) => void;
  newGroup: (kind: GestureKind) => string;
}

export interface InspectorActionsDeps {
  readonly pageId: DesignPageId;
  readonly refs: ReadonlyArray<SelectedRef>;
  /** The committed copy edits build on, without in-gesture previews. */
  readonly baseDoc: (frameId: DesignFrameId) => FrameDoc | null;
  readonly editor: DesignEditor;
  readonly target: DesignStyleTarget;
  readonly view: StyleView;
  /** The node's size on the canvas, for switching W or H to Fixed. */
  readonly measure: (
    frameId: DesignFrameId,
    nodeId: string,
  ) => { readonly width: number; readonly height: number } | null;
  readonly notify: (message: string) => void;
}

const newSessionId = () => randomUUID().slice(0, 8);

export function createInspectorActions(deps: InspectorActionsDeps): InspectorActions {
  const { refs, baseDoc, editor, target } = deps;
  const frames = [...new Set(refs.map((ref) => ref.frameId))];

  const build = (make: Parameters<typeof selectionEdits>[2]): ReadonlyArray<FrameEdit> | null => {
    const built = selectionEdits(refs, baseDoc, make);
    if (Result.isFailure(built)) {
      deps.notify(built.failure);
      return null;
    }
    return built.success;
  };

  const send = (edits: ReadonlyArray<FrameEdit> | null, groupId?: string) => {
    if (!edits) return;
    const group = groupId ?? (edits.length > 1 ? `inspector:${newSessionId()}` : undefined);
    for (const { frameId, ops } of edits) {
      void editor.submit({ pageId: deps.pageId, frameId, ops, groupId: group });
    }
  };

  const endPreview = () => {
    for (const frameId of frames) editor.previewFrame(frameId, null);
  };

  return {
    commit: (patch, groupId) => {
      send(
        build((doc, nodeIds) => styleEdit(doc, nodeIds, target, patch)),
        groupId,
      );
      endPreview();
    },
    preview: (patch) => {
      const edits = selectionEdits(refs, baseDoc, (doc, nodeIds) =>
        styleEdit(doc, nodeIds, target, patch),
      );
      if (Result.isFailure(edits)) return;
      for (const { frameId, doc } of previewDocs(edits.success, baseDoc)) {
        editor.previewFrame(frameId, doc);
      }
    },
    endPreview,
    reset: (properties) =>
      send(build((doc, nodeIds) => resetEdit(doc, nodeIds, target, properties))),
    sizing: (axis, mode) => {
      const measured: Record<string, number> = {};
      for (const ref of refs) {
        const size = deps.measure(ref.frameId, ref.nodeId);
        if (size) measured[ref.nodeId] = size[axis];
      }
      send(
        build((doc, nodeIds) => sizingEdit(doc, nodeIds, axis, mode, target, deps.view, measured)),
      );
    },
    frameGeometry: (frameId, edit) => void editor.submitFrameGeometry({ frameId, ...edit }),
    replaceBlock: (blockTarget, declarations) =>
      send(
        build((_doc, nodeIds) =>
          Result.succeed(
            nodeIds.map((nodeId) => ({
              type: "replaceStyleBlock" as const,
              nodeId,
              target: blockTarget,
              declarations,
            })),
          ),
        ),
      ),
    setModes: (theme, change) =>
      send(
        build((doc, nodeIds) => {
          const ops: FrameOp[] = [];
          for (const nodeId of nodeIds) {
            const built = setModesOps(doc, nodeId, theme, change);
            if (Result.isFailure(built)) return built;
            ops.push(...built.success);
          }
          return Result.succeed(ops);
        }),
      ),
    newGroup: (kind) => gestureGroupId(kind, newSessionId()),
  };
}
