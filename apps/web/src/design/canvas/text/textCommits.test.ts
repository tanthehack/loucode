import { describe, expect, it, vi } from "vite-plus/test";

import { createTextCommits, TEXT_IDLE_COMMIT_MS } from "./textCommits";

function withCommits(composing: boolean, run: (session: ReturnType<typeof setup>) => void) {
  vi.useFakeTimers();
  try {
    run(setup(composing));
  } finally {
    vi.useRealTimers();
  }
}

function setup(composing: boolean) {
  const commit = vi.fn();
  const state = { composing };
  const commits = createTextCommits({ commit, canCommit: () => !state.composing });
  return { commit, commits, state };
}

describe("createTextCommits", () => {
  it("saves after the idle wait, restarted by each edit, and once per change", () =>
    withCommits(false, ({ commit, commits }) => {
      commits.changed();
      vi.advanceTimersByTime(TEXT_IDLE_COMMIT_MS - 1);
      commits.changed();
      vi.advanceTimersByTime(TEXT_IDLE_COMMIT_MS - 1);
      expect(commit).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(commit).toHaveBeenCalledTimes(1);
      commits.flush();
      vi.advanceTimersByTime(TEXT_IDLE_COMMIT_MS);
      expect(commit).toHaveBeenCalledTimes(1);
    }));

  it("saves at once on close and not again when the wait would have ended", () =>
    withCommits(false, ({ commit, commits }) => {
      commits.changed();
      commits.flush();
      expect(commit).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(TEXT_IDLE_COMMIT_MS);
      commits.flush();
      expect(commit).toHaveBeenCalledTimes(1);
    }));

  it("holds an idle save while an IME composition is open", () =>
    withCommits(true, ({ commit, commits, state }) => {
      commits.changed();
      vi.advanceTimersByTime(TEXT_IDLE_COMMIT_MS);
      expect(commit).not.toHaveBeenCalled();
      state.composing = false;
      vi.advanceTimersByTime(TEXT_IDLE_COMMIT_MS);
      expect(commit).toHaveBeenCalledTimes(1);
    }));
});
