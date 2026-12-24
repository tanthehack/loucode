import type { DesignNodeId } from "@t3tools/contracts/designCanvas";
import {
  findElement,
  findParent,
  type DesignNode,
  type ElementNode,
} from "@t3tools/design-core/model";
import { textEditability } from "@t3tools/design-core/textEdit";

export type TextTarget =
  | { readonly kind: "edit"; readonly nodeId: DesignNodeId }
  /** The text holds an HTML comment, which an in-place edit would lose (ADR 0036). */
  | { readonly kind: "has-comment" };

const withoutComments = (element: ElementNode): ElementNode => ({
  ...element,
  children: element.children
    .filter((child) => child.kind !== "comment")
    .map((child): DesignNode => (child.kind === "element" ? withoutComments(child) : child)),
});

/**
 * What double-clicking `nodeId` edits: the outermost text block around it, so a bold word opens
 * its whole heading and an icon opens its button's label. Null when there's no text to edit.
 */
export function textTargetOf(root: ElementNode, nodeId: DesignNodeId): TextTarget | null {
  let current = findElement(root, nodeId);
  let target: ElementNode | undefined;
  while (current) {
    const editability = textEditability(current);
    if (editability.editable) target = current;
    else if (
      editability.reason === "comments" &&
      textEditability(withoutComments(current)).editable
    ) {
      return { kind: "has-comment" };
    } else if (target || (editability.reason !== "void" && editability.reason !== "opaque")) {
      // An icon or image climbs to the text around it; a block stops the climb.
      break;
    }
    current = findParent(root, current.id);
  }
  return target ? { kind: "edit", nodeId: target.id } : null;
}
