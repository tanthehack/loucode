import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { use, useEffect, useEffectEvent, type ComponentProps, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { useLayoutPaneFocusedRef } from "../../layout/layoutPaneContext";
import { Kbd } from "../ui/kbd";
import { Text } from "../ui/text";
import { BackgroundThreadContext } from "./backgroundThread";

function Root(props: Omit<ComponentProps<"div">, "className" | "style">) {
  return (
    <div
      data-slot="composer-request-card"
      className="relative flex w-full min-w-0 flex-col gap-2.5 text-meta"
      {...props}
    />
  );
}

/**
 * The byline: the agent's avatar (or a neutral icon), a bold title such as "Codex asks", a dim
 * one-line summary, then trailing controls (a counter, a status pill, a dismiss). Render it as a
 * button to make the whole row a disclosure trigger.
 */
function Header({
  icon,
  title,
  sub,
  trailing,
  render,
  ...props
}: Omit<useRender.ComponentProps<"div">, "className" | "style" | "children" | "title"> & {
  icon: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  trailing?: ReactNode;
}) {
  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(
      {
        className:
          "flex min-h-6 w-full min-w-0 items-center gap-1.5 text-start [button&]:cursor-pointer [button&]:rounded-row [button&]:outline-none [button&]:focus-visible:outline-2 [button&]:focus-visible:-outline-offset-2 [button&]:focus-visible:outline-ring",
        children: (
          <>
            <span
              aria-hidden
              className="flex shrink-0 items-center text-muted-foreground [&>svg]:size-3.5"
            >
              {icon}
            </span>
            <span className="shrink-0">
              <Text variant="meta" tone="strong" emphasis>
                {title}
              </Text>
            </span>
            <span className="min-w-0 flex-1 truncate text-dim-foreground">{sub}</span>
            {trailing ? (
              <span className="flex shrink-0 items-center gap-1.5">{trailing}</span>
            ) : null}
          </>
        ),
      },
      props,
    ),
  });
}

/** Buttons a card puts in its header row instead of a footer, spaced like the footer's. */
function Actions({ children }: { children: ReactNode }) {
  return <span className="flex items-center gap-1.5">{children}</span>;
}

/** A dim "1/3" position among several pending requests. */
function Counter({ index, total }: { index: number; total: number }) {
  return (
    <span className="text-dim-foreground tabular-nums">
      {index}/{total}
    </span>
  );
}

/** Content under the header, such as the question being asked. */
function Body({ children }: { children: ReactNode }) {
  return <div className="text-body text-strong-foreground">{children}</div>;
}

/**
 * The well, one fill step down, that holds the command or file list. `options` drops the well
 * for a list of choice rows, which carry their own selected fill.
 */
function Well({
  density = "default",
  ...props
}: Omit<ComponentProps<"div">, "className" | "style"> & { density?: "default" | "options" }) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col",
        density === "options" ? "gap-0.5" : "rounded-lg bg-field",
      )}
      {...props}
    />
  );
}

function Footer(props: Omit<ComponentProps<"div">, "className" | "style">) {
  return <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5" {...props} />;
}

function Spacer() {
  return <span aria-hidden className="min-w-0 flex-1" />;
}

/** The Enter key cap on a card's primary action. */
function EnterKey() {
  return <Kbd aria-hidden>⏎</Kbd>;
}

/** A plain line under the body, such as the reason for a request or what went wrong. */
function Note({
  tone = "muted",
  ...props
}: Omit<ComponentProps<"p">, "className" | "style"> & { tone?: "muted" | "warning" | "error" }) {
  return (
    <p
      className={cn(
        "text-meta",
        tone === "warning"
          ? "text-warning-foreground"
          : tone === "error"
            ? "text-error-foreground"
            : "text-muted-foreground",
      )}
      {...props}
    />
  );
}

export const ComposerRequestCard = {
  Root,
  Header,
  Actions,
  Counter,
  Body,
  Well,
  Footer,
  Spacer,
  EnterKey,
  Note,
};

/**
 * Enter runs a card's primary action while nothing else has focus, in the
 * layout-focused pane only. Focused controls keep Enter for themselves, and
 * the composer routes its own Enter.
 */
export function useRequestCardEnterShortcut(action: (() => void) | null) {
  const backgroundThread = use(BackgroundThreadContext);
  const paneFocusedRef = useLayoutPaneFocusedRef();
  const runAction = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (!action) return;
    event.preventDefault();
    action();
  });
  const enabled = action !== null && !backgroundThread;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Body-focus Enter has no card target, so the active foreground card owns a document listener.
  useEffect(() => {
    if (!enabled) return;
    const handler = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Enter" || event.defaultPrevented || event.isComposing) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (!paneFocusedRef.current) return;
      if (event.target !== document.body && event.target !== document.documentElement) return;
      runAction(event);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [enabled, paneFocusedRef]);
}
