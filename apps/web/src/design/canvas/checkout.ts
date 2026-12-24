import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { EnvironmentId, isListedThreadLineage, ProjectId, ThreadId } from "@t3tools/contracts";

/**
 * The canvas belongs to one checkout: the project's own folder or one of its worktrees, because
 * its frames are files in that checkout's `design/` folder (ADR 0034).
 */
export interface DesignCheckout {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  /** Null for the project's own folder. */
  readonly worktreePath: string | null;
}

const trimTrailingSlashes = (path: string) => path.replace(/(?<=.)[\\/]+$/, "");

/** A worktree path that is the project's own folder names the root checkout, so it becomes null. */
function normalizeWorktreePath(
  worktreePath: string | null | undefined,
  workspaceRoot: string | null,
): string | null {
  if (!worktreePath?.trim()) return null;
  const path = trimTrailingSlashes(worktreePath.trim());
  return workspaceRoot !== null && path === trimTrailingSlashes(workspaceRoot) ? null : path;
}

export function threadCheckout(
  thread: Pick<EnvironmentThreadShell, "environmentId" | "projectId" | "worktreePath">,
  workspaceRoot: string | null,
): DesignCheckout {
  return {
    environmentId: thread.environmentId,
    projectId: thread.projectId,
    worktreePath: normalizeWorktreePath(thread.worktreePath, workspaceRoot),
  };
}

export function designCheckoutKey(checkout: DesignCheckout): string {
  return `${checkout.environmentId}\u0000${checkout.projectId}\u0000${checkout.worktreePath ?? ""}`;
}

export type CheckoutThread = Pick<
  EnvironmentThreadShell,
  | "environmentId"
  | "id"
  | "projectId"
  | "worktreePath"
  | "lineage"
  | "archivedAt"
  | "deletedAt"
  | "updatedAt"
>;

function isThreadInCheckout(
  thread: CheckoutThread,
  checkout: DesignCheckout,
  workspaceRoot: string | null,
): boolean {
  return (
    thread.environmentId === checkout.environmentId &&
    thread.projectId === checkout.projectId &&
    normalizeWorktreePath(thread.worktreePath, workspaceRoot) === checkout.worktreePath
  );
}

/**
 * The Thread tab's switcher: threads working in this checkout, latest activity first. Side chats
 * and subagents open inside their parent, and archived or deleted threads aren't working here.
 */
export function checkoutThreads<T extends CheckoutThread>(
  threads: ReadonlyArray<T>,
  checkout: DesignCheckout,
  workspaceRoot: string | null,
): T[] {
  return threads
    .filter(
      (thread) =>
        thread.archivedAt === null &&
        thread.deletedAt === null &&
        isListedThreadLineage(thread.lineage) &&
        isThreadInCheckout(thread, checkout, workspaceRoot),
    )
    .toSorted((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

/** The thread the Thread tab shows: the one asked for if it works here, else the latest. */
export function pickCheckoutThread<T extends CheckoutThread>(
  threads: ReadonlyArray<T>,
  requested: ThreadId | null,
): T | null {
  return threads.find((thread) => thread.id === requested) ?? threads[0] ?? null;
}

/** The place's URL: `/design/<environment>/<project>?worktree=…&thread=…&page=…`. */
export interface DesignPlaceSearch {
  readonly worktree?: string;
  readonly thread?: string;
  readonly page?: string;
}

const optionalString = (value: unknown) =>
  typeof value === "string" && value.length > 0 ? value : undefined;

export function validateDesignPlaceSearch(search: Record<string, unknown>): DesignPlaceSearch {
  const worktree = optionalString(search.worktree);
  const thread = optionalString(search.thread);
  const page = optionalString(search.page);
  return {
    ...(worktree ? { worktree } : {}),
    ...(thread ? { thread } : {}),
    ...(page ? { page } : {}),
  };
}

export function checkoutFromRoute(
  params: { readonly environmentId: string; readonly projectId: string },
  search: DesignPlaceSearch,
): DesignCheckout {
  return {
    environmentId: EnvironmentId.make(params.environmentId),
    projectId: ProjectId.make(params.projectId),
    worktreePath: search.worktree ?? null,
  };
}

const DESIGN_PLACE_PATH_PREFIX = "/design/";

export function isDesignPlacePath(pathname: string): boolean {
  return pathname.startsWith(DESIGN_PLACE_PATH_PREFIX);
}

/** Where "Design" leads: the checkout's place, remembering the thread it was opened from. */
export function designPlaceHref(checkout: DesignCheckout, fromThread: ThreadId | null): string {
  const search = new URLSearchParams();
  if (checkout.worktreePath !== null) search.set("worktree", checkout.worktreePath);
  if (fromThread !== null) search.set("thread", fromThread);
  const query = search.toString();
  return `${DESIGN_PLACE_PATH_PREFIX}${encodeURIComponent(checkout.environmentId)}/${encodeURIComponent(checkout.projectId)}${query ? `?${query}` : ""}`;
}
