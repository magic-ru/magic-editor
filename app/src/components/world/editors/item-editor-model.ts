import type { EntityAttributes } from "../entity-editor-types"

export const ITEM_CLASSES: Record<string, string> = {
  "Item::Equipment": "Экипировка",
  "Item::Consument": "Расходный предмет",
  "Item::Materials": "Материал",
  "Item::QuestItem": "Квестовый предмет",
  "Item::Usable": "Используемый предмет",
  "Item::Cast": "Предмет заклинания",
  "Item::Gift": "Подарок",
  "Item::ValentineGift": "Валентинка",
  "Item::Money": "Валюта",
  "Item::Art": "Иллюзорный предмет",
}

export const ITEM_EQUIPMENT = [
  ["weapon", "Оружие"],
  ["helmet", "Шлем"],
  ["amulet", "Амулет"],
  ["chest", "Доспех"],
  ["cloak", "Плащ"],
  ["ring", "Кольцо"],
  ["bracer", "Наруч"],
  ["gloves", "Перчатки"],
  ["belt", "Пояс"],
  ["leggings", "Поножи"],
  ["boots", "Сапоги"],
] as const

export const ITEM_SLOTS = [
  ["weapon", "Оружие"],
  ["helmet", "Шлем"],
  ["amulet", "Амулет"],
  ["chest", "Доспех"],
  ["cloak", "Плащ"],
  ["ring1", "Кольцо 1"],
  ["ring2", "Кольцо 2"],
  ["bracer1", "Наруч 1"],
  ["bracer2", "Наруч 2"],
  ["gloves", "Перчатки"],
  ["belt", "Пояс"],
  ["leggings", "Поножи"],
  ["boots", "Сапоги"],
] as const

export const ITEM_CHARACTER_CLASSES = [
  ["warrior", "Воин"],
  ["mage", "Маг"],
  ["diversant", "Диверсант"],
  ["shaman", "Шаман"],
] as const

export const ITEM_STAT_LABELS: Record<string, string> = {
  strength: "Сила",
  agility: "Ловкость",
  vitality: "Живучесть",
  mind: "Разум",
  skill: "Умение",
  faith: "Вера",
  power: "Мощь",
  armor: "Броня",
  resist: "Сопротивление",
  critical: "Шанс критического удара",
  dodge: "Уклонение",
  block: "Блок",
  resilence: "Стойкость",
  absorb: "Поглощение",
  armor_ignore: "Игнорирование брони",
  resist_ignore: "Игнорирование сопротивления",
  critical_power: "Сила критического удара",
}

export const ITEM_MODIFIER_GROUPS = [
  {
    key: "absolute",
    label: "Прибавки",
    description:
      "Значение прибавляется к характеристике до процентного изменения.",
  },
  {
    key: "percent",
    label: "Проценты",
    description:
      "Процентное изменение характеристики после абсолютной прибавки.",
  },
  {
    key: "overwrite",
    label: "Замены",
    description:
      "Подменяет значение характеристики, имеет приоритет над остальными группами.",
  },
  {
    key: "maximum",
    label: "Максимумы",
    description:
      "Максимум вложенных источников заменяет базовое значение, прибавки и проценты; overwrite имеет более высокий приоритет.",
  },
] as const

export const ITEM_FIELD_LABELS: Record<string, string> = {
  name: "Название",
  description: "Описание",
  icon: "Иконка предмета",
  model: "Модель предмета",
  avatar_model: "Модель на персонаже",
  color: "Цвет / код оттенка",
  quality: "Качество",
  max_level: "Максимальный уровень",
  default_level: "Начальный уровень",
  auto_level: "Автоматический уровень",
  equipment_type: "Тип экипировки",
  armor_type: "Тип брони",
  consument_type: "Тип использования",
  allowed_slots: "Слоты экипировки",
  req_level: "Требуемый уровень",
  req_class: "Требования к классу",
  req_rank: "Требования к рангам",
  weight: "Вес",
  stackable: "Складывается в стопку",
  dropable: "Метка выпадения",
  bind_target: "Кому привязывать",
  bind_type: "Когда привязывать",
  bound_to: "Значение привязки",
  expire_time: "Срок существования, сек.",
  override_price: "Цена вместо расчётной",
  shop_type: "Категория магазина",
  item_group: "Группа в редакторе",
  group: "Группа предмета",
  ability_id: "Связанная способность",
  mod_seed: "Параметр генерации (mod_seed)",
  pool: "Пул генерации",
  modifiers: "Модификаторы",
  procs: "Срабатывания (procs)",
  param: "Параметры подтипа (param)",
  crystal: "Тип кристалла (crystal)",
  level_overmax: "Уровень сверх максимума",
  test: "Тестовый предмет",
}

export const ITEM_READONLY_FIELDS = new Set(["item_id", "class", "schema"])

export const itemObject = (value: unknown): EntityAttributes | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as EntityAttributes)
    : null

export function itemValue(
  attributes: EntityAttributes,
  effective: EntityAttributes,
  field: string
): unknown {
  return Object.hasOwn(attributes, field) ? attributes[field] : effective[field]
}

export const itemText = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value) : ""

export const itemScalar = (value: unknown): boolean =>
  value == null || typeof value === "string" || typeof value === "number"

export function sameItemValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (
    left === null ||
    right === null ||
    typeof left !== "object" ||
    typeof right !== "object"
  )
    return false
  if (Array.isArray(left) !== Array.isArray(right)) return false
  if (
    Array.isArray(left) &&
    Array.isArray(right) &&
    left.length !== right.length
  )
    return false
  const a = left as EntityAttributes
  const b = right as EntityAttributes
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && sameItemValue(a[key], b[key]))
  )
}

export function itemNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  if (typeof value !== "string") return null
  const text = value.trim()
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return null
  const number = Number(text)
  return Number.isFinite(number) ? number : null
}

export function itemNumberEdit(
  text: string,
  asNumber: boolean
): string | number {
  const number = itemNumber(text)
  return asNumber && number !== null ? number : text
}

type ItemInputResult<T> =
  { value: T; error: null } | { value?: never; error: string }

export function itemNumberInput(
  text: string,
  asNumber: boolean
): ItemInputResult<string | number> {
  if (itemNumber(text) === null) {
    return {
      error: text.trim()
        ? "Нужно конечное число; дробная часть отделяется точкой."
        : "Введите число; пустой ввод ещё не применён.",
    }
  }
  return { value: itemNumberEdit(text, asNumber), error: null }
}

function finiteItemJson(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value)
  if (value === null || typeof value !== "object") return true
  return Object.values(value).every(finiteItemJson)
}

export function itemJsonInput(text: string): ItemInputResult<unknown> {
  try {
    const value: unknown = JSON.parse(text)
    return finiteItemJson(value)
      ? { value, error: null }
      : {
          error:
            "JSON содержит неконечное число. Уменьшите значение или показатель степени.",
        }
  } catch {
    return { error: "Некорректный JSON. Проверьте кавычки, запятые и скобки." }
  }
}

export const itemFlag = (value: unknown): boolean =>
  value === true || value === 1 || value === "1"

export const itemFlagSupported = (value: unknown): boolean =>
  value == null ||
  value === true ||
  value === false ||
  value === 1 ||
  value === 0 ||
  value === "1" ||
  value === "0" ||
  value === ""

export function itemFlagEdit(previous: unknown, checked: boolean): unknown {
  if (typeof previous === "boolean") return checked
  if (typeof previous === "string") return checked ? "1" : "0"
  return checked ? 1 : 0
}

export function withItemField(
  attributes: EntityAttributes,
  field: string,
  value: unknown
): EntityAttributes {
  return ITEM_READONLY_FIELDS.has(field)
    ? attributes
    : { ...attributes, [field]: value }
}

export function withItemPath(
  value: unknown,
  path: readonly string[],
  next: unknown
): EntityAttributes {
  const object = itemObject(value)
  if (!object && value != null)
    throw new Error("Нельзя заменить существующую структуру автоматически")
  const [key, ...rest] = path
  if (key === undefined) throw new Error("Не указан путь поля")
  const child = object && Object.hasOwn(object, key) ? object[key] : undefined
  return {
    ...object,
    [key]: rest.length ? withItemPath(child, rest, next) : next,
  }
}

export function withoutItemPath(
  value: unknown,
  path: readonly string[]
): EntityAttributes {
  const object = itemObject(value)
  if (!object) throw new Error("Ожидался объект")
  const [key, ...rest] = path
  if (key === undefined) throw new Error("Не указан путь поля")
  const next = { ...object }
  if (rest.length) next[key] = withoutItemPath(object[key], rest)
  else delete next[key]
  return next
}

export function itemMembership(
  previous: unknown,
  key: string,
  checked: boolean
): unknown[] {
  if (previous != null && !Array.isArray(previous))
    throw new Error("Ожидался массив")
  const array: unknown[] = Array.isArray(previous) ? previous : []
  return checked
    ? array.includes(key)
      ? [...array]
      : [...array, key]
    : array.filter((entry) => entry !== key)
}

export function itemDefaultSlots(equipmentType: unknown): string[] {
  if (equipmentType === "ring" || equipmentType === "bracer") {
    return [`${equipmentType}1`, `${equipmentType}2`]
  }
  return typeof equipmentType === "string" || typeof equipmentType === "number"
    ? [String(equipmentType)]
    : []
}

export function itemReferenceId(value: unknown): string | null {
  const text = itemText(value).trim()
  return /^\d+$/.test(text) ? BigInt(text).toString() : null
}

export type ItemNumericLeaf = { path: string[]; value: unknown }

export function itemNumericLeaves(
  value: unknown,
  path: string[] = []
): ItemNumericLeaf[] {
  const object = itemObject(value)
  if (!object) return path.length && itemScalar(value) ? [{ path, value }] : []
  return Object.entries(object).flatMap(([key, child]) =>
    itemNumericLeaves(child, [...path, key])
  )
}

export function itemKeyError(key: string, object: unknown): string | null {
  if (!key.trim()) return "Укажите код."
  if (!/^[A-Za-z0-9_!+-]+$/.test(key))
    return "Код должен состоять из букв латиницы, цифр, _ или -."
  if (["__proto__", "prototype", "constructor"].includes(key))
    return "Этот код зарезервирован."
  const existing = itemObject(object)
  if (existing && Object.hasOwn(existing, key))
    return "Такой код уже существует."
  return null
}

export function itemNumericError(value: unknown): string | null {
  if (value == null || (typeof value === "string" && value.trim() === ""))
    return null
  return itemNumber(value) === null
    ? "Нужно конечное число; дробная часть отделяется точкой."
    : null
}

export function validateItem(
  attributes: EntityAttributes,
  effective: EntityAttributes
): Record<string, string> {
  const errors: Record<string, string> = {}
  const get = (field: string) => itemValue(attributes, effective, field)
  if (typeof get("name") !== "string" || !itemText(get("name")).trim()) {
    errors.name = "Укажите название предмета."
  }
  for (const field of [
    "quality",
    "max_level",
    "default_level",
    "req_level",
    "weight",
    "expire_time",
    "override_price",
    "mod_seed",
    "pool",
    "crystal",
    "ability_id",
  ]) {
    const error = itemNumericError(get(field))
    if (error) errors[field] = error
  }
  if (
    get("ability_id") != null &&
    itemText(get("ability_id")).trim() &&
    !itemReferenceId(get("ability_id"))
  ) {
    errors.ability_id =
      "ID способности должен быть целым неотрицательным числом."
  }
  const ranks = itemObject(get("req_rank"))
  if (ranks) {
    for (const [id, value] of Object.entries(ranks)) {
      if (!itemScalar(value)) continue
      const error = itemNumericError(value)
      if (error) errors[`req_rank.${id}`] = error
    }
  }
  const modifiers = itemObject(get("modifiers"))
  if (modifiers) {
    for (const group of ITEM_MODIFIER_GROUPS) {
      for (const leaf of itemNumericLeaves(modifiers[group.key])) {
        const error = itemNumericError(leaf.value)
        if (error)
          errors[`modifiers.${group.key}.${leaf.path.join(".")}`] = error
      }
    }
  }
  return errors
}
