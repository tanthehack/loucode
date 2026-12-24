import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDownIcon } from "lucide-react";

import ChatView from "../../components/ChatView";
import { BackgroundThreadContext } from "../../components/chat/backgroundThread";
import { Button } from "../../components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "../../components/ui/menu";
import { ComposerHandleContext } from "../../composerHandleContext";
import { useDiffPanelStore } from "../../diffPanelStore";
import type { SideChatParentPanel } from "../../lib/sideChatPane";
import { useRightPanelStore } from "../../rightPanelStore";
import { useThreadShellsForProjectRefs } from "../../state/entities";
import { checkoutThreads, pickCheckoutThread, type DesignCheckout } from "./checkout";

/**
 * The Thread tab: the chat of one thread working in this checkout, with a switcher listing the
 * others. It reuses the side-chat embedding of ChatView rather than a copy of it.
 */
export function ThreadPanel(props: {
  readonly checkout: DesignCheckout;
  readonly workspaceRoot: string | null;
  readonly requestedThreadId: ThreadId | null;
  readonly onSelectThread: (threadId: ThreadId) => void;
}) {
  const { checkout } = props;
  const navigate = useNavigate();
  const shells = useThreadShellsForProjectRefs([
    scopeProjectRef(checkout.environmentId, checkout.projectId),
  ]);
  const threads = checkoutThreads(shells, checkout, props.workspaceRoot);
  const thread = pickCheckoutThread(threads, props.requestedThreadId);

  if (thread === null) {
    return (
      <p className="p-3 text-meta text-muted-foreground">
        No threads work in this checkout yet. Start one from the sidebar and it shows here.
      </p>
    );
  }

  const threadRef = scopeThreadRef(checkout.environmentId, thread.id);
  const openThread = () =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: checkout.environmentId, threadId: thread.id },
    });
  // The embedded chat hides its own diff panel and terminal, so those open in the thread view.
  const parentPanel: SideChatParentPanel = {
    openToolDiff: (target) => {
      useDiffPanelStore.getState().selectToolCall(threadRef, target);
      useRightPanelStore.getState().open(threadRef, "diff");
      openThread();
    },
    runShellCommand: () => openThread(),
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-1 px-2">
        <Menu>
          <MenuTrigger
            render={<Button variant="ghost" size="sm" />}
            className="min-w-0 flex-1 justify-start"
            aria-label="Switch thread"
          >
            <span className="min-w-0 flex-1 truncate text-start">{thread.title}</span>
            <ChevronDownIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          </MenuTrigger>
          <MenuPopup align="start" className="w-(--anchor-width)">
            <MenuGroup>
              <MenuGroupLabel>Threads in this checkout</MenuGroupLabel>
              <MenuRadioGroup
                value={thread.id}
                onValueChange={(value) => props.onSelectThread(ThreadId.make(String(value)))}
              >
                {threads.map((entry) => (
                  <MenuRadioItem key={entry.id} value={entry.id}>
                    <span className="min-w-0 flex-1 truncate">{entry.title}</span>
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuGroup>
          </MenuPopup>
        </Menu>
      </div>
      <div className="flex min-h-0 flex-1 flex-col" data-side-chat-pane>
        <BackgroundThreadContext value>
          <ComposerHandleContext value={null}>
            <ChatView
              key={thread.id}
              environmentId={checkout.environmentId}
              threadId={thread.id}
              routeKind="server"
              embedded={parentPanel}
            />
          </ComposerHandleContext>
        </BackgroundThreadContext>
      </div>
    </div>
  );
}
