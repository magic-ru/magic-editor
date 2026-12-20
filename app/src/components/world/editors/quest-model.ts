import type { EntityAttributes } from "@/components/world/entity-editor-types"

export type QuestPath = readonly (string | number)[]
export type QuestTimingMode = "once" | "daily" | "20-hours" | "custom"
export type QuestIssue = { path: QuestPath; message: string }
export type QuestReference = { path: QuestPath; table: string; id: string }

type TaskTarget = { table: string; label: string; many?: boolean; zero?: boolean }
export type QuestTaskSpec = {
  className: string
  label: string
  group: string
  limit?: boolean
  item?: boolean
  itemRequired?: boolean
  itemZero?: boolean
  target?: TaskTarget
  targetRequired?: boolean
  compass?: boolean
  effect?: boolean
  targetEffect?: boolean
  levelDiff?: boolean
  itemGroup?: boolean
  probability?: boolean
}

export const QUEST_TASK_SPECS: readonly QuestTaskSpec[] = [
  { className: "CollectQuest", label: "Сбор предметов", group: "Предметы", limit: true, item: true, itemRequired: true, target: { table: "monsters", label: "Монстры-источники", many: true }, probability: true, compass: true },
  { className: "CollectHiddenQuest", label: "Скрытый сбор предметов", group: "Предметы", limit: true, item: true, itemRequired: true, target: { table: "monsters", label: "Монстры-источники", many: true }, probability: true, compass: true },
  { className: "BuyItem", label: "Покупка предмета", group: "Предметы", limit: true, item: true, itemZero: true, itemGroup: true, compass: true },
  { className: "WearItem", label: "Надеть предмет", group: "Предметы", item: true, itemRequired: true, compass: true },
  { className: "SellItem", label: "Продажа предмета", group: "Предметы", limit: true, item: true, itemZero: true, itemGroup: true, compass: true },
  { className: "ItemAdd", label: "Получение предмета", group: "Предметы", item: true, itemZero: true, limit: true, compass: true },
  { className: "ItemUpgrade", label: "Улучшение предмета", group: "Предметы", compass: true },
  { className: "Dialog", label: "Разговор с NPC", group: "Путешествие", target: { table: "room_objects", label: "NPC" }, targetRequired: true, compass: true },
  { className: "FindLocation", label: "Поиск локации", group: "Путешествие", target: { table: "rooms", label: "Локация" }, targetRequired: true, compass: true },
  { className: "Map", label: "Открытие карты", group: "Путешествие", compass: true },
  { className: "KillMob", label: "Уничтожение монстров", group: "Бой", limit: true, target: { table: "monsters", label: "Монстры", many: true, zero: true }, compass: true, effect: true, targetEffect: true },
  { className: "KillMobLevel", label: "Монстры и разница уровней", group: "Бой", limit: true, levelDiff: true },
  { className: "AbilityQuest", label: "Действие способности", group: "Бой", limit: true, target: { table: "monsters", label: "Цели object_id", many: true }, compass: true },
  { className: "SpellUpgrade", label: "Улучшение способности", group: "Бой", compass: true },
  { className: "PartArena", label: "Участие в Арене", group: "Арена и турниры", limit: true },
  { className: "WinArena", label: "Победа на Арене", group: "Арена и турниры" },
  { className: "WinArenaRow", label: "Победы на Арене подряд", group: "Арена и турниры", limit: true },
  { className: "PartTourney", label: "Участие в турнире", group: "Арена и турниры" },
  { className: "WinTourney", label: "Победа в турнире", group: "Арена и турниры" },
  { className: "PrizeTourney", label: "Призовое место в турнире", group: "Арена и турниры" },
]

export const questObject = (value: unknown): EntityAttributes | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as EntityAttributes
    : null

export const questText = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value) : ""

export function questTimingMode(value: unknown): QuestTimingMode {
  if (value === null || value === undefined || value === "" || value === 0 || value === "0") return "once"
  if (typeof value !== "string" && typeof value !== "number") return "custom"
  const minutes = Number(value)
  if (minutes === 1440) return "daily"
  if (minutes === 1200) return "20-hours"
  return "custom"
}

export function questTimingPreview(value: unknown): string {
  if (value === null || value === undefined || value === "" || value === 0 || value === "0") return "Разовое задание. После сдачи повторно не выдаётся."
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) return "Укажите интервал в минутах."
  const hours = number >= 60 ? ` (${(number / 60).toLocaleString("ru-RU")} ч)` : ""
  return `Повторно станет доступен через ${questText(value)} мин.${hours} после сдачи.`
}

export const questPathKey = (path: QuestPath): string => JSON.stringify(path)

export function questPathValue(root: unknown, path: QuestPath): unknown {
  let value = root
  for (const part of path) {
    if (value === null || typeof value !== "object" || !Object.hasOwn(value, part)) return undefined
    value = (value as Record<string | number, unknown>)[part]
  }
  return value
}

export function questDisplayValue(attributes: EntityAttributes, effective: EntityAttributes, path: QuestPath): unknown {
  const own = questPathValue(attributes, path)
  if (own !== undefined) return own
  if (path.length === 1) return effective[path[0] as string]
  if (path.length === 2 && path[0] === "reward" && (path[1] === "money" || path[1] === "exp")) {
    return questPathValue(effective, path) ?? effective[path[1]]
  }
  return undefined
}

const REMOVE = Symbol("remove-quest-field")

function changePath(root: unknown, path: QuestPath, value: unknown): unknown {
  if (!path.length) return value
  const [part, ...rest] = path
  if (root !== undefined && (root === null || typeof root !== "object")) return root
  if (Array.isArray(root)) {
    if (typeof part !== "number" || part < 0 || part >= root.length || value === REMOVE && !rest.length) return root
    const next = changePath(root[part], rest, value)
    if (Object.is(next, root[part])) return root
    const copy = root.slice()
    copy[part] = next
    return copy
  }
  if (typeof part !== "string") return root
  const object = questObject(root) ?? {}
  if (!rest.length && value === REMOVE) {
    if (!Object.hasOwn(object, part)) return root
    const copy = { ...object }
    delete copy[part]
    return copy
  }
  const next = changePath(object[part], rest, value)
  if (Object.is(next, object[part])) return root
  return { ...object, [part]: next }
}

export const setQuestPath = (attributes: EntityAttributes, path: QuestPath, value: unknown): EntityAttributes =>
  changePath(attributes, path, value) as EntityAttributes

export const removeQuestPath = (attributes: EntityAttributes, path: QuestPath): EntityAttributes =>
  changePath(attributes, path, REMOVE) as EntityAttributes

export function questNumericInput(original: unknown, text: string): unknown {
  if (text.trim() === "") return null
  const numeric = Number(text)
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text.trim()) || !Number.isFinite(numeric)) return text
  return typeof original === "string" ? text : numeric
}

export type QuestNumberDraft = { value: unknown; text: string; stringValue: boolean }

export function questNumberDraft(value: unknown, previous: QuestNumberDraft | null, text: string): QuestNumberDraft {
  const stringValue = previous && Object.is(previous.value, value) ? previous.stringValue : typeof value === "string"
  return { value: questNumericInput(stringValue ? "" : 0, text), text, stringValue }
}

export const questFlag = (value: unknown): boolean => value === true || value === 1 || value === "1"
export const questFlagInput = (original: unknown, checked: boolean): unknown =>
  typeof original === "boolean" ? checked : typeof original === "string" ? checked ? "1" : "0" : checked ? 1 : 0
export const questTestMarker = (value: unknown): boolean => value !== undefined && value !== null && value !== "" && value !== " "

export function questTaskSpec(task: unknown): QuestTaskSpec | undefined {
  const object = questObject(task)
  return typeof object?.class === "string" ? QUEST_TASK_SPECS.find(spec => spec.className === object.class) : undefined
}

export function newQuestTask(className: string): EntityAttributes | null {
  const spec = QUEST_TASK_SPECS.find(value => value.className === className)
  if (!spec) return null
  const task: EntityAttributes = { class: className, name: spec.label }
  if (spec.limit) task.limit = 1
  if (spec.item) task.item_id = null
  if (spec.target) task.object_id = spec.target.many ? spec.className === "KillMob" ? [0] : [] : null
  if (spec.levelDiff) task.level_diff = 0
  if (spec.probability) task.prob = 100
  return task
}

export const questParentIndex = (value: unknown): number | null => {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value))) return null
  const index = Number(value)
  return Number.isSafeInteger(index) && index >= 0 ? index : null
}

export function questTaskStructureWarning(tasks: readonly unknown[]): string | null {
  for (let index = 0; index < tasks.length; index++) {
    const task = questObject(tasks[index])
    if (!task || !Object.hasOwn(task, "parents")) continue
    if (!questTaskSpec(task)) return `Шаг ${index + 1}: parents неизвестного класса нельзя безопасно перенумеровать.`
    if (!Array.isArray(task.parents) || task.parents.some(parent => {
      const value = questParentIndex(parent)
      return value === null || value >= tasks.length
    })) return `Шаг ${index + 1}: нестандартный формат parents. Перестановка и удаление доступны после исправления в технических данных.`
  }
  return null
}

export function remapQuestTasks(tasks: readonly unknown[], order: readonly number[]): unknown[] {
  const mapping = new Map(order.map((oldIndex, newIndex) => [oldIndex, newIndex]))
  return order.map(index => {
    const original = tasks[index]
    const task = questObject(original)
    if (!task || !questTaskSpec(task) || !Array.isArray(task.parents)) return original
    const parents = task.parents.flatMap(parent => {
      const oldIndex = questParentIndex(parent)
      if (oldIndex === null || oldIndex >= tasks.length) return [parent]
      const next = mapping.get(oldIndex)
      return next === undefined ? [] : [next === oldIndex ? parent : typeof parent === "string" ? String(next) : next]
    })
    return parents.length === task.parents.length && parents.every((parent, i) => Object.is(parent, (task.parents as unknown[])[i]))
      ? original
      : { ...task, parents }
  })
}

export function moveQuestTask(tasks: readonly unknown[], from: number, to: number): { tasks: unknown[]; order: number[] } {
  const order = tasks.map((_, index) => index)
  if (!questTaskStructureWarning(tasks) && Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to >= 0 && from < tasks.length && to < tasks.length && from !== to) {
    order.splice(to, 0, ...order.splice(from, 1))
  }
  return { tasks: remapQuestTasks(tasks, order), order }
}

export function deleteQuestTask(tasks: readonly unknown[], index: number): { tasks: unknown[]; order: number[] } {
  const protectedOrder = !!questTaskStructureWarning(tasks)
  const order = tasks.map((_, value) => value).filter(value => protectedOrder || value !== index)
  return { tasks: remapQuestTasks(tasks, order), order }
}

export function remapQuestTouched(touched: ReadonlySet<string>, prefix: QuestPath, order: readonly number[]): Set<string> {
  const mapping = new Map(order.map((oldIndex, newIndex) => [oldIndex, newIndex]))
  const result = new Set<string>()
  for (const key of touched) {
    const path = JSON.parse(key) as (string | number)[]
    if (prefix.every((part, i) => path[i] === part) && typeof path[prefix.length] === "number") {
      const index = mapping.get(path[prefix.length] as number)
      if (index === undefined) continue
      path[prefix.length] = index
    }
    result.add(questPathKey(path))
  }
  return result
}

export function questListTouched(touched: ReadonlySet<string>, path: QuestPath, order: readonly number[], added: readonly number[] = []): Set<string> {
  const updated = remapQuestTouched(touched, path, order)
  for (const index of added) updated.add(questPathKey([...path, index]))
  updated.add(questPathKey([...path, "$structure"]))
  return updated
}

export function remapQuestDrafts<T>(drafts: ReadonlyMap<string, T>, prefix: QuestPath, order: readonly number[]): Map<string, T> {
  const result = new Map<string, T>()
  for (const [key, draft] of drafts) {
    const remapped = remapQuestTouched(new Set([key]), prefix, order)
    for (const next of remapped) result.set(next, draft)
  }
  return result
}

export const questPathTouched = (touched: ReadonlySet<string>, path: QuestPath): boolean =>
  path.some((_, index) => touched.has(questPathKey(path.slice(0, index + 1))))

export const questPathEdited = (touched: ReadonlySet<string>, path: QuestPath): boolean =>
  questPathTouched(touched, path) || [...touched].some(key => {
    const parts = JSON.parse(key) as QuestPath
    return path.every((part, index) => parts[index] === part)
  })

export type QuestItemReward = { id: string; count: string; multiplied: boolean }

export function splitQuestItemReward(value: unknown): QuestItemReward | null {
  if (typeof value !== "string" && typeof value !== "number") return null
  const text = String(value)
  const separator = text.indexOf("x")
  return separator === -1
    ? { id: text, count: "1", multiplied: false }
    : { id: text.slice(0, separator), count: text.slice(separator + 1), multiplied: true }
}

export function joinQuestItemReward(original: unknown, id: string, count: string): unknown {
  const current = splitQuestItemReward(original)
  if (!current) return original
  if (id === current.id && count === current.count) return original
  if (current.multiplied || count !== "1") return `${id}x${count}`
  return typeof original === "number" && /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) ? Number(id) : id
}

export type QuestItemRewardDraft = { value: unknown; original: unknown; id: string; count: string }

export function questItemRewardDraft(value: unknown, previous: QuestItemRewardDraft | null, id: string, count: string): QuestItemRewardDraft {
  const original = previous && Object.is(previous.value, value) ? previous.original : value
  return { value: joinQuestItemReward(original, id, count), original, id, count }
}

export function questItemIconPath(icon: unknown): string | null {
  if (typeof icon !== "string") return null
  const match = /^grafic\.itemicons\.bitmaps\.([a-zA-Z0-9_-]+)\.png$/.exec(icon)
  return match ? `itemicons/bitmaps/${match[1]}.png` : null
}

export function questRankCondition(value: unknown): { rank: string; threshold: unknown } | null {
  if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== "string") return null
  const condition = value[1]
  return Array.isArray(condition) && condition.length === 2 && condition[0] === "exp_lt"
    ? { rank: value[0], threshold: condition[1] }
    : null
}

export function questNumberError(value: unknown, options: { integer?: boolean; min?: number; max?: number; optional?: boolean } = {}): string | null {
  if (value === undefined || value === null || value === "") return options.optional ? null : "Значение не задано."
  if ((typeof value !== "string" && typeof value !== "number") || typeof value === "string" && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) return "Введите число."
  const number = Number(value)
  if (!Number.isFinite(number)) return "Число должно быть конечным."
  if (options.integer && !Number.isSafeInteger(number)) return "Введите целое число в безопасном диапазоне."
  if (options.min !== undefined && number < options.min) return `Значение должно быть не меньше ${options.min}.`
  if (options.max !== undefined && number > options.max) return `Значение должно быть не больше ${options.max}.`
  return null
}

export function questItemRewardError(value: unknown): string | null {
  const item = splitQuestItemReward(value)
  if (!item) return "Нестандартная запись предмета; она сохранена без преобразования."
  if (!/^\d+$/.test(item.id.trim()) || Number(item.id) < 1 || !Number.isSafeInteger(Number(item.id))) return "ID предмета должен быть положительным целым числом."
  if (!/^\d+$/.test(item.count.trim()) || Number(item.count) < 1 || !Number.isSafeInteger(Number(item.count))) return "Количество предметов должно быть положительным целым числом."
  return null
}

export function questFieldLabel(path: QuestPath): string {
  const root: Record<string, string> = { name: "Название", version: "Версия", expire_minutes: "Срок, минуты", dif_level: "Сложность", start_status: "Начальный статус" }
  const fields: Record<string, string> = { name: "название", item_id: "предмет", object_id: "цель", limit: "требуемое количество", compass_room: "комната компаса", compass_npc: "NPC компаса", effect_id: "эффект", target_effect_id: "эффект цели", level_diff: "разница уровней", parents: "зависимости" }
  if (path[0] === "tasks") return `Шаг ${Number(path[1]) + 1} · ${fields[String(path[2])] ?? String(path[2])}${typeof path[3] === "number" ? ` ${path[3] + 1}` : ""}`
  if (path[0] === "reward") {
    if (path[1] === "items") return `Награда · предмет ${Number(path[2]) + 1}`
    if (path[1] === "alter") return `Группа выбора ${Number(path[2]) + 1}${typeof path[3] === "number" ? ` · вариант ${path[3] + 1}` : ""}`
    if (path[1] === "rank") return `Ранг ${String(path[2])} · ${path[3] === "exp" ? "опыт" : "условие"}`
    return `Награда · ${{ money: "деньги", exp: "опыт", honour: "честь" }[String(path[1])] ?? String(path[1])}`
  }
  return root[String(path[0])] ?? String(path[0])
}

export function validateQuestEdits(attributes: EntityAttributes, touched: ReadonlySet<string>): QuestIssue[] {
  const issues: QuestIssue[] = []
  const add = (path: QuestPath, message: string | null) => { if (message) issues.push({ path, message }) }
  const number = (path: QuestPath, options: Parameters<typeof questNumberError>[1]) => {
    if (questPathTouched(touched, path)) add(path, questNumberError(questPathValue(attributes, path), options))
  }
  if (questPathTouched(touched, ["name"]) && !questText(attributes.name).trim()) add(["name"], "Укажите название квеста.")
  number(["version"], { integer: true, min: 0, optional: true })
  number(["expire_minutes"], { min: 0, optional: true })
  if (questPathTouched(touched, ["dif_level"]) && attributes.dif_level !== "undef") number(["dif_level"], { optional: true })
  const tasks = Array.isArray(attributes.tasks) ? attributes.tasks : []
  tasks.forEach((value, index) => {
    const task = questObject(value)
    const spec = questTaskSpec(task)
    if (!task || !spec) return
    const path = ["tasks", index] as const
    if (questPathTouched(touched, [...path, "name"]) && !questText(task.name).trim()) add([...path, "name"], "Укажите подпись шага.")
    if (spec.limit) number([...path, "limit"], { integer: true, min: 1 })
    if (spec.item) number([...path, "item_id"], { integer: true, min: spec.itemZero ? 0 : 1, optional: !spec.itemRequired })
    if (spec.levelDiff) number([...path, "level_diff"], { integer: true, min: 0, optional: true })
    if (spec.probability) number([...path, "prob"], { min: 0, max: 100 })
    for (const [field, min, enabled, many, required] of [
      ["compass_room", 1, spec.compass, false, false], ["compass_npc", 1, spec.compass, false, false],
      ["effect_id", 0, spec.effect, true, false], ["target_effect_id", 0, spec.targetEffect, true, false],
      ["object_id", spec.target?.zero ? 0 : 1, !!spec.target, spec.target?.many, spec.targetRequired],
    ] as const) {
      if (!enabled) continue
      const value = task[field]
      const fieldPath = [...path, field]
      if (Array.isArray(value) && many) {
        value.forEach((_, child) => number([...fieldPath, child], { integer: true, min }))
        if (spec.className === "KillMob" && !value.length && questPathEdited(touched, fieldPath)) add(fieldPath, "Пустой массив не выполняет условие. Добавьте ID или 0 без ограничения.")
      } else if ((many && value !== undefined && value !== null) || (!many && Array.isArray(value))) {
        if (questPathTouched(touched, fieldPath)) add(fieldPath, many ? "Ожидается массив ID; исходное значение не преобразуется." : "Ожидается одиночный ID; исходное значение не преобразуется.")
      } else if (!many) {
        number(fieldPath, { integer: true, min, optional: !required })
      }
    }
    if (task.parents !== undefined && questPathEdited(touched, [...path, "parents"])) {
      if (!Array.isArray(task.parents)) add([...path, "parents"], "parents должен быть массивом индексов шагов.")
      else if (task.parents.some(parent => { const value = questParentIndex(parent); return value === null || value >= tasks.length || value === index })) add([...path, "parents"], "Зависимость должна указывать на другой существующий шаг.")
      else if (new Set(task.parents.map(Number)).size !== task.parents.length) add([...path, "parents"], "Один шаг указан в зависимостях несколько раз.")
    }
  })
  const reward = questObject(attributes.reward)
  if (reward) {
    for (const key of ["money", "exp", "honour"]) number(["reward", key], { integer: true, min: 0 })
    const validateItems = (items: unknown[], prefix: QuestPath) => items.forEach((item, index) => {
      const path = [...prefix, index]
      if (questPathTouched(touched, path)) add(path, questItemRewardError(item))
    })
    if (Array.isArray(reward.items)) validateItems(reward.items, ["reward", "items"])
    if (Array.isArray(reward.alter)) reward.alter.forEach((group, index) => {
      const path = ["reward", "alter", index]
      if (!Array.isArray(group)) return
      if (questPathEdited(touched, path) && !group.length) add(path, "Добавьте хотя бы один вариант награды.")
      validateItems(group, path)
    })
    const ranks = questObject(reward.rank)
    if (ranks) for (const [id, value] of Object.entries(ranks)) {
      const rank = questObject(value)
      if (!rank) continue
      number(["reward", "rank", id, "exp"], { integer: true })
      if (questRankCondition(rank.reqs)) number(["reward", "rank", id, "reqs", 1, 1], { integer: true, min: 0 })
    }
  }
  if (issues.some(issue => issue.path[0] === "tasks" && issue.path[2] === "parents")) return issues
  if (tasks.some((_, index) => questPathEdited(touched, ["tasks", index, "parents"]))) {
    const visit = (index: number, stack: Set<number>): boolean => {
      if (stack.has(index)) return true
      const parents = questObject(tasks[index])?.parents
      if (!Array.isArray(parents)) return false
      const next = new Set([...stack, index])
      return parents.some(parent => { const value = questParentIndex(parent); return value !== null && value < tasks.length && visit(value, next) })
    }
    tasks.forEach((_, index) => {
      if (questPathEdited(touched, ["tasks", index, "parents"]) && visit(index, new Set())) add(["tasks", index, "parents"], "Зависимости образуют цикл.")
    })
  }
  return issues
}

export function editedQuestReferences(attributes: EntityAttributes, touched: ReadonlySet<string>): QuestReference[] {
  const references: QuestReference[] = []
  const add = (path: QuestPath, table: string, value: unknown, zero = false) => {
    if (!questPathTouched(touched, path) || questNumberError(value, { integer: true, min: zero ? 0 : 1 })) return
    const id = String(Number(value))
    if (id !== "0") references.push({ path, table, id })
  }
  const tasks = Array.isArray(attributes.tasks) ? attributes.tasks : []
  tasks.forEach((value, index) => {
    const task = questObject(value)
    const spec = questTaskSpec(task)
    if (!task || !spec) return
    const fields: [string, string, boolean?][] = [["compass_room", "rooms"], ["compass_npc", "room_objects"]]
    if (spec.item) fields.push(["item_id", "items", spec.itemZero])
    if (spec.target) fields.push(["object_id", spec.target.table, spec.target.zero])
    if (spec.effect) fields.push(["effect_id", "effects", true])
    if (spec.targetEffect) fields.push(["target_effect_id", "effects", true])
    for (const [field, table, zero] of fields) {
      const value = task[field]
      if (Array.isArray(value)) value.forEach((entry, child) => add(["tasks", index, field, child], table, entry, zero))
      else add(["tasks", index, field], table, value, zero)
    }
  })
  const reward = questObject(attributes.reward)
  if (!reward) return references
  const items = (values: unknown[], prefix: QuestPath) => values.forEach((value, index) => {
    const item = splitQuestItemReward(value)
    if (item && !questItemRewardError(value)) add([...prefix, index], "items", item.id)
  })
  if (Array.isArray(reward.items)) items(reward.items, ["reward", "items"])
  if (Array.isArray(reward.alter)) reward.alter.forEach((group, index) => { if (Array.isArray(group)) items(group, ["reward", "alter", index]) })
  const ranks = questObject(reward.rank)
  if (ranks) for (const [id, value] of Object.entries(ranks)) {
    const path = ["reward", "rank", id]
    if (touched.has(questPathKey(path))) references.push({ path, table: "ranks", id })
    const condition = questRankCondition(questObject(value)?.reqs)
    if (condition && questPathTouched(touched, [...path, "reqs", 0])) references.push({ path: [...path, "reqs", 0], table: "ranks", id: condition.rank })
  }
  return references
}

export function questMissingRecord(error: unknown): boolean {
  const object = questObject(error)
  return object?.code === "not_found" || error instanceof Error && /not[ _]found|не найден/i.test(error.message) || typeof error === "string" && /not[ _]found|не найден/i.test(error)
}
