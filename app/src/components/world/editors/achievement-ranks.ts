import type { EntityAttributes } from "@/components/world/entity-editor-types"
import type { CatalogLink } from "@/lib/catalog-api"

export const ACHIEVEMENT_CLASS = "Rank::Achivement"
export const REPUTATION_CLASS = "Rank::Reputation"

export const ACHIEVEMENT_TIERS = [
  { value: "pve", label: "PvE" },
  { value: "hunter", label: "Охота" },
  { value: "pvp", label: "PvP" },
] as const

export const ACHIEVEMENT_TYPES = [
  { value: "default", label: "Обычный · default" },
  { value: "grow", label: "Рост · grow" },
  { value: "once", label: "Разовый · once" },
  { value: "row", label: "Серия · row" },
  { value: "daily", label: "За день · daily" },
  { value: "once_day", label: "Раз в день · once_day" },
  { value: "once_day_row", label: "Дни подряд · once_day_row" },
] as const

export const RANK_STAT_LABELS: Record<string, string> = {
  strength: "Сила",
  agility: "Ловкость",
  vitality: "Живучесть",
  mind: "Разум",
  skill: "Умение",
  faith: "Вера",
  power: "Мощь",
  armor: "Броня",
  resist: "Сопротивление",
  critical: "Критический шанс",
  dodge: "Уклонение",
  block: "Блок",
  resilence: "Стойкость",
  absorb: "Поглощение",
  hp: "Здоровье",
  max_hp: "Максимальное здоровье",
  mp: "Мана",
  max_mp: "Максимальная мана",
}

export const rankObject = (value: unknown): EntityAttributes | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as EntityAttributes)
    : null

export function rankFieldValue(
  attributes: EntityAttributes,
  effective: EntityAttributes,
  field: string
): unknown {
  return Object.hasOwn(attributes, field) ? attributes[field] : effective[field]
}

const EDITABLE_RANK_FIELDS = new Set([
  "name",
  "description",
  "tier",
  "type",
  "icon",
  "is_active",
  "is_default",
  "start_exp",
  "start_level",
  "sortby",
  "levels",
  "chanel",
  "list",
  "param",
])

function withRankObjectField(
  attributes: EntityAttributes,
  field: string,
  value: unknown
): EntityAttributes {
  if (value === undefined) {
    if (!Object.hasOwn(attributes, field)) return attributes
    const next = { ...attributes }
    delete next[field]
    return next
  }
  if (Object.hasOwn(attributes, field) && Object.is(attributes[field], value)) {
    return attributes
  }
  return { ...attributes, [field]: value }
}

export function withRankAttribute(
  attributes: EntityAttributes,
  field: string,
  value: unknown
): EntityAttributes {
  return EDITABLE_RANK_FIELDS.has(field)
    ? withRankObjectField(attributes, field, value)
    : attributes
}

export function rankRecordClass(record: unknown): string | null {
  const object = rankObject(record)
  if (!object) return null
  const sources = [
    object,
    rankObject(object.attributes),
    rankObject(object.effective),
    rankObject(object.columns),
  ]
  for (const source of sources) {
    if (source && Object.hasOwn(source, "class")) {
      return typeof source.class === "string" ? source.class : null
    }
  }
  return null
}

export const isAchievementRecord = (record: unknown): boolean =>
  rankRecordClass(record) === ACHIEVEMENT_CLASS

export const isReputationRecord = (record: unknown): boolean =>
  rankRecordClass(record) === REPUTATION_CLASS

export const filterAchievementRecords = <T>(records: readonly T[]): T[] =>
  records.filter(isAchievementRecord)

export function achievementIconFile(
  icon: unknown,
  rankId?: unknown
): string | null {
  const source =
    icon === undefined || icon === null || icon === "" ? rankId : icon
  if (typeof source !== "string" || !source) return null
  const name = source
    .replace(/^grafic\.utils\.bitmaps\./, "")
    .replace(/^utils\/bitmaps\//, "")
    .replace(/\.png$/, "")
  return /^[\p{L}\p{N}_-]+$/u.test(name) ? `utils/bitmaps/${name}.png` : null
}

export function rankNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  if (typeof value !== "string") return null
  const text = value.trim()
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) {
    return null
  }
  const number = Number(text)
  return Number.isFinite(number) ? number : null
}

export type RankNumericEdit =
  { ok: true; value: string | number } | { ok: false; message: string }

export function rankNumericEdit(
  previous: unknown,
  text: string,
  missingType: "number" | "string" = "number"
): RankNumericEdit {
  const number = rankNumber(text)
  if (number === null) {
    return {
      ok: false,
      message: "Введите конечное число. Исходное значение не изменено.",
    }
  }
  if (
    previous !== null &&
    previous !== undefined &&
    typeof previous !== "number" &&
    typeof previous !== "string"
  ) {
    return {
      ok: false,
      message: "Необычный JSON-тип: значение доступно в дополнительных данных.",
    }
  }
  return {
    ok: true,
    value:
      typeof previous === "string" ||
      ((previous === undefined || previous === null) &&
        missingType === "string")
        ? text
        : number,
  }
}

export function rankIdEdit(previous: unknown, text: string): RankNumericEdit {
  if (!/^[+-]?\d+$/.test(text)) {
    return {
      ok: false,
      message: "Введите целочисленный ID. Исходное значение не изменено.",
    }
  }
  if (typeof previous === "string") return { ok: true, value: text }
  if (
    previous !== undefined &&
    previous !== null &&
    typeof previous !== "number"
  ) {
    return {
      ok: false,
      message: "Необычный JSON-тип: значение доступно в дополнительных данных.",
    }
  }
  const value = Number(text)
  return Number.isSafeInteger(value)
    ? { ok: true, value }
    : {
        ok: false,
        message:
          "ID нельзя точно представить числом. Исходное значение не изменено.",
      }
}

export type RankJsonEdit =
  { ok: true; value: unknown } | { ok: false; message: string }

export function rankJsonEdit(text: string): RankJsonEdit {
  const overflow = new Error(
    "JSON содержит число, которое нельзя представить конечным значением. Исходное значение не изменено."
  )
  try {
    const value: unknown = JSON.parse(text, (_key, value: unknown) => {
      if (typeof value === "number" && !Number.isFinite(value)) throw overflow
      return value
    })
    return { ok: true, value }
  } catch (error) {
    return {
      ok: false,
      message:
        error === overflow
          ? overflow.message
          : "Некорректный JSON. Исходное значение не изменено.",
    }
  }
}

export const rankFlagSupported = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  typeof value === "boolean" ||
  (typeof value === "number" && Number.isFinite(value)) ||
  (typeof value === "string" && ["", "0", "1", "false", "true"].includes(value))

export const rankFlagChecked = (value: unknown): boolean =>
  value === true ||
  (typeof value === "string" && value !== "" && value !== "0") ||
  (typeof value === "number" && Number.isFinite(value) && value !== 0)

export function rankFlagEdit(previous: unknown, checked: boolean): unknown {
  if (!rankFlagSupported(previous)) return previous
  if (typeof previous === "boolean") return checked
  if (typeof previous === "string") return checked ? "1" : "0"
  return checked ? 1 : 0
}

export type RankLevelTuple = [unknown, unknown, unknown, ...unknown[]]
export type RankLevelView = {
  tuple: RankLevelTuple
  level: unknown
  exp: unknown
  name: unknown
  options: EntityAttributes | null
  reqLevel: unknown
  modifiers: unknown
  tail: unknown[]
}

export function readRankLevelTuple(value: unknown): RankLevelView | null {
  if (!Array.isArray(value) || value.length < 3) return null
  const tuple = value as RankLevelTuple
  const options = rankObject(tuple[3])
  return {
    tuple,
    level: tuple[0],
    exp: tuple[1],
    name: tuple[2],
    options,
    reqLevel: options?.req_level,
    modifiers: options?.modifiers,
    tail: tuple.slice(4),
  }
}

export function patchRankLevelTuple(
  tuple: unknown,
  slot: number,
  value: unknown
): unknown {
  if (
    !readRankLevelTuple(tuple) ||
    !Array.isArray(tuple) ||
    !Number.isInteger(slot) ||
    slot < 0 ||
    slot >= tuple.length
  )
    return tuple
  if (Object.is(tuple[slot], value)) return tuple
  const next = [...tuple]
  next[slot] = value
  return next
}

export function withRankLevelOption(
  tuple: unknown,
  key: string,
  value: unknown
): unknown {
  const view = readRankLevelTuple(tuple)
  if (!view || (view.tuple.length > 3 && !view.options)) return tuple
  const options = withRankObjectField(view.options ?? {}, key, value)
  if (options === view.options || (value === undefined && !view.options))
    return tuple
  return [...view.tuple.slice(0, 3), options, ...view.tail]
}

export type RankModifierEntry = { group: string; stat: string; value: unknown }

export function rankModifierEntries(tuple: unknown): RankModifierEntry[] {
  const modifiers = rankObject(readRankLevelTuple(tuple)?.modifiers)
  return Object.entries(modifiers ?? {}).flatMap(([group, values]) =>
    Object.entries(rankObject(values) ?? {}).map(([stat, value]) => ({
      group,
      stat,
      value,
    }))
  )
}

export function withRankModifier(
  tuple: unknown,
  group: string,
  stat: string,
  value: unknown
): unknown {
  const view = readRankLevelTuple(tuple)
  if (!view || !group || !stat || (view.tuple.length > 3 && !view.options))
    return tuple
  const raw = view.modifiers
  if (raw !== undefined && !rankObject(raw)) return tuple
  const modifiers = rankObject(raw) ?? {}
  if (Object.hasOwn(modifiers, group) && !rankObject(modifiers[group]))
    return tuple
  const previous = rankObject(modifiers[group])
  if (value === undefined && (!previous || !Object.hasOwn(previous, stat)))
    return tuple
  const values = withRankObjectField(previous ?? {}, stat, value)
  if (values === modifiers[group]) return tuple
  return withRankLevelOption(tuple, "modifiers", {
    ...modifiers,
    [group]: values,
  })
}

export function moveRankModifier(
  tuple: unknown,
  from: { group: string; stat: string },
  to: { group: string; stat: string }
): unknown {
  if (from.group === to.group && from.stat === to.stat) return tuple
  const modifiers = rankObject(readRankLevelTuple(tuple)?.modifiers)
  const source = rankObject(modifiers?.[from.group])
  const target = rankObject(modifiers?.[to.group])
  if (
    !source ||
    !Object.hasOwn(source, from.stat) ||
    !to.group ||
    !to.stat ||
    (modifiers && Object.hasOwn(modifiers, to.group) && !target) ||
    (target && Object.hasOwn(target, to.stat))
  )
    return tuple
  const removed = withRankModifier(tuple, from.group, from.stat, undefined)
  return withRankModifier(removed, to.group, to.stat, source[from.stat])
}

export function replaceRankArrayEntry(
  source: unknown,
  index: number,
  value: unknown
): unknown {
  if (
    !Array.isArray(source) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= source.length
  )
    return source
  if (Object.is(source[index], value)) return source
  return source.map((entry, at) => (at === index ? value : entry))
}

export function appendRankArrayEntry(source: unknown, value: unknown): unknown {
  if (source === undefined) return [value]
  return Array.isArray(source) ? [...source, value] : source
}

export function removeRankArrayEntry(source: unknown, index: number): unknown {
  if (
    !Array.isArray(source) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= source.length
  )
    return source
  return source.filter((_, at) => at !== index)
}

export function moveRankArrayEntry(
  source: unknown,
  from: number,
  to: number
): unknown {
  if (
    !Array.isArray(source) ||
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from >= source.length ||
    to >= source.length ||
    from === to
  )
    return source
  const next = [...source]
  const [entry] = next.splice(from, 1)
  next.splice(to, 0, entry)
  return next
}

export type RankIssue = { path: string; message: string }
export type RankLevelValidation = { errors: RankIssue[]; warnings: RankIssue[] }

export function validateRankLevels(source: unknown): RankLevelValidation {
  const result: RankLevelValidation = { errors: [], warnings: [] }
  if (source === undefined) return result
  if (!Array.isArray(source)) {
    result.warnings.push({
      path: "levels",
      message:
        "levels не является массивом tuple-уровней. Исходный формат сохранён.",
    })
    return result
  }
  const levels = new Map<number, number>()
  const thresholds = new Map<number, number>()
  let previousLevel: number | null = null
  let previousExp: number | null = null
  source.forEach((entry, index) => {
    const path = `levels[${index}]`
    const row = `Строка ${index + 1}`
    const view = readRankLevelTuple(entry)
    if (!view) {
      result.warnings.push({
        path,
        message: `${row}: неизвестный формат уровня; элемент сохранён без преобразования.`,
      })
      previousLevel = null
      previousExp = null
      return
    }
    const level = rankNumber(view.level)
    const exp = rankNumber(view.exp)
    if (level === null)
      result.errors.push({
        path: `${path}[0]`,
        message: `${row}: номер уровня должен быть конечным числом.`,
      })
    if (exp === null)
      result.errors.push({
        path: `${path}[1]`,
        message: `${row}: порог exp должен быть конечным числом.`,
      })
    if (level !== null) {
      if (levels.has(level))
        result.warnings.push({
          path: `${path}[0]`,
          message: `${row}: номер уровня ${level} повторяется (строка ${levels.get(level)! + 1}).`,
        })
      else levels.set(level, index)
      if (previousLevel !== null && level < previousLevel)
        result.warnings.push({
          path: `${path}[0]`,
          message: `${row}: номер уровня меньше предыдущего. Порядок и номера не исправляются автоматически.`,
        })
    }
    if (exp !== null) {
      if (thresholds.has(exp))
        result.warnings.push({
          path: `${path}[1]`,
          message: `${row}: порог exp ${exp} совпадает со строкой ${thresholds.get(exp)! + 1}.`,
        })
      else thresholds.set(exp, index)
      if (previousExp !== null && exp < previousExp)
        result.warnings.push({
          path: `${path}[1]`,
          message: `${row}: порог exp меньше предыдущего. Проверьте порядок уровней.`,
        })
    }
    previousLevel = level
    previousExp = exp
    if (view.tuple.length > 3 && !view.options) {
      result.warnings.push({
        path: `${path}[3]`,
        message: `${row}: параметры уровня имеют необычный JSON-тип и не преобразуются в объект.`,
      })
    }
    if (
      view.reqLevel !== undefined &&
      view.reqLevel !== null &&
      rankNumber(view.reqLevel) === null
    ) {
      result.warnings.push({
        path: `${path}[3].req_level`,
        message: `${row}: req_level не является числом; исходное значение сохранено.`,
      })
    }
  })
  return result
}

export function rankChannelTarget(
  channel: unknown
): "items" | "monsters" | null {
  if (channel === "have_item") return "items"
  if (channel === "monster_kill") return "monsters"
  return null
}

export function rankListLink(
  channel: unknown,
  value: unknown
): CatalogLink | null {
  const table = rankChannelTarget(channel)
  if (!table) return null
  if (typeof value === "number" && Number.isSafeInteger(value)) {
    return { table, id: String(value) }
  }
  if (typeof value === "string" && /^[+-]?\d+$/.test(value)) {
    return { table, id: value }
  }
  return null
}
