// Frames' side of token edits (ADR 0037): which nodes use a token, so a delete can be refused,
// and the ops that point a frame at a renamed or replacement token.
import type { DesignStyleTarget } from "@t3tools/contracts/designCanvas";

import {
  tokenRefs,
  walkElements,
  type ElementNode,
  type FrameDoc,
  type StyleBlock,
} from "./model.ts";
import type { FrameOp } from "./ops.ts";
import { renameInCss } from "./themeEdits.ts";

const blockText = (block: StyleBlock) =>
  block.declarations
    .map((declaration) => `${declaration.property}: ${declaration.value};`)
    .join("\n");

/** Ids of the nodes whose styles use `name`. CSS kept outside node rules counts for the root. */
export function frameTokenUsage(doc: FrameDoc, name: string): ReadonlyArray<string> {
  const users: string[] = [];
  const uses = (text: string) => tokenRefs(text).includes(name);
  walkElements(doc.root, (element) => {
    const texts = [
      ...element.style.blocks.map(blockText),
      ...element.style.raw,
      element.markup ?? "",
    ];
    if (texts.some(uses)) users.push(element.id);
  });
  if (doc.raw.some(uses) && !users.includes(doc.root.id)) users.unshift(doc.root.id);
  return users;
}

const targetOf = (block: StyleBlock): DesignStyleTarget => ({
  ...(block.breakpoint === null ? {} : { breakpoint: block.breakpoint }),
  ...(block.state === null ? {} : { state: block.state }),
});

/**
 * Ops that write `to` wherever a frame writes `from`: one `replaceStyleBlock` per block that
 * changes, or a single `replaceFrame` when kept CSS or SVG markup mentions it. With
 * `companions`, a rename also takes `--text-xs--line-height` along with `--text-xs`.
 */
export function renameTokenOps(
  doc: FrameDoc,
  from: string,
  to: string,
  companions: boolean,
): ReadonlyArray<FrameOp> {
  const rename = (text: string) => renameInCss(text, from, to, companions);
  const ops: FrameOp[] = [];
  let opaque = doc.raw.some((raw) => rename(raw) !== raw);
  walkElements(doc.root, (element) => {
    if (element.style.raw.some((raw) => rename(raw) !== raw)) opaque = true;
    if (element.markup !== undefined && rename(element.markup) !== element.markup) opaque = true;
    for (const block of element.style.blocks) {
      const declarations = block.declarations.map((declaration) => ({
        property: rename(declaration.property),
        value: rename(declaration.value),
      }));
      if (declarations.some((declaration, index) => blockChanged(declaration, block, index))) {
        ops.push({
          type: "replaceStyleBlock",
          nodeId: element.id,
          target: targetOf(block),
          declarations,
        });
      }
    }
  });
  if (!opaque) return ops;
  const renameElement = (element: ElementNode): ElementNode => ({
    ...element,
    style: {
      blocks: element.style.blocks.map((block) => ({
        ...block,
        declarations: block.declarations.map((declaration) => ({
          property: rename(declaration.property),
          value: rename(declaration.value),
        })),
      })),
      raw: element.style.raw.map(rename),
    },
    ...(element.markup === undefined ? {} : { markup: rename(element.markup) }),
    children: element.children.map((child) =>
      child.kind === "element" ? renameElement(child) : child,
    ),
  });
  return [
    { type: "replaceFrame", doc: { root: renameElement(doc.root), raw: doc.raw.map(rename) } },
  ];
}

const blockChanged = (
  declaration: { readonly property: string; readonly value: string },
  block: StyleBlock,
  index: number,
) =>
  declaration.property !== block.declarations[index]!.property ||
  declaration.value !== block.declarations[index]!.value;
