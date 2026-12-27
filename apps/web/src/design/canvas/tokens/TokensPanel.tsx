import { useAtomValue } from "@effect/atom-react";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { FrameDoc } from "@t3tools/design-core/model";

import { toastManager } from "../../../components/ui/toast";
import { useOpenInPreferredEditor } from "../../../editorPreferences";
import { serverEnvironment } from "../../../state/server";
import type { DesignCanvasTarget } from "../canvasSource";
import { TokensView } from "./TokensView";
import type { DesignThemeHandle } from "./useDesignTheme";

/** The Tokens view for one checkout, wired to its theme and Lou's editor. */
export function TokensPanel(props: {
  readonly target: DesignCanvasTarget;
  readonly designTheme: DesignThemeHandle;
  readonly frameDocs: ReadonlyArray<FrameDoc | null>;
}) {
  const { target, designTheme } = props;
  const serverConfig = useAtomValue(serverEnvironment.configValueAtom(target.environmentId));
  const openInEditor = useOpenInPreferredEditor(
    target.environmentId,
    serverConfig?.availableEditors ?? [],
  );
  const openFile = async (path: string) => {
    const result = await openInEditor(`${target.cwd.replace(/[\\/]+$/, "")}/${path}`);
    if (result._tag === "Success") return;
    const error = squashAtomCommandFailure(result);
    toastManager.add({
      type: "error",
      title: "Couldn't open the file",
      description: error instanceof Error ? error.message : path,
    });
  };
  return (
    <TokensView
      theme={designTheme.theme}
      snapshot={designTheme.snapshot}
      collections={designTheme.collections}
      designFile={designTheme.designFile}
      designFileError={designTheme.designFileError}
      status={designTheme.status}
      error={designTheme.error}
      frameDocs={props.frameDocs}
      onEdit={designTheme.controller.edit}
      onWriteDesignFile={designTheme.controller.writeDesignFile}
      onOpenFile={(path) => void openFile(path)}
    />
  );
}
