// Editing for one open Design place: the edit pipeline over the place's canvas store, the edit
// target following the canvas, ⌘Z / ⇧⌘Z, and the command palette's Undo and Redo.
import { toastManager } from "../../../components/ui/toast";
import { isEditableFocused } from "../../../lib/editableFocus";
import { isMacPlatform } from "../../../lib/utils";
import { registerCommands } from "../../../shortcuts/dispatcher";
import type { DesignEditClient } from "../canvasSource";
import type { DesignCanvasController } from "../canvasStore";
import { useDesignSelectionStore } from "../selectionStore";
import { setActiveDesignEditor } from "./activeEditor";
import { followEditContext } from "./editTarget";
import { createDesignEditor, editCallbacks, type DesignEditor } from "./editPipeline";
import { designUndoKey, isInPlace } from "./undoKeys";

export interface DesignEditing {
  readonly editor: DesignEditor;
  /** For the canvas-editing and text-editing parts: `onEdit`, `onPreview`, `onFrameEdit`. */
  readonly callbacks: ReturnType<typeof editCallbacks>;
  /** While the place is mounted; `root` is the place's element. Returns the stop function. */
  readonly start: (root: () => Element | null) => () => void;
}

export function createDesignEditing(
  controller: DesignCanvasController,
  client: DesignEditClient,
  tokens: { readonly [name: string]: string },
): DesignEditing {
  const editor = createDesignEditor({
    store: controller.store,
    server: client,
    reread: controller.reread,
    notify: ({ tone, title }) => toastManager.add({ type: tone, title }),
  });
  const undo = () => void editor.undo();
  const redo = () => void editor.redo();
  return {
    editor,
    callbacks: editCallbacks(editor, controller.store),
    start: (root) => {
      const isMac = isMacPlatform(navigator.platform);
      const stops = [
        followEditContext(controller.store, useDesignSelectionStore, tokens),
        // Captured, so it runs ahead of the thread sidebar's own ⌘Z.
        registerCommands(
          {},
          {
            capture: true,
            onKeyDown: (event) => {
              const key = designUndoKey(event, {
                isMac,
                inPlace: isInPlace(root(), event.target),
                editable: isEditableFocused(event.target),
              });
              if (key === null) return false;
              event.preventDefault();
              event.stopPropagation();
              if (key === "undo") undo();
              else redo();
              return true;
            },
          },
        ),
        setActiveDesignEditor({ undo, redo, history: () => controller.store.getState().history }),
      ];
      return () => {
        for (const stop of stops) stop();
      };
    },
  };
}
