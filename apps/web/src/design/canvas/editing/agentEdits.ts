// The violet "agent edited" dot (ADR 0036): which properties the latest agent turn changed on
// each node. It's derived from the server's change stream by diffing each frame before and
// after, so it lives only as long as the place is open.
import type { DesignFrameChange } from "@t3tools/contracts";
import { SHORTHANDS, shorthandOf } from "@t3tools/design-core/cascade";
import { walkElements, type ElementNode, type FrameDoc } from "@t3tools/design-core/model";

export interface NodeAgentMark {
  readonly turnId: string;
  /** CSS properties as the file names them (`padding`, `padding-top`, `background`). */
  readonly properties: ReadonlyArray<string>;
}

/** By frame key, then node id. */
export type AgentMarks = Readonly<Record<string, Readonly<Record<string, NodeAgentMark>>>>;

export const NO_AGENT_MARKS: AgentMarks = {};

function declaredValues(element: ElementNode): Map<string, string> {
  const values = new Map<string, string>();
  for (const block of element.style.blocks) {
    for (const declaration of block.declarations) {
      values.set(
        `${block.breakpoint ?? ""}|${block.state ?? ""}|${declaration.property}`,
        declaration.value,
      );
    }
  }
  return values;
}

const elementsById = (doc: FrameDoc | null) => {
  const byId = new Map<string, ElementNode>();
  if (doc) walkElements(doc.root, (element) => void byId.set(element.id, element));
  return byId;
};

/** The properties whose value changed in any block, by node. A new node counts all of its own. */
function changedProperties(
  before: FrameDoc | null,
  after: FrameDoc | null,
): ReadonlyMap<string, ReadonlySet<string>> {
  const old = elementsById(before);
  const changed = new Map<string, Set<string>>();
  for (const [id, element] of elementsById(after)) {
    const now = declaredValues(element);
    const was = old.has(id) ? declaredValues(old.get(id)!) : new Map<string, string>();
    const properties = new Set<string>();
    for (const key of new Set([...now.keys(), ...was.keys()])) {
      if (now.get(key) !== was.get(key)) properties.add(key.slice(key.lastIndexOf("|") + 1));
    }
    if (properties.size > 0) changed.set(id, properties);
  }
  return changed;
}

/** A property with its shorthand and longhands: an edit to `padding-top` touches `padding`. */
function propertyFamily(property: string): ReadonlySet<string> {
  const shorthand = shorthandOf(property);
  return new Set([
    property,
    ...(SHORTHANDS[property]?.longhands ?? []),
    ...(shorthand === undefined ? [] : [shorthand, ...SHORTHANDS[shorthand]!.longhands]),
  ]);
}

const overlaps = (a: string, b: string) => propertyFamily(a).has(b);

/** W and H also change when Fill or Hug rewrites the flex or self-alignment beside them. */
const SIZING_COMPANIONS = ["flex", "flex-grow", "flex-basis", "align-self", "justify-self"];

/** Whether a field shows the dot for one node. */
export function isAgentEdited(
  mark: NodeAgentMark | undefined,
  property: string,
  options: { readonly sizing?: boolean } = {},
): boolean {
  if (!mark) return false;
  const fields = options.sizing ? [property, ...SIZING_COMPANIONS] : [property];
  return mark.properties.some((marked) => fields.some((field) => overlaps(field, marked)));
}

/**
 * The marks after one frame change. An agent's edit (or redo) marks what it changed, replacing
 * an earlier turn's marks on the same node; Lou's changes clear the fields they touch; undoing
 * an agent turn clears that turn's marks. Nodes that are gone lose their marks.
 */
export function nextAgentMarks(
  marks: AgentMarks,
  frameKey: string,
  before: FrameDoc | null,
  after: FrameDoc | null,
  change: DesignFrameChange,
): AgentMarks {
  const current = marks[frameKey] ?? {};
  const present = elementsById(after);
  const frame: Record<string, NodeAgentMark> = {};
  for (const [nodeId, mark] of Object.entries(current)) {
    if (present.has(nodeId)) frame[nodeId] = mark;
  }
  const changed = changedProperties(before, after);
  const turnId = change.turnId ?? "";

  if (change.actor === "agent" && change.kind === "undo") {
    for (const [nodeId, mark] of Object.entries(frame)) {
      if (mark.turnId === turnId) delete frame[nodeId];
    }
  } else if (change.actor === "agent") {
    for (const [nodeId, properties] of changed) {
      const existing = frame[nodeId];
      frame[nodeId] = {
        turnId,
        properties:
          existing?.turnId === turnId
            ? [...new Set([...existing.properties, ...properties])]
            : [...properties],
      };
    }
  } else {
    for (const [nodeId, properties] of changed) {
      const existing = frame[nodeId];
      if (!existing) continue;
      const kept = existing.properties.filter(
        (marked) => ![...properties].some((property) => overlaps(property, marked)),
      );
      if (kept.length === 0) delete frame[nodeId];
      else frame[nodeId] = { ...existing, properties: kept };
    }
  }

  const { [frameKey]: _previous, ...others } = marks;
  return Object.keys(frame).length === 0 ? others : { ...others, [frameKey]: frame };
}
