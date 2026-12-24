// The in-place editor's ProseMirror document (ADR 0014) and its round trip to design-core's
// `TextDraft`. Inline elements are one mark type, so marks keep the file's nesting order and
// each element keeps its id; the draft is rebuilt with the longest runs outermost.
import { findElement, type ElementNode } from "@t3tools/design-core/model";
import { textDraftOf, type TextDraft, type TextDraftNode } from "@t3tools/design-core/textEdit";
import { type Mark, type Node as ProseMirrorNode, Schema } from "@tiptap/pm/model";
import type { Command } from "@tiptap/pm/state";

import { isSafeAttribute } from "../frameDom";

const renderedAttributes = (id: string | null, attributes: { readonly [name: string]: string }) => {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(attributes)) {
    if (isSafeAttribute(name, value)) out[name] = value;
  }
  if (id !== null) out["data-id"] = id;
  return out;
};

export const textSchema = new Schema({
  nodes: {
    doc: { content: "inline*" },
    text: { group: "inline" },
    hard_break: {
      group: "inline",
      inline: true,
      selectable: false,
      attrs: { id: { default: null } },
      parseDOM: [{ tag: "br" }],
      toDOM: (node) => ["br", renderedAttributes(node.attrs.id, {})],
    },
    /** An icon or image inside the text: drawn as the frame drew it, moved as one piece. */
    atom: {
      group: "inline",
      inline: true,
      atom: true,
      attrs: { id: {} },
      toDOM: (node) => ["span", { "data-id": node.attrs.id }],
    },
  },
  marks: {
    inline: {
      // Several inline elements nest, as `<strong><em>` does, so marks of this type stack.
      excludes: "",
      /** `attributes` only draws the element while editing; a commit keeps the file's own. */
      attrs: { tag: {}, id: { default: null }, attributes: { default: {} } },
      toDOM: (mark) => [
        mark.attrs.tag,
        renderedAttributes(mark.attrs.id, mark.attrs.attributes),
        0,
      ],
    },
  },
});

/** The document the editor opens on `element`, from `textDraftOf`. */
export function textDocOf(element: ElementNode): ProseMirrorNode {
  const inline: ProseMirrorNode[] = [];
  const visit = (nodes: TextDraft, marks: ReadonlyArray<Mark>) => {
    for (const node of nodes) {
      switch (node.kind) {
        case "text":
          if (node.value !== "") inline.push(textSchema.text(node.value, marks));
          break;
        case "break":
          inline.push(textSchema.nodes.hard_break.create({ id: node.id ?? null }, null, marks));
          break;
        case "atom":
          inline.push(textSchema.nodes.atom.create({ id: node.id }, null, marks));
          break;
        case "mark": {
          const source = node.id === undefined ? undefined : findElement(element, node.id);
          const mark = textSchema.marks.inline.create({
            tag: node.tag,
            id: node.id ?? null,
            attributes: source?.attributes ?? {},
          });
          visit(node.children, [...marks, mark]);
          break;
        }
      }
    }
  };
  visit(textDraftOf(element), []);
  return textSchema.nodes.doc.create(null, inline);
}

/** The draft to commit. Of marks opening at one place, the longest run goes outside. */
export function textDraftOfDoc(doc: ProseMirrorNode): TextDraft {
  const items: ProseMirrorNode[] = [];
  doc.forEach((child) => {
    items.push(child);
  });
  const runEnd = (start: number, end: number, mark: Mark) => {
    let index = start;
    while (index < end && mark.isInSet(items[index]!.marks)) index += 1;
    return index;
  };
  const leaf = (node: ProseMirrorNode): TextDraftNode =>
    node.isText
      ? { kind: "text", value: node.text ?? "" }
      : node.type === textSchema.nodes.atom
        ? { kind: "atom", id: node.attrs.id }
        : node.attrs.id === null
          ? { kind: "break" }
          : { kind: "break", id: node.attrs.id };
  const build = (start: number, end: number, open: ReadonlyArray<Mark>): TextDraftNode[] => {
    const out: TextDraftNode[] = [];
    let index = start;
    while (index < end) {
      const node = items[index]!;
      const pending = node.marks.filter((mark) => !mark.isInSet(open));
      if (pending.length === 0) {
        out.push(leaf(node));
        index += 1;
        continue;
      }
      let best = pending[0]!;
      let bestEnd = runEnd(index, end, best);
      for (const mark of pending.slice(1)) {
        const markEnd = runEnd(index, end, mark);
        if (markEnd > bestEnd) [best, bestEnd] = [mark, markEnd];
      }
      const children = build(index, bestEnd, [...open, best]);
      out.push(
        best.attrs.id === null
          ? { kind: "mark", tag: best.attrs.tag, children }
          : { kind: "mark", tag: best.attrs.tag, id: best.attrs.id, children },
      );
      index = bestEnd;
    }
    return out;
  };
  return build(0, items.length, []);
}

const TAG_ALIASES = { strong: ["strong", "b"], em: ["em", "i"] } as const;

/** ⌘B / ⌘I: writes `<strong>` / `<em>`, and removes them (or `<b>` / `<i>`) when all is already. */
export function toggleInlineTag(tag: keyof typeof TAG_ALIASES): Command {
  const aliases: ReadonlyArray<string> = TAG_ALIASES[tag];
  const type = textSchema.marks.inline;
  const matches = (mark: Mark) => mark.type === type && aliases.includes(mark.attrs.tag);
  return (state, dispatch) => {
    const { from, to, empty, $from } = state.selection;
    if (empty) {
      const marks = state.storedMarks ?? $from.marks();
      const next = marks.some(matches)
        ? marks.filter((mark) => !matches(mark))
        : type.create({ tag }).addToSet(marks);
      dispatch?.(state.tr.setStoredMarks(next));
      return true;
    }
    let all = true;
    state.doc.nodesBetween(from, to, (node) => {
      if (node.isInline && !node.marks.some(matches)) all = false;
    });
    const tr = state.tr;
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (!node.isInline) return;
      const start = Math.max(pos, from);
      const end = Math.min(pos + node.nodeSize, to);
      if (all) for (const mark of node.marks.filter(matches)) tr.removeMark(start, end, mark);
      else if (!node.marks.some(matches)) tr.addMark(start, end, type.create({ tag }));
    });
    dispatch?.(tr);
    return true;
  };
}
