// Modes on frames and elements (ADR 0037). A mode is the theme's own class or attribute, so
// setting one writes that class or attribute on the element with a step 0 `setAttributes` op;
// a frame's mode is its root element's. Nodes inherit modes from their ancestors, as CSS does.
import type {
  DesignModeGroupKey,
  DesignModeKey,
  DesignNodeId,
} from "@t3tools/contracts/designCanvas";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { findElement, type ElementNode, type FrameDoc } from "./model.ts";
import type { FrameOp } from "./ops.ts";
import { conditionOfModeKey, findMode, type Theme, type ThemeModeGroup } from "./theme.ts";

export class ModeEditError extends Schema.TaggedError<ModeEditError>()("ModeEditError", {
  reason: Schema.Literals(["node-missing", "mode-missing", "group-missing", "not-settable"]),
  subject: Schema.String,
}) {
  override get message(): string {
    return `Can't set the mode: ${this.reason} (${this.subject}).`;
  }
}

const classesOf = (element: ElementNode) =>
  (element.attributes.class ?? "").split(/\s+/).filter(Boolean);

/** The mode of a group an element sets itself, or null. */
function ownMode(element: ElementNode, group: ThemeModeGroup): DesignModeKey | null {
  if (group.kind === "class") {
    return group.modes.find((mode) => classesOf(element).includes(mode.label))?.key ?? null;
  }
  if (group.attribute === null) return null;
  const value = element.attributes[group.attribute];
  return group.modes.find((mode) => mode.label === value)?.key ?? null;
}

export interface NodeMode {
  readonly group: DesignModeGroupKey;
  /** The mode that applies; null is the base. */
  readonly mode: DesignModeKey | null;
  /** The node that sets it: the node itself, an ancestor, or null for the base. */
  readonly from: DesignNodeId | null;
  /**
   * False when an ancestor sets a mode of this group: the theme has no scope that brings the
   * base back inside it, so the menu can't offer the base here.
   */
  readonly baseAvailable: boolean;
}

/** Root first, ending with the node; undefined when the node isn't in the frame. */
function pathTo(root: ElementNode, id: string): ReadonlyArray<ElementNode> | undefined {
  if (root.id === id) return [root];
  for (const child of root.children) {
    if (child.kind !== "element") continue;
    const path = pathTo(child, id);
    if (path) return [root, ...path];
  }
  return undefined;
}

/** For each group an element can set (class and attribute groups), the mode that applies to a node. */
export function nodeModes(
  doc: FrameDoc,
  nodeId: string,
  theme: Theme,
): ReadonlyArray<NodeMode> | undefined {
  const path = pathTo(doc.root, nodeId);
  if (path === undefined) return undefined;
  return theme.groups
    .filter((group) => group.kind !== "media")
    .map((group) => {
      const setter = path.findLast((element) => ownMode(element, group) !== null);
      const ancestorSets = path.slice(0, -1).some((element) => ownMode(element, group) !== null);
      return {
        group: group.key,
        mode: setter === undefined ? null : ownMode(setter, group),
        from: setter?.id ?? null,
        baseAvailable: !ancestorSets,
      };
    });
}

/**
 * Ops that put modes on a node (`set`) and take groups off it (`clear`), so it follows its
 * parent again. Setting a mode replaces the other modes of its group on that node. No ops when
 * nothing changes.
 */
export function setModesOps(
  doc: FrameDoc,
  nodeId: string,
  theme: Theme,
  change: {
    readonly set?: ReadonlyArray<DesignModeKey>;
    readonly clear?: ReadonlyArray<DesignModeGroupKey>;
  },
): Result.Result<ReadonlyArray<FrameOp>, ModeEditError> {
  const element = findElement(doc.root, nodeId);
  if (element === undefined)
    return Result.fail(new ModeEditError({ reason: "node-missing", subject: nodeId }));
  let classes = classesOf(element);
  const attributes: Record<string, string | null> = {};
  for (const key of change.clear ?? []) {
    const group = theme.groups.find((candidate) => candidate.key === key);
    if (group === undefined)
      return Result.fail(new ModeEditError({ reason: "group-missing", subject: key }));
    if (group.kind === "class")
      classes = classes.filter((name) => !group.modes.some((mode) => mode.label === name));
    else if (group.attribute !== null && Object.hasOwn(element.attributes, group.attribute))
      attributes[group.attribute] = null;
  }
  for (const key of change.set ?? []) {
    const mode = findMode(theme, key);
    const condition = conditionOfModeKey(key);
    if (mode === undefined)
      return Result.fail(new ModeEditError({ reason: "mode-missing", subject: key }));
    if (condition === null)
      return Result.fail(new ModeEditError({ reason: "not-settable", subject: key }));
    if (condition.kind === "class") {
      if (!classes.includes(condition.name)) classes = [...classes, condition.name];
    } else if (element.attributes[condition.attribute] !== condition.value) {
      attributes[condition.attribute] = condition.value;
    }
  }
  const before = element.attributes.class ?? null;
  const after = classes.length === 0 ? null : classes.join(" ");
  if (after !== (before === null ? null : classesOf(element).join(" "))) attributes.class = after;
  return Result.succeed(
    Object.keys(attributes).length === 0
      ? []
      : [{ type: "setAttributes", nodeId, set: attributes }],
  );
}
