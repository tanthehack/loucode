// Turns one inspector edit on a selection into one set of ops per frame (ADR 0036). The ops are
// built on each frame's committed copy, never on an in-gesture preview, so committing the value
// a preview already shows still sends it.
import type { DesignFrameId } from "@t3tools/contracts/designCanvas";
import { isContainedValue, isValidProperty, parseCss } from "@t3tools/design-core/css";
import { groupByFrame } from "@t3tools/design-core/edits";
import type { Declaration, FrameDoc } from "@t3tools/design-core/model";
import { applyFrameOps, type FrameOp } from "@t3tools/design-core/ops";
import * as Result from "effect/Result";

export interface SelectedRef {
  readonly frameId: DesignFrameId;
  readonly nodeId: string;
}

export interface FrameEdit {
  readonly frameId: DesignFrameId;
  readonly ops: ReadonlyArray<FrameOp>;
}

type Build = (
  doc: FrameDoc,
  nodeIds: ReadonlyArray<string>,
) => Result.Result<ReadonlyArray<FrameOp>, { readonly message: string }>;

/** One entry per frame that changes. Fails with the first frame's error. */
export function selectionEdits(
  refs: ReadonlyArray<SelectedRef>,
  docFor: (frameId: DesignFrameId) => FrameDoc | null,
  build: Build,
): Result.Result<ReadonlyArray<FrameEdit>, string> {
  const edits: FrameEdit[] = [];
  for (const [frameId, nodeIds] of groupByFrame(refs)) {
    const doc = docFor(frameId);
    if (!doc) continue;
    const built = build(doc, nodeIds);
    if (Result.isFailure(built)) return Result.fail(built.failure.message);
    if (built.success.length > 0) edits.push({ frameId, ops: built.success });
  }
  return Result.succeed(edits);
}

/** The frames as they'd look with the edits applied, for an in-gesture preview. */
export function previewDocs(
  edits: ReadonlyArray<FrameEdit>,
  docFor: (frameId: DesignFrameId) => FrameDoc | null,
): ReadonlyArray<{ readonly frameId: DesignFrameId; readonly doc: FrameDoc }> {
  return edits.flatMap(({ frameId, ops }) => {
    const doc = docFor(frameId);
    const applied = doc ? applyFrameOps(doc, ops) : null;
    return applied && Result.isSuccess(applied) && applied.success.doc
      ? [{ frameId, doc: applied.success.doc }]
      : [];
  });
}

/** Brackets close and strings end. design-core's containment check allows `calc(1px;`. */
function isBalanced(value: string): boolean {
  let depth = 0;
  let quote: string | null = null;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]!;
    if (char === "\\") index += 1;
    else if (quote !== null) quote = char === quote ? null : quote;
    else if (char === '"' || char === "'") quote = char;
    else if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0 && quote === null;
}

/**
 * A CSS tab block as typed: `property: value;` lines. Comments, nested rules and anything the
 * frame model can't hold are refused, so nothing typed is silently dropped.
 */
export function parseDeclarations(text: string): Result.Result<ReadonlyArray<Declaration>, string> {
  const parsed = parseCss(text);
  if (parsed.unterminated)
    return Result.fail("Something isn't closed: a bracket, quote or comment.");
  const declarations: Declaration[] = [];
  for (const item of parsed.items) {
    if (item.type === "comment") return Result.fail("Comments can't be kept here.");
    if (item.type === "block") return Result.fail("Nested rules belong in the frame file.");
    if (item.type === "other") {
      if (item.raw.trim() === "") continue;
      return Result.fail(`"${item.raw.trim().slice(0, 40)}" isn't a declaration.`);
    }
    const property = item.property.trim();
    const value = item.value.trim();
    if (!isValidProperty(property)) return Result.fail(`"${property}" isn't a CSS property.`);
    if (value === "" || !isContainedValue(value) || !isBalanced(value)) {
      return Result.fail(`The value of ${property} isn't valid.`);
    }
    declarations.push({ property, value });
  }
  return Result.succeed(declarations);
}

/** One line per declaration, as the CSS tab shows a block. */
export const formatDeclarations = (declarations: ReadonlyArray<Declaration>) =>
  declarations.map(({ property, value }) => `${property}: ${value};`).join("\n");
