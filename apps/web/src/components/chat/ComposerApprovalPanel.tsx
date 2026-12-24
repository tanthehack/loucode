import { FileCodeIcon, ShieldIcon, TerminalIcon } from "lucide-react";
import type { ProviderDriverKind } from "@t3tools/contracts";
import { use, useEffect, useEffectEvent, useState, useSyncExternalStore } from "react";
import { BackgroundThreadContext } from "./backgroundThread";
import { useLayoutPaneFocusedRef } from "../../layout/layoutPaneContext";
import type { ProviderApprovalDecision, RuntimeRequestId } from "@t3tools/contracts";
import type { PendingApproval } from "../../session-logic";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { ComposerBanner } from "./ComposerBanner";
import { Text } from "../ui/text";
import { ComposerRequestCard } from "./ComposerRequestCard";
import { AgentAvatar, StatusPill } from "./AgentMarks";
import {
  ComposerPendingApprovalActions,
  DEFAULT_APPROVAL_OPTIONS,
  resolveApprovalPrimaryDecision,
} from "./ComposerPendingApprovalActions";

function keepsApprovalKeys(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(
      'input, textarea, select, button, a[href], [role="button"], [role="checkbox"], [role="link"], summary, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [role="menu"]',
    ) !== null
  );
}

function subscribeApprovalFocus(listener: () => void) {
  const onFocusOut = () => queueMicrotask(listener);
  document.addEventListener("focusin", listener);
  document.addEventListener("focusout", onFocusOut);
  return () => {
    document.removeEventListener("focusin", listener);
    document.removeEventListener("focusout", onFocusOut);
  };
}

const approvalKeysAvailable = () => !keepsApprovalKeys(document.activeElement);

export function ComposerApprovalPanel({
  approval,
  count,
  disabled,
  isResponding,
  onRespond,
  agentName = null,
  agentDriverKind = null,
}: {
  approval: PendingApproval;
  count: number;
  disabled: boolean;
  isResponding: boolean;
  /** The asking agent, for the byline: "Codex wants to". */
  agentName?: string | null;
  agentDriverKind?: ProviderDriverKind | null;
  onRespond: (requestId: RuntimeRequestId, decision: ProviderApprovalDecision) => Promise<unknown>;
}) {
  const backgroundThread = use(BackgroundThreadContext);
  const paneFocusedRef = useLayoutPaneFocusedRef();
  const showShortcutHints = useSyncExternalStore(subscribeApprovalFocus, approvalKeysAvailable);
  const [expanded, setExpanded] = useState(true);
  const [alwaysAllow, setAlwaysAllow] = useState(false);
  const canRespond =
    expanded && !disabled && !isResponding && approval.responseCapability === "live";
  const options = approval.options ?? DEFAULT_APPROVAL_OPTIONS;
  const primary = resolveApprovalPrimaryDecision(options, alwaysAllow);
  const decline = options.find((option) => option.decision === "decline");
  const respondFromShortcut = useEffectEvent((key: string) => {
    const decision = key === "Enter" ? primary?.decision : decline?.decision;
    if (decision) void onRespond(approval.requestId, decision);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- active tray approval shortcuts work in the thread workspace while editors, buttons, menus and dialogs keep their own keys
  useEffect(() => {
    if (!canRespond || backgroundThread) return;
    const handler = (event: KeyboardEvent) => {
      if (!paneFocusedRef.current) return;
      if (
        (event.key !== "Escape" && event.key !== "Enter") ||
        event.defaultPrevented ||
        event.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      )
        return;
      if (keepsApprovalKeys(event.target)) return;
      if (!(event.key === "Enter" ? primary : decline)) return;
      event.preventDefault();
      respondFromShortcut(event.key);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [canRespond, primary, decline, backgroundThread, paneFocusedRef]);
  const action =
    approval.requestKind === "command"
      ? { label: "Run a command", Icon: TerminalIcon }
      : approval.requestKind === "file-change"
        ? { label: "Change files", Icon: FileCodeIcon }
        : { label: "Use a permission", Icon: ShieldIcon };
  const fileCount = approval.files?.length ?? 0;
  const scope =
    fileCount > 0 ? `${fileCount} ${fileCount === 1 ? "file" : "files"}` : approval.appName;
  const name = agentName || "The agent";
  return (
    <Collapsible
      open={expanded}
      onOpenChange={setExpanded}
      render={<ComposerRequestCard.Root data-chat-composer-request-card="approval" />}
    >
      <ComposerRequestCard.Header
        render={<CollapsibleTrigger render={<button type="button" />} />}
        icon={
          agentDriverKind ? (
            <AgentAvatar driverKind={agentDriverKind} displayName={name} />
          ) : (
            <ShieldIcon />
          )
        }
        title={`${name} wants to`}
        sub={expanded ? null : `${action.label}: ${approval.detail}`}
        trailing={
          <>
            {count > 1 ? <ComposerRequestCard.Counter index={1} total={count} /> : null}
            <StatusPill tone="attention">Needs you</StatusPill>
            <ComposerBanner.ToggleIcon expanded={expanded} />
            <ComposerBanner.Dismiss
              render={<span role="button" tabIndex={0} />}
              aria-label="Cancel approval"
              disabled={disabled || isResponding}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (disabled || isResponding) return;
                void onRespond(approval.requestId, "cancel");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  event.stopPropagation();
                  if (disabled || isResponding) return;
                  void onRespond(approval.requestId, "cancel");
                }
              }}
            />
          </>
        }
      />
      <CollapsiblePanel>
        <div className="flex flex-col gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden
              className="flex size-8.5 shrink-0 items-center justify-center rounded-control bg-pressed text-foreground"
            >
              <action.Icon className="size-3.75" />
            </span>
            <span className="flex min-w-0 flex-col">
              <Text variant="label" tone="strong" emphasis truncate>
                {action.label}
              </Text>
              {scope ? (
                <Text variant="meta" tone="muted" truncate>
                  {scope}
                </Text>
              ) : null}
            </span>
          </div>
          {approval.detail || fileCount > 0 ? (
            <ComposerRequestCard.Well>
              {approval.detail ? (
                <pre className="flex max-h-40 gap-2 overflow-auto whitespace-pre-wrap px-2.5 py-2 font-mono text-meta text-foreground wrap-anywhere">
                  {approval.requestKind === "command" ? (
                    <span aria-hidden className="text-dim-foreground select-none">
                      $
                    </span>
                  ) : null}
                  <span className="min-w-0">{approval.detail}</span>
                </pre>
              ) : null}
              {approval.files?.map((file) => (
                <div
                  key={file.path}
                  className="flex min-w-0 items-center gap-2 px-2.5 pb-2 font-mono text-meta text-foreground"
                >
                  <span className="truncate">{file.path}</span>
                  <span className="shrink-0 text-dim-foreground tabular-nums">
                    {file.additions !== undefined ? `+${file.additions}` : null}
                    {file.deletions !== undefined ? ` −${file.deletions}` : null}
                  </span>
                </div>
              ))}
            </ComposerRequestCard.Well>
          ) : null}
          {approval.reason ? (
            <ComposerRequestCard.Note>{approval.reason}</ComposerRequestCard.Note>
          ) : null}
          <ComposerRequestCard.Footer>
            <ComposerPendingApprovalActions
              designLabels
              showShortcutHints={showShortcutHints && canRespond && !backgroundThread}
              requestId={approval.requestId}
              disabled={disabled}
              isResponding={isResponding}
              canRespond={approval.responseCapability === "live"}
              options={approval.options}
              alwaysAllow={alwaysAllow}
              onAlwaysAllowChange={setAlwaysAllow}
              onRespondToApproval={onRespond}
            />
          </ComposerRequestCard.Footer>
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
