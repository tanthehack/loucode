import { describe, expect, it } from "vite-plus/test";

import { designUndoKey } from "./undoKeys";

const key = (
  key: string,
  mods: { meta?: boolean; ctrl?: boolean; shift?: boolean; alt?: boolean },
) => ({
  key,
  metaKey: mods.meta ?? false,
  ctrlKey: mods.ctrl ?? false,
  shiftKey: mods.shift ?? false,
  altKey: mods.alt ?? false,
});
const mac = { isMac: true, inPlace: true, editable: false };
const pc = { isMac: false, inPlace: true, editable: false };

describe("designUndoKey", () => {
  it.each([
    ["⌘Z on the Mac", key("z", { meta: true }), mac, "undo"],
    ["⇧⌘Z on the Mac", key("Z", { meta: true, shift: true }), mac, "redo"],
    ["Ctrl+Z off the Mac", key("z", { ctrl: true }), pc, "undo"],
    ["Ctrl+Shift+Z off the Mac", key("z", { ctrl: true, shift: true }), pc, "redo"],
    ["Ctrl+Y off the Mac", key("y", { ctrl: true }), pc, "redo"],
    ["Ctrl+Z on the Mac", key("z", { ctrl: true }), mac, null],
    ["⌥⌘Z", key("z", { meta: true, alt: true }), mac, null],
    ["⌘Z outside the place", key("z", { meta: true }), { ...mac, inPlace: false }, null],
    ["⌘Z while typing in a field", key("z", { meta: true }), { ...mac, editable: true }, null],
  ] as const)("%s", (_name, event, options, expected) => {
    expect(designUndoKey(event, options)).toBe(expected);
  });
});
