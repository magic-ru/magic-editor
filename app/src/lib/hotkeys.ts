import type { Action, Layer } from "@/lib/tools"

export type EditorShortcut =
  | "hotkeys"
  | "settings"
  | "undo"
  | "redo"
  | "save"
  | "copy-object"
  | "paste-object"
  | "toggle-rooms"
  | "toggle-palette"
  | "escape"
  | "delete-object"
  | "decrease-brush"
  | "increase-brush"
  | { type: "layer"; layer: Layer }
  | { type: "action"; action: Action }

type ShortcutEvent = Pick<
  KeyboardEvent,
  "code" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey"
>

const LAYERS: Record<string, Layer> = {
  Digit1: "cells",
  Numpad1: "cells",
  Digit2: "tiles",
  Numpad2: "tiles",
  Digit3: "subtiles",
  Numpad3: "subtiles",
  Digit4: "height",
  Numpad4: "height",
  Digit5: "light",
  Numpad5: "light",
  Digit6: "objects",
  Numpad6: "objects",
  Digit7: "sublight",
  Numpad7: "sublight",
}

const ACTIONS: Record<string, Action> = {
  KeyB: "paint",
  KeyG: "fill",
  KeyE: "erase",
  KeyI: "pick",
}

/**
 * Распознаёт команды по физической клавише (`code`), а не введённому символу
 * (`key`), поэтому смена раскладки не ломает горячие клавиши.
 */
export function editorShortcut(event: ShortcutEvent): EditorShortcut | null {
  if (event.altKey) return null
  const primary = event.ctrlKey || event.metaKey

  if (primary) {
    switch (event.code) {
      case "Comma":
        return "settings"
      case "KeyZ":
        return event.shiftKey ? "redo" : "undo"
      case "KeyY":
        return "redo"
      case "KeyS":
        return "save"
      case "KeyC":
        return "copy-object"
      case "KeyV":
        return "paste-object"
      case "KeyB":
        return "toggle-rooms"
      case "KeyJ":
        return "toggle-palette"
      default:
        return null
    }
  }

  if (event.code === "F1" || (event.code === "Slash" && event.shiftKey))
    return "hotkeys"
  if (event.code === "Escape") return "escape"
  if (event.code === "Delete" || event.code === "Backspace")
    return "delete-object"
  if (event.code === "BracketLeft") return "decrease-brush"
  if (event.code === "BracketRight") return "increase-brush"

  const layer = LAYERS[event.code]
  if (layer) return { type: "layer", layer }
  const action = ACTIONS[event.code]
  return action ? { type: "action", action } : null
}
