// When a text editing session saves (ADR 0036): after 2 seconds without typing, so agents and
// screenshots see the change, and when the editor closes. Every save shares the session's group.

export const TEXT_IDLE_COMMIT_MS = 2_000;

export interface TextCommits {
  /** After an edit: (re)starts the idle wait. */
  readonly changed: () => void;
  /** Saves now if anything changed since the last save, and stops waiting. */
  readonly flush: () => void;
  /** Stops waiting without saving. */
  readonly cancel: () => void;
}

export function createTextCommits(options: {
  readonly commit: () => void;
  /** False while an IME composition is open; the save waits for it. */
  readonly canCommit?: () => boolean;
  readonly idleMs?: number;
}): TextCommits {
  const idleMs = options.idleMs ?? TEXT_IDLE_COMMIT_MS;
  let pending = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const flush = () => {
    stop();
    if (!pending) return;
    pending = false;
    options.commit();
  };
  const arm = () => {
    stop();
    timer = setTimeout(() => {
      timer = undefined;
      if (options.canCommit?.() === false) arm();
      else flush();
    }, idleMs);
  };
  return {
    changed: () => {
      pending = true;
      arm();
    },
    flush,
    cancel: () => {
      pending = false;
      stop();
    },
  };
}
