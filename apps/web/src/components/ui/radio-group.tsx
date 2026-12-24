import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";

import { cn } from "~/lib/utils";

function RadioGroup({ className, ...props }: RadioGroupPrimitive.Props) {
  return (
    <RadioGroupPrimitive
      className={cn("flex flex-col gap-3", className)}
      data-slot="radio-group"
      {...props}
    />
  );
}

function Radio({ className, ...props }: RadioPrimitive.Root.Props) {
  return (
    <RadioPrimitive.Root
      className={cn(
        // Paper "Radio": the checkbox's fills on a circle, a 6px pip when on.
        "relative inline-flex size-4.5 shrink-0 items-center justify-center rounded-full bg-thumb outline-none hover:bg-(--thumb-hover) focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-focus aria-invalid:shadow-[inset_0_0_0_1px_var(--error)] data-disabled:opacity-40 sm:size-4",
        className,
      )}
      data-slot="radio"
      {...props}
    >
      <RadioPrimitive.Indicator
        className="absolute inset-0 flex items-center justify-center rounded-full before:size-2 before:rounded-full before:bg-primary-foreground in-aria-invalid:[box-shadow:inset_0_0_0_1px_var(--error),var(--lit-shadow)]! data-unchecked:hidden data-checked:surface-gloss-on in-[[data-slot=radio]:hover]:[--gloss-on-fill:var(--lit-hover-fill)] sm:before:size-1.5"
        data-slot="radio-indicator"
      />
    </RadioPrimitive.Root>
  );
}

export { RadioGroup, Radio, Radio as RadioGroupItem };
