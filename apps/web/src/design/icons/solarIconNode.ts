import type { IconNode } from "lucide/dist/lucide";

import { SOLAR_LINEAR, type SolarIconName } from "./solarIcons.generated";

/** A Solar Linear glyph as vanilla lucide icon data, for morphicons' <MorphIcon>. */
export function solarIconNode(name: SolarIconName): IconNode {
  return SOLAR_LINEAR[name].map((shape) => [
    "path",
    { d: typeof shape === "string" ? shape : shape.d },
  ]);
}
