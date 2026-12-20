// Настройки отображения карты, которые переживают перезапуск.

import { CELL_KINDS } from "@/lib/grid"
import type { ViewOptions } from "@/lib/view"

const KEY = "magic-editor.options"

export const DEFAULT_OPTIONS: ViewOptions = {
  art: true,
  zones: true,
  hiddenKinds: new Set(),
  hiddenClasses: new Set(),
  grid: false,
  coords: true,
}

/** Номера типов из сохранённого файла; всё, чего нет в легенде, отбрасывается. */
function kinds(value: unknown): Set<number> {
  if (!Array.isArray(value)) return new Set()
  return new Set(
    value.filter(
      (kind): kind is number =>
        Number.isInteger(kind) && kind >= 0 && kind < CELL_KINDS.length
    )
  )
}

function classes(value: unknown): Set<string> {
  if (!Array.isArray(value)) return new Set()
  return new Set(
    value.filter((name): name is string => typeof name === "string")
  )
}

/** Разбор сохранённых настроек: битые и незнакомые поля заменяются умолчаниями. */
export function parseOptions(raw: string | null): ViewOptions {
  if (!raw) return DEFAULT_OPTIONS
  let data: Record<string, unknown>
  try {
    data = JSON.parse(raw)
    if (!data || typeof data !== "object" || Array.isArray(data))
      return DEFAULT_OPTIONS
  } catch {
    return DEFAULT_OPTIONS
  }
  return {
    ...data,
    art: typeof data.art === "boolean" ? data.art : DEFAULT_OPTIONS.art,
    zones: typeof data.zones === "boolean" ? data.zones : DEFAULT_OPTIONS.zones,
    hiddenKinds: kinds(data.hiddenKinds),
    hiddenClasses: classes(data.hiddenClasses),
    grid: typeof data.grid === "boolean" ? data.grid : DEFAULT_OPTIONS.grid,
    coords:
      typeof data.coords === "boolean" ? data.coords : DEFAULT_OPTIONS.coords,
  }
}

/** Множества пишутся массивами: в JSON иначе нечего хранить. */
export function serializeOptions(options: ViewOptions) {
  return JSON.stringify({
    ...options,
    hiddenKinds: [...options.hiddenKinds],
    hiddenClasses: [...options.hiddenClasses],
  })
}

export function loadOptions(): ViewOptions {
  try {
    return parseOptions(localStorage.getItem(KEY))
  } catch {
    // Приватный режим или запрет хранилища: работаем на умолчаниях.
    return DEFAULT_OPTIONS
  }
}

export function saveOptions(options: ViewOptions) {
  try {
    const saved = parseOptions(localStorage.getItem(KEY))
    localStorage.setItem(KEY, serializeOptions({ ...saved, ...options }))
  } catch {
    // Настройки не сохранились — это не повод ломать редактор.
  }
}
