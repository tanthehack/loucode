import { BRAND_CSS } from "@t3tools/design-core/fixtures/themes";
import { findElement } from "@t3tools/design-core/model";
import { setModesOps } from "@t3tools/design-core/modes";
import { applyFrameOps, setTextOps } from "@t3tools/design-core/ops";
import { parseTheme } from "@t3tools/design-core/theme";
import * as Result from "effect/Result";
import { createRef } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import type { DesignCanvasHandle } from "./CanvasController";
import { DesignCanvas } from "./DesignCanvas";
import { FIXTURE_FRAMES, FIXTURE_PAGE, FIXTURE_PAGE_ID, FIXTURE_TOKENS } from "./fixture";

const sizedContainer = () => {
  const container = document.createElement("div");
  container.style.width = "1400px";
  container.style.height = "900px";
  return container;
};

const shadowOf = (container: HTMLElement, frameId: string) =>
  container.querySelector(`[data-canvas-frame="${frameId}"]`)!.shadowRoot!;
const node = (container: HTMLElement, frameId: string, nodeId: string) =>
  shadowOf(container, frameId).querySelector<HTMLElement>(`[data-id="${nodeId}"]`)!;
const columns = (element: Element) =>
  getComputedStyle(element).gridTemplateColumns.split(" ").length;

const canvas = (props: Partial<Parameters<typeof DesignCanvas>[0]> = {}) => (
  <DesignCanvas
    pageId={FIXTURE_PAGE_ID}
    page={FIXTURE_PAGE}
    frames={FIXTURE_FRAMES}
    tokens={FIXTURE_TOKENS}
    {...props}
  />
);

describe("DesignCanvas", () => {
  it("draws each frame with the page's tokens and breakpoints against the frame's width", async () => {
    await using screen = await render(canvas(), { container: sizedContainer() });
    await vi.waitFor(() =>
      expect(getComputedStyle(node(screen.container, "welcome", "cta")).backgroundColor).toBe(
        "rgb(40, 70, 224)",
      ),
    );
    expect(columns(node(screen.container, "pricing", "plans"))).toBe(3);
    expect(columns(node(screen.container, "pricing-sm", "plans"))).toBe(1);
  });

  it("draws frames with the theme's tokens and switches them when the frame's mode is set", async () => {
    const theme = parseTheme([{ path: "theme.css", text: BRAND_CSS }]);
    await using screen = await render(canvas({ theme }), { container: sizedContainer() });
    const background = () =>
      getComputedStyle(node(screen.container, "welcome", "root")).backgroundColor;
    await vi.waitFor(() => expect(background()).toBe("rgb(255, 255, 255)"));
    expect(getComputedStyle(node(screen.container, "welcome", "cta")).backgroundColor).toBe(
      "rgb(47, 111, 237)",
    );
    const welcome = FIXTURE_FRAMES.get("welcome")!.doc!;
    const ops = Result.getOrThrow(setModesOps(welcome, "root", theme, { set: [".dark"] }));
    const dark = Result.getOrThrow(applyFrameOps(welcome, ops)).doc;
    await screen.rerender(
      canvas({
        theme,
        frames: new Map(FIXTURE_FRAMES).set("welcome", { doc: dark, revision: 2 }),
      }),
    );
    await vi.waitFor(() => expect(background()).toBe("rgb(18, 18, 18)"));
  });

  it("redraws only the frame whose model changed", async () => {
    await using screen = await render(canvas(), { container: sizedContainer() });
    const pricingRoot = node(screen.container, "pricing", "root");
    const welcomeRoot = node(screen.container, "welcome", "root");
    const welcome = FIXTURE_FRAMES.get("welcome")!;
    const edited = Result.getOrThrow(
      applyFrameOps(welcome.doc, setTextOps(findElement(welcome.doc!.root, "title")!, "Rest")),
    );
    await screen.rerender(
      canvas({
        frames: new Map(FIXTURE_FRAMES).set("welcome", { doc: edited.doc, revision: 2 }),
      }),
    );
    expect(node(screen.container, "pricing", "root")).toBe(pricingRoot);
    expect(node(screen.container, "welcome", "root")).not.toBe(welcomeRoot);
    expect(node(screen.container, "welcome", "title").textContent).toBe("Rest");
  });

  it("selects at the top level, steps in on double-click and out on Escape", async () => {
    const onSelectionChange = vi.fn();
    await using screen = await render(canvas({ onSelectionChange }), {
      container: sizedContainer(),
    });
    await userEvent.click(screen.getByText("Plan your week"));
    expect(onSelectionChange).toHaveBeenLastCalledWith([{ frameId: "welcome", nodeId: "copy" }]);
    await userEvent.dblClick(screen.getByText("Plan your week"));
    expect(onSelectionChange).toHaveBeenLastCalledWith([{ frameId: "welcome", nodeId: "title" }]);
    await userEvent.keyboard("{Escape}");
    expect(onSelectionChange).toHaveBeenLastCalledWith([{ frameId: "welcome", nodeId: "copy" }]);
    await userEvent.keyboard("{Escape}{Escape}");
    expect(onSelectionChange).toHaveBeenLastCalledWith([]);
  });

  it("drags a node above its sibling and commits one grouped edit on release", async () => {
    const onEdit = vi.fn();
    await using screen = await render(canvas({ onEdit }), { container: sizedContainer() });
    const viewport = screen.container.querySelector<HTMLElement>("[data-canvas-viewport]")!;
    using _capture = vi.spyOn(viewport, "setPointerCapture").mockImplementation(() => {});
    const cta = node(screen.container, "welcome", "cta").getBoundingClientRect();
    const copy = node(screen.container, "welcome", "copy").getBoundingClientRect();
    const pointer = { pointerId: 1, button: 0, buttons: 1, bubbles: true, composed: true };
    node(screen.container, "welcome", "cta").dispatchEvent(
      new PointerEvent("pointerdown", { ...pointer, clientX: cta.x + 4, clientY: cta.y + 4 }),
    );
    // Just inside the top of the copy block: beside it, not into it.
    const drop = { clientX: copy.x + copy.width / 2, clientY: copy.y + 2 };
    viewport.dispatchEvent(new PointerEvent("pointermove", { ...pointer, ...drop }));
    viewport.dispatchEvent(
      new PointerEvent("pointermove", { ...pointer, ...drop, clientX: drop.clientX + 1 }),
    );
    expect(onEdit).not.toHaveBeenCalled();
    viewport.dispatchEvent(new PointerEvent("pointerup", { ...pointer, ...drop, buttons: 0 }));

    expect(onEdit).toHaveBeenCalledTimes(1);
    const edit = onEdit.mock.calls[0]![0];
    expect(edit).toMatchObject({ frameId: "welcome", groupId: expect.stringMatching(/^drag:/) });
    const moved = Result.getOrThrow(
      applyFrameOps(FIXTURE_FRAMES.get("welcome")!.doc, edit.ops),
    ).doc!;
    expect(
      moved.root.children.flatMap((child) => (child.kind === "element" ? [child.id] : [])),
    ).toEqual(["cta", "copy"]);
  });

  it("edits text in place and saves the session once on Escape", async () => {
    const onEdit = vi.fn();
    await using screen = await render(canvas({ onEdit }), { container: sizedContainer() });
    // The first double-click steps into the heading; the second, on the leaf, edits its text.
    await userEvent.dblClick(screen.getByText("Plan your week"));
    expect(node(screen.container, "welcome", "title").isContentEditable).toBe(false);
    await userEvent.dblClick(screen.getByText("Plan your week"));
    await userEvent.keyboard("{ControlOrMeta>}a{/ControlOrMeta}Plan your month");
    expect(onEdit).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1));
    expect(onEdit).toHaveBeenCalledWith({
      frameId: "welcome",
      groupId: expect.stringMatching(/^text:/),
      ops: [
        { type: "removeNodes", parentId: "title", index: 0, count: 1 },
        {
          type: "insertNodes",
          parentId: "title",
          index: 0,
          nodes: [{ kind: "text", value: "Plan your month" }],
        },
      ],
    });
    expect(node(screen.container, "welcome", "title").isContentEditable).toBe(false);
  });

  it("mounts a frame for capture at another width with states forced", async () => {
    const ref = createRef<DesignCanvasHandle>();
    await using screen = await render(canvas({ ref }), { container: sizedContainer() });
    const target = await ref.current!.mountForCapture(
      {
        frameId: "pricing",
        nodeId: "plans",
        width: 390,
        forceStates: [{ nodeId: "free", state: "hover" }],
      },
      screen.container,
    );
    const root = target!.host.shadowRoot!;
    expect(target!.element).toBe(root.querySelector('[data-id="plans"]'));
    expect(columns(target!.element)).toBe(1);
    expect(getComputedStyle(root.querySelector('[data-id="free"]')!).outlineStyle).toBe("solid");
    target!.dispose();
    expect(target!.host.isConnected).toBe(false);
  });
});
