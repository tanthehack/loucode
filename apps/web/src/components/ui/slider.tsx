import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import type * as React from "react";

import { cn } from "~/lib/utils";

// Paper "Slider": a 4px thumb-fill track, the label colour as the fill, and a 12px primary knob.
// Hover and drag brighten the fill; dragging grows the knob to 14px. Focus rings the knob only.
function Slider({
  className,
  children,
  ...props
}: Omit<SliderPrimitive.Root.Props<number>, "children"> & {
  /** The label row above the track: a SliderLabel and a SliderValue. */
  children?: React.ReactNode;
}) {
  return (
    <SliderPrimitive.Root
      className={cn(
        "group/slider flex w-full min-w-0 flex-col gap-1.5 data-disabled:opacity-40",
        className,
      )}
      data-slot="slider"
      {...props}
    >
      {children ? (
        <div className="flex items-center justify-between gap-2 text-meta">{children}</div>
      ) : null}
      <SliderPrimitive.Control className="flex h-4 w-full touch-none items-center select-none data-disabled:pointer-events-none">
        <SliderPrimitive.Track className="relative h-1 w-full rounded-full bg-thumb">
          <SliderPrimitive.Indicator className="h-full rounded-full bg-foreground group-hover/slider:bg-strong-foreground group-data-dragging/slider:bg-strong-foreground" />
          <SliderPrimitive.Thumb className="size-3 rounded-full bg-primary shadow-sm shadow-black/40 transition-[width,height] duration-100 outline-none data-dragging:size-3.5 has-focus-visible:outline-2 has-focus-visible:outline-solid has-focus-visible:outline-focus in-data-focus-preview:outline-2 in-data-focus-preview:outline-solid in-data-focus-preview:outline-focus motion-reduce:transition-none" />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

/** The muted name of the value, with an optional 12px icon before it. */
function SliderLabel({ className, ...props }: SliderPrimitive.Label.Props) {
  return (
    <SliderPrimitive.Label
      className={cn(
        "flex min-w-0 items-center gap-1.5 truncate text-muted-foreground [&_svg]:size-3 [&_svg]:shrink-0",
        className,
      )}
      data-slot="slider-label"
      {...props}
    />
  );
}

/** The readout on the right, formatted by the Slider's `format`. */
function SliderValue({ className, ...props }: SliderPrimitive.Value.Props) {
  return (
    <SliderPrimitive.Value
      className={cn("shrink-0 text-strong-foreground tabular-nums", className)}
      data-slot="slider-value"
      {...props}
    />
  );
}

export { Slider, SliderLabel, SliderValue };
