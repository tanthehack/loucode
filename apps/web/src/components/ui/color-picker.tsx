import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import {
  useId,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";

import { normalizeHexInput, type HsvColor } from "../../lib/color";
import { cn } from "../../lib/utils";

function clamp(value: number) {
  return Math.min(1, Math.max(0, value));
}

function useColorDrag(
  update: (event: PointerEvent<HTMLDivElement>) => void,
  onInteractionEnd?: () => void,
  focusTarget?: RefObject<HTMLElement | null>,
) {
  const [isDragging, setIsDragging] = useState(false);
  const pointerId = useRef<number | null>(null);
  const stopDragging = (event: PointerEvent<HTMLDivElement>) => {
    if (pointerId.current !== event.pointerId) return;
    pointerId.current = null;
    setIsDragging(false);
    onInteractionEnd?.();
  };
  return {
    thumbTransition: isDragging
      ? undefined
      : "left 80ms linear, top 80ms linear, background-color 80ms linear",
    handlers: {
      onPointerDown(event: PointerEvent<HTMLDivElement>) {
        if (pointerId.current !== null || event.button !== 0) return;
        pointerId.current = event.pointerId;
        (focusTarget?.current ?? event.currentTarget).focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        setIsDragging(true);
        update(event);
      },
      onPointerMove(event: PointerEvent<HTMLDivElement>) {
        if (pointerId.current === event.pointerId) update(event);
      },
      onPointerUp: stopDragging,
      onPointerCancel: stopDragging,
      onLostPointerCapture: stopDragging,
    },
  };
}

type ColorControlProps<T> = {
  label: string;
  value: T;
  onChange: (value: T) => void;
  onInteractionEnd?: () => void;
  className?: string;
};

export function ColorSaturationValuePlane({
  label,
  value,
  onChange,
  onInteractionEnd,
  className,
  variant = "inset",
}: ColorControlProps<HsvColor> & { variant?: "inset" | "edge" }) {
  const instructionsId = useId();
  const saturationRef = useRef<HTMLInputElement>(null);
  const { handlers, thumbTransition } = useColorDrag(
    (event) => {
      const bounds = event.currentTarget.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      onChange({
        ...value,
        s: clamp((event.clientX - bounds.left) / bounds.width),
        v: 1 - clamp((event.clientY - bounds.top) / bounds.height),
      });
    },
    onInteractionEnd,
    saturationRef,
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>, axis: "s" | "v") => {
    const step = event.shiftKey ? 0.1 : 0.02;
    let nextValue: number;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowUp":
        nextValue = clamp(value[axis] + step);
        break;
      case "ArrowLeft":
      case "ArrowDown":
        nextValue = clamp(value[axis] - step);
        break;
      case "Home":
        nextValue = 0;
        break;
      case "End":
        nextValue = 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    onChange({ ...value, [axis]: nextValue });
  };

  return (
    <div
      aria-label={`${label} saturation and brightness`}
      role="group"
      className={cn(
        "relative cursor-crosshair touch-none overflow-hidden bg-[linear-gradient(to_top,#000,transparent),linear-gradient(to_right,#fff,transparent)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-popover",
        variant === "edge" ? "h-36 rounded-none" : "h-32 rounded-lg",
        className,
      )}
      style={{
        backgroundColor: `hsl(${value.h} 100% 50%)`,
      }}
      {...handlers}
    >
      <span id={instructionsId} className="sr-only">
        Use arrow keys to adjust the focused value. Hold Shift for larger steps. Use Home and End
        for the minimum and maximum. Press Tab to move between saturation and brightness.
      </span>
      {(
        [
          ["s", "Saturation"],
          ["v", "Brightness"],
        ] as const
      ).map(([axis, axisLabel]) => (
        <label key={axis} className="contents">
          <input
            ref={axis === "s" ? saturationRef : undefined}
            type="range"
            min={0}
            max={100}
            step="any"
            value={value[axis] * 100}
            aria-label={`${label} ${axisLabel.toLowerCase()}`}
            aria-describedby={instructionsId}
            aria-valuetext={`${Math.round(value[axis] * 100)}%`}
            className="peer sr-only"
            onKeyDown={(event) => handleKeyDown(event, axis)}
            onChange={(event) =>
              onChange({ ...value, [axis]: event.currentTarget.valueAsNumber / 100 })
            }
          />
          <span
            aria-hidden
            className="pointer-events-none invisible absolute bottom-2 left-2 z-10 rounded bg-popover px-1.5 py-0.5 text-meta text-popover-foreground peer-focus-visible:visible"
          >
            {axisLabel} {Math.round(value[axis] * 100)}%
          </span>
        </label>
      ))}
      <span
        className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.4)]"
        style={{
          left: `calc(${value.s} * (100% - 0.75rem) + 0.375rem)`,
          top: `calc(${1 - value.v} * (100% - 0.75rem) + 0.375rem)`,
          transition: thumbTransition,
        }}
      />
    </div>
  );
}

export function ColorHueSlider({
  label,
  value,
  onChange,
  onInteractionEnd,
  className,
}: ColorControlProps<number>) {
  const { handlers, thumbTransition } = useColorDrag((event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width) return;
    onChange(clamp((event.clientX - bounds.left) / bounds.width) * 360);
  }, onInteractionEnd);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      onChange(event.key === "Home" ? 0 : 360);
      return;
    }
    if (!["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    const direction = event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : -1;
    onChange((value + direction * step + 360) % 360);
  };

  return (
    <div
      aria-label={label}
      aria-valuemax={360}
      aria-valuemin={0}
      aria-valuenow={Math.round(value)}
      className={cn(
        "relative flex h-6 cursor-pointer touch-none items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover",
        className,
      )}
      role="slider"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      {...handlers}
    >
      <span
        aria-hidden
        className="h-2.5 w-full rounded-full bg-[linear-gradient(to_right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)] shadow-[inset_0_0_0_1px_rgb(0_0_0_/_12%)]"
      />
      <span
        className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.4)]"
        style={{
          left: `calc(${value / 360} * (100% - 1rem) + 0.5rem)`,
          backgroundColor: `hsl(${value} 100% 50%)`,
          transition: thumbTransition,
        }}
      />
    </div>
  );
}

/**
 * Paper "ColorField": an inspector field holding a ColorFieldSwatch, a ColorFieldInput and an
 * optional ColorFieldOpacity. The swatch is the trigger for a picker popover built from the
 * plane and hue slider above. Focusing any part rings the whole field.
 */
export function ColorField({
  className,
  disabled = false,
  ...props
}: ComponentProps<"div"> & { disabled?: boolean }) {
  return (
    <div
      className={cn(
        "surface-well flex h-7 w-full min-w-0 items-center gap-2 rounded-control ps-[calc(--spacing(1.5)-1px)] pe-[calc(--spacing(2.5)-1px)] text-meta text-strong-foreground hover:[--surface-fill:var(--raised-fill)] has-focus-visible:outline-solid has-focus-visible:outline-2 has-focus-visible:outline-focus",
        disabled && "pointer-events-none opacity-40",
        className,
      )}
      data-disabled={disabled ? "" : undefined}
      data-slot="color-field"
      {...props}
    />
  );
}

export function ColorFieldSwatch({
  color,
  className,
  render,
  style,
  ...props
}: useRender.ComponentProps<"button"> & { color: string }) {
  const defaultProps = {
    type: render ? undefined : ("button" as const),
    className: cn(
      "size-4 shrink-0 cursor-pointer rounded-[5px] inset-ring inset-ring-white/10 outline-none",
      className,
    ),
    style: { backgroundColor: color, ...style },
    "data-slot": "color-field-swatch",
  };
  return useRender({
    defaultTagName: "button",
    render,
    props: mergeProps<"button">(defaultProps, props),
  });
}

/**
 * The hex value without its "#", typed in place. Three or six digits commit on Enter or blur;
 * anything else reverts. Escape reverts too.
 */
export function ColorFieldInput({
  value,
  onValueChange,
  className,
  onBlur,
  onKeyDown,
  ...props
}: Omit<ComponentProps<"input">, "value" | "defaultValue" | "onChange"> & {
  /** "#rrggbb". */
  value: string;
  onValueChange: (hex: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const next = normalizeHexInput(draft);
    if (next && next !== value.toLowerCase()) onValueChange(next);
  };
  return (
    <input
      autoComplete="off"
      className={cn(
        "h-full min-w-0 flex-1 bg-transparent uppercase tabular-nums outline-none",
        className,
      )}
      data-slot="color-field-input"
      maxLength={7}
      spellCheck={false}
      value={draft ?? value.replace(/^#/u, "")}
      onBlur={(event) => {
        commit();
        onBlur?.(event);
      }}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
        if (event.key === "Escape" && draft !== null) {
          event.preventDefault();
          setDraft(null);
        }
        onKeyDown?.(event);
      }}
      {...props}
    />
  );
}

/** The opacity readout at the field's end, such as "100%". */
export function ColorFieldOpacity({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn("w-9 shrink-0 text-end text-muted-foreground tabular-nums", className)}
      data-slot="color-field-opacity"
      {...props}
    />
  );
}
