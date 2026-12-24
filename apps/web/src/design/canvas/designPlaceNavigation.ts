import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { ThreadId, type ContextMenuItem, type ScopedThreadRef } from "@t3tools/contracts";
import type { AnyRouter } from "@tanstack/react-router";

import { getMainAppHref } from "../../components/sidebar/mainAppLocation";
import { toastManager } from "../../components/ui/toast";
import { registerCommands } from "../../shortcuts/dispatcher";
import { readProject, readThreadShell } from "../../state/entities";
import { withOpenThreadToTheSideItem } from "../../layout/layoutDrag";
import { resolveThreadRouteTarget } from "../../threadRoutes";
import {
  designPlaceHref,
  isDesignPlacePath,
  threadCheckout,
  validateDesignPlaceSearch,
  type DesignCheckout,
} from "./checkout";

/** The checkout a thread works in: its worktree, or its project's own folder. */
function checkoutForThread(
  thread: EnvironmentThreadShell,
  project: Pick<EnvironmentProject, "workspaceRoot"> | null,
): DesignCheckout {
  return threadCheckout(thread, project?.workspaceRoot ?? null);
}

function readCheckoutForThread(ref: ScopedThreadRef): DesignCheckout | null {
  const thread = readThreadShell(ref);
  if (!thread) return null;
  return checkoutForThread(
    thread,
    readProject(scopeProjectRef(thread.environmentId, thread.projectId)),
  );
}

/** Where leaving the place goes: the thread its Thread tab shows, else the last main-app page. */
export function designPlaceExitHref(location: {
  readonly pathname: string;
  readonly search: Record<string, unknown>;
}): string {
  const environmentId = location.pathname.split("/")[2];
  const { thread } = validateDesignPlaceSearch(location.search);
  if (environmentId && thread) return `/${environmentId}/${encodeURIComponent(thread)}`;
  return getMainAppHref() ?? "/";
}

const readRouteThreadRef = (router: AnyRouter): ScopedThreadRef | null => {
  const target = resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
  return target?.kind === "server" ? target.threadRef : null;
};

/**
 * "design.toggle": from a thread, opens its checkout's canvas; from the canvas, goes back to the
 * thread. The command palette's entries call the same two moves.
 */
export function toggleDesignPlace(router: AnyRouter): void {
  const { location } = router.state;
  if (isDesignPlacePath(location.pathname)) {
    void router.navigate({ href: designPlaceExitHref(location) });
    return;
  }
  const threadRef = readRouteThreadRef(router);
  const checkout = threadRef ? readCheckoutForThread(threadRef) : null;
  if (!threadRef || !checkout) {
    toastManager.add({ type: "info", title: "Open a thread to see its design canvas." });
    return;
  }
  void router.navigate({ href: designPlaceHref(checkout, ThreadId.make(threadRef.threadId)) });
}

export function registerDesignPlaceCommands(router: AnyRouter): () => void {
  return registerCommands({
    "design.toggle": (event) => {
      if (event.repeat) return;
      event.preventDefault();
      event.stopPropagation();
      toggleDesignPlace(router);
    },
  });
}

export const OPEN_DESIGN_MENU_ID = "open-design-canvas" as const;

/** Adds "Open design canvas" to a thread's context menu; it opens that thread's checkout. */
function withOpenDesignItem<T extends string>(
  items: readonly ContextMenuItem<T>[],
): ContextMenuItem<T | typeof OPEN_DESIGN_MENU_ID>[] {
  return [
    ...items,
    { id: OPEN_DESIGN_MENU_ID, label: "Open design canvas", separatorBefore: true },
  ];
}

export function openDesignPlaceForThread(router: AnyRouter, threadRef: ScopedThreadRef): void {
  const checkout = readCheckoutForThread(threadRef);
  if (!checkout) return;
  void router.navigate({ href: designPlaceHref(checkout, ThreadId.make(threadRef.threadId)) });
}

/** The project's own folder's canvas, from the sidebar's project folder. */
export function openDesignPlaceForProject(
  router: AnyRouter,
  project: Pick<EnvironmentProject, "environmentId" | "id">,
): void {
  void router.navigate({
    href: designPlaceHref(
      { environmentId: project.environmentId, projectId: project.id, worktreePath: null },
      null,
    ),
  });
}

/** The sidebar thread menu's "Open to the side" plus "Open design canvas", in one call. */
export function withThreadSideAndDesignItems<T extends string>(
  threadRef: ScopedThreadRef,
  items: readonly ContextMenuItem<T>[],
) {
  return withOpenDesignItem(withOpenThreadToTheSideItem(threadRef, items));
}
