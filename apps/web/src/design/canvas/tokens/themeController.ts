// One checkout's theme on the client: reads the snapshot, follows `theme` events, and sends
// Lou's token edits and design.json changes. Edits show at once (planned with design-core) and
// give way to the server's copy once it reaches the revision that carries them.
import type { DesignThemeSnapshot } from "@t3tools/contracts";
import type {
  DesignEditTokensResult,
  DesignRevision,
  DesignTokenEdit,
  DesignToolError,
} from "@t3tools/contracts/designCanvas";
import {
  encodeDesignFile,
  renameTokenInDesignFile,
  type DesignFile,
} from "@t3tools/design-core/designFile";
import { planThemeEdits } from "@t3tools/design-core/themeEdits";
import * as Result from "effect/Result";
import { createStore, type StoreApi } from "zustand";

import { randomUUID } from "../../../lib/utils";
import type { DesignThemeEvent } from "../canvasSource";
import type { DesignThemeClient, ThemeWriteOutcome } from "./themeClient";
import { applyThemeEvent, deriveTheme, withDesignFile, type DerivedTheme } from "./themeData";

export interface DesignThemeState {
  readonly status: "loading" | "ready" | "error";
  readonly error: string | null;
  /** As the server last sent it, with live splices applied. */
  readonly snapshot: DesignThemeSnapshot | null;
  /** The snapshot parsed. */
  readonly server: DerivedTheme | null;
  /** Lou's submitted edits; `until` is the revision that carries them (null while in flight). */
  readonly pending: { readonly theme: DerivedTheme; readonly until: DesignRevision | null } | null;
  /** What to draw: pending edits while they're ahead of the server, else the server's. */
  readonly shown: DerivedTheme | null;
}

export type ThemeEditOutcome =
  | { readonly ok: true; readonly result: DesignEditTokensResult | null }
  /** `failure` is null when the server couldn't be reached. */
  | { readonly ok: false; readonly failure: DesignToolError | null };

export interface DesignThemeController {
  readonly store: StoreApi<DesignThemeState>;
  /** Starts reading and following the theme; returns the stop function. */
  readonly start: () => () => void;
  readonly reread: () => Promise<void>;
  /** One undo step; edits sharing `groupId` undo together (one colour-picker open). */
  readonly edit: (
    edits: ReadonlyArray<DesignTokenEdit>,
    options?: { readonly groupId?: string | undefined },
  ) => Promise<ThemeEditOutcome>;
  readonly writeDesignFile: (file: DesignFile) => Promise<ThemeEditOutcome>;
}

export interface DesignThemeControllerDeps {
  readonly server: DesignThemeClient;
  readonly notify: (note: { readonly tone: "info" | "error"; readonly title: string }) => void;
  readonly newId?: () => string;
  readonly wait?: (ms: number) => Promise<void>;
}

const RETRIES = 2;
const RETRY_DELAY_MS = 400;
export const THEME_STALE_NOTE =
  "The theme changed while you were editing, so that edit wasn't saved.";
const THEME_UNREACHABLE_NOTE = "Couldn't reach the server, so that edit wasn't saved.";

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "The theme could not be read.";

/** design.json as the server's rename and delete leave it. */
function designFileAfter(file: DesignFile | null, edits: ReadonlyArray<DesignTokenEdit>) {
  let next = file;
  for (const edit of edits) {
    if (next === null) break;
    if (edit.type === "renameToken") next = renameTokenInDesignFile(next, edit.name, edit.newName);
    if (edit.type === "deleteToken") next = renameTokenInDesignFile(next, edit.name, null);
  }
  return next;
}

function shownOf(state: Omit<DesignThemeState, "shown">): DerivedTheme | null {
  const { pending, snapshot, server } = state;
  if (pending && (pending.until === null || (snapshot?.revision ?? -1) < pending.until)) {
    return pending.theme;
  }
  return server;
}

export function createDesignThemeController(
  deps: DesignThemeControllerDeps,
): DesignThemeController {
  const { server } = deps;
  const newId = deps.newId ?? randomUUID;
  const wait = deps.wait ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const store = createStore<DesignThemeState>(() => ({
    status: "loading",
    error: null,
    snapshot: null,
    server: null,
    pending: null,
    shown: null,
  }));
  const set = (patch: Partial<Omit<DesignThemeState, "shown">>) =>
    store.setState((state) => {
      const next = { ...state, ...patch };
      const caughtUp =
        next.pending !== null &&
        next.pending.until !== null &&
        (next.snapshot?.revision ?? -1) >= next.pending.until;
      const settled = caughtUp ? { ...next, pending: null } : next;
      return { ...settled, shown: shownOf(settled) };
    });

  let stopped = false;
  let queue: Promise<unknown> = Promise.resolve();
  /** The newest revision one of our writes produced, which the stream may not have sent yet. */
  let acked = -1;
  let inFlight = 0;
  /** Bumped when pending edits are dropped, so writes queued on top of them are too. */
  let epoch = 0;
  let reading: Promise<void> | null = null;
  /** The newest revision an event announced while a read was running. */
  let announced = -1;

  const hold = (snapshot: DesignThemeSnapshot) => {
    const current = store.getState().snapshot;
    if (current !== null && current.revision > snapshot.revision) return;
    set({ status: "ready", error: null, snapshot, server: deriveTheme(snapshot) });
  };

  const reread = (): Promise<void> => {
    if (reading) return reading;
    reading = (async () => {
      try {
        // Again when an event announced a newer revision while this read ran.
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const snapshot = await server.readTheme();
          if (stopped) return;
          hold(snapshot);
          if ((store.getState().snapshot?.revision ?? -1) >= announced) return;
        }
      } catch (error) {
        if (!stopped && store.getState().snapshot === null) {
          set({ status: "error", error: errorMessage(error) });
        }
      } finally {
        reading = null;
      }
    })();
    return reading;
  };

  const onEvent = (event: DesignThemeEvent) => {
    if (stopped) return;
    const held = store.getState().snapshot;
    if (held === null || reading) {
      announced = Math.max(announced, event.revision);
      void reread();
      return;
    }
    const result = applyThemeEvent(held, event);
    if (result.kind === "applied") {
      set({ snapshot: result.snapshot, server: deriveTheme(result.snapshot) });
    } else if (result.kind === "reread") {
      announced = Math.max(announced, event.revision);
      void reread();
    }
  };

  const enqueue = <A>(run: () => Promise<A>): Promise<A> => {
    const next = queue.then(run, run);
    queue = next.catch(() => undefined);
    return next;
  };

  const send = async <A>(write: () => Promise<ThemeWriteOutcome<A>>) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await write();
      } catch (error) {
        // The same mutationId makes a retry safe: the server answers it once.
        if (attempt >= RETRIES) throw error;
        await wait(RETRY_DELAY_MS * 2 ** attempt);
      }
    }
  };

  const settle = (revision: DesignRevision) => {
    acked = Math.max(acked, revision);
    inFlight -= 1;
    const { pending } = store.getState();
    if (inFlight > 0 || pending === null) return;
    set({ pending: { ...pending, until: revision } });
  };

  const dropPending = (reload: boolean) => {
    inFlight = 0;
    epoch += 1;
    set({ pending: null });
    if (reload) void reread();
  };

  /** Shows `next` at once, then sends the write; refusals drop what was shown. */
  const write = <A>(
    next: DerivedTheme | null,
    request: (
      expectedRevision: DesignRevision,
      mutationId: string,
    ) => Promise<ThemeWriteOutcome<A>>,
    resultOf: (value: A) => DesignEditTokensResult | null,
    revisionOf: (value: A) => DesignRevision,
  ): Promise<ThemeEditOutcome> => {
    if (next !== null) set({ pending: { theme: next, until: null } });
    inFlight += 1;
    const queuedIn = epoch;
    const mutationId = newId();
    return enqueue(async (): Promise<ThemeEditOutcome> => {
      if (queuedIn !== epoch) return { ok: false, failure: null };
      const expected = Math.max(store.getState().snapshot?.revision ?? 0, acked);
      try {
        const outcome = await send(() => request(expected, mutationId));
        if (outcome.ok) {
          settle(revisionOf(outcome.value));
          return { ok: true, result: resultOf(outcome.value) };
        }
        const stale = outcome.failure.code === "stale_revision";
        dropPending(stale);
        if (stale) deps.notify({ tone: "info", title: THEME_STALE_NOTE });
        // The Tokens view answers a token in use with "Replace with".
        else if (outcome.failure.code !== "token_in_use") {
          deps.notify({ tone: "error", title: outcome.failure.message });
        }
        return { ok: false, failure: outcome.failure };
      } catch {
        dropPending(true);
        deps.notify({ tone: "error", title: THEME_UNREACHABLE_NOTE });
        return { ok: false, failure: null };
      }
    });
  };

  return {
    store,
    reread,
    start: () => {
      stopped = false;
      const unsubscribe = server.subscribe(onEvent);
      void reread();
      return () => {
        stopped = true;
        unsubscribe();
      };
    },
    edit: (edits, options) => {
      const base = store.getState().shown;
      const planned =
        base === null
          ? null
          : planThemeEdits(base.theme, edits, base.designFile?.collections ?? []);
      // A plan that fails here fails on the server too; it says why.
      const next =
        base !== null && planned !== null && Result.isSuccess(planned)
          ? withDesignFile(planned.success.theme, designFileAfter(base.designFile, edits))
          : null;
      return write(
        next,
        (expectedRevision, mutationId) =>
          server.applyThemeEdit({
            expectedRevision,
            mutationId,
            ...(options?.groupId === undefined ? {} : { groupId: options.groupId }),
            edits: [...edits],
          }),
        (result) => result,
        (result) => result.revision,
      );
    },
    writeDesignFile: (file) => {
      const base = store.getState().shown;
      return write(
        base === null ? null : withDesignFile(base.theme, file),
        (expectedRevision, mutationId) =>
          server.updateDesignFile({
            expectedRevision,
            mutationId,
            designJson: encodeDesignFile(file),
          }),
        () => null,
        (result) => result.revision,
      );
    },
  };
}
