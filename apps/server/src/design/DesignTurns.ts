// Which agent turn an edit belongs to, and when a thread's turn ends. The canvas groups an agent
// turn's edits into one undo step (ADR 0005) and clears a thread's markers when its turn ends.
import type { OrchestrationV2DomainEvent, ThreadId } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import { threadWorkspaceRoot } from "../project/threadWorkspaceRoot.ts";
import { forkParked } from "../serverActivation.ts";

export interface DesignAgentTurn {
  readonly threadId: ThreadId;
  readonly turnId: string;
}

export class DesignTurns extends Context.Service<
  DesignTurns,
  {
    /** The thread's running turn, else its latest one, else null. */
    readonly currentTurn: (threadId: ThreadId) => Effect.Effect<string | null>;
    /** Threads with a running turn whose checkout is `root`. */
    readonly activeTurnsIn: (root: string) => Effect.Effect<ReadonlyArray<DesignAgentTurn>>;
    /** A thread whose turn ended, or that was archived or deleted. */
    readonly turnEnds: Stream.Stream<ThreadId>;
  }
>()("t3/design/DesignTurns") {}

const TERMINAL_RUN = new Set(["completed", "interrupted", "failed", "cancelled", "rolled_back"]);

const endsTurn = (event: OrchestrationV2DomainEvent) =>
  event.type === "thread.deleted" ||
  event.type === "thread.archived" ||
  (event.type === "run.updated" && TERMINAL_RUN.has(event.payload.status));

const make = Effect.gen(function* () {
  const threads = yield* ThreadManagementService.ThreadManagementService;
  const path = yield* Path.Path;
  const context = yield* Effect.context<
    ThreadManagementService.ThreadManagementService | ProjectService.ProjectService
  >();
  const ends = yield* PubSub.unbounded<ThreadId>();
  const running = yield* Ref.make(new Map<ThreadId, string>());

  yield* forkParked(
    Stream.runForEach(threads.streamDomainEvents, (event) => {
      if (endsTurn(event)) {
        return Ref.update(running, (map) => {
          const next = new Map(map);
          next.delete(event.threadId);
          return next;
        }).pipe(Effect.andThen(PubSub.publish(ends, event.threadId)));
      }
      if (event.type === "run.created" || event.type === "run.updated") {
        const runId = event.payload.id;
        return Ref.update(running, (map) => new Map(map).set(event.threadId, runId));
      }
      return Effect.void;
    }),
  );

  const currentTurn: DesignTurns["Service"]["currentTurn"] = Effect.fn("DesignTurns.currentTurn")(
    function* (threadId) {
      const live = (yield* Ref.get(running)).get(threadId);
      if (live !== undefined) return live;
      const shell = yield* threads.getThreadShell(threadId);
      return shell?.activeRunId ?? shell?.latestRunId ?? null;
    },
    Effect.orElseSucceed(() => null),
  );

  const activeTurnsIn: DesignTurns["Service"]["activeTurnsIn"] = Effect.fn(
    "DesignTurns.activeTurnsIn",
  )(function* (root) {
    const turns: DesignAgentTurn[] = [];
    for (const [threadId, turnId] of yield* Ref.get(running)) {
      const workspace = yield* threadWorkspaceRoot(threadId).pipe(Effect.provide(context));
      if (workspace !== undefined && path.resolve(workspace) === path.resolve(root)) {
        turns.push({ threadId, turnId });
      }
    }
    return turns;
  });

  return DesignTurns.of({
    currentTurn,
    activeTurnsIn,
    turnEnds: Stream.fromPubSub(ends),
  });
});

export const layer = Layer.effect(DesignTurns, make);
