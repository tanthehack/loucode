import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { checkoutThreads, pickCheckoutThread, type CheckoutThread } from "./checkout";

const ENV = EnvironmentId.make("env-1");
const PROJECT = ProjectId.make("project-1");
const ROOT = "/repo/app";

function thread(id: string, overrides: Partial<CheckoutThread> = {}): CheckoutThread {
  return {
    environmentId: ENV,
    id: ThreadId.make(id),
    projectId: PROJECT,
    worktreePath: null,
    lineage: {
      parentThreadId: null,
      relationshipToParent: null,
      rootThreadId: ThreadId.make(id),
    },
    archivedAt: null,
    deletedAt: null,
    updatedAt: "2026-12-24T10:00:00.000Z",
    ...overrides,
  };
}

const ids = (threads: ReadonlyArray<CheckoutThread>) => threads.map((entry) => entry.id);

describe("checkoutThreads", () => {
  const threads = [
    thread("root"),
    thread("root-path", { worktreePath: `${ROOT}/` }),
    thread("worktree", { worktreePath: "/worktrees/app/feature-a" }),
    thread("worktree-slash", { worktreePath: "/worktrees/app/feature-a/" }),
    thread("other-worktree", { worktreePath: "/worktrees/app/feature-b" }),
    thread("other-project", { projectId: ProjectId.make("project-2") }),
    thread("other-environment", { environmentId: EnvironmentId.make("env-2") }),
    thread("archived", { archivedAt: "2026-12-24T09:00:00.000Z" }),
    thread("deleted", { deletedAt: "2026-12-24T09:00:00.000Z" }),
    thread("side-chat", {
      lineage: {
        parentThreadId: ThreadId.make("root"),
        relationshipToParent: "fork",
        rootThreadId: ThreadId.make("root"),
        sideChat: true,
      },
    }),
    thread("subagent", {
      lineage: {
        parentThreadId: ThreadId.make("root"),
        relationshipToParent: "subagent",
        rootThreadId: ThreadId.make("root"),
      },
    }),
  ];

  it("lists the project folder's threads, counting a worktree path that is the project folder", () => {
    expect(
      ids(
        checkoutThreads(
          threads,
          { environmentId: ENV, projectId: PROJECT, worktreePath: null },
          ROOT,
        ),
      ),
    ).toEqual(["root", "root-path"]);
  });

  it("lists one worktree's threads, whatever its trailing slash", () => {
    expect(
      ids(
        checkoutThreads(
          threads,
          { environmentId: ENV, projectId: PROJECT, worktreePath: "/worktrees/app/feature-a" },
          ROOT,
        ),
      ),
    ).toEqual(["worktree", "worktree-slash"]);
  });

  it("puts the latest activity first, and falls back to it when the asked-for thread isn't here", () => {
    const listed = checkoutThreads(
      [
        thread("older", { updatedAt: "2026-12-20T10:00:00.000Z" }),
        thread("newer", { updatedAt: "2026-12-24T10:00:00.000Z" }),
      ],
      { environmentId: ENV, projectId: PROJECT, worktreePath: null },
      ROOT,
    );
    expect(ids(listed)).toEqual(["newer", "older"]);
    expect(pickCheckoutThread(listed, ThreadId.make("older"))?.id).toBe("older");
    expect(pickCheckoutThread(listed, ThreadId.make("elsewhere"))?.id).toBe("newer");
    expect(pickCheckoutThread([], null)).toBeNull();
  });
});
