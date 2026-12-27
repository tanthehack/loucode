import type { DesignThemeSnapshot } from "@t3tools/contracts";
import { BRAND_CSS } from "@t3tools/design-core/fixtures/themes";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../../test/render";
import { deriveTheme } from "./themeData";
import { TokensView } from "./TokensView";

const SNAPSHOT: DesignThemeSnapshot = {
  revision: 3,
  confirmed: true,
  designJson: null,
  files: [{ path: "src/theme.css", origin: "project", text: BRAND_CSS }],
};

const sizedContainer = () => {
  const container = document.createElement("div");
  container.style.display = "flex";
  container.style.width = "1400px";
  container.style.height = "800px";
  return container;
};

describe("TokensView", () => {
  it("sends one setValue edit for the mode whose cell was edited", async () => {
    const derived = deriveTheme(SNAPSHOT);
    const onEdit = vi.fn(async () => ({ ok: true as const, result: null }));
    await using screen = await render(
      <TokensView
        theme={derived.theme}
        snapshot={SNAPSHOT}
        collections={derived.collections}
        designFile={null}
        designFileError={null}
        status="ready"
        error={null}
        frameDocs={[]}
        onEdit={onEdit}
        onWriteDesignFile={vi.fn()}
        onOpenFile={vi.fn()}
      />,
      { container: sizedContainer() },
    );
    await userEvent.click(screen.getByRole("gridcell", { name: "--accent in ocean" }));
    const hex = screen.getByRole("textbox", { name: "--accent in ocean hex" });
    await expect.element(hex).toHaveValue("0b7285");
    await userEvent.clear(hex);
    await userEvent.type(hex, "123456{Enter}");
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit.mock.calls[0]).toEqual([
      [{ type: "setValue", name: "--accent", mode: "[data-theme=ocean]", value: "#123456" }],
      undefined,
    ]);
  });
});
