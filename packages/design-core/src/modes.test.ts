import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import { BRAND_CSS } from "./fixtures/themes.ts";
import { parseFrameFile, serializeFrameFile } from "./frameFile.ts";
import { nodeModes, setModesOps } from "./modes.ts";
import { applyFrameOps } from "./ops.ts";
import { parseTheme } from "./theme.ts";

const theme = parseTheme([{ path: "theme.css", text: BRAND_CSS }]);

const FRAME = Result.getOrThrow(
  parseFrameFile(`<main data-id="root" class="page dark">
  <section data-id="promo" data-theme="brand">
    <button data-id="cta" class="primary">Go</button>
  </section>
  <p data-id="note">Hi</p>
</main>
`),
).doc;

describe("nodeModes", () => {
  it("reads each group's mode from the nearest node that sets it", () => {
    expect(nodeModes(FRAME, "cta", theme)).toEqual([
      { group: "[data-theme]", mode: "[data-theme=brand]", from: "promo", baseAvailable: false },
      { group: ".dark", mode: ".dark", from: "root", baseAvailable: false },
    ]);
    expect(nodeModes(FRAME, "root", theme)).toEqual([
      { group: "[data-theme]", mode: null, from: null, baseAvailable: true },
      { group: ".dark", mode: ".dark", from: "root", baseAvailable: true },
    ]);
    expect(nodeModes(FRAME, "gone", theme)).toBeUndefined();
  });
});

describe("setModesOps", () => {
  const html = (nodeId: string, change: Parameters<typeof setModesOps>[3]) => {
    const ops = Result.getOrThrow(setModesOps(FRAME, nodeId, theme, change));
    return serializeFrameFile(Result.getOrThrow(applyFrameOps(FRAME, ops)).doc!);
  };

  it("writes the mode's class or attribute, keeping the node's other classes", () => {
    expect(html("cta", { set: [".dark", "[data-theme=ocean]"] })).toContain(
      '<button data-id="cta" class="primary dark" data-theme="ocean">Go</button>',
    );
    expect(html("promo", { set: ["[data-theme=ocean]"] })).toContain(
      '<section data-id="promo" data-theme="ocean">',
    );
  });

  it("takes a group off so the node follows its parent again", () => {
    expect(html("root", { clear: [".dark"] })).toContain('<main data-id="root" class="page">');
    expect(html("promo", { clear: ["[data-theme]"] })).toContain('<section data-id="promo">');
    expect(Result.getOrThrow(setModesOps(FRAME, "root", theme, { set: [".dark"] }))).toEqual([]);
  });

  it("refuses modes the theme doesn't have and modes no element can carry", () => {
    const reason = (change: Parameters<typeof setModesOps>[3]) => {
      const result = setModesOps(FRAME, "cta", theme, change);
      return Result.isFailure(result) && result.failure.reason;
    };
    expect(reason({ set: [".contrast"] })).toBe("mode-missing");
    expect(reason({ clear: ["[data-density]"] })).toBe("group-missing");
    const mediaOnly = parseTheme([
      {
        path: "t.css",
        text: ":root { --bg: #fff; } @media (prefers-color-scheme: dark) { :root { --bg: #000; } }",
      },
    ]);
    const result = setModesOps(FRAME, "cta", mediaOnly, { set: ["(prefers-color-scheme: dark)"] });
    expect(Result.isFailure(result) && result.failure.reason).toBe("not-settable");
  });
});
