import type { EntityAttributes } from "../entity-editor-types"

export type LootCollection = "subitems" | "subgroups"
export type LootIssue = { path: string; message: string }
export type LootNumberStorage = "string" | "number"
export type LootNumberDraft = { text: string; value: number | string }
export type LootPickerSnapshot = { source: string }

export const lootIdField = (field: LootCollection) =>
  field === "subitems" ? "item_id" : "group_id"

export const lootObject = (value: unknown): EntityAttributes | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as EntityAttributes)
    : null

export const lootHas = (value: EntityAttributes, field: string) =>
  Object.hasOwn(value, field)

export const lootValue = (
  attributes: EntityAttributes,
  effective: EntityAttributes,
  field: string
): unknown =>
  lootHas(attributes, field) ? attributes[field] : effective[field]

export const lootText = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value) : ""

export const lootDisplay = (value: unknown): string =>
  value === undefined ? "поле отсутствует" : JSON.stringify(value, null, 2)

export function lootNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  if (typeof value !== "string") return null
  const text = value.trim()
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return null
  const number = Number(text)
  return Number.isFinite(number) ? number : null
}

export const lootNumberStorage = (value: unknown): LootNumberStorage =>
  typeof value === "string" ? "string" : "number"

export function lootEditedNumber(
  text: string,
  storage: LootNumberStorage
): number | string {
  const number = lootNumber(text)
  return storage === "number" && number !== null ? number : text
}

export const lootNumberDraftText = (
  value: unknown,
  draft: LootNumberDraft | null
): string =>
  draft && Object.is(value, draft.value) ? draft.text : lootText(value)

export function lootReferenceId(value: unknown): string | null {
  const number = lootNumber(value)
  return number !== null && Number.isSafeInteger(number) && number > 0
    ? String(number)
    : null
}

export function lootSelectedId(previous: unknown, id: string): number | string {
  const number = lootNumber(id)
  return typeof previous === "number" && number !== null ? number : id
}

export const lootSet = (
  attributes: EntityAttributes,
  field: string,
  value: unknown
): EntityAttributes => ({ ...attributes, [field]: value })

function lootUnset(
  attributes: EntityAttributes,
  field: string
): EntityAttributes {
  if (!lootHas(attributes, field)) return attributes
  const next = { ...attributes }
  delete next[field]
  return next
}

export function lootPatchRow(
  attributes: EntityAttributes,
  effective: EntityAttributes,
  field: LootCollection,
  index: number,
  patch: EntityAttributes
): EntityAttributes {
  const rows = lootValue(attributes, effective, field)
  if (!Array.isArray(rows)) return attributes
  const row = lootObject(rows[index])
  if (!row) return attributes
  const next = rows.slice()
  next[index] = { ...row, ...patch }
  return lootSet(attributes, field, next)
}

export function lootUnsetRowField(
  attributes: EntityAttributes,
  effective: EntityAttributes,
  field: LootCollection,
  index: number,
  key: string
): EntityAttributes {
  if (key !== "min_count" && key !== "max_count") return attributes
  const rows = lootValue(attributes, effective, field)
  if (!Array.isArray(rows)) return attributes
  const row = lootObject(rows[index])
  if (!row || !lootHas(row, key)) return attributes
  const next = rows.slice()
  next[index] = lootUnset(row, key)
  return lootSet(attributes, field, next)
}

export function lootAppendRow(
  attributes: EntityAttributes,
  effective: EntityAttributes,
  field: LootCollection,
  row: EntityAttributes
): EntityAttributes {
  const rows = lootValue(attributes, effective, field)
  if (rows != null && !Array.isArray(rows)) return attributes
  return lootSet(attributes, field, [...(rows ?? []), row])
}

export function lootNewRow(field: LootCollection, id = ""): EntityAttributes {
  return {
    [lootIdField(field)]:
      field === "subgroups" && lootReferenceId(id) !== null ? Number(id) : id,
    weight: 1,
  }
}

export const lootPickerSnapshot = (value: unknown): LootPickerSnapshot => ({
  source: JSON.stringify(value) ?? "",
})

export const lootPickerIsCurrent = (
  snapshot: LootPickerSnapshot | null,
  value: unknown,
  disabled: boolean
): boolean =>
  !disabled &&
  snapshot !== null &&
  snapshot.source === lootPickerSnapshot(value).source

export function lootRemoveRow(
  attributes: EntityAttributes,
  effective: EntityAttributes,
  field: LootCollection,
  index: number
): EntityAttributes {
  const rows = lootValue(attributes, effective, field)
  if (!Array.isArray(rows) || index < 0 || index >= rows.length)
    return attributes
  const next = rows.slice()
  next.splice(index, 1)
  return lootSet(attributes, field, next)
}

export function lootMoveRow(
  attributes: EntityAttributes,
  effective: EntityAttributes,
  field: LootCollection,
  index: number,
  direction: -1 | 1
): EntityAttributes {
  const rows = lootValue(attributes, effective, field)
  const target = index + direction
  if (
    !Array.isArray(rows) ||
    index < 0 ||
    index >= rows.length ||
    target < 0 ||
    target >= rows.length
  )
    return attributes
  const next = rows.slice()
  ;[next[index], next[target]] = [next[target], next[index]]
  return lootSet(attributes, field, next)
}

export type LootTrackedRows = {
  source: unknown
  nextKey: number
  rows: { key: number; value: unknown }[]
}

export function lootTrackRows(
  previous: LootTrackedRows | undefined,
  source: unknown
): LootTrackedRows {
  if (previous && previous.source === source) return previous
  const values: unknown[] = Array.isArray(source) ? source : []
  const old = previous?.rows ?? []
  const used = new Set<number>()
  let nextKey = previous?.nextKey ?? 0
  const keys = values.map((value) => {
    const match = old.find((row) => !used.has(row.key) && row.value === value)
    if (!match) return undefined
    used.add(match.key)
    return match.key
  })
  if (keys.some((key) => key === undefined)) {
    const oldJson = old.map((row) => JSON.stringify(row.value))
    const json = values.map((value) => JSON.stringify(value))
    keys.forEach((key, index) => {
      const atIndex = old[index]
      if (
        key !== undefined ||
        !atIndex ||
        used.has(atIndex.key) ||
        oldJson[index] !== json[index]
      )
        return
      keys[index] = atIndex.key
      used.add(atIndex.key)
    })
    keys.forEach((key, index) => {
      if (key !== undefined) return
      const match = old.find(
        (row, oldIndex) =>
          !used.has(row.key) && oldJson[oldIndex] === json[index]
      )
      if (!match) return
      keys[index] = match.key
      used.add(match.key)
    })
  }
  const rows = values.map((value, index) => {
    let key = keys[index]
    if (key === undefined) {
      const atIndex = old[index]
      if (atIndex && !used.has(atIndex.key)) {
        key = atIndex.key
        used.add(key)
      } else key = nextKey++
    }
    return { key, value }
  })
  return { source, nextKey, rows }
}

export function lootWeights(value: unknown) {
  let total = 0
  let readable = 0
  let unreadable = 0
  if (value == null) return { total, readable, unreadable, complete: true }
  if (!Array.isArray(value)) {
    return { total, readable, unreadable: 1, complete: false }
  }
  for (const raw of value) {
    const row = lootObject(raw)
    const weight = row ? lootNumber(row.weight) : null
    if (weight === null || weight < 0 || !Number.isFinite(total + weight)) {
      unreadable += 1
    } else {
      total += weight
      readable += 1
    }
  }
  return { total, readable, unreadable, complete: unreadable === 0 }
}

const LOOT_ITEM_ICON_NAME = "[A-Za-z0-9_!+\\-]+"
const LOOT_DOTTED_ITEM_ICON = new RegExp(
  `^grafic\\.itemicons\\.bitmaps\\.(${LOOT_ITEM_ICON_NAME})\\.png$`
)
const LOOT_RELATIVE_ITEM_ICON = new RegExp(
  `^(?:grafic/)?itemicons/bitmaps/(${LOOT_ITEM_ICON_NAME})\\.png$`
)

export function lootIconFile(icon: unknown): string | null {
  if (typeof icon !== "string") return null
  const match =
    LOOT_DOTTED_ITEM_ICON.exec(icon) ?? LOOT_RELATIVE_ITEM_ICON.exec(icon)
  return match?.[0] === icon ? `itemicons/bitmaps/${match[1]}.png` : null
}

export function lootValidate(
  attributes: EntityAttributes,
  effective: EntityAttributes,
  groupId: string
): { errors: LootIssue[]; warnings: LootIssue[] } {
  const errors: LootIssue[] = []
  const warnings: LootIssue[] = []
  const error = (path: string, message: string) =>
    errors.push({ path, message })
  const warn = (path: string, message: string) =>
    warnings.push({ path, message })
  const numberAt = (
    path: string,
    value: unknown,
    optional: boolean,
    integer = false
  ) => {
    if (optional && value == null) return
    const number = lootNumber(value)
    if (number === null) error(path, "Введите непустое конечное число.")
    else if (number < 0) error(path, "Число не может быть отрицательным.")
    else if (integer && !Number.isSafeInteger(number)) {
      error(path, "Нужно целое неотрицательное число в безопасном диапазоне.")
    }
  }

  const name = lootValue(attributes, effective, "name")
  if (typeof name === "string" && !name.trim())
    error("name", "Название не может быть пустым.")
  for (const field of ["empty", "cost", "kill_count"]) {
    numberAt(
      field,
      lootValue(attributes, effective, field),
      true,
      field === "kill_count"
    )
  }
  const parent = lootValue(attributes, effective, "parent_id")
  if (parent != null) {
    const id = lootReferenceId(parent)
    if (!id)
      error("parent_id", "Нужен положительный целый ID или null без родителя.")
    else if (id === lootReferenceId(groupId)) {
      warn(
        "parent_id",
        "Родитель ссылается на эту же группу: возможна рекурсия наследования."
      )
    }
  }
  for (const field of ["subitems", "subgroups"] as const) {
    const rows = lootValue(attributes, effective, field)
    if (rows == null) continue
    if (!Array.isArray(rows)) {
      warn(field, "Неизвестный формат состава сохранён без преобразования.")
      continue
    }
    const idField = lootIdField(field)
    rows.forEach((raw, index) => {
      const path = `${field}[${index}]`
      const row = lootObject(raw)
      if (!row) {
        warn(
          path,
          "Строка не является объектом; исходное JSON-значение сохранено."
        )
        return
      }
      if (!lootHas(row, idField))
        warn(`${path}.${idField}`, "В исходной строке нет известного поля ID.")
      else if (!lootReferenceId(row[idField]))
        error(`${path}.${idField}`, "Нужен положительный целый ID.")
      if (!lootHas(row, "weight"))
        warn(`${path}.weight`, "Вес отсутствует; полная сумма не известна.")
      else numberAt(`${path}.weight`, row.weight, false)
      for (const key of ["min_count", "max_count"]) {
        if (lootHas(row, key)) numberAt(`${path}.${key}`, row[key], true, true)
      }
      const min = lootNumber(row.min_count)
      const max = lootNumber(row.max_count)
      if (min !== null && max !== null && min > max) {
        warn(
          `${path}.max_count`,
          "max_count меньше min_count: сервер может использовать только min_count. Значения не исправлены."
        )
      }
      if (
        field === "subgroups" &&
        lootReferenceId(row.group_id) === lootReferenceId(groupId)
      ) {
        warn(
          `${path}.group_id`,
          "Подгруппа ссылается на текущую группу: возможна рекурсия лута."
        )
      }
    })
  }
  return { errors, warnings }
}

export const lootGroupFields = new Set([
  "group_id",
  "parent_id",
  "name",
  "type",
  "schema",
  "class",
  "empty",
  "cost",
  "subgroups",
  "subitems",
  "kill_count",
  "test",
])

export const lootRowFields = (field: LootCollection) =>
  new Set([lootIdField(field), "weight", "min_count", "max_count"])
