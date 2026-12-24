import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { ChevronDownIcon } from "lucide-react";
import type * as React from "react";

import { cn } from "~/lib/utils";

// Paper "Breadcrumb": a muted parent with its icon, a faint slash, then the current page in the
// strong label colour. A page that opens a switcher is a pill: hover lifts it 5%, open is the
// selected fill.
function Breadcrumb({ className, children, ...props }: React.ComponentProps<"nav">) {
  return (
    <nav aria-label="Breadcrumb" className={cn("min-w-0", className)} {...props}>
      <ol
        className="m-0 flex h-7 min-w-0 list-none items-center gap-0.5 p-0 text-control leading-4"
        data-slot="breadcrumb"
      >
        {children}
      </ol>
    </nav>
  );
}

function BreadcrumbItem({ className, ...props }: React.ComponentProps<"li">) {
  return (
    <li
      className={cn("flex min-w-0 items-center", className)}
      data-slot="breadcrumb-item"
      {...props}
    />
  );
}

const segmentClassName =
  "flex h-7 min-w-0 items-center rounded-full whitespace-nowrap outline-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5 [&_svg:not([class*='text-'])]:text-muted-foreground [&:is(a,button)]:cursor-pointer [&:is(a,button)]:hover:surface-ghost-hover data-popup-open:surface-selected focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-focus";

/** An ancestor: the project or folder, muted, after its icon. Render a link to make it navigable. */
function BreadcrumbParent({ className, render, ...props }: useRender.ComponentProps<"span">) {
  const defaultProps = {
    className: cn(
      segmentClassName,
      "gap-1.75 ps-2 pe-1.5 font-normal text-muted-foreground",
      className,
    ),
    "data-slot": "breadcrumb-parent",
  };
  return useRender({
    defaultTagName: "span",
    render,
    props: mergeProps<"span">(defaultProps, props),
  });
}

/** The current page, in the strong label colour. */
function BreadcrumbPage({ className, render, ...props }: useRender.ComponentProps<"span">) {
  const defaultProps = {
    className: cn(
      segmentClassName,
      "gap-1.5 truncate px-2 font-medium text-strong-foreground",
      className,
    ),
    "aria-current": "page" as const,
    "data-slot": "breadcrumb-page",
  };
  return useRender({
    defaultTagName: "span",
    render,
    props: mergeProps<"span">(defaultProps, props),
  });
}

/**
 * The current page as the trigger of a page switcher, with its chevron. Pass it as the `render`
 * of a MenuTrigger or PopoverTrigger; open is the selected fill.
 */
function BreadcrumbSwitcher({
  className,
  children,
  render,
  ...props
}: useRender.ComponentProps<"button">) {
  const defaultProps = {
    className: cn(segmentClassName, "gap-1.5 px-2 font-medium text-strong-foreground", className),
    type: render ? undefined : ("button" as const),
    "aria-current": "page" as const,
    "data-slot": "breadcrumb-switcher",
    children: (
      <>
        <span className="min-w-0 truncate">{children}</span>
        <ChevronDownIcon aria-hidden className="size-3" />
      </>
    ),
  };
  return useRender({
    defaultTagName: "button",
    render,
    props: mergeProps<"button">(defaultProps, props),
  });
}

function BreadcrumbSeparator({ className, children = "/", ...props }: React.ComponentProps<"li">) {
  return (
    <li
      aria-hidden
      className={cn("flex shrink-0 items-center text-dim-foreground", className)}
      data-slot="breadcrumb-separator"
      {...props}
    >
      {children}
    </li>
  );
}

export {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbPage,
  BreadcrumbParent,
  BreadcrumbSeparator,
  BreadcrumbSwitcher,
};
