import type { ProviderDriverKind } from "@t3tools/contracts";
import type { ReactNode } from "react";

import { SolarIcon, type SolarIconName } from "~/design/icons/SolarIcon";
import { cn } from "~/lib/utils";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";

/**
 * Agent status, carried by one small bold mark (ADR 0033): violet working, amber needs you,
 * green done, red failed. Text and fills around it stay neutral.
 */
export type AgentStatusTone =
  | "working"
  | "attention"
  | "warning"
  | "success"
  | "danger"
  | "queued"
  | "neutral";

const STATUS_MARKS: Record<AgentStatusTone, { name: SolarIconName; className: string }> = {
  working: { name: "refresh-circle", className: "text-agent" },
  attention: { name: "question-circle", className: "text-attention" },
  warning: { name: "danger-triangle", className: "text-attention" },
  success: { name: "check-circle", className: "text-success" },
  danger: { name: "close-circle", className: "text-danger" },
  queued: { name: "clock-circle", className: "text-muted-foreground" },
  neutral: { name: "info-circle", className: "text-muted-foreground" },
};

export function StatusMark({
  tone,
  className,
}: {
  readonly tone: AgentStatusTone;
  readonly className?: string;
}) {
  const mark = STATUS_MARKS[tone];
  return (
    <SolarIcon
      name={mark.name}
      variant="bold"
      aria-hidden
      data-status-mark={tone}
      className={cn("size-3 shrink-0", mark.className, className)}
    />
  );
}

/** A neutral pill whose only colour is its status mark, such as "Needs you". */
export function StatusPill({
  tone,
  children,
}: {
  readonly tone: AgentStatusTone;
  readonly children: ReactNode;
}) {
  return (
    <span className="inline-flex h-5.5 shrink-0 items-center gap-1.25 rounded-full bg-pressed ps-1.5 pe-2.25 text-meta whitespace-nowrap text-foreground">
      <StatusMark tone={tone} />
      {children}
    </span>
  );
}

/** The agent's mark: its provider logo, bold in on-agent, on a solid violet disc. */
export function AgentAvatar({
  driverKind,
  displayName,
  size = "sm",
}: {
  readonly driverKind: ProviderDriverKind | null | undefined;
  readonly displayName: string;
  readonly size?: "sm" | "md";
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-agent text-on-agent",
        size === "md" ? "size-5" : "size-4",
      )}
    >
      {driverKind ? (
        <ProviderInstanceIcon
          driverKind={driverKind}
          displayName={displayName}
          iconClassName={size === "md" ? "size-3" : "size-2.5"}
        />
      ) : (
        <SolarIcon name="bot" variant="bold" className={size === "md" ? "size-3" : "size-2.5"} />
      )}
    </span>
  );
}
