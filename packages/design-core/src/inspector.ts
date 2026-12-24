// The inspector's view model (ADR 0017): for a selection, a view and an edit target, the
// sections and fields to show, each with its value, where it comes from, and whether it's mixed
// across the selection. The Design tab's controls render this; edits go through edits.ts.
import type { DesignStyleTarget } from "@t3tools/contracts/designCanvas";

import {
  appliesAt,
  blockOf,
  resolveProperty,
  valueStatus,
  type StyleView,
  type ValueStatus,
} from "./cascade.ts";
import { sizingMode, type SizingAxis, type SizingMode } from "./edits.ts";
import {
  compareBlocks,
  findElement,
  holdsNodes,
  isSameTarget,
  type Declaration,
  type ElementNode,
  type FrameDoc,
} from "./model.ts";
import { textEditability } from "./textEdit.ts";

export type SectionKey =
  | "layout"
  | "position"
  | "fill"
  | "stroke"
  | "appearance"
  | "text"
  | "effects";

interface FieldContext {
  /** The selection's `display` at the view, or null when it differs across nodes. */
  readonly display: string | null;
  readonly position: string | null;
}

interface FieldSpec {
  readonly key: string;
  readonly label: string;
  /** What the field reads and writes. A shorthand (`padding`) reads through its longhands. */
  readonly property: string;
  readonly sizing?: SizingAxis;
  readonly show?: (context: FieldContext) => boolean;
}

const isFlex = (context: FieldContext) =>
  context.display === "flex" || context.display === "inline-flex";
const isGrid = (context: FieldContext) =>
  context.display === "grid" || context.display === "inline-grid";
const isPositioned = (context: FieldContext) =>
  context.position !== null && context.position !== "static";

const field = (
  property: string,
  label: string,
  extra: Partial<Omit<FieldSpec, "property" | "label">> = {},
): FieldSpec => ({ key: property, property, label, ...extra });

const SECTIONS: ReadonlyArray<{
  readonly key: SectionKey;
  readonly label: string;
  readonly fields: ReadonlyArray<FieldSpec>;
}> = [
  {
    key: "layout",
    label: "Layout",
    fields: [
      field("display", "Layout"),
      field("flex-direction", "Direction", { show: isFlex }),
      field("flex-wrap", "Wrap", { show: isFlex }),
      field("grid-template-columns", "Columns", { show: isGrid }),
      field("grid-template-rows", "Rows", { show: isGrid }),
      field("align-items", "Align", { show: (c) => isFlex(c) || isGrid(c) }),
      field("justify-content", "Justify", { show: (c) => isFlex(c) || isGrid(c) }),
      field("gap", "Gap", { show: (c) => isFlex(c) || isGrid(c) }),
      field("padding", "Padding"),
    ],
  },
  {
    key: "position",
    label: "Position and size",
    fields: [
      field("position", "Position"),
      field("inset", "Inset", { show: isPositioned }),
      field("width", "W", { sizing: "width" }),
      field("height", "H", { sizing: "height" }),
      field("min-width", "Min W"),
      field("max-width", "Max W"),
      field("min-height", "Min H"),
      field("max-height", "Max H"),
      field("rotate", "Rotation"),
      field("z-index", "Z"),
    ],
  },
  {
    key: "fill",
    label: "Fill",
    fields: [field("background-color", "Fill"), field("background-image", "Image")],
  },
  {
    key: "stroke",
    label: "Stroke",
    fields: [
      field("border-color", "Color"),
      field("border-width", "Width"),
      field("border-style", "Style"),
    ],
  },
  {
    key: "appearance",
    label: "Appearance",
    fields: [
      field("opacity", "Opacity"),
      field("border-radius", "Radius"),
      field("mix-blend-mode", "Blending"),
      field("overflow", "Clip content"),
    ],
  },
  {
    key: "text",
    label: "Text",
    fields: [
      field("font-family", "Font"),
      field("font-size", "Size"),
      field("font-weight", "Weight"),
      field("line-height", "Line height"),
      field("letter-spacing", "Letter spacing"),
      field("color", "Color"),
      field("text-align", "Align"),
      field("text-transform", "Case"),
      field("text-decoration", "Decoration"),
    ],
  },
  {
    key: "effects",
    label: "Effects",
    fields: [
      field("box-shadow", "Shadow"),
      field("filter", "Filter"),
      field("backdrop-filter", "Background blur"),
    ],
  },
];

export interface FieldView {
  readonly key: string;
  readonly label: string;
  readonly property: string;
  /** The value at the view; null when unset, mixed, or written in a form the control can't edit. */
  readonly value: string | null;
  /** The selected nodes have different values. */
  readonly mixed: boolean;
  readonly status: ValueStatus | "mixed";
  /** The block the value comes from, when it's the same for every node. */
  readonly from: DesignStyleTarget | null;
  /** False when it's written in a form the control can't edit; the CSS tab can. */
  readonly editable: boolean;
  /** W and H only: Fixed, Hug or Fill. */
  readonly mode?: SizingMode | "mixed";
}

export interface SectionView {
  readonly key: SectionKey;
  readonly label: string;
  readonly fields: ReadonlyArray<FieldView>;
  /** False shows the section collapsed with its add button (Fill, Stroke, Effects). */
  readonly hasValues: boolean;
}

export interface CssBlockView {
  readonly target: DesignStyleTarget;
  readonly declarations: ReadonlyArray<Declaration>;
  /** Where edits land now. Always listed, even when empty, so Lou can add to it. */
  readonly isTarget: boolean;
}

export interface CssTabView {
  readonly blocks: ReadonlyArray<CssBlockView>;
  /** CSS in the node's rule the model keeps as written (`&::before`, `@supports`): read-only. */
  readonly kept: ReadonlyArray<string>;
}

export interface InspectorView {
  readonly count: number;
  /** False when the pinned target doesn't apply at this view's width, so edits won't show here. */
  readonly targetApplies: boolean;
  readonly sections: ReadonlyArray<SectionView>;
  /** One node only. */
  readonly css: CssTabView | null;
}

export interface InspectedNode {
  readonly doc: FrameDoc;
  readonly nodeId: string;
}

const allSame = <A>(values: ReadonlyArray<A>) =>
  values.every((value) => JSON.stringify(value) === JSON.stringify(values[0]));

const hasText = (element: ElementNode): boolean =>
  element.children.some((child) =>
    child.kind === "text" ? child.value.trim() !== "" : child.kind === "element" && hasText(child),
  );

function fieldView(
  spec: FieldSpec,
  nodes: ReadonlyArray<{ readonly doc: FrameDoc; readonly element: ElementNode }>,
  view: StyleView,
  target: DesignStyleTarget,
): FieldView {
  const resolved = nodes.map(({ element }) => resolveProperty(element.style, spec.property, view));
  const statuses = nodes.map(({ element }) =>
    valueStatus(element.style, spec.property, view, target),
  );
  const values = resolved.map((entry) => entry?.value ?? null);
  const mixed = !allSame(values);
  const froms = resolved.map((entry) => entry?.from ?? null);
  const modes = spec.sizing
    ? nodes.map(({ doc, element }) => sizingMode(doc, element.id, spec.sizing!, view))
    : [];
  return {
    key: spec.key,
    label: spec.label,
    property: spec.property,
    value: mixed ? null : values[0]!,
    mixed,
    status: allSame(statuses) ? statuses[0]! : "mixed",
    from: allSame(froms) ? froms[0]! : null,
    editable: resolved.every((entry) => entry === null || entry.value !== null),
    ...(spec.sizing ? { mode: allSame(modes) ? modes[0]! : ("mixed" as const) } : {}),
  };
}

function cssTab(element: ElementNode, target: DesignStyleTarget): CssTabView {
  const at = blockOf(target);
  const blocks = element.style.blocks.filter((block) => block.declarations.length > 0);
  const withTarget = blocks.some((block) => isSameTarget(block, at.breakpoint, at.state))
    ? blocks
    : [...blocks, { ...at, declarations: [] }];
  return {
    blocks: withTarget.toSorted(compareBlocks).map((block) => ({
      target: {
        ...(block.breakpoint === null ? {} : { breakpoint: block.breakpoint }),
        ...(block.state === null ? {} : { state: block.state }),
      },
      declarations: block.declarations,
      isTarget: isSameTarget(block, at.breakpoint, at.state),
    })),
    kept: element.style.raw,
  };
}

/** The inspector for a selection, possibly across frames. Null when nothing is selected. */
export function inspectorView(
  selection: ReadonlyArray<InspectedNode>,
  view: StyleView,
  target: DesignStyleTarget,
): InspectorView | null {
  const nodes = selection.flatMap(({ doc, nodeId }) => {
    const element = findElement(doc.root, nodeId);
    return element ? [{ doc, element }] : [];
  });
  if (nodes.length === 0) return null;
  const shared = (property: string) => {
    const values = nodes.map(
      ({ element }) => resolveProperty(element.style, property, view)?.value?.toLowerCase() ?? null,
    );
    return allSame(values) ? values[0]! : null;
  };
  const context: FieldContext = { display: shared("display"), position: shared("position") };
  const sections = SECTIONS.filter(
    (section) =>
      (section.key !== "layout" || nodes.every(({ element }) => holdsNodes(element))) &&
      (section.key !== "text" ||
        nodes.every(({ element }) => textEditability(element).editable && hasText(element))),
  ).map((section) => {
    const fields = section.fields
      .filter((spec) => spec.show?.(context) ?? true)
      .map((spec) => fieldView(spec, nodes, view, target));
    return {
      key: section.key,
      label: section.label,
      fields,
      hasValues: fields.some((entry) => entry.status !== "unset"),
    };
  });
  return {
    count: nodes.length,
    targetApplies: appliesAt(blockOf(target), view),
    sections,
    css: nodes.length === 1 ? cssTab(nodes[0]!.element, target) : null,
  };
}
