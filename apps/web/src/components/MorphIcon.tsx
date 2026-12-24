import { MorphIcon as BaseMorphIcon, type MorphIconProps } from "morphicons/react";

// The `lucide` icon data is aliased to Solar glyphs, which are drawn at a 1.5 stroke.
export function MorphIcon({ reducedMotion = "user", strokeWidth = 1.5, ...props }: MorphIconProps) {
  return <BaseMorphIcon reducedMotion={reducedMotion} strokeWidth={strokeWidth} {...props} />;
}
