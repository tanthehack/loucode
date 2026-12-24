import { Avatar as AvatarPrimitive } from "@base-ui/react/avatar";
import { createContext, use, type ReactNode } from "react";

import { ProviderMark, type ProviderMarkName } from "~/design/icons/ProviderMark";
import { cn } from "~/lib/utils";

type AvatarSize = "xs" | "sm" | "md" | "lg";

// Paper "Avatar": 16, 20, 24, 32. The stack's overlap is max(3px, 16% of the size).
const SIZES = {
  xs: {
    box: "size-4 text-[8px] leading-[10px]",
    glyph: "size-[9px]",
    stacked: "not-first:-ms-[3px]",
    more: "-ms-[3px] h-4 min-w-4 text-[9px]",
  },
  sm: {
    box: "size-5 text-[9px] leading-[11px]",
    glyph: "size-3",
    stacked: "not-first:-ms-[3px]",
    more: "-ms-[3px] h-5 min-w-5 text-[9px]",
  },
  md: {
    box: "size-6 text-[10px] leading-3",
    glyph: "size-3.5",
    stacked: "not-first:-ms-1",
    more: "-ms-1 h-6 min-w-6 text-[10px]",
  },
  lg: {
    box: "size-8 text-xs leading-3.5",
    glyph: "size-[19px]",
    stacked: "not-first:-ms-[5px]",
    more: "-ms-[5px] h-8 min-w-8 text-[10px]",
  },
} as const satisfies Record<AvatarSize, Record<"box" | "glyph" | "stacked" | "more", string>>;

const AvatarStackContext = createContext<AvatarSize | null>(null);

function initialsOf(name: string) {
  const words = name.trim().split(/\s+/u);
  const first = words[0] ?? "";
  const last = words.length > 1 ? (words.at(-1) ?? "") : "";
  return (last ? first.slice(0, 1) + last.slice(0, 1) : first.slice(0, 2)).toUpperCase();
}

type AvatarProps = {
  /** The person's or agent's name: the accessible label, and the initials when there's no image. */
  name: string;
  size?: AvatarSize;
  className?: string;
} & (
  | { kind?: "person"; src?: string | null; initials?: string }
  | { kind: "agent"; provider?: ProviderMarkName }
);

/**
 * People are a photo, or initials on the thumb fill. Agents are the solid violet agent mark with
 * their provider's bold logo. Inside an AvatarStack the stack sets the size and the cut-out ring.
 */
function Avatar(props: AvatarProps) {
  const stackSize = use(AvatarStackContext);
  const size = props.size ?? stackSize ?? "md";
  const sizing = SIZES[size];
  const className = cn(
    "relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full",
    sizing.box,
    stackSize && ["ring-2 ring-(--avatar-ring)", sizing.stacked],
    props.className,
  );

  if (props.kind === "agent") {
    return (
      <span
        role="img"
        aria-label={props.name}
        className={cn(className, "bg-agent text-on-agent")}
        data-kind="agent"
        data-slot="avatar"
      >
        <ProviderMark name={props.provider ?? "agent-default"} className={sizing.glyph} />
      </span>
    );
  }

  return (
    <AvatarPrimitive.Root
      aria-label={props.name}
      role="img"
      className={cn(className, "bg-thumb font-semibold tracking-[0.02em] text-strong-foreground")}
      data-kind="person"
      data-slot="avatar"
    >
      {props.src ? (
        <AvatarPrimitive.Image alt="" className="size-full object-cover" src={props.src} />
      ) : null}
      <AvatarPrimitive.Fallback aria-hidden>
        {props.initials ?? initialsOf(props.name)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}

/**
 * Overlapping avatars. Each one cuts out the next with a ring in the colour of the surface behind
 * the stack (`ring`, the card by default). `more` is the overflow count, such as "+2".
 */
function AvatarStack({
  size = "md",
  ring = "card",
  more,
  className,
  children,
}: {
  size?: AvatarSize;
  ring?: "card" | "canvas" | "ground" | "field";
  more?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <AvatarStackContext value={size}>
      <span
        className={cn(
          "inline-flex shrink-0 items-center",
          ring === "card" && "[--avatar-ring:var(--card)]",
          ring === "canvas" && "[--avatar-ring:var(--background)]",
          ring === "ground" && "[--avatar-ring:var(--sidebar)]",
          ring === "field" && "[--avatar-ring:var(--field)]",
          className,
        )}
        data-slot="avatar-stack"
      >
        {children}
        {more ? (
          <span
            className={cn(
              "inline-flex shrink-0 items-center justify-center rounded-full bg-popover px-[5px] leading-3 font-semibold text-foreground tabular-nums ring-2 ring-(--avatar-ring)",
              SIZES[size].more,
            )}
            data-slot="avatar-stack-more"
          >
            {more}
          </span>
        ) : null}
      </span>
    </AvatarStackContext>
  );
}

export { Avatar, AvatarStack };
