import { request } from "@t3tools/client-runtime/rpc";
import {
  createEnvironmentRpcCommand,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import {
  DesignCanvasRpcError,
  EnvironmentAuthorizationError,
  WS_METHODS,
  type DesignApplyThemeEditInput,
  type DesignThemeSnapshot,
  type DesignUpdateDesignFileInput,
} from "@t3tools/contracts";
import type {
  DesignEditTokensResult,
  DesignRevision,
  DesignToolError,
} from "@t3tools/contracts/designCanvas";
import * as Schema from "effect/Schema";

import { connectionAtomRuntime } from "../../../connection/runtime";
import { appAtomRegistry } from "../../../rpc/atomRegistry";
import {
  createDesignCanvasSource,
  requestIn,
  type DesignCanvasTarget,
  type DesignThemeEvent,
} from "../canvasSource";

/** A refusal carries the server's reason; a lost connection rejects instead. */
export type ThemeWriteOutcome<A> =
  | { readonly ok: true; readonly value: A }
  | { readonly ok: false; readonly failure: DesignToolError };

/** One checkout's theme over the design RPC. Tests pass a fake. */
export interface DesignThemeClient {
  readonly readTheme: () => Promise<DesignThemeSnapshot>;
  readonly subscribe: (listener: (event: DesignThemeEvent) => void) => () => void;
  readonly applyThemeEdit: (
    input: Omit<DesignApplyThemeEditInput, "cwd">,
  ) => Promise<ThemeWriteOutcome<DesignEditTokensResult>>;
  readonly updateDesignFile: (
    input: Omit<DesignUpdateDesignFileInput, "cwd">,
  ) => Promise<ThemeWriteOutcome<{ readonly revision: DesignRevision }>>;
}

const isDesignRpcError = Schema.is(DesignCanvasRpcError);
const isAuthorizationError = Schema.is(EnvironmentAuthorizationError);

// Commands, not raw requests: the command boundary is what grants protected writes.
const applyThemeEditCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "design:apply-theme-edit",
  tag: WS_METHODS.designApplyThemeEdit,
});
const updateDesignFileCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "design:update-design-file",
  tag: WS_METHODS.designUpdateDesignFile,
});

function outcomeOf<A, E>(result: AtomCommandResult<A, E>): ThemeWriteOutcome<A> {
  if (result._tag === "Success") return { ok: true, value: result.value };
  const failure = squashAtomCommandFailure(result);
  if (isDesignRpcError(failure)) return { ok: false, failure: failure.failure };
  if (isAuthorizationError(failure)) {
    return { ok: false, failure: { code: "invalid_edit", message: failure.message } };
  }
  // A lost connection: the controller retries with the same mutationId.
  throw failure;
}

export function createDesignThemeClient(target: DesignCanvasTarget): DesignThemeClient {
  const { environmentId, cwd } = target;
  const source = createDesignCanvasSource(target);
  return {
    readTheme: () => requestIn(environmentId, request(WS_METHODS.designReadTheme, { cwd })),
    subscribe: (listener) =>
      source.subscribe((change) => {
        if (change.kind === "theme") listener(change.event);
      }),
    applyThemeEdit: async (input) =>
      outcomeOf(
        await applyThemeEditCommand.run(appAtomRegistry, {
          environmentId,
          input: { cwd, ...input },
        }),
      ),
    updateDesignFile: async (input) =>
      outcomeOf(
        await updateDesignFileCommand.run(appAtomRegistry, {
          environmentId,
          input: { cwd, ...input },
        }),
      ),
  };
}
