import type { DesignPageId } from "@t3tools/contracts/designCanvas";
import {
  ChevronRightIcon,
  HashIcon,
  ImageIcon,
  PaletteIcon,
  PenToolIcon,
  SquareIcon,
  TypeIcon,
} from "lucide-react";
import { useState } from "react";

import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import type { DesignCanvasPage } from "./canvasStore";
import {
  buildLayerRows,
  type LayerKind,
  type LayerOpenState,
  type LayerRow,
  type LayerTreeFrame,
} from "./layerTree";
import { useDesignSelectionStore } from "./selectionStore";

const KIND_ICON: Record<LayerKind, typeof HashIcon> = {
  frame: HashIcon,
  stack: HashIcon,
  box: SquareIcon,
  text: TypeIcon,
  image: ImageIcon,
  vector: PenToolIcon,
};

const SECTION_LABEL_CLASS = "px-2 text-caption text-dim-foreground";

/** The Layers tab: the page list from pages.json, then the current page's frame and node tree. */
export function LayersPanel(props: {
  readonly pages: ReadonlyArray<DesignCanvasPage>;
  readonly currentPageId: DesignPageId | null;
  readonly frames: ReadonlyArray<LayerTreeFrame>;
  readonly onSelectPage: (pageId: DesignPageId) => void;
  /** The Tokens view replaces the canvas while it's open (ADR 0037). */
  readonly tokensOpen: boolean;
  readonly onTokensOpenChange: (open: boolean) => void;
}) {
  const selection = useDesignSelectionStore((state) =>
    state.pageId === props.currentPageId ? state.nodes : null,
  );
  const select = useDesignSelectionStore((state) => state.select);
  const [open, setOpen] = useState<LayerOpenState>({});
  const rows = buildLayerRows({ frames: props.frames, selection: selection ?? [], open });

  const toggle = (row: LayerRow) =>
    setOpen((current) => ({ ...current, [row.key]: !row.expanded }));
  const choose = (row: LayerRow, additive: boolean) => {
    if (props.currentPageId === null || row.nodeId === "") return;
    props.onTokensOpenChange(false);
    select(props.currentPageId, { frameId: row.frameId, nodeId: row.nodeId }, { additive });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 pt-1 pb-3">
      <Button
        variant="ghost"
        size="sm"
        aria-pressed={props.tokensOpen}
        className="w-full justify-start"
        onClick={() => props.onTokensOpenChange(!props.tokensOpen)}
      >
        <PaletteIcon aria-hidden />
        <span className="min-w-0 flex-1 truncate text-start">Tokens</span>
      </Button>
      <section aria-label="Pages" className="flex flex-col gap-1">
        <h3 className={SECTION_LABEL_CLASS}>Pages</h3>
        <ul className="flex flex-col">
          {props.pages.map((page) => {
            const current = !props.tokensOpen && page.pageId === props.currentPageId;
            return (
              <li key={page.pageId}>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-current={current ? "page" : undefined}
                  aria-pressed={current}
                  className="w-full justify-start"
                  onClick={() => props.onSelectPage(page.pageId)}
                >
                  <span className="min-w-0 flex-1 truncate text-start">{page.name}</span>
                  <span className="shrink-0 font-mono text-caption text-dim-foreground">
                    {page.pageId}
                  </span>
                </Button>
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-label="Layers" className="flex flex-col gap-1">
        <h3 className={SECTION_LABEL_CLASS}>Layers</h3>
        {rows.length === 0 ? (
          <p className="px-2 text-meta text-muted-foreground">This page has no frames yet.</p>
        ) : (
          <div role="tree" aria-label="Layers" className="flex flex-col">
            {rows.map((row) => (
              <LayerTreeRow key={row.key} row={row} onToggle={toggle} onSelect={choose} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function LayerTreeRow(props: {
  readonly row: LayerRow;
  readonly onToggle: (row: LayerRow) => void;
  readonly onSelect: (row: LayerRow, additive: boolean) => void;
}) {
  const { row } = props;
  const Icon = KIND_ICON[row.kind];
  return (
    <div
      role="treeitem"
      aria-level={row.depth + 1}
      aria-selected={row.selected}
      aria-expanded={row.hasChildren ? row.expanded : undefined}
      tabIndex={-1}
      className={cn(
        "group/layer flex h-7 cursor-default select-none items-center gap-1 rounded-row pr-2 text-label text-foreground hover:surface-ghost-hover",
        row.selected && "surface-selected text-strong-foreground",
      )}
      // Indent per level; computed at runtime.
      style={{ paddingInlineStart: `${row.depth * 14 + 2}px` }}
      onClick={(event) => props.onSelect(row, event.shiftKey || event.metaKey)}
    >
      <span className="flex size-4 shrink-0 items-center justify-center">
        {row.hasChildren ? (
          <Button
            variant="ghost-muted"
            size="icon-micro"
            tabIndex={-1}
            aria-label={row.expanded ? `Collapse ${row.label}` : `Expand ${row.label}`}
            onClick={(event) => {
              event.stopPropagation();
              props.onToggle(row);
            }}
          >
            <ChevronRightIcon
              aria-hidden
              className={cn("transition-transform", row.expanded && "rotate-90")}
            />
          </Button>
        ) : null}
      </span>
      <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{row.label}</span>
    </div>
  );
}
