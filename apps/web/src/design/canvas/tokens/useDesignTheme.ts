import type { DesignThemeSnapshot } from "@t3tools/contracts";
import type { DesignTokenEdit } from "@t3tools/contracts/designCanvas";
import type { TokenCollection } from "@t3tools/design-core/collections";
import type { DesignFile } from "@t3tools/design-core/designFile";
import type { Theme } from "@t3tools/design-core/theme";
import { useEffect, useState } from "react";
import { useStore } from "zustand";

import { toastManager } from "../../../components/ui/toast";
import type { DesignCanvasTarget } from "../canvasSource";
import { createDesignThemeClient } from "./themeClient";
import { createDesignThemeController, type DesignThemeController } from "./themeController";

const NO_COLLECTIONS: ReadonlyArray<TokenCollection> = [];

export interface DesignThemeHandle {
  /** With Lou's edits that the server hasn't sent back yet. Null until the theme is read. */
  readonly theme: Theme | null;
  readonly snapshot: DesignThemeSnapshot | null;
  readonly collections: ReadonlyArray<TokenCollection>;
  readonly designFile: DesignFile | null;
  readonly designFileError: string | null;
  readonly status: "loading" | "ready" | "error";
  readonly error: string | null;
  /** One undo step. Refusals and stale revisions tell Lou with a toast and reload the theme. */
  readonly applyThemeEdits: (
    edits: DesignTokenEdit[],
    options?: { groupId?: string },
  ) => Promise<void>;
  readonly updateDesignFile: (file: DesignFile) => Promise<void>;
  /** For the Tokens view, which needs the server's answer (rename's code files, a token in use). */
  readonly controller: DesignThemeController;
}

/** One checkout's theme for the Tokens view, the canvas and the inspector (ADR 0037). */
export function useDesignTheme(checkout: DesignCanvasTarget): DesignThemeHandle {
  const [controller] = useState(() =>
    createDesignThemeController({
      server: createDesignThemeClient(checkout),
      notify: ({ tone, title }) => toastManager.add({ type: tone, title }),
    }),
  );
  const state = useStore(controller.store);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the checkout's theme files over the design stream while mounted
  useEffect(() => controller.start(), [controller]);
  return {
    theme: state.shown?.theme ?? null,
    snapshot: state.snapshot,
    collections: state.shown?.collections ?? NO_COLLECTIONS,
    designFile: state.shown?.designFile ?? null,
    designFileError: state.shown?.designFileError ?? null,
    status: state.status,
    error: state.error,
    applyThemeEdits: async (edits, options) => {
      await controller.edit(edits, options);
    },
    updateDesignFile: async (file) => {
      await controller.writeDesignFile(file);
    },
    controller,
  };
}
