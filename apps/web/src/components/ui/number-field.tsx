import { NumberField as NumberFieldPrimitive } from "@base-ui/react/number-field";
import { MinusIcon, MoveHorizontalIcon, PlusIcon } from "lucide-react";
import * as React from "react";
import { cn } from "~/lib/utils";
import { createPartPresence } from "~/components/ui/part-presence";

const { PartPresenceContext, useParts, usePart } = createPartPresence<"unit">();

type NumberFieldSize = "sm" | "default" | "inspector";

const NumberFieldSizeContext = React.createContext<NumberFieldSize>("default");

/**
 * `inspector` is Paper's "Field": a 28px borderless fill with a short scrub label (NumberFieldScrub)
 * before a left-aligned value, a muted unit after it, and no steppers.
 */
export function NumberField({
  id,
  className,
  size = "default",
  ...props
}: NumberFieldPrimitive.Root.Props & {
  size?: NumberFieldSize;
}): React.ReactElement {
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;
  return (
    <NumberFieldSizeContext value={size}>
      <NumberFieldPrimitive.Root
        className={cn(
          "flex w-full flex-col items-start gap-2",
          size === "inspector" && "min-w-0",
          className,
        )}
        data-size={size}
        data-slot="number-field"
        // Inspector values read like CSS: 1440, not 1,440.
        format={size === "inspector" ? { useGrouping: false } : undefined}
        id={fieldId}
        {...props}
      />
    </NumberFieldSizeContext>
  );
}

export function NumberFieldGroup({
  className,
  ...props
}: NumberFieldPrimitive.Group.Props): React.ReactElement {
  const [parts, registerPart] = useParts();
  const inspector = React.use(NumberFieldSizeContext) === "inspector";
  return (
    <PartPresenceContext value={registerPart}>
      <NumberFieldPrimitive.Group
        className={cn(
          "group/number-field surface-well relative flex w-full rounded-[var(--control-radius)] hover:[--surface-fill:var(--raised-fill)] has-aria-invalid:surface-invalid data-disabled:pointer-events-none data-disabled:opacity-40 [&_svg:not([class*='text-'])]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0",
          inspector
            ? "h-7 items-center gap-2 px-[calc(--spacing(2.5)-1px)] text-meta text-strong-foreground has-focus-visible:outline-solid has-focus-visible:outline-2 has-focus-visible:outline-focus [&_svg:not([class*='size-'])]:size-3"
            : "justify-between text-prompt text-foreground focus-within:outline-solid focus-within:outline-2 focus-within:outline-focus sm:text-sm [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4",
          className,
        )}
        data-has-unit={parts.length > 0 ? "" : undefined}
        data-slot="number-field-group"
        {...props}
      />
    </PartPresenceContext>
  );
}

export function NumberFieldDecrement({
  className,
  ...props
}: NumberFieldPrimitive.Decrement.Props): React.ReactElement {
  return (
    <NumberFieldPrimitive.Decrement
      className={cn(
        "relative flex shrink-0 cursor-pointer items-center justify-center rounded-s-[calc(var(--control-radius)-1px)] in-data-[size=sm]:px-[calc(--spacing(2.5)-1px)] px-[calc(--spacing(3)-1px)] transition-colors pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 hover:surface-ghost-hover hover:[&_svg]:text-foreground",
        className,
      )}
      data-slot="number-field-decrement"
      {...props}
    >
      <MinusIcon />
    </NumberFieldPrimitive.Decrement>
  );
}

export function NumberFieldIncrement({
  className,
  ...props
}: NumberFieldPrimitive.Increment.Props): React.ReactElement {
  return (
    <NumberFieldPrimitive.Increment
      className={cn(
        "relative flex shrink-0 cursor-pointer items-center justify-center rounded-e-[calc(var(--control-radius)-1px)] in-data-[size=sm]:px-[calc(--spacing(2.5)-1px)] px-[calc(--spacing(3)-1px)] transition-colors pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 hover:surface-ghost-hover hover:[&_svg]:text-foreground",
        className,
      )}
      data-slot="number-field-increment"
      {...props}
    >
      <PlusIcon />
    </NumberFieldPrimitive.Increment>
  );
}

export function NumberFieldInput({
  className,
  ...props
}: NumberFieldPrimitive.Input.Props): React.ReactElement {
  const inspector = React.use(NumberFieldSizeContext) === "inspector";
  return (
    <NumberFieldPrimitive.Input
      className={cn(
        inspector
          ? // A null value (a mixed selection) shows its placeholder, such as "Mixed", muted.
            "h-full w-full min-w-0 grow bg-transparent tabular-nums outline-none placeholder:text-muted-foreground"
          : [
              // With a unit the value hugs it and the pair centers between the steppers.
              "group-data-has-unit/number-field:ms-auto group-data-has-unit/number-field:w-auto group-data-has-unit/number-field:min-w-[2ch] group-data-has-unit/number-field:max-w-[7ch] group-data-has-unit/number-field:grow-0 group-data-has-unit/number-field:pe-1 group-data-has-unit/number-field:text-end group-data-has-unit/number-field:field-sizing-content",
              "h-8.5 in-data-[size=sm]:h-7.5 w-full min-w-0 grow bg-transparent in-data-[size=sm]:px-[calc(--spacing(2.5)-1px)] px-[calc(--spacing(3)-1px)] text-center tabular-nums in-data-[size=sm]:leading-7.5 leading-8.5 outline-none [transition:background-color_5000000s_ease-in-out_0s] sm:h-7.5 sm:in-data-[size=sm]:h-6.5 sm:in-data-[size=sm]:leading-8.5 sm:leading-7.5",
            ],
        className,
      )}
      data-slot="number-field-input"
      {...props}
    />
  );
}

/** A dim unit after the value ("sec", "days"), placed between the input and the increment. */
export function NumberFieldUnit({
  className,
  ...props
}: React.ComponentProps<"span">): React.ReactElement {
  usePart("unit");
  const inspector = React.use(NumberFieldSizeContext) === "inspector";
  return (
    <span
      aria-hidden
      className={cn(
        inspector
          ? "pointer-events-none shrink-0 text-muted-foreground"
          : "pointer-events-none me-auto self-center pe-1.5 text-meta text-dim-foreground",
        className,
      )}
      data-slot="number-field-unit"
      {...props}
    />
  );
}

/**
 * The inspector field's short label (X, W) or 12px icon. Dragging it scrubs the value; the input
 * carries the accessible name.
 */
export function NumberFieldScrub({
  className,
  children,
  ...props
}: NumberFieldPrimitive.ScrubArea.Props): React.ReactElement {
  return (
    <NumberFieldPrimitive.ScrubArea
      className={cn(
        "flex min-w-2.5 shrink-0 cursor-ew-resize items-center text-muted-foreground select-none",
        className,
      )}
      data-slot="number-field-scrub"
      {...props}
    >
      <span aria-hidden className="flex items-center">
        {children}
      </span>
      <NumberFieldPrimitive.ScrubAreaCursor className="drop-shadow-sm">
        <MoveHorizontalIcon className="size-4 text-strong-foreground" />
      </NumberFieldPrimitive.ScrubAreaCursor>
    </NumberFieldPrimitive.ScrubArea>
  );
}

export { NumberFieldPrimitive };
