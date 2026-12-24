import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cva, type VariantProps } from "class-variance-authority";
import { createContext, use, type ComponentProps } from "react";

import { cn } from "~/lib/utils";

/**
 * Paper "SegmentedTabs" and "TextTabs". Segmented is for dock and inspector tabs and small mode
 * switches: a field-fill pill track with a thumb under the selected tab. Text is for tabs inside
 * content: plain labels on the region's hairline, a 2px strong underline under the selected one.
 */
const tabsListVariants = cva("flex min-w-0", {
  defaultVariants: { variant: "segmented", size: "compact" },
  variants: {
    variant: {
      segmented: "h-7 w-fit items-center gap-0.5 rounded-full bg-field p-0.5",
      text: "items-end px-2.5 shadow-[inset_0_-1px_0_var(--hairline)]",
    },
    size: { compact: "", comfortable: "" },
  },
  compoundVariants: [
    { variant: "text", size: "compact", className: "gap-2.5" },
    { variant: "text", size: "comfortable", className: "gap-3.5" },
  ],
});

const tabsTabVariants = cva(
  "relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-1.5 whitespace-nowrap font-medium outline-none data-disabled:pointer-events-none data-disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
  {
    defaultVariants: { variant: "segmented", size: "compact" },
    variants: {
      variant: {
        segmented:
          "h-6 flex-1 rounded-full px-2.5 text-meta text-muted-foreground hover:bg-hover hover:text-strong-foreground focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-focus data-active:bg-thumb data-active:text-strong-foreground data-active:hover:bg-thumb",
        // The label sits in a 22px focus area so the ring hugs the text, not the whole bar.
        text: "px-0.5 text-muted-foreground hover:text-foreground data-active:text-strong-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full data-active:after:bg-strong-foreground",
      },
      size: { compact: "", comfortable: "" },
    },
    compoundVariants: [
      { variant: "text", size: "compact", className: "h-9 text-meta" },
      { variant: "text", size: "comfortable", className: "h-10 text-control" },
    ],
  },
);

type TabsListStyle = Required<Pick<VariantProps<typeof tabsListVariants>, "variant" | "size">>;
const TabsStyleContext = createContext<TabsListStyle>({ variant: "segmented", size: "compact" });

const Tabs = TabsPrimitive.Root;

function TabsList({
  className,
  variant = "segmented",
  size = "compact",
  ...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants>) {
  const style = { variant: variant ?? "segmented", size: size ?? "compact" };
  return (
    <TabsStyleContext value={style}>
      <TabsPrimitive.List
        className={cn(tabsListVariants(style), className)}
        data-slot="tabs-list"
        data-variant={style.variant}
        {...props}
      />
    </TabsStyleContext>
  );
}

function TabsTab({ className, children, ...props }: TabsPrimitive.Tab.Props) {
  const style = use(TabsStyleContext);
  return (
    <TabsPrimitive.Tab
      className={cn(tabsTabVariants(style), className)}
      data-slot="tabs-tab"
      {...props}
    >
      {style.variant === "text" ? (
        <span className="flex h-5.5 items-center gap-1.5 rounded-[6px] px-1 in-[[data-slot=tabs-tab]:is(:focus-visible,[data-focus-preview])]:outline-2 in-[[data-slot=tabs-tab]:is(:focus-visible,[data-focus-preview])]:outline-focus in-[[data-slot=tabs-tab]:is(:focus-visible,[data-focus-preview])]:outline-solid">
          {children}
        </span>
      ) : (
        children
      )}
    </TabsPrimitive.Tab>
  );
}

/** A number after a tab's label, such as open threads. */
function TabsCount({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn("text-caption font-medium text-dim-foreground tabular-nums", className)}
      data-slot="tabs-count"
      {...props}
    />
  );
}

function TabsPanel({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      className={cn("outline-none", className)}
      data-slot="tabs-panel"
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTab, TabsCount, TabsPanel };
