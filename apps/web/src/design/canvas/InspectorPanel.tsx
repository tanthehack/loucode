import type {
  DesignFrameId,
  DesignModeKey,
  DesignTokenEdit,
} from "@t3tools/contracts/designCanvas";
import type { TokenCollection } from "@t3tools/design-core/collections";
import { inspectorView, type FieldView } from "@t3tools/design-core/inspector";
import { findElement, type FrameDoc } from "@t3tools/design-core/model";
import type { Theme } from "@t3tools/design-core/theme";
import type { ReactNode } from "react";
import { useStore } from "zustand";

import { Tabs, TabsList, TabsPanel, TabsTab } from "../../components/ui/tabs";
import { toastManager } from "../../components/ui/toast";
import {
  committedFrame,
  displayedFrame,
  displayedPage,
  frameKey,
  type DesignCanvasController,
} from "./canvasStore";
import { isAgentEdited } from "./editing/agentEdits";
import type { DesignEditor } from "./editing/editPipeline";
import { ContextBar } from "./inspector/ContextBar";
import { CssTab } from "./inspector/CssTab";
import { DesignTab, type FrameGeometry } from "./inspector/DesignTab";
import { createInspectorActions } from "./inspector/inspectorActions";
import { modeRows, modesAt, systemDarkMode } from "./inspector/modeRows";
import type { InspectorTokens } from "./inspector/TokenControls";
import { editViewOf, useDesignSelectionStore } from "./selectionStore";

export type MeasureNode = (
  frameId: DesignFrameId,
  nodeId: string,
) => { readonly width: number; readonly height: number } | null;

const NO_MEASURE: MeasureNode = () => null;
const NO_MODES: ReadonlyArray<DesignModeKey> = [];

export type ThemeEditHandler = (
  edits: DesignTokenEdit[],
  options?: { groupId?: string },
) => Promise<void>;

/**
 * The inspector (ADR 0017): the context bar, then Design and CSS tabs for the selection. Values
 * come from design-core's view model at the edit target; edits go through the edit pipeline.
 */
export function InspectorPanel(props: {
  readonly controller: DesignCanvasController;
  readonly editor: DesignEditor;
  /** The node's size on the canvas in CSS pixels, for switching W or H to Fixed. */
  readonly measureNode?: MeasureNode;
  /** The project's theme (ADR 0037): token pickers and mode controls appear once it's read. */
  readonly theme?: Theme | null;
  /** Writes theme edits, e.g. "Create token from this value". Rejects when the edit fails. */
  readonly onThemeEdit?: ThemeEditHandler;
  /** The Tokens view's collections, with design.json's overrides; automatic ones otherwise. */
  readonly collections?: ReadonlyArray<TokenCollection>;
  /** System-only modes the canvas previews ("Preview as dark"), for token values. */
  readonly previewModes?: ReadonlyArray<DesignModeKey>;
}) {
  const canvas = useStore(props.controller.store);
  const selection = useDesignSelectionStore();
  const pageId = selection.pageId ?? canvas.currentPageId;
  const docFor = (frameId: DesignFrameId): FrameDoc | null =>
    pageId === null ? null : (displayedFrame(canvas, frameKey(pageId, frameId))?.doc ?? null);
  const baseDocFor = (frameId: DesignFrameId): FrameDoc | null =>
    pageId === null ? null : (committedFrame(canvas, frameKey(pageId, frameId))?.doc ?? null);

  const refs = selection.nodes.filter((ref) => docFor(ref.frameId) !== null);
  const view = editViewOf(selection);
  const inspected =
    refs.length === 0
      ? null
      : inspectorView(
          refs.map((ref) => ({ doc: docFor(ref.frameId)!, nodeId: ref.nodeId })),
          view,
          selection.target,
        );

  const tabs = (body: ReactNode) => (
    <Tabs defaultValue="design" className="flex min-h-0 flex-1 flex-col">
      <div className="px-2 pt-2">
        <TabsList className="w-full">
          <TabsTab value="design">Design</TabsTab>
          <TabsTab value="prototype" disabled>
            Prototype
          </TabsTab>
          <TabsTab value="css">CSS</TabsTab>
        </TabsList>
      </div>
      {body}
    </Tabs>
  );

  if (pageId === null || inspected === null) {
    return tabs(
      <p className="p-3 text-meta text-muted-foreground">
        {selection.nodes.length > 1
          ? `${selection.nodes.length} layers selected.`
          : "Select a layer to edit it."}
      </p>,
    );
  }

  const last = refs.at(-1)!;
  const element = findElement(docFor(last.frameId)!.root, last.nodeId);
  const locks = refs.map((ref) => props.editor.lockOf(pageId, ref.frameId));
  const lock =
    locks.find((entry) => entry?.kind === "user") ?? locks.find((entry) => entry) ?? null;
  const disabled = lock?.kind === "user";

  const page = canvas.pages.find((entry) => entry.pageId === pageId);
  const onlyRoots = refs.every((ref) => docFor(ref.frameId)?.root.id === ref.nodeId);
  const summary =
    onlyRoots && refs.length === 1 && page
      ? displayedPage(canvas, page).frames.find((frame) => frame.frameId === last.frameId)
      : undefined;
  const frame: FrameGeometry | null = summary
    ? {
        frameId: summary.frameId,
        x: summary.x,
        y: summary.y,
        width: summary.width,
        height: summary.height,
      }
    : null;

  const actions = createInspectorActions({
    pageId,
    refs,
    baseDoc: baseDocFor,
    editor: props.editor,
    target: selection.target,
    view,
    measure: props.measureNode ?? NO_MEASURE,
    notify: (message) => toastManager.add({ type: "error", title: message }),
  });

  const theme = props.theme ?? null;
  const lastDoc = docFor(last.frameId)!;
  const onThemeEdit = props.onThemeEdit;
  const tokens: InspectorTokens | null = theme
    ? {
        theme,
        modes: modesAt(theme, lastDoc, last.nodeId, props.previewModes ?? NO_MODES),
        ...(props.collections ? { collections: props.collections } : {}),
        ...(onThemeEdit && {
          createToken: (edit: DesignTokenEdit) =>
            onThemeEdit([edit]).then(
              () => true,
              (error: unknown) => {
                toastManager.add({
                  type: "error",
                  title: "Couldn't create the token",
                  description: error instanceof Error ? error.message : String(error),
                });
                return false;
              },
            ),
        }),
      }
    : null;
  const rows = theme ? modeRows(theme, lastDoc, last.nodeId) : undefined;
  const systemDark = theme ? systemDarkMode(theme) !== null : false;
  const modes =
    theme && rows && (rows.length > 0 || systemDark)
      ? {
          rows,
          systemDark,
          frame: lastDoc.root.id === last.nodeId,
          onChange: (change: Parameters<typeof actions.setModes>[1]) =>
            actions.setModes(theme, change),
        }
      : null;

  const agentEdited = (field: FieldView) =>
    refs.some((ref) =>
      isAgentEdited(
        canvas.agentMarks[frameKey(pageId, ref.frameId)]?.[ref.nodeId],
        field.property,
        {
          sizing: field.mode !== undefined,
        },
      ),
    );

  return tabs(
    <>
      <ContextBar
        name={
          refs.length > 1
            ? `${refs.length} layers`
            : frame
              ? (summary?.name ?? last.nodeId)
              : last.nodeId
        }
        tag={refs.length > 1 ? null : (element?.tag ?? null)}
        targetApplies={inspected.targetApplies}
        lock={lock}
      />
      <TabsPanel value="design" className="min-h-0 flex-1 overflow-y-auto">
        <DesignTab
          // Fields keep drafts while typing; another selection starts fresh.
          key={refs.map((ref) => `${ref.frameId}/${ref.nodeId}`).join(",")}
          view={inspected}
          target={selection.target}
          actions={actions}
          disabled={disabled}
          agentEdited={agentEdited}
          frame={frame}
          tokens={tokens}
          modes={modes}
        />
      </TabsPanel>
      <TabsPanel value="css" className="min-h-0 flex-1 overflow-y-auto">
        {inspected.css ? (
          <CssTab
            css={inspected.css}
            breakpoints={selection.breakpoints}
            disabled={disabled}
            onReplace={actions.replaceBlock}
          />
        ) : (
          <p className="p-3 text-meta text-muted-foreground">Select one layer to see its CSS.</p>
        )}
      </TabsPanel>
    </>,
  );
}
