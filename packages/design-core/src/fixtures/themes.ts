// Theme files with real shapes, trimmed to their token parts. No personal data.

/** loucode's own theme (apps/web/src/index.css), trimmed to its token parts. */
export const LOUCODE_CSS = `@layer theme, base, clerk, components, utilities;
@import "tailwindcss";

/* Light, black chrome (html.black-chrome) renders [data-chrome-scope] surfaces
   dark inside the light appearance. */
@custom-variant dark (&:is(.dark, .dark *, :where(.black-chrome [data-chrome-scope], .black-chrome [data-chrome-scope] *)));
@custom-variant light (&:not(.dark, .dark *):not(:where(.black-chrome [data-chrome-scope], .black-chrome [data-chrome-scope] *)));

:root {
  --app-scrollbar-width: 6px;
  --app-scrollbar-thumb: rgb(217 217 217);
  /*
   * Compact UI geometry. Keep these values semantic so sidebar, palette,
   * tooltip, and toolbar controls cannot quietly drift apart.
   */
  --control-radius: 0.5rem;
  --sidebar-content-inset: 0.5rem;
  --sidebar-row-content-inset: 0.625rem;
  --sidebar-icon-control-inset: calc(
    var(--sidebar-row-content-inset) + 0.5rem - var(--workspace-titlebar-control-size) / 2
  );
  --z-sheet: 46;
  --workspace-chrome-row-height: 52px;
  --workspace-topbar-height: var(--workspace-chrome-row-height);
  --workspace-titlebar-control-size: 1.75rem;
  --type-title: 1.5rem;
  --type-body: 0.9375rem;

  @variant sm {
    --type-title: 1.375rem;
    --type-body: 0.875rem;
  }

  @variant dark {
    --app-scrollbar-thumb: rgb(255 255 255 / 8%);
  }
}

.wco {
  --native-titlebar-height: env(titlebar-area-height, 0px);
}

/* The font tokens are declared outside the inline theme so utilities reference
   the variables and Settings -> Appearance can override them at runtime. */
@theme {
  --font-sans:
    -apple-system, BlinkMacSystemFont, "Inter Variable", "Segoe UI", system-ui, sans-serif;
  --font-mono:
    ui-monospace, "SF Mono", "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace;
}

@theme inline {
  --text-2xs: 0.6875rem;
  --text-2xs--line-height: calc(1 / 0.6875);
  --text-title: var(--type-title);
  --text-title--line-height: var(--type-title-leading, 1.27);
  --text-title--font-weight: var(--type-title-weight, 600);
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
  --shadow-dialog: var(--dialog-shadow);
  --shadow-composer: 0 12px 28px -18px rgb(0 0 0 / 40%);
  --spacing-composer-seam: calc(var(--spacing) * 4 - 1px);
  --animate-skeleton: skeleton 2.4s infinite;
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-accent: var(--accent);
  --color-border: var(--contrast-border);
}

@keyframes skeleton {
  50% {
    opacity: 0.5;
  }
}

/* The default "T3 Code" theme (no data-theme-id). */
:root {
  color-scheme: light;
  --radius: 0.625rem;
  /* Window chrome and the pane that sits on it. */
  --background: #f5f5f5;
  --app-chrome-background: #e4e4e4;
  --foreground: #252525;
  --accent: rgb(0 0 0 / 3.5%);
  --surface-raised: color-mix(in srgb, var(--card) 20%, transparent);
  --card: #f9f9f9;
  --dialog-shadow: 0 16px 40px #00000033;
}

/* The default theme's dark tokens: the dark appearance, and the black chrome
   surfaces of the light, black chrome appearance. */
:root.dark,
:root.black-chrome [data-chrome-scope] {
  color-scheme: dark;
  --background: #151515;
  --app-chrome-background: #000000;
  --foreground: #d4d4d4;
  --card: #1a1a1a;
  --dialog-shadow: 0 16px 40px #000000a0;
}

/* The app sidebar sits on the window chrome in the default theme. */
[data-app-sidebar] {
  --background: var(--app-chrome-background);
  --foreground: #1c1c1c;

  @variant dark {
    --foreground: #d4d4d4;
  }
}

html.dark[data-theme-id="loucode"]:not([data-theme-id=""]) {
  --agent: #b06eff;
  --selection: #2f8cff;
}

[data-pane-cut] {
  position: relative;
}
`;

/** shadcn/ui on Tailwind v4: `:root` and `.dark` in oklch, mapped by `@theme inline`. */
export const SHADCN_CSS = `@import "tailwindcss";
@import "tw-animate-css";

@custom-variant dark (&:is(.dark *));

@theme inline {
  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-border: var(--border);
  --color-ring: var(--ring);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
}

:root {
  --radius: 0.625rem;
  --background: oklch(1 0 0);
  --foreground: oklch(0.145 0 0);
  --primary: oklch(0.205 0 0);
  --primary-foreground: oklch(0.985 0 0);
  --border: oklch(0.922 0 0);
  --ring: oklch(0.708 0 0);
  --chart-1: oklch(0.646 0.222 41.116);
  --chart-2: oklch(0.6 0.118 184.704);
  --chart-3: oklch(0.398 0.07 227.392);
}

.dark {
  --background: oklch(0.145 0 0);
  --foreground: oklch(0.985 0 0);
  --primary: oklch(0.922 0 0);
  --primary-foreground: oklch(0.205 0 0);
  --border: oklch(1 0 0 / 10%);
  --ring: oklch(0.556 0 0);
  --chart-1: oklch(0.488 0.243 264.376);
}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  body {
    @apply bg-background text-foreground;
  }
}
`;

/** A plain `:root` file. */
export const PLAIN_CSS = `/* Brand tokens */
:root {
  --brand: #3b5bdb;
  --brand-soft: color-mix(in srgb, var(--brand) 12%, white);
  --gutter: calc(1rem + 2vw);
  --body-font: "Source Sans 3", system-ui, sans-serif;
  --card-shadow: 0 1px 2px rgb(0 0 0 / 6%), 0 4px 12px rgb(0 0 0 / 8%);
  --line: 1.5;
  --focus: var(--brand) !important;
}

body {
  font-family: var(--body-font);
}
`;

/** `[data-theme]` modes, a `.dark` class and a `prefers-color-scheme` copy of it. */
export const BRAND_CSS = `:root {
  --surface: #ffffff;
  --text: #111111;
  --accent: #2f6fed;
}

[data-theme="brand"] {
  --accent: #e8590c;
}

[data-theme='ocean'] {
  --accent: #0b7285;
  --surface: #f1fbfc;
}

.dark {
  --surface: #121212;
  --text: #f1f1f1;
}

@media (prefers-color-scheme: dark) {
  :root:not(.light) {
    --surface: #121212;
    --text: #eeeeee;
  }
}
`;

/** A small design system before a breaking release (library flow tests). */
export const DESIGN_SYSTEM_V1_4_CSS = `:root {
  --primary: oklch(0.205 0 0);
  --accent: oklch(0.97 0 0);
  --ring: var(--primary);
  --radius-lg: 0.625rem;
  --radius-xl: 1rem;
  --text-xs: 0.75rem;
  --text-xs--line-height: 1rem;
}

.dark {
  --primary: oklch(0.922 0 0);
  --accent: oklch(0.269 0 0);
}

.sepia {
  --accent: oklch(0.9 0.05 80);
}
`;

/** The same design system after it: a rename, removals, an addition and value changes. */
export const DESIGN_SYSTEM_V2_0_CSS = `:root {
  --brand: oklch(0.205 0 0);
  --accent: oklch(0.97   0 0);
  --ring: var(--brand);
  --brand-soft: oklch(0.93 0.03 250);
  --radius-lg: 0.75rem;
  --text-sm: 0.875rem;
  --text-sm--line-height: 1.25rem;
}

.dark {
  --brand: oklch(0.922 0 0);
  --accent: oklch(0.3 0.02 250);
  --ring: var(--accent);
}
`;
