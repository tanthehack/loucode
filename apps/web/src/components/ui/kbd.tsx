import type * as React from "react";

import { cn } from "~/lib/utils";

// Paper "Kbd" and "KeyHint". Colors come from the nearest kbd-in-* / kbd-on-* context (buttons,
// fields, menus, popovers and tooltips set one), falling back to the standalone key: a thumb
// cap with the body text colour.
function Kbd({
  className,
  size = "default",
  variant = "default",
  ...props
}: React.ComponentProps<"kbd"> & {
  size?: "default" | "sm";
  /**
   * `outline` always draws the standalone key, so the hint stays distinct inside surrounding text.
   * `bare` is plain faint glyphs, for menus. `hint` is Paper's KeyHint: a small pressed-fill tag
   * beside a control's label.
   */
  variant?: "default" | "outline" | "bare" | "hint";
}) {
  return (
    <kbd
      className={cn(
        "pointer-events-none inline-flex h-5 min-w-5 select-none items-center justify-center gap-1 rounded-[6px] px-[5px] font-sans text-caption font-medium tracking-[0.04em] text-[color:var(--kbd-foreground,var(--foreground))] [&_svg:not([class*='size-'])]:size-3",
        variant === "outline" && "[background:var(--kbd-fill)] [box-shadow:var(--kbd-shadow)]",
        variant === "default" &&
          "[background:var(--kbd-background,var(--kbd-fill))] [box-shadow:var(--kbd-box-shadow,var(--kbd-shadow))]",
        variant === "bare" && "h-4 min-w-0 px-0 text-dim-foreground",
        variant === "hint" &&
          "h-4.5 min-w-0 rounded-[5px] tracking-normal [background:var(--kbd-background,var(--pressed))] text-[color:var(--kbd-foreground,var(--muted-foreground))]",
        size === "sm" && "h-4.5 min-w-0 gap-0 rounded-[5px] px-1.25",
        className,
      )}
      data-slot="kbd"
      {...props}
    />
  );
}

function KbdGroup({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn("inline-flex items-center gap-1", className)}
      data-slot="kbd-group"
      {...props}
    />
  );
}

export { Kbd, KbdGroup };
