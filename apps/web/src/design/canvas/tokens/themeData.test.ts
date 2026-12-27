import type { DesignThemeSnapshot } from "@t3tools/contracts";
import { decodeDesignFile, encodeDesignFile } from "@t3tools/design-core/designFile";
import { BRAND_CSS, SHADCN_CSS } from "@t3tools/design-core/fixtures/themes";
import { planThemeEdits } from "@t3tools/design-core/themeEdits";
import * as Result from "effect/Result";
import { describe, expect, it } from "vite-plus/test";

import {
  applyThemeEvent,
  createCollection,
  deriveTheme,
  moveTokens,
  renameCollection,
  confirmThemeFiles,
} from "./themeData";

const snapshot = (overrides: Partial<DesignThemeSnapshot> = {}): DesignThemeSnapshot => ({
  revision: 4,
  confirmed: true,
  designJson: null,
  files: [{ path: "src/theme.css", origin: "project", text: BRAND_CSS }],
  ...overrides,
});

const splicesFor = (held: DesignThemeSnapshot, edits: Parameters<typeof planThemeEdits>[1]) => {
  const planned = planThemeEdits(deriveTheme(held).theme, edits);
  if (Result.isFailure(planned)) throw planned.failure;
  return planned.success.files.map((file) => ({ path: file.path, splices: file.splices }));
};

describe("applyThemeEvent", () => {
  it("applies splices on top of the revision before the event", () => {
    const held = snapshot();
    const splices = splicesFor(held, [{ type: "setValue", name: "--accent", value: "#ff0000" }]);
    const result = applyThemeEvent(held, { revision: 5, splices });
    expect(result.kind).toBe("applied");
    if (result.kind !== "applied") return;
    expect(result.snapshot.revision).toBe(5);
    const theme = deriveTheme(result.snapshot).theme;
    expect(theme.tokens.get("--accent")?.values.get(null)?.value).toBe("#ff0000");
    expect(theme.tokens.get("--accent")?.values.get("[data-theme=brand]")?.value).toBe("#e8590c");
  });

  it("ignores what it already holds and re-reads across a gap or without splices", () => {
    const held = snapshot();
    const splices = splicesFor(held, [{ type: "setValue", name: "--text", value: "#222222" }]);
    expect(applyThemeEvent(held, { revision: 4, splices }).kind).toBe("ignore");
    expect(applyThemeEvent(held, { revision: 3 }).kind).toBe("ignore");
    expect(applyThemeEvent(held, { revision: 6, splices }).kind).toBe("reread");
    expect(applyThemeEvent(held, { revision: 5 }).kind).toBe("reread");
  });

  it("re-reads when a splice doesn't fit the text held or names a file it doesn't hold", () => {
    const held = snapshot();
    expect(
      applyThemeEvent(held, {
        revision: 5,
        splices: [{ path: "src/theme.css", splices: [{ at: 0, remove: "nope", insert: "" }] }],
      }).kind,
    ).toBe("reread");
    expect(
      applyThemeEvent(held, {
        revision: 5,
        splices: [{ path: "src/other.css", splices: [{ at: 0, remove: "", insert: "x" }] }],
      }).kind,
    ).toBe("reread");
  });

  it("takes design.json from the event, and re-reads when it changes the theme file list", () => {
    const held = snapshot();
    const regrouped = encodeDesignFile({
      version: 1,
      collections: [{ id: "brand", name: "Brand", tokens: ["--accent"] }],
    });
    const result = applyThemeEvent(held, { revision: 5, splices: [], designJson: regrouped });
    expect(result.kind === "applied" && result.snapshot.designJson).toBe(regrouped);
    expect(
      applyThemeEvent(held, {
        revision: 5,
        splices: [],
        designJson: encodeDesignFile({ version: 1, themes: ["src/theme.css"] }),
      }).kind,
    ).toBe("reread");
  });
});

describe("regrouping writes design.json", () => {
  const derived = deriveTheme(
    snapshot({ files: [{ path: "app.css", origin: "project", text: SHADCN_CSS }] }),
  );
  const automaticIdOf = (name: string) =>
    derived.collections.find((collection) => collection.tokens.includes(name))!.id;

  it("renames an automatic collection with an override of its id", () => {
    expect(renameCollection({ version: 1 }, "color", "Colours")).toEqual({
      version: 1,
      collections: [{ id: "color", name: "Colours" }],
    });
  });

  it("moves tokens out of other overrides, and only lists a token where its name wouldn't put it", () => {
    const file = {
      version: 1 as const,
      collections: [{ id: "brand", name: "Brand", tokens: ["--primary", "--ring"] }],
    };
    const moved = moveTokens(
      file,
      derived.collections,
      ["--primary", "--radius-sm"],
      automaticIdOf,
      "color",
    );
    expect(moved.collections).toEqual([
      { id: "brand", name: "Brand", tokens: ["--ring"] },
      { id: "color", tokens: ["--radius-sm"] },
    ]);
    const regrouped = deriveTheme(
      snapshot({
        files: [{ path: "app.css", origin: "project", text: SHADCN_CSS }],
        designJson: encodeDesignFile(moved),
      }),
    ).collections;
    expect(regrouped.find((collection) => collection.id === "color")?.tokens).toEqual(
      expect.arrayContaining(["--primary", "--radius-sm"]),
    );
  });

  it("creates a collection with a fresh id and confirms theme files, keeping what it doesn't own", () => {
    const { file, id } = createCollection(
      { version: 1, library: { tag: "v{version}" } },
      derived.collections,
      "Colour",
      ["--ring"],
    );
    expect(id).toBe("colour");
    const confirmed = confirmThemeFiles(file, ["app.css"]);
    expect(Result.getOrThrow(decodeDesignFile(encodeDesignFile(confirmed)))).toEqual({
      version: 1,
      library: { tag: "v{version}" },
      collections: [{ id: "colour", name: "Colour", tokens: ["--ring"] }],
      themes: ["app.css"],
    });
    expect(createCollection({ version: 1 }, derived.collections, "Color").id).toBe("color-2");
  });
});
