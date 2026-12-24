// Agent tools that need what an open canvas shows (Lou's selection, a rendered frame) ask a
// connected client for it. A client connects per checkout with `subscribeDesignClientRequests`
// and answers each request with `design.respondClientRequest`. The newest connection answers;
// screenshots go to the newest one that said it can capture.
import type {
  DesignClientCapture,
  DesignClientRequest,
  DesignClientResponse,
} from "@t3tools/contracts";
import type {
  DesignGetSelectionResult,
  DesignScreenshotInput,
} from "@t3tools/contracts/designCanvas";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

const REQUEST_TIMEOUT = "20 seconds";

export class DesignNoCanvasOpenError extends Schema.TaggedError<DesignNoCanvasOpenError>()(
  "DesignNoCanvasOpenError",
  {},
) {
  override get message(): string {
    return "No canvas is open for this checkout. Ask Lou to open the Design canvas, then try again.";
  }
}

export class DesignClientRequestError extends Schema.TaggedError<DesignClientRequestError>()(
  "DesignClientRequestError",
  {
    reason: Schema.Literals(["timeout", "disconnected", "client-error", "wrong-answer"]),
    /** The canvas's own explanation, when it sent one. */
    clientMessage: Schema.optionalKey(Schema.String),
  },
) {
  override get message(): string {
    switch (this.reason) {
      case "timeout":
        return "The canvas didn't answer in time. Try again.";
      case "disconnected":
        return "The canvas closed before it answered. Ask Lou to open it, then try again.";
      case "wrong-answer":
        return "The canvas sent an answer of the wrong kind.";
      case "client-error":
        return `The canvas couldn't do it: ${this.clientMessage ?? "no reason given"}.`;
    }
  }
}

export type DesignClientBridgeError = DesignNoCanvasOpenError | DesignClientRequestError;

export class DesignClientBridge extends Context.Service<
  DesignClientBridge,
  {
    /** A canvas offering to answer for the checkout at `cwd`, until the stream ends. */
    readonly connect: (
      cwd: string,
      options: { readonly canCapture: boolean },
    ) => Stream.Stream<DesignClientRequest>;
    readonly respond: (response: DesignClientResponse) => Effect.Effect<void>;
    readonly getSelection: (
      cwd: string,
    ) => Effect.Effect<DesignGetSelectionResult, DesignClientBridgeError>;
    /** Fails with `DesignNoCanvasOpenError` straight away when no open canvas can capture. */
    readonly captureFrame: (
      cwd: string,
      input: DesignScreenshotInput,
    ) => Effect.Effect<DesignClientCapture, DesignClientBridgeError>;
  }
>()("t3/design/DesignClientBridge") {}

type Answer = DesignClientResponse["result"];

interface Connection {
  readonly id: number;
  readonly canCapture: boolean;
  readonly queue: Queue.Queue<DesignClientRequest>;
}

const make = Effect.gen(function* () {
  const path = yield* Path.Path;
  const connections = new Map<string, Connection[]>();
  const pending = new Map<
    string,
    {
      readonly connection: number;
      readonly answer: Deferred.Deferred<Answer, DesignClientRequestError>;
    }
  >();
  let sequence = 0;

  const connect: DesignClientBridge["Service"]["connect"] = (cwd, { canCapture }) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const root = path.resolve(cwd);
        const queue = yield* Queue.unbounded<DesignClientRequest>();
        sequence += 1;
        const connection = { id: sequence, canCapture, queue };
        connections.set(root, [...(connections.get(root) ?? []), connection]);
        yield* Effect.addFinalizer(() =>
          Effect.gen(function* () {
            const left = (connections.get(root) ?? []).filter((entry) => entry !== connection);
            if (left.length === 0) connections.delete(root);
            else connections.set(root, left);
            for (const [requestId, entry] of pending) {
              if (entry.connection !== connection.id) continue;
              pending.delete(requestId);
              yield* Deferred.fail(
                entry.answer,
                new DesignClientRequestError({ reason: "disconnected" }),
              );
            }
          }),
        );
        return Stream.fromQueue(queue);
      }),
    );

  const respond: DesignClientBridge["Service"]["respond"] = Effect.fn("DesignClientBridge.respond")(
    function* (response) {
      const entry = pending.get(response.requestId);
      if (!entry) return;
      pending.delete(response.requestId);
      yield* Deferred.succeed(entry.answer, response.result);
    },
  );

  const ask = Effect.fn("DesignClientBridge.ask")(function* (
    cwd: string,
    needsCapture: boolean,
    request: (requestId: string) => DesignClientRequest,
  ) {
    const open = connections.get(path.resolve(cwd)) ?? [];
    const connection = needsCapture ? open.findLast((entry) => entry.canCapture) : open.at(-1);
    if (!connection) return yield* new DesignNoCanvasOpenError();
    sequence += 1;
    const requestId = `design-request-${sequence}`;
    const answer = yield* Deferred.make<Answer, DesignClientRequestError>();
    pending.set(requestId, { connection: connection.id, answer });
    yield* Queue.offer(connection.queue, request(requestId));
    const result = yield* Deferred.await(answer).pipe(
      Effect.timeoutOption(REQUEST_TIMEOUT),
      Effect.ensuring(Effect.sync(() => pending.delete(requestId))),
    );
    if (Option.isNone(result)) return yield* new DesignClientRequestError({ reason: "timeout" });
    if (result.value.kind === "error") {
      return yield* new DesignClientRequestError({
        reason: "client-error",
        clientMessage: result.value.message,
      });
    }
    return result.value;
  });

  const getSelection: DesignClientBridge["Service"]["getSelection"] = Effect.fn(
    "DesignClientBridge.getSelection",
  )(function* (cwd) {
    const answer = yield* ask(cwd, false, (requestId) => ({ requestId, kind: "selection" }));
    if (answer.kind !== "selection") {
      return yield* new DesignClientRequestError({ reason: "wrong-answer" });
    }
    return answer.selection;
  });

  const captureFrame: DesignClientBridge["Service"]["captureFrame"] = Effect.fn(
    "DesignClientBridge.captureFrame",
  )(function* (cwd, input) {
    const answer = yield* ask(cwd, true, (requestId) => ({ requestId, kind: "screenshot", input }));
    if (answer.kind !== "screenshot") {
      return yield* new DesignClientRequestError({ reason: "wrong-answer" });
    }
    return answer.capture;
  });

  return DesignClientBridge.of({ connect, respond, getSelection, captureFrame });
});

export const layer = Layer.effect(DesignClientBridge, make);
