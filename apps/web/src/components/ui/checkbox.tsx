import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";

import { cn } from "~/lib/utils";

// Paper "Checkbox": a 16px box, the thumb fill when off and the primary fill when on; hover
// lifts either one step. Focus is the 2px gap ring.
const rootClassName =
  "relative inline-flex size-4.5 shrink-0 items-center justify-center rounded-[5px] bg-thumb outline-none hover:bg-(--thumb-hover) focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-focus aria-invalid:shadow-[inset_0_0_0_1px_var(--error)] data-disabled:opacity-40 sm:size-4";

const indicatorClassName =
  "absolute inset-0 flex items-center justify-center rounded-[5px] text-primary-foreground in-aria-invalid:[box-shadow:inset_0_0_0_1px_var(--error),var(--lit-shadow)]! data-unchecked:hidden data-checked:surface-gloss-on data-indeterminate:surface-gloss-on in-[[data-slot=checkbox]:hover]:[--gloss-on-fill:var(--lit-hover-fill)]";

function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      className={cn(rootClassName, className)}
      data-slot="checkbox"
      {...props}
    >
      {/* Explicit glyph colors resist row icon-muting rules. */}
      <CheckboxPrimitive.Indicator
        className={indicatorClassName}
        data-slot="checkbox-indicator"
        render={(props, state) => (
          <span {...props}>
            {state.indeterminate ? (
              <span className="h-0.5 w-2 rounded-full bg-current" />
            ) : (
              <CheckGlyph />
            )}
          </span>
        )}
      />
    </CheckboxPrimitive.Root>
  );
}

function CheckGlyph() {
  return (
    <svg
      aria-hidden
      className="size-3.5 text-current sm:size-3"
      fill="none"
      height="24"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="3"
      viewBox="0 0 24 24"
      width="24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M5 13L9 17L19 7" />
    </svg>
  );
}

// Checkbox's look without its hidden input, for a row that is itself the button.
function CheckboxMark({ checked }: { checked: boolean }) {
  const state = checked ? { "data-checked": "" } : { "data-unchecked": "" };
  return (
    <span aria-hidden className={rootClassName} data-slot="checkbox" {...state}>
      <span className={indicatorClassName} data-slot="checkbox-indicator" {...state}>
        <CheckGlyph />
      </span>
    </span>
  );
}

export { Checkbox, CheckboxMark };
