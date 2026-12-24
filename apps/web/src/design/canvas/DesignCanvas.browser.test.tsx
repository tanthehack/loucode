import { findElement } from "@t3tools/design-core/model";
import { applyFrameOps, setTextOps } from "@t3tools/design-core/ops";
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

  it("selects the clicked node and clears on Escape", async () => {
    const onSelectionChange = vi.fn();
    await using screen = await render(canvas({ onSelectionChange }), {
      container: sizedContainer(),
    });
    await userEvent.click(screen.getByText("Plan your week"));
    expect(onSelectionChange).toHaveBeenLastCalledWith({ frameId: "welcome", nodeId: "title" });
    await userEvent.keyboard("{Escape}");
    expect(onSelectionChange).toHaveBeenLastCalledWith(null);
  });

  it("edits text in place and saves the session once on Escape", async () => {
    const onEdit = vi.fn();
    await using screen = await render(canvas({ onEdit }), { container: sizedContainer() });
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
