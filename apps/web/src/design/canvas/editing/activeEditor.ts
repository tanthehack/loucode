// The open Design place's editor, for the command palette's Undo and Redo. One place is open at
// a time; it registers on mount and clears on unmount.
import type { DesignHistoryState } from "@t3tools/contracts";

export interface ActiveDesignEditor {
  readonly undo: () => void;
  readonly redo: () => void;
  readonly history: () => DesignHistoryState;
}

let active: ActiveDesignEditor | null = null;

export function setActiveDesignEditor(editor: ActiveDesignEditor): () => void {
  active = editor;
  return () => {
    if (active === editor) active = null;
  };
}

export const getActiveDesignEditor = (): ActiveDesignEditor | null => active;
