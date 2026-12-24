import type { DesignStyleTarget } from "@t3tools/contracts/designCanvas";
import { emitNodeRule } from "@t3tools/design-core/css";
import {
  compareBlocks,
  findElement,
  type FrameDoc,
  type StyleBlock,
} from "@t3tools/design-core/model";
import { HashIcon } from "lucide-react";

import { Tabs, TabsList, TabsPanel, TabsTab } from "../../components/ui/tabs";
import { useDesignSelectionStore, type DesignNodeRef } from "./selectionStore";

/** "Base", "≥768px :hover": where a style block applies. */
function styleTargetLabel(target: Pick<StyleBlock, "breakpoint" | "state"> | DesignStyleTarget) {
  const breakpoint = target.breakpoint ?? null;
  const state = target.state ?? null;
  if (breakpoint === null && state === null) return "Base";
  return [breakpoint === null ? null : `≥${breakpoint}px`, state === null ? null : `:${state}`]
    .filter(Boolean)
    .join(" ");
}

/**
 * Step 0's inspector: read-only. It shows the selected node's id, tag and style blocks; editing
 * arrives with the inspector controls (ADR 0017).
 */
export function InspectorPanel(props: {
  readonly docForFrame: (frameId: DesignNodeRef["frameId"]) => FrameDoc | null;
}) {
  const nodes = useDesignSelectionStore((state) => state.nodes);
  const target = useDesignSelectionStore((state) => state.target);
  const ref = nodes.length === 1 ? nodes[0]! : null;
  const doc = ref ? props.docForFrame(ref.frameId) : null;
  const element = ref && doc ? findElement(doc.root, ref.nodeId) : undefined;
  const blocks = element
    ? element.style.blocks.filter((block) => block.declarations.length > 0).toSorted(compareBlocks)
    : [];

  return (
    <Tabs defaultValue="design" className="flex min-h-0 flex-1 flex-col">
      <div className="px-2 pt-2">
        <TabsList className="w-full">
          <TabsTab value="design">Design</TabsTab>
          <TabsTab value="prototype" disabled>
            Prototype
          </TabsTab>
          <TabsTab value="css">CSS</TabsTab>
        </TabsList>
      </div>
      {element === undefined ? (
        <p className="p-3 text-meta text-muted-foreground">
          {nodes.length > 1
            ? `${nodes.length} layers selected.`
            : "Select a layer to see its styles."}
        </p>
      ) : (
        <>
          <div className="mx-2 mt-2 flex h-8 items-center gap-2 rounded-control bg-field px-2 text-label">
            <HashIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-strong-foreground">{element.id}</span>
            <span className="shrink-0 font-mono text-caption text-dim-foreground">
              {`<${element.tag}>`}
            </span>
            <span className="shrink-0 text-caption text-muted-foreground">
              {styleTargetLabel(target)}
            </span>
          </div>
          <TabsPanel value="design" className="min-h-0 flex-1 overflow-y-auto">
            <div className="p-2">
              {blocks.length === 0 ? (
                <p className="px-1 text-meta text-muted-foreground">No styles on this layer.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {blocks.map((block) => (
                    <section key={styleTargetLabel(block)} className="flex flex-col gap-1">
                      <h4 className="px-1 text-label text-strong-foreground">
                        {styleTargetLabel(block)}
                      </h4>
                      <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-x-2 gap-y-1 px-1 text-meta">
                        {block.declarations.map((declaration) => (
                          <div
                            key={`${declaration.property}:${declaration.value}`}
                            className="contents"
                          >
                            <dt className="truncate text-muted-foreground">
                              {declaration.property}
                            </dt>
                            <dd className="truncate font-mono text-foreground">
                              {declaration.value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ))}
                </div>
              )}
            </div>
          </TabsPanel>
          <TabsPanel value="css" className="min-h-0 flex-1 overflow-auto">
            <div className="p-2">
              <pre className="whitespace-pre-wrap font-mono text-caption text-foreground">
                {emitNodeRule(element.id, element.style) ?? "No styles on this layer."}
              </pre>
            </div>
          </TabsPanel>
        </>
      )}
    </Tabs>
  );
}
