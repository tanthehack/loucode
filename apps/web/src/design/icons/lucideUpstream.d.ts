// The compat modules reach the real packages through these paths, which the `lucide-react` and
// `lucide` aliases do not match.
declare module "lucide-react/dist/esm/lucide-react.js" {
  export * from "lucide-react/dist/lucide-react";
}
declare module "lucide/dist/esm/lucide/src/lucide.js" {
  export * from "lucide/dist/lucide";
}
