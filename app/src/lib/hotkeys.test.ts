import { describe, expect, it } from "vitest"

import { editorShortcut } from "@/lib/hotkeys"

const event = (
  code: string,
  overrides: Partial<Parameters<typeof editorShortcut>[0]> = {}
) => ({
  code,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...overrides,
})

describe("горячие клавиши", () => {
  it.each([
    ["KeyZ", { ctrlKey: true }, "undo"],
    ["KeyZ", { metaKey: true }, "undo"],
    ["KeyZ", { ctrlKey: true, shiftKey: true }, "redo"],
    ["KeyY", { ctrlKey: true }, "redo"],
    ["KeyS", { ctrlKey: true }, "save"],
    ["KeyC", { ctrlKey: true }, "copy-object"],
    ["KeyV", { metaKey: true }, "paste-object"],
    ["KeyB", { ctrlKey: true }, "toggle-rooms"],
    ["KeyJ", { metaKey: true }, "toggle-palette"],
    ["Comma", { ctrlKey: true }, "settings"],
  ] as const)("%s с модификаторами распознаётся", (code, modifiers, command) => {
    expect(editorShortcut(event(code, modifiers))).toBe(command)
  })

  it.each([
    ["Digit1", "cells"],
    ["Numpad2", "tiles"],
    ["Digit3", "subtiles"],
    ["Digit4", "height"],
    ["Digit5", "light"],
    ["Digit6", "objects"],
    ["Numpad7", "sublight"],
  ] as const)("%s выбирает слой %s", (code, layer) => {
    expect(editorShortcut(event(code))).toEqual({ type: "layer", layer })
  })

  it.each([
    ["KeyB", "paint"],
    ["KeyG", "fill"],
    ["KeyE", "erase"],
    ["KeyI", "pick"],
  ] as const)("%s выбирает действие %s", (code, action) => {
    expect(editorShortcut(event(code))).toEqual({ type: "action", action })
  })

  it("использует физический code и не зависит от символа текущей раскладки", () => {
    const ukrainian = { ...event("KeyZ", { ctrlKey: true }), key: "я" }
    const russian = { ...event("KeyB"), key: "и" }
    expect(editorShortcut(ukrainian)).toBe("undo")
    expect(editorShortcut(russian)).toEqual({ type: "action", action: "paint" })
  })

  it("не запускает редакторские команды с Alt", () => {
    expect(editorShortcut(event("KeyZ", { ctrlKey: true, altKey: true }))).toBeNull()
    expect(editorShortcut(event("Digit1", { altKey: true }))).toBeNull()
  })

  it("распознаёт справку, скобки и служебные клавиши", () => {
    expect(editorShortcut(event("F1"))).toBe("hotkeys")
    expect(editorShortcut(event("Slash", { shiftKey: true }))).toBe("hotkeys")
    expect(editorShortcut(event("BracketLeft"))).toBe("decrease-brush")
    expect(editorShortcut(event("BracketRight"))).toBe("increase-brush")
    expect(editorShortcut(event("Escape"))).toBe("escape")
    expect(editorShortcut(event("Delete"))).toBe("delete-object")
    expect(editorShortcut(event("Backspace"))).toBe("delete-object")
  })
})
