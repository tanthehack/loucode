import { Collapsible as CollapsiblePrimitive } from "@base-ui/react/collapsible";
import { ChevronRightIcon } from "lucide-react";
import type * as React from "react";

import { cn } from "~/lib/utils";

function Collapsible({ ...props }: CollapsiblePrimitive.Root.Props) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />;
}

function CollapsibleTrigger({
  className,
  variant = "default",
  ...props
}: CollapsiblePrimitive.Trigger.Props & { variant?: "default" | "muted" }) {
  return (
    <CollapsiblePrimitive.Trigger
      className={cn(
        "cursor-pointer",
        variant === "muted" &&
          "flex shrink-0 items-center gap-1.5 rounded-row px-2 py-1 text-meta text-muted-foreground hover:surface-ghost-hover hover:text-foreground",
        className,
      )}
      data-slot="collapsible-trigger"
      {...props}
    />
  );
}

function CollapsiblePanel({
  className,
  animate = true,
  ...props
}: CollapsiblePrimitive.Panel.Props & { animate?: boolean }) {
  return (
    <CollapsiblePrimitive.Panel
      className={cn(
        "overflow-hidden",
        animate &&
          "h-(--collapsible-panel-height) transition-[height] duration-200 motion-reduce:transition-none data-ending-style:h-0 data-starting-style:h-0 data-open:data-ending-style:[height:var(--collapsible-panel-height)]",
        className,
      )}
      data-slot="collapsible-panel"
      {...props}
    />
  );
}

/**
 * Paper "DisclosureRow": the header of a section that folds, such as an inspector group. Put a
 * DisclosureRowTrigger first and an optional trailing action after it. `divider` draws a hairline
 * above the row where it opens a new region; otherwise the row is a rounded hover target.
 */
function DisclosureRow({
  className,
  divider = false,
  ...props
}: React.ComponentProps<"div"> & { divider?: boolean }) {
  return (
    <div
      className={cn(
        "group/disclosure relative flex h-8 items-center gap-1.5 ps-2 pe-1 text-meta hover:surface-ghost-hover",
        divider ? "border-t border-hairline" : "rounded-control",
        className,
      )}
      data-divider={divider ? "" : undefined}
      data-slot="disclosure-row"
      {...props}
    />
  );
}

/**
 * Folds its Collapsible. The whole row is the focus target: focus rings the row inside its edge.
 * `summary` shows muted after the title while folded, such as "Column · 10".
 */
function DisclosureRowTrigger({
  className,
  icon,
  summary,
  children,
  ...props
}: CollapsiblePrimitive.Trigger.Props & { icon?: React.ReactNode; summary?: React.ReactNode }) {
  return (
    <CollapsiblePrimitive.Trigger
      className={cn(
        "group/disclosure-trigger flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 self-stretch text-start outline-none before:pointer-events-none before:absolute before:inset-0 before:rounded-control group-data-divider/disclosure:before:rounded-none focus-visible:before:inset-ring-2 focus-visible:before:inset-ring-focus [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5 [&_svg:not([class*='text-'])]:text-muted-foreground",
        className,
      )}
      data-slot="disclosure-row-trigger"
      {...props}
    >
      <ChevronRightIcon
        aria-hidden
        className="size-3 transition-transform duration-150 group-data-panel-open/disclosure-trigger:rotate-90 motion-reduce:transition-none"
      />
      {icon}
      <span className="truncate font-semibold text-foreground group-hover/disclosure:text-strong-foreground group-data-panel-open/disclosure-trigger:text-strong-foreground">
        {children}
      </span>
      {summary ? (
        <span className="min-w-0 flex-1 truncate text-dim-foreground tabular-nums group-data-panel-open/disclosure-trigger:hidden">
          {summary}
        </span>
      ) : null}
    </CollapsiblePrimitive.Trigger>
  );
}

export {
  Collapsible,
  CollapsibleTrigger,
  CollapsiblePanel,
  CollapsiblePanel as CollapsibleContent,
  DisclosureRow,
  DisclosureRowTrigger,
};
