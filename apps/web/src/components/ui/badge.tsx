import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "~/lib/utils";

// Paper "Badge": a neutral field chip with 11px text. A tone colours the leading icon only; a
// toned badge without an icon shows a 6px dot of the tone instead, so the signal stays on a mark.
const badgeVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center gap-[5px] whitespace-nowrap rounded-[7px] border border-transparent bg-field text-foreground tabular-nums outline-none transition-shadow focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-40 [&_svg:not([class*='size-'])]:size-3 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='text-'])]:text-(--badge-mark) [--badge-mark:var(--muted-foreground)] not-has-[svg]:data-[toned]:before:size-1.5 not-has-[svg]:data-[toned]:before:shrink-0 not-has-[svg]:data-[toned]:before:rounded-full not-has-[svg]:data-[toned]:before:bg-(--badge-mark) has-[>svg:first-child]:ps-[5px] [button&,a&]:cursor-pointer [button&,a&]:hover:bg-popover [button&,a&]:pointer-coarse:after:absolute [button&,a&]:pointer-coarse:after:size-full [button&,a&]:pointer-coarse:after:min-h-11 [button&,a&]:pointer-coarse:after:min-w-11",
  {
    defaultVariants: {
      size: "default",
      variant: "secondary",
    },
    variants: {
      size: {
        // Paper label (20): an inline chip.
        default: "h-5 min-w-5 px-[7px] text-micro font-medium",
        lg: "h-6 min-w-6 px-[9px] text-caption font-medium",
        // Fractional leading rounds font metrics and raises fixed-height labels, especially under zoom.
        sm: "h-4.5 min-w-4.5 rounded-[6px] px-[5px] text-micro font-medium leading-none",
        // Paper count (20): a pill with a strong number.
        count: "h-5 min-w-5 rounded-full px-[5px] text-micro font-semibold text-strong-foreground",
        // Row status pill (sidebar thread cards): 18px tall, 10px glyph.
        status:
          "h-4.5 px-[4px] text-micro leading-none has-[>svg:first-child]:ps-[4px] [&_svg:not([class*='size-'])]:size-2.5",
      },
      variant: {
        // State badges map PR states: Open success, Merged merged, Conflicts warning,
        // Closed error, Unavailable unavailable, New info, Draft secondary.
        error: "[--badge-mark:var(--danger)]",
        info: "[--badge-mark:var(--selection)]",
        merged: "[--badge-mark:var(--merged-foreground)]",
        outline: "",
        // Neutral: the field fill, a muted icon.
        secondary: "",
        success: "[--badge-mark:var(--success-foreground)]",
        unavailable: "text-dim-foreground",
        // Quieter than unavailable: the hover fill with a dim label (snoozed rows).
        quiet: "bg-hover text-dim-foreground",
        warning: "[--badge-mark:var(--attention)]",
        agent: "[--badge-mark:var(--agent)]",
        // A status hue the consumer sets as --badge-tone in style, on the mark only.
        tone: "[--badge-mark:var(--badge-tone)]",
        // A user label colour (--label), on the mark only.
        label: "[--badge-mark:var(--label)]",
      },
    },
  },
);

const TONED_BADGE_VARIANTS = new Set<string>([
  "error",
  "info",
  "merged",
  "success",
  "warning",
  "agent",
  "tone",
  "label",
]);

interface BadgeProps extends useRender.ComponentProps<"span"> {
  variant?: VariantProps<typeof badgeVariants>["variant"];
  size?: VariantProps<typeof badgeVariants>["size"];
}

function Badge({ className, variant, size, render, ...props }: BadgeProps) {
  const defaultProps = {
    className: cn(badgeVariants({ className, size, variant })),
    "data-slot": "badge",
    "data-toned": variant && TONED_BADGE_VARIANTS.has(variant) ? "" : undefined,
  };

  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(defaultProps, props),
    render,
  });
}

export { Badge, badgeVariants };
