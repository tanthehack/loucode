import { describe, expect, it } from "vite-plus/test";

import { commandForKey } from "./canvasCommands";

const key = (key: string, modifiers: Partial<KeyboardEvent> = {}) => ({
  key,
  code: modifiers.code ?? (key.length === 1 ? `Key${key.toUpperCase()}` : key),
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...modifiers,
});

describe("commandForKey", () => {
  it.each([
    [key("Escape"), { kind: "select-parent" }],
    [key("Enter"), { kind: "select-children" }],
    [key("Enter", { shiftKey: true }), { kind: "select-parent" }],
    [key("ArrowUp", { shiftKey: true }), { kind: "nudge", key: "ArrowUp", large: true }],
    [key("Backspace"), { kind: "delete" }],
    [key("π", { altKey: true, code: "KeyP" }), { kind: "toggle-absolute" }],
    [key("d", { metaKey: true }), { kind: "duplicate" }],
    [key("v", { ctrlKey: true }), { kind: "paste" }],
    [key("g", { metaKey: true }), { kind: "wrap" }],
    [key("©", { metaKey: true, altKey: true, code: "KeyG" }), { kind: "wrap" }],
    [key("g", { metaKey: true, shiftKey: true }), { kind: "unwrap" }],
    [key("z", { metaKey: true }), null],
    [key("a"), null],
  ])("%o → %o", (event, expected) => {
    expect(commandForKey(event, true)).toEqual(expected);
  });

  it("only selects when the canvas can't edit", () => {
    expect(commandForKey(key("Escape"), false)).toEqual({ kind: "select-parent" });
    expect(commandForKey(key("Backspace"), false)).toBeNull();
    expect(commandForKey(key("d", { metaKey: true }), false)).toBeNull();
  });
});
