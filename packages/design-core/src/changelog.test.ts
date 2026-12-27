import { describe, expect, it } from "vite-plus/test";

import { changelogEntry, insertChangelogEntry, parseRenameHints } from "./changelog.ts";
import { DESIGN_SYSTEM_V1_4_CSS, DESIGN_SYSTEM_V2_0_CSS } from "./fixtures/themes.ts";
import { diffThemes } from "./library.ts";
import { parseTheme } from "./theme.ts";

const theme = (text: string) => parseTheme([{ path: "theme.css", text }]);
const diff = diffThemes(theme(DESIGN_SYSTEM_V1_4_CSS), theme(DESIGN_SYSTEM_V2_0_CSS));

const ENTRY = `## 2.0.0 (2026-12-27)

Breaking: tokens below were renamed or removed. Projects that use them need to switch to the new names.

### Colour

- Renamed \`--primary\` to \`--brand\`
- Added \`--brand-soft\`
- Changed \`--accent\` in dark: \`oklch(0.269 0 0)\` → \`oklch(0.3 0.02 250)\`
- Changed \`--ring\` in dark: not set → points at \`--accent\`

### Radius

- Removed \`--radius-xl\`
- Changed \`--radius-lg\`: \`0.625rem\` → \`0.75rem\`

### Text

- Removed \`--text-xs\`
- Removed \`--text-xs--line-height\`
- Added \`--text-sm\`
- Added \`--text-sm--line-height\`

### Modes

- Removed the sepia mode
`;

describe("changelogEntry", () => {
  it("writes the release in plain language, grouped by collection", () => {
    expect(changelogEntry({ version: "2.0.0", date: "2026-12-27", diff })).toBe(ENTRY);
  });
});

describe("parseRenameHints", () => {
  const changelog = insertChangelogEntry(
    `# Changelog

## [1.5.0] - 2026-11-02

- Renamed \`--radius-xl\` to \`--radius-2xl\` (it was always the largest).

## 1.4.0

- Renamed \`--muted\` to \`--subtle\`
`,
    ENTRY.replace("--radius-xl`", "--radius-2xl`").replace(
      "- Removed `--radius-2xl`",
      "- Renamed `--radius-2xl` to `--radius-lg`",
    ),
  );

  it("reads back the renames the entry writes, within the versions asked for", () => {
    expect(parseRenameHints(ENTRY)).toEqual(new Map([["--primary", "--brand"]]));
    expect(parseRenameHints(changelog, { after: "1.4.0", upTo: "1.5.0" })).toEqual(
      new Map([["--radius-xl", "--radius-2xl"]]),
    );
  });

  it("follows a token renamed in two releases from its first name to its last", () => {
    expect(parseRenameHints(changelog, { after: "1.4.0" })).toEqual(
      new Map([
        ["--radius-xl", "--radius-lg"],
        ["--primary", "--brand"],
        ["--radius-2xl", "--radius-lg"],
      ]),
    );
  });
});

describe("insertChangelogEntry", () => {
  it("puts the entry above the newest release, or starts a changelog", () => {
    expect(
      insertChangelogEntry("# Changelog\n\nIntro.\n\n## 1.4.0\n\n- Old\n", "## 1.5.0\n\n- New\n"),
    ).toBe("# Changelog\n\nIntro.\n\n## 1.5.0\n\n- New\n\n## 1.4.0\n\n- Old\n");
    expect(insertChangelogEntry(null, "## 1.0.0\n")).toBe("# Changelog\n\n## 1.0.0\n");
  });
});
