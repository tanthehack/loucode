import type { DesignGetSelectionResult } from "@t3tools/contracts/designCanvas";
import { findElement } from "@t3tools/design-core/model";
import { applyFrameOps, setTextOps } from "@t3tools/design-core/ops";
import * as Result from "effect/Result";
import { useRef, useState } from "react";

import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Text } from "../../components/ui/text";
import type { DesignCanvasEdit, DesignCanvasHandle } from "./CanvasController";
import type { DesignFrameEdit } from "./canvasGestures";
import { DesignCanvas } from "./DesignCanvas";
import { FIXTURE_FRAMES, FIXTURE_PAGE, FIXTURE_PAGE_ID, FIXTURE_TOKENS } from "./fixture";

const TITLES = ["Plan your week", "Protect your mornings", "Ship the hard thing first"];

/** The design canvas on a sample page, for the dev-only design system catalog. */
export function DesignCanvasShowcase() {
  const canvas = useRef<DesignCanvasHandle>(null);
  const [frames, setFrames] = useState(FIXTURE_FRAMES);
  const [page, setPage] = useState(FIXTURE_PAGE);
  const [selection, setSelection] = useState<DesignGetSelectionResult | null>(null);

  // Replaces one frame's entry, as a server update would; the other frames keep their DOM.
  const retitle = () => {
    const entry = frames.get("welcome");
    const title = entry?.doc ? findElement(entry.doc.root, "title") : undefined;
    if (!entry?.doc || !title) return;
    const current = TITLES.indexOf(
      title.children[0]?.kind === "text" ? title.children[0].value : "",
    );
    const next = applyFrameOps(
      entry.doc,
      setTextOps(title, TITLES[(current + 1) % TITLES.length]!),
    );
    if (Result.isFailure(next)) return;
    setFrames(
      new Map(frames).set("welcome", { doc: next.success.doc, revision: entry.revision + 1 }),
    );
  };

  // Edits apply locally here: the catalog has no server, and nothing is saved.
  const applyEdit = (edit: DesignCanvasEdit) => {
    const entry = frames.get(edit.frameId);
    const next = entry?.doc ? applyFrameOps(entry.doc, edit.ops) : null;
    if (!entry || !next || Result.isFailure(next)) return;
    setFrames(
      new Map(frames).set(edit.frameId, { doc: next.success.doc, revision: entry.revision + 1 }),
    );
  };
  const applyFrameEdit = ({ frameId, ...change }: DesignFrameEdit) =>
    setPage({
      ...page,
      frames: page.frames.map((frame) => (frame.id === frameId ? { ...frame, ...change } : frame)),
    });

  return (
    <section id="design-canvas" className="flex scroll-mt-6 flex-col gap-6">
      <div className="flex max-w-3xl flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <Text variant="title" tone="strong" render={<h2 />}>
            Design canvas
          </Text>
          <Badge variant="secondary">Step 1</Badge>
        </div>
        <Text variant="body" tone="muted" render={<p />}>
          Frames from a sample page, each in its own shadow root. Scroll or space-drag to pan, pinch
          or ⌘-scroll to zoom, ⌘0 to fit, ⌘1 for 100%. Click to select (⌘ for the deepest node,
          double-click to step in, Escape to step out), drag to move or reorder, drag a label to
          move a frame, + on a label to add a width. Edits stay on this page.
        </Text>
      </div>
      <div className="h-[560px] overflow-hidden rounded-lg border border-border">
        <DesignCanvas
          ref={canvas}
          pageId={FIXTURE_PAGE_ID}
          page={page}
          frames={frames}
          tokens={FIXTURE_TOKENS}
          onEdit={applyEdit}
          onFrameEdit={applyFrameEdit}
          onSelectionChange={() => setSelection(canvas.current?.describeSelection() ?? null)}
        />
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <Button variant="secondary" size="compact" onClick={retitle}>
          Change the Welcome title
        </Button>
        <Button variant="ghost" size="compact" onClick={() => canvas.current?.zoomToFit()}>
          Fit
        </Button>
        <Text variant="caption" tone="muted" mono render={<pre />}>
          {selection ? JSON.stringify(selection, null, 2) : "Nothing selected"}
        </Text>
      </div>
    </section>
  );
}
