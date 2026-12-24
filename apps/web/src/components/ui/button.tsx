import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

import { cn } from "~/lib/utils";

// Paper "Button" and "IconButton": pills with no rim. Fills step ground < field < raised < thumb;
// hover is one step up (or the 5% hover fill), pressed the 9% fill, toggled on or menu-open the
// 8% selected fill. Focus is a 2px gap, then 2px of the focus blue.
const buttonVariants = cva(
  "[--control-icon-color:currentColor] kbd-in-control [&_svg]:-mx-0.5 relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-(--button-gap) [--button-gap:--spacing(2)] has-[>[data-slot=kbd]:last-child]:pe-[calc(var(--button-gap)-1px)] whitespace-nowrap rounded-full border text-label outline-none transition-[box-shadow,scale] [&:not([aria-haspopup]):not(:disabled):not([aria-disabled=true])]:will-change-[scale] [&:active:not([aria-haspopup])]:scale-[0.97] before:pointer-events-none before:absolute before:inset-0 before:rounded-full pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-40 aria-disabled:cursor-not-allowed aria-disabled:opacity-40 [&_svg:not([class*='text-'])]:text-[var(--control-icon-color)] [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        chip: "h-5 [--button-gap:--spacing(1)] px-[6px] text-meta [&_svg:not([class*='size-'])]:size-3",
        // Paper compact (28): canvas tools and dense chrome.
        compact:
          "h-7 [--button-gap:--spacing(1.5)] px-[calc(--spacing(3)-1px)] has-[>svg:first-child]:ps-[calc(--spacing(2.5)-1px)] text-meta font-medium [&_svg:not([class*='size-'])]:size-3.5",
        // Paper comfortable (34): reading surfaces, dialogs, primary actions.
        comfortable:
          "h-8.5 [--button-gap:--spacing(2)] px-[calc(--spacing(4)-1px)] has-[>svg:first-child]:ps-[calc(--spacing(3)-1px)] text-control [&_svg:not([class*='size-'])]:size-3.5",
        default: "h-9 px-[calc(--spacing(3)-1px)] sm:h-8",
        action: "h-8 [--button-gap:--spacing(1.5)] px-[calc(--spacing(2.5)-1px)]",
        standard: "h-7 [--button-gap:--spacing(1.5)] px-[calc(--spacing(3)-1px)] text-[0.8125rem]",
        notice: "h-6.5 [--button-gap:--spacing(1.5)] px-[calc(--spacing(3)-1px)] text-meta",
        icon: "size-9 sm:size-8",
        // Paper's comfortable icon button (34).
        "icon-comfortable": "size-8.5",
        "icon-micro": "size-5 p-0 [&_svg:not([class*='size-'])]:size-3",
        // Paper's compact icon button (28 on desktop).
        "icon-sm":
          "size-8 sm:size-7 [&_svg:not([class*='size-'])]:size-3.5 sm:[&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm-pill": "size-8 sm:size-7",
        "icon-xs":
          "size-7 sm:size-6 not-in-data-[slot=input-group]:[&_svg:not([class*='size-'])]:size-4 sm:not-in-data-[slot=input-group]:[&_svg:not([class*='size-'])]:size-3.5",
        micro:
          "h-5 [--button-gap:--spacing(1)] px-[calc(--spacing(1.5)-1px)] text-caption [&_svg:not([class*='size-'])]:size-3 sm:[&_svg:not([class*='size-'])]:size-3",
        // Wrapping labels keep the control radius: a pill several lines tall reads as a blob.
        multiline:
          "min-h-9 rounded-[var(--control-radius)] px-[calc(--spacing(3)-1px)] py-[calc(--spacing(1.5)-1px)] whitespace-normal before:rounded-[calc(var(--control-radius)-1px)] sm:min-h-8",
        sm: "h-8 [--button-gap:--spacing(1.5)] px-[calc(--spacing(2.5)-1px)] sm:h-7 [&_svg:not([class*='size-'])]:[scale:calc(14/18)] sm:[&_svg:not([class*='size-'])]:[scale:calc(14/16)]",
        "sm-pill": "h-8 [--button-gap:--spacing(1.5)] px-2.5 sm:h-7",
        "sm-multiline":
          "min-h-8 [--button-gap:--spacing(1.5)] rounded-[var(--control-radius)] px-[calc(--spacing(2.5)-1px)] py-[calc(--spacing(1)-1px)] whitespace-normal before:rounded-[calc(var(--control-radius)-1px)] sm:min-h-7",
        xs: "h-7 [--button-gap:--spacing(1)] px-[calc(--spacing(2)-1px)] text-meta sm:h-6 [&_svg:not([class*='size-'])]:size-4 sm:[&_svg:not([class*='size-'])]:size-3.5",
        "xs-pill":
          "h-5.5 [--button-gap:--spacing(1)] px-[6px] text-meta [&_svg:not([class*='size-'])]:size-3.5",
        "icon-xs-pill": "size-5.5 p-0 [&_svg:not([class*='size-'])]:size-3.5",
      },
      variant: {
        // Primary: the lit fill (white on charcoal), one per surface.
        default:
          "surface-lit focus-visible:[--surface-rim:var(--lit-fill)] kbd-on-lit text-primary-foreground [:hover,[data-pressed]]:surface-lit-hover",
        // Paper's danger: red text on a field fill, raised on hover. Colour stays on the label.
        destructive:
          "border-transparent bg-field text-danger [:hover,[data-pressed]]:surface-raised",
        "destructive-outline":
          "border-transparent bg-field text-danger [:hover,[data-pressed]]:surface-raised",
        // Icon buttons and ghost rows stay chrome-less: a hover fill, and the
        // muted icon brightens to the label color. Toggled on or menu-open is the selected fill.
        ghost:
          "[--control-icon-color:var(--contrast-muted-foreground)] border-transparent text-foreground [:hover,[data-pressed]]:surface-ghost-hover [:hover,[data-pressed]]:text-strong-foreground [:hover,[data-pressed]]:[--control-icon-color:currentColor] [&:active:not(:disabled)]:[background:var(--pressed)] aria-pressed:surface-selected aria-pressed:text-strong-foreground aria-pressed:[--control-icon-color:currentColor] data-popup-open:surface-selected data-popup-open:text-strong-foreground data-popup-open:[--control-icon-color:currentColor]",
        "ghost-muted":
          "[--control-icon-color:currentColor] border-transparent text-muted-foreground [:hover,[data-pressed]]:surface-ghost-hover [:hover,[data-pressed]]:text-strong-foreground [&:active:not(:disabled)]:[background:var(--pressed)] aria-pressed:surface-selected aria-pressed:text-strong-foreground data-popup-open:surface-selected data-popup-open:text-strong-foreground",
        // Icon only, no surface at any state: hover brightens the muted icon.
        // For controls sitting on a shape that already frames them.
        bare: "[--control-icon-color:currentColor] border-transparent text-muted-foreground [:hover,[data-pressed]]:text-foreground",
        "ghost-destructive":
          "[--control-icon-color:currentColor] border-transparent text-muted-foreground [:hover,[data-pressed]]:surface-ghost-hover [:hover,[data-pressed]]:text-danger",
        // Floats over content: a solid raised chip with the tooltip's short shadow.
        floating:
          "border-transparent bg-popover [--control-icon-color:var(--contrast-muted-foreground)] text-foreground shadow-(--tooltip-shadow) [:hover,[data-pressed]]:bg-thumb [:hover,[data-pressed]]:[--control-icon-color:currentColor]",
        link: "border-transparent underline-offset-4 [:hover,[data-pressed]]:underline",
        "media-close":
          "[--control-icon-color:currentColor] border-transparent bg-black/65 text-white shadow-sm ring-1 ring-white/20 [:hover,[data-pressed]]:bg-black/80 focus-visible:outline-white",
        "media-navigation":
          "[--control-icon-color:currentColor] absolute top-1/2 z-20 -translate-y-1/2 border-transparent text-white/90 [:hover,[data-pressed]]:bg-white/10 [:hover,[data-pressed]]:text-white focus-visible:outline-white",
        overlay: "border-transparent bg-black/70 text-white/65 [:hover,[data-pressed]]:bg-black/90",
        pill: "surface-pill [--pill-fill:var(--ss-default-pill-fill)] [--pill-foreground:var(--ss-default-pill-foreground)] [--pill-icon:var(--ss-default-pill-icon)] [--pill-rim:var(--ss-default-pill-rim,var(--ss-default-raised-rim))] [--pill-shadow:var(--ss-default-pill-shadow)] text-foreground [:hover,[data-pressed]]:surface-raised-hover",
        // Secondary: the raised fill, thumb on hover.
        secondary:
          "surface-raised focus-visible:[--surface-rim:var(--surface-fill)] text-strong-foreground [:hover,[data-pressed]]:surface-raised-hover",
        // Paper's agent: the secondary fill with a bold violet mark. Pass the agent or provider
        // glyph as the leading icon; it takes the agent colour.
        agent:
          "surface-raised focus-visible:[--surface-rim:var(--surface-fill)] text-strong-foreground [--control-icon-color:var(--agent)] [:hover,[data-pressed]]:surface-raised-hover",
        // Status tones follow danger: a field fill, the tone on the label and icon only.
        "success-outline":
          "border-transparent bg-field text-success-foreground [:hover,[data-pressed]]:surface-raised",
        "warning-outline":
          "border-transparent bg-field text-attention [:hover,[data-pressed]]:surface-raised",
        // A conflict, a closed or merged pull request, an armed auto-merge.
        "destructive-tint":
          "border-transparent bg-field text-danger [:hover,[data-pressed]]:surface-raised",
        "merged-tint":
          "border-transparent bg-field text-merged-foreground [:hover,[data-pressed]]:surface-raised",
        "info-tint":
          "border-transparent bg-field text-info-foreground [:hover,[data-pressed]]:surface-raised",
      },
    },
  },
);

type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>;
type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>["size"]>;

// Controls framed by their content use inset focus rather than the standard
// button's rim, border and press animation.
const contentButtonVariants = cva("outline-none", {
  variants: {
    variant: {
      "card-row":
        "flex min-w-0 items-center gap-3 rounded-card px-4 py-3 hover:surface-ghost-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
      "inset-row":
        "flex h-6.5 w-full cursor-pointer items-center gap-2 rounded-row px-2 text-left hover:surface-ghost-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
      "inset-row-multiline":
        "flex min-h-6.5 w-full cursor-pointer items-center gap-2 rounded-row px-2 py-1 text-left hover:surface-ghost-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
      transport:
        "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-row text-white hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70",
      "panel-row":
        "flex h-8.5 w-full cursor-pointer items-center gap-2 px-3 text-left text-meta hover:surface-ghost-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
      "selection-card":
        "cursor-pointer overflow-hidden rounded-card border border-transparent text-left transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus aria-pressed:bg-settings-effective-fill not-aria-pressed:surface-card-settings-rim not-aria-pressed:hover:surface-ghost-hover aria-pressed:shadow-[inset_0_0_0_1px_var(--settings-active-rim)]",
      "drag-chip":
        "flex h-6.5 cursor-grab items-center gap-1.5 rounded-item surface-raised px-2.25 text-meta text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus active:cursor-grabbing",
      panel:
        "flex flex-col overflow-hidden rounded-item bg-background text-start focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus aria-expanded:ring-1 aria-expanded:ring-inset aria-expanded:ring-strong-foreground/70",
      "action-row":
        "flex h-7.5 items-center gap-2 rounded-control px-2 text-start text-label text-foreground hover:surface-ghost-hover focus-visible:surface-ghost-hover disabled:pointer-events-none disabled:opacity-40",
      "action-row-destructive":
        "flex h-7.5 items-center gap-2 rounded-control px-2 text-start text-label text-danger hover:surface-ghost-hover focus-visible:surface-ghost-hover disabled:pointer-events-none disabled:opacity-40",
      tab: "inline-flex h-7 min-w-0 max-w-80 cursor-pointer items-center gap-1.75 rounded-control px-2.5 text-left text-control text-muted-foreground [-webkit-app-region:no-drag] hover:surface-ghost-hover hover:text-foreground focus-visible:inset-ring-2 focus-visible:inset-ring-ring",
      "tab-close":
        "flex size-4 cursor-pointer items-center justify-center rounded-kbd text-foreground opacity-0 [-webkit-app-region:no-drag] group-hover/tab:opacity-100 focus-visible:opacity-100 focus-visible:inset-ring-2 focus-visible:inset-ring-ring",
    },
  },
});

/** Inset controls whose content supplies their frame, without standard button chrome. */
export function ContentButton({
  className,
  variant,
  render,
  ...props
}: useRender.ComponentProps<"button"> & VariantProps<typeof contentButtonVariants>) {
  const defaultProps = {
    type: render ? undefined : ("button" as const),
    className: cn(contentButtonVariants({ variant }), className),
    "data-slot": "content-button",
  };
  return useRender({
    defaultTagName: "button",
    render,
    props: mergeProps<"button">(defaultProps, props),
  });
}

interface ButtonProps extends useRender.ComponentProps<"button"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

function Button({ className, variant, size, render, ...props }: ButtonProps) {
  const typeValue: React.ButtonHTMLAttributes<HTMLButtonElement>["type"] = render
    ? undefined
    : "button";

  const defaultProps = {
    className: cn(buttonVariants({ className, size, variant })),
    "data-slot": "button",
    "data-variant": variant ?? "default",
    type: typeValue,
  };

  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(defaultProps, props),
    render,
  });
}

export { Button, buttonVariants, type ButtonSize, type ButtonVariant };

const inlineButtonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center gap-0.5 font-medium underline-offset-2 [text-align:var(--inline-button-text-align,center)] [white-space:var(--inline-button-white-space,nowrap)] hover:underline focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-40",
  {
    defaultVariants: { tone: "default" },
    variants: {
      touchTarget: {
        padded: "pointer-coarse:min-h-11 pointer-coarse:px-1.5",
      },
      tone: {
        default: "text-foreground",
        muted: "text-muted-foreground hover:text-foreground",
        destructive: "text-destructive/80 hover:text-destructive",
        ghost:
          "rounded-kbd px-0.5 [font-weight:inherit] text-muted-foreground hover:surface-ghost-hover hover:text-foreground hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
        "ghost-dim":
          "rounded-kbd px-0.5 [font-weight:inherit] text-muted-foreground/70 hover:surface-ghost-hover hover:text-foreground hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
      },
    },
  },
);

export function InlineButton({
  className,
  tone,
  touchTarget,
  render,
  ...props
}: useRender.ComponentProps<"button"> & VariantProps<typeof inlineButtonVariants>) {
  const defaultProps = {
    className: cn(inlineButtonVariants({ tone, touchTarget }), className),
    "data-slot": "inline-button",
    type: render ? undefined : ("button" as const),
  };
  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(defaultProps, props),
    render,
  });
}
