import { forwardRef, type SVGProps } from "react";
import type { LucideIcon, LucideProps } from "lucide-react/dist/esm/lucide-react.js";

import {
  SOLAR_BOLD,
  SOLAR_LINEAR,
  type SolarIconName,
  type SolarShape,
} from "./solarIcons.generated";

export type { SolarIconName, SolarShape };

// Lucide and Solar share the 24 grid, but lucide strokes at 2 and Solar at 1.5.
const SOLAR_STROKE_PER_LUCIDE_STROKE = 0.75;

export interface SolarSvgProps extends Omit<SVGProps<SVGSVGElement>, "ref"> {
  readonly shapes: ReadonlyArray<SolarShape>;
  readonly size?: string | number;
}

const hasA11yProp = (props: object) =>
  Object.keys(props).some((key) => key.startsWith("aria-") || key === "role" || key === "title");

// Mirrors lucide's <Icon> so the compat components keep its sizing, class and aria behaviour.
export const SolarSvg = forwardRef<SVGSVGElement, SolarSvgProps>(function SolarSvg(
  { shapes, size = 24, color = "currentColor", strokeWidth = 1.5, children, ...rest },
  ref,
) {
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="miter"
      {...(!children && !hasA11yProp(rest) && { "aria-hidden": "true" })}
      {...rest}
    >
      {shapes.map((shape) =>
        typeof shape === "string" ? (
          <path key={shape} d={shape} />
        ) : (
          <path
            key={shape.d}
            d={shape.d}
            fill={shape.fill ? color : undefined}
            fillRule={shape.evenodd ? "evenodd" : undefined}
            stroke={shape.fill && shape.width === undefined ? "none" : undefined}
            strokeWidth={shape.width}
            strokeLinejoin={shape.join}
            opacity={shape.opacity}
          />
        ),
      )}
      {children}
    </svg>
  );
});

export interface SolarIconProps extends Omit<SVGProps<SVGSVGElement>, "ref"> {
  readonly name: SolarIconName;
  /** Linear for idle chrome; bold for active, selected, status and agent marks. */
  readonly variant?: "linear" | "bold";
  readonly size?: string | number;
}

/** @public A Solar icon. Bold falls back to Linear for glyphs listed without a Bold cut. */
export const SolarIcon = forwardRef<SVGSVGElement, SolarIconProps>(function SolarIcon(
  { name, variant = "linear", ...props },
  ref,
) {
  const shapes = (variant === "bold" && SOLAR_BOLD[name]) || SOLAR_LINEAR[name];
  return <SolarSvg ref={ref} shapes={shapes} {...props} />;
});

/** A lucide-react component that draws a Solar Linear glyph instead. */
export function createSolarLucideIcon(lucideName: string, solarName: SolarIconName): LucideIcon {
  const shapes = SOLAR_LINEAR[solarName];
  const Icon = forwardRef<SVGSVGElement, LucideProps>(function Icon(
    { strokeWidth = 2, absoluteStrokeWidth, size = 24, className, color, style, ...props },
    ref,
  ) {
    const stroke = Number(strokeWidth) * SOLAR_STROKE_PER_LUCIDE_STROKE;
    return (
      <SolarSvg
        ref={ref}
        shapes={shapes}
        size={size}
        color={color}
        // Filled details use `color` too, so carry it to currentColor.
        style={color ? { color, ...style } : style}
        strokeWidth={absoluteStrokeWidth ? (stroke * 24) / Number(size) : stroke}
        className={
          className ? `lucide lucide-${lucideName} ${className}` : `lucide lucide-${lucideName}`
        }
        {...props}
      />
    );
  });
  Icon.displayName = lucideName.replace(/(^|-)([a-z0-9])/g, (_m, _dash, c: string) =>
    c.toUpperCase(),
  );
  return Icon;
}
