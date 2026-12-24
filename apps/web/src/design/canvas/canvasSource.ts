import {
  EnvironmentRegistry,
  type EnvironmentSupervisor,
} from "@t3tools/client-runtime/connection";
import { request, subscribe } from "@t3tools/client-runtime/rpc";
import { followStreamInEnvironment } from "@t3tools/client-runtime/state/runtime";
import {
  WS_METHODS,
  type DesignClientRequest,
  type DesignClientResponse,
  type DesignFrameSnapshot,
  type DesignReadPageResult,
  type EnvironmentId,
} from "@t3tools/contracts";
import type { DesignListPagesResult, DesignPageId } from "@t3tools/contracts/designCanvas";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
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

/** Something in the checkout's `design/` folder changed. Ignore what isn't newer than you hold. */
export type DesignCanvasChange =
  | { readonly kind: "pages"; readonly list: DesignListPagesResult }
  | { readonly kind: "frame"; readonly frame: DesignFrameSnapshot };

/** What the place reads a checkout's canvas through. Tests pass a fake. */
export interface DesignCanvasSource {
  readonly listPages: () => Promise<DesignListPagesResult>;
  /** page.json and every frame it lists, as file text for design-core to parse. */
  readonly readPage: (pageId: DesignPageId) => Promise<DesignReadPageResult>;
  readonly subscribe: (listener: (change: DesignCanvasChange) => void) => () => void;
}

const connection = AtomRegistry.getResult(appAtomRegistry, connectionAtomRuntime);

function requestIn<A, E>(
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

/** The server's design RPC for one checkout. Subscribe before reading so nothing is missed. */
export function createDesignCanvasSource(target: DesignCanvasTarget): DesignCanvasSource {
  const { environmentId, cwd } = target;
  return {
    listPages: () => requestIn(environmentId, request(WS_METHODS.designListPages, { cwd })),
    readPage: (pageId) =>
      requestIn(environmentId, request(WS_METHODS.designReadPage, { cwd, pageId })),
    subscribe: (listener) =>
      followIn(environmentId, subscribe(WS_METHODS.subscribeDesignCanvas, { cwd }), (event) => {
        if (event.type === "pages") listener({ kind: "pages", list: event.list });
        else if (event.type === "frame") listener({ kind: "frame", frame: event.frame });
      }),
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
