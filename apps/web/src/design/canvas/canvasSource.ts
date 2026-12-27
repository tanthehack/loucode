import {
  EnvironmentRegistry,
  type EnvironmentSupervisor,
} from "@t3tools/client-runtime/connection";
import { request, subscribe } from "@t3tools/client-runtime/rpc";
import {
  createEnvironmentRpcCommand,
  followStreamInEnvironment,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  DesignCanvasRpcError,
  EnvironmentAuthorizationError,
  WS_METHODS,
  type DesignApplyMutationInput,
  type DesignCanvasEvent,
  type DesignClientRequest,
  type DesignClientResponse,
  type DesignFrameChange,
  type DesignFrameSnapshot,
  type DesignHistoryState,
  type DesignPageFileSnapshot,
  type DesignReadPageResult,
  type EnvironmentId,
} from "@t3tools/contracts";
import type {
  DesignListPagesResult,
  DesignPageId,
  DesignRevision,
  DesignToolError,
  DesignWorkingOnMarker,
} from "@t3tools/contracts/designCanvas";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Schema from "effect/Schema";
import { AtomRegistry } from "effect/reactivity";
import * as Stream from "effect/Stream";

import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../rpc/atomRegistry";

/** Where a canvas lives: the environment and the checkout's root directory (ADR 0034). */
export interface DesignCanvasTarget {
  readonly environmentId: EnvironmentId;
  /** The thread's worktree path, or the project's workspace root. */
  readonly cwd: string;
}

/** The theme files or design.json changed (tokens/themeData.ts applies it). */
export type DesignThemeEvent = Extract<DesignCanvasEvent, { readonly type: "theme" }>;

/** Something in the checkout's `design/` folder changed. Ignore what isn't newer than you hold. */
export type DesignCanvasChange =
  | { readonly kind: "pages"; readonly list: DesignListPagesResult }
  | {
      readonly kind: "frame";
      readonly frame: DesignFrameSnapshot;
      readonly change?: DesignFrameChange | undefined;
    }
  | { readonly kind: "page"; readonly page: DesignPageFileSnapshot }
  | { readonly kind: "markers"; readonly markers: ReadonlyArray<DesignWorkingOnMarker> }
  | { readonly kind: "history"; readonly history: DesignHistoryState }
  | { readonly kind: "theme"; readonly event: DesignThemeEvent };

/** What the place reads a checkout's canvas through. Tests pass a fake. */
export interface DesignCanvasSource {
  readonly listPages: () => Promise<DesignListPagesResult>;
  /** page.json and every frame it lists, as file text for design-core to parse. */
  readonly readPage: (pageId: DesignPageId) => Promise<DesignReadPageResult>;
  readonly subscribe: (listener: (change: DesignCanvasChange) => void) => () => void;
}

const connection = AtomRegistry.getResult(appAtomRegistry, connectionAtomRuntime);

export function requestIn<A, E>(
  environmentId: EnvironmentId,
  effect: Effect.Effect<A, E, EnvironmentSupervisor.EnvironmentSupervisor>,
): Promise<A> {
  return Effect.runPromise(
    connection.pipe(
      Effect.flatMap((context) =>
        Effect.flatMap(EnvironmentRegistry.EnvironmentRegistry, (registry) =>
          registry.run(environmentId, effect),
        ).pipe(Effect.provide(context)),
      ),
    ),
  );
}

/** Follows a stream for as long as the environment is registered; returns the stop function. */
function followIn<A, E>(
  environmentId: EnvironmentId,
  stream: Stream.Stream<A, E, EnvironmentSupervisor.EnvironmentSupervisor>,
  onValue: (value: A) => void,
): () => void {
  const fiber = Effect.runFork(
    connection.pipe(
      Effect.flatMap((context) =>
        followStreamInEnvironment(environmentId, stream).pipe(
          Stream.runForEach((value) => Effect.sync(() => onValue(value))),
          Effect.provide(context),
        ),
      ),
      Effect.catchCause((cause) => Effect.logWarning("Design canvas stream ended.", cause)),
    ),
  );
  return () => void Effect.runFork(Fiber.interrupt(fiber));
}

function canvasChangeOf(event: DesignCanvasEvent): DesignCanvasChange {
  switch (event.type) {
    case "pages":
      return { kind: "pages", list: event.list };
    case "frame":
      return { kind: "frame", frame: event.frame, change: event.change };
    case "page":
      return { kind: "page", page: event.page };
    case "markers":
      return { kind: "markers", markers: event.markers };
    case "history":
      return { kind: "history", history: event.history };
    case "theme":
      return { kind: "theme", event };
  }
}

interface SharedCanvasStream {
  readonly listeners: Set<(change: DesignCanvasChange) => void>;
  /** The newest of each, for a listener that joins after the stream sent its current state. */
  readonly latest: Map<"pages" | "markers" | "history", DesignCanvasChange>;
  readonly stop: () => void;
}

/** One stream per checkout, however many parts of the place follow it (the canvas, the theme). */
const canvasStreams = new Map<string, SharedCanvasStream>();

function followDesignCanvas(
  target: DesignCanvasTarget,
  listener: (change: DesignCanvasChange) => void,
): () => void {
  const key = `${target.environmentId}\u0000${target.cwd}`;
  let stream = canvasStreams.get(key);
  if (stream === undefined) {
    const listeners = new Set<(change: DesignCanvasChange) => void>();
    const latest: SharedCanvasStream["latest"] = new Map();
    const stop = followIn(
      target.environmentId,
      subscribe(WS_METHODS.subscribeDesignCanvas, { cwd: target.cwd }),
      (event) => {
        const change = canvasChangeOf(event);
        if (change.kind === "pages" || change.kind === "markers" || change.kind === "history") {
          latest.set(change.kind, change);
        }
        for (const each of listeners) each(change);
      },
    );
    stream = { listeners, latest, stop };
    canvasStreams.set(key, stream);
  } else {
    for (const change of stream.latest.values()) listener(change);
  }
  const joined = stream;
  joined.listeners.add(listener);
  return () => {
    joined.listeners.delete(listener);
    if (joined.listeners.size > 0 || canvasStreams.get(key) !== joined) return;
    canvasStreams.delete(key);
    joined.stop();
  };
}

/** The server's design RPC for one checkout. Subscribe before reading so nothing is missed. */
export function createDesignCanvasSource(target: DesignCanvasTarget): DesignCanvasSource {
  const { environmentId, cwd } = target;
  return {
    listPages: () => requestIn(environmentId, request(WS_METHODS.designListPages, { cwd })),
    readPage: (pageId) =>
      requestIn(environmentId, request(WS_METHODS.designReadPage, { cwd, pageId })),
    subscribe: (listener) => followDesignCanvas(target, listener),
  };
}

/** The server's answer to one of Lou's edits. A refusal carries the tool error; a lost connection rejects. */
export type DesignMutationOutcome =
  | { readonly ok: true; readonly revision: DesignRevision }
  | { readonly ok: false; readonly failure: DesignToolError };

export type DesignMutationRequest = Omit<DesignApplyMutationInput, "cwd">;

/** Lou's edits to one checkout's canvas. Tests pass a fake. */
export interface DesignEditClient {
  readonly applyMutation: (input: DesignMutationRequest) => Promise<DesignMutationOutcome>;
  readonly undo: () => Promise<DesignHistoryState>;
  readonly redo: () => Promise<DesignHistoryState>;
}

const refused = (message: string): DesignMutationOutcome => ({
  ok: false,
  failure: { code: "invalid_edit", message },
});

const isDesignRpcError = Schema.is(DesignCanvasRpcError);
const isAuthorizationError = Schema.is(EnvironmentAuthorizationError);

// Commands, not raw requests: the command boundary is what grants protected writes.
const applyMutationCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "design:apply-mutation",
  tag: WS_METHODS.designApplyMutation,
});
const undoCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "design:undo",
  tag: WS_METHODS.designUndo,
});
const redoCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "design:redo",
  tag: WS_METHODS.designRedo,
});

export function createDesignEditClient(target: DesignCanvasTarget): DesignEditClient {
  const { environmentId, cwd } = target;
  const replay = async (command: typeof undoCommand | typeof redoCommand) => {
    const result = await command.run(appAtomRegistry, { environmentId, input: { cwd } });
    if (result._tag === "Success") return result.value.history;
    throw squashAtomCommandFailure(result);
  };
  return {
    applyMutation: async (input) => {
      const result = await applyMutationCommand.run(appAtomRegistry, {
        environmentId,
        input: { cwd, ...input },
      });
      if (result._tag === "Success") return { ok: true, revision: result.value.revision };
      const failure = squashAtomCommandFailure(result);
      if (isDesignRpcError(failure)) return { ok: false, failure: failure.failure };
      if (isAuthorizationError(failure)) return refused(failure.message);
      // A lost connection: the pipeline retries with the same mutationId.
      throw failure;
    },
    undo: () => replay(undoCommand),
    redo: () => replay(redoCommand),
  };
}

/**
 * While the place is open, answers what agents ask this canvas for (`design_get_selection`,
 * `design_screenshot`). The server sends each request to the newest connected canvas; a canvas
 * that can't capture is never asked for screenshots, so the server renders them itself.
 */
export function answerDesignClientRequests(
  target: DesignCanvasTarget,
  canCapture: boolean,
  answer: (request: DesignClientRequest) => Promise<DesignClientResponse["result"]>,
): () => void {
  const { environmentId, cwd } = target;
  const respond = (response: DesignClientResponse) =>
    requestIn(environmentId, request(WS_METHODS.designRespondClientRequest, response)).catch(
      () => undefined,
    );
  return followIn(
    environmentId,
    subscribe(WS_METHODS.subscribeDesignClientRequests, { cwd, canCapture }),
    (clientRequest) => {
      void answer(clientRequest)
        .catch((error: unknown): DesignClientResponse["result"] => ({
          kind: "error",
          message: (error instanceof Error ? error.message : "The canvas failed.").slice(0, 500),
        }))
        .then((result) => respond({ requestId: clientRequest.requestId, result }));
    },
  );
}
