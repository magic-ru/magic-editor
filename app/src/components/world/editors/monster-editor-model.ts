import type { EntityAttributes } from "@/components/world/entity-editor-types"
import type { CatalogLink } from "@/lib/catalog-api"

export type MonsterPath = (string | number)[]

export const monsterObject = (value: unknown): EntityAttributes | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as EntityAttributes)
    : null

export const monsterHas = (object: EntityAttributes, key: string) =>
  Object.prototype.hasOwnProperty.call(object, key)

export function monsterValue(
  object: EntityAttributes,
  path: MonsterPath
): unknown {
  let current: unknown = object
  for (const key of path) {
    if (Array.isArray(current) && typeof key === "number")
      current = current[key]
    else if (monsterObject(current) && typeof key === "string")
      current = monsterHas(current as EntityAttributes, key)
        ? (current as EntityAttributes)[key]
        : undefined
    else return undefined
  }
  return current
}

export const monsterColumn = (
  attributes: EntityAttributes,
  effective: EntityAttributes,
  key: string
) => (monsterHas(attributes, key) ? attributes[key] : effective[key])

export function withMonsterValue(
  attributes: EntityAttributes,
  path: MonsterPath,
  value: unknown
): EntityAttributes {
  if (!path.length || value === undefined) return attributes
  const update = (current: unknown, depth: number): unknown => {
    const key = path[depth]
    if (typeof key === "number") {
      if (
        !Array.isArray(current) ||
        !Number.isInteger(key) ||
        key < 0 ||
        key >= current.length
      )
        return current
      const child =
        depth === path.length - 1 ? value : update(current[key], depth + 1)
      if (Object.is(child, current[key])) return current
      return current.map((entry, index) => (index === key ? child : entry))
    }
    const object = monsterObject(current)
    if (!object && current !== undefined) return current
    const previous = object && monsterHas(object, key) ? object[key] : undefined
    const child =
      depth === path.length - 1 ? value : update(previous, depth + 1)
    if (object && monsterHas(object, key) && Object.is(child, object[key]))
      return current
    if (child === undefined && depth !== path.length - 1) return current
    return { ...object, [key]: child }
  }
  return update(attributes, 0) as EntityAttributes
}

export function withoutMonsterValue(
  attributes: EntityAttributes,
  path: MonsterPath
): EntityAttributes {
  if (path.length < 2) return attributes
  const parentPath = path.slice(0, -1)
  const parent = parentPath.length
    ? monsterValue(attributes, parentPath)
    : attributes
  const key = path[path.length - 1]
  if (typeof key === "number" && Array.isArray(parent)) {
    if (!Number.isInteger(key) || key < 0 || key >= parent.length)
      return attributes
    return withMonsterValue(
      attributes,
      parentPath,
      parent.filter((_, index) => index !== key)
    )
  }
  const object = monsterObject(parent)
  if (!object || typeof key !== "string" || !monsterHas(object, key))
    return attributes
  const next = { ...object }
  delete next[key]
  return parentPath.length
    ? withMonsterValue(attributes, parentPath, next)
    : next
}

export const monsterText = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : ""

export const monsterNumber = (value: unknown): number | null => {
  if (typeof value !== "string" && typeof value !== "number") return null
  if (
    typeof value === "string" &&
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())
  )
    return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

export function monsterEditedNumber(
  text: string,
  previous: unknown
): string | number {
  if (!text.trim()) return text
  const value = monsterNumber(text)
  return typeof previous === "string" || value === null ? text : value
}

export function monsterEditedFlag(enabled: boolean, previous: unknown) {
  if (typeof previous === "boolean") return enabled
  if (typeof previous === "string") return enabled ? "1" : "0"
  return enabled ? 1 : 0
}

export type MonsterReferenceRow = {
  key: string | number
  id: unknown
  value: unknown
  object: EntityAttributes | null
  mode: "array-object" | "array-id" | "map"
  supported: boolean
}

export type MonsterReferenceIdField = "ability_id" | "perk_id" | "group_id"

const isReferenceId = (value: unknown) =>
  (typeof value === "number" || typeof value === "string") &&
  /^\d+$/.test(String(value)) &&
  Number.isSafeInteger(Number(value)) &&
  Number(value) > 0

const sameReferenceId = (left: unknown, right: unknown) =>
  isReferenceId(left) && isReferenceId(right)
    ? Number(left) === Number(right)
    : Object.is(left, right)

const scalarReferenceId = (value: unknown) =>
  value === undefined ||
  value === null ||
  typeof value === "string" ||
  typeof value === "number"

const lootIdField = (object: EntityAttributes) =>
  monsterHas(object, "group") &&
  object.group !== null &&
  object.group !== undefined &&
  object.group !== "" &&
  object.group !== "0" &&
  object.group !== 0 &&
  object.group !== false
    ? "group"
    : monsterHas(object, "group_id") || !monsterHas(object, "group")
      ? "group_id"
      : "group"

const conflictingLootIds = (object: EntityAttributes) =>
  monsterHas(object, "group") &&
  monsterHas(object, "group_id") &&
  isReferenceId(object.group) &&
  isReferenceId(object.group_id) &&
  !sameReferenceId(object.group, object.group_id)

export function monsterReferenceRows(
  value: unknown,
  idField: MonsterReferenceIdField
): MonsterReferenceRow[] | null {
  if (value === undefined) return []
  if (Array.isArray(value)) {
    return value.map((entry, key) => {
      const object = monsterObject(entry)
      const id = object
        ? object[idField === "group_id" ? lootIdField(object) : idField]
        : entry
      return {
        key,
        id,
        value: entry,
        object,
        mode: object ? "array-object" : "array-id",
        supported:
          object !== null
            ? scalarReferenceId(id) &&
              !(idField === "group_id" && conflictingLootIds(object))
            : isReferenceId(entry),
      }
    })
  }
  const object = monsterObject(value)
  if (!object || idField === "group_id") return null
  return Object.entries(object).map(([key, entry]) => {
    const overrides = monsterObject(entry)
    const id =
      overrides && monsterHas(overrides, idField) ? overrides[idField] : key
    return {
      key,
      id,
      value: entry,
      object: overrides,
      mode: "map",
      supported: overrides !== null && scalarReferenceId(id),
    }
  })
}

export function monsterReferencePath(
  field: string,
  row: MonsterReferenceRow
): MonsterPath {
  return [field, row.key]
}

export function monsterReferenceIdPath(
  field: string,
  row: MonsterReferenceRow,
  idField: MonsterReferenceIdField
): MonsterPath {
  return row.object
    ? [
        field,
        row.key,
        idField === "group_id" ? lootIdField(row.object) : idField,
      ]
    : [field, row.key]
}

export function monsterChangeReferenceId(
  attributes: EntityAttributes,
  field: string,
  row: MonsterReferenceRow,
  idField: MonsterReferenceIdField,
  id: string
): EntityAttributes {
  if (!isReferenceId(id)) return attributes
  const rows = monsterReferenceRows(attributes[field], idField)
  const current = rows?.find(
    (entry) => entry.key === row.key && Object.is(entry.id, row.id)
  )
  if (
    !current?.supported ||
    rows?.some(
      (entry) => entry.key !== current.key && sameReferenceId(entry.id, id)
    )
  )
    return attributes
  const nextId = monsterEditedNumber(id, current.id)
  if (current.mode !== "map") {
    let next = withMonsterValue(
      attributes,
      monsterReferenceIdPath(field, current, idField),
      nextId
    )
    if (
      idField === "group_id" &&
      current.object &&
      isReferenceId(current.object.group) &&
      isReferenceId(current.object.group_id) &&
      sameReferenceId(current.object.group, current.object.group_id)
    ) {
      for (const alias of ["group", "group_id"])
        next = withMonsterValue(
          next,
          [field, current.key, alias],
          monsterEditedNumber(id, current.object[alias])
        )
    }
    return next
  }
  const map = monsterObject(attributes[field])
  if (!map || (String(current.key) !== id && monsterHas(map, id)))
    return attributes
  if (String(current.key) === id && Object.is(nextId, current.id))
    return attributes
  const nextValue =
    current.object && monsterHas(current.object, idField)
      ? { ...current.object, [idField]: nextId }
      : current.value
  return {
    ...attributes,
    [field]: Object.fromEntries(
      Object.entries(map).map(([key, value]) =>
        key === String(current.key) ? [id, nextValue] : [key, value]
      )
    ),
  }
}

export function monsterAddReference(
  attributes: EntityAttributes,
  field: "abilities" | "perks" | "loot_groups",
  id: string
): EntityAttributes {
  if (!isReferenceId(id)) return attributes
  const idField =
    field === "abilities"
      ? "ability_id"
      : field === "perks"
        ? "perk_id"
        : "group_id"
  const current = attributes[field]
  const rows = monsterReferenceRows(current, idField)
  if (!rows || rows.some((row) => sameReferenceId(row.id, id)))
    return attributes
  if (monsterObject(current)) {
    if (monsterHas(current as EntityAttributes, id)) return attributes
    return withMonsterValue(
      attributes,
      [field, id],
      field === "abilities" ? { weight: 1 } : {}
    )
  }
  const example = rows.find((row) => row.supported)
  const nextId = monsterEditedNumber(id, example?.id)
  const entry =
    example?.mode === "array-id" || (field === "perks" && !example)
      ? nextId
      : field === "abilities"
        ? { ability_id: nextId, weight: 1 }
        : field === "perks"
          ? { perk_id: nextId }
          : {
              [example?.object ? lootIdField(example.object) : "group_id"]:
                nextId,
            }
  return withMonsterValue(
    attributes,
    [field],
    [...(Array.isArray(current) ? current : []), entry]
  )
}

export function monsterMoveReference(
  attributes: EntityAttributes,
  field: string,
  from: number,
  to: number
): EntityAttributes {
  const array = attributes[field]
  if (
    !Array.isArray(array) ||
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from >= array.length ||
    to >= array.length ||
    from === to
  )
    return attributes
  const next = [...array]
  const [entry] = next.splice(from, 1)
  next.splice(to, 0, entry)
  return withMonsterValue(attributes, [field], next)
}

export type MonsterLink = CatalogLink & { path: string }

export function monsterLinks(attributes: EntityAttributes): MonsterLink[] {
  const links: MonsterLink[] = []
  const add = (table: string, id: unknown, path: string) => {
    if ((typeof id === "number" || typeof id === "string") && String(id).trim())
      links.push({ table, id: String(id), path })
  }
  for (const [field, idField, table] of [
    ["abilities", "ability_id", "abilities"],
    ["perks", "perk_id", "perks"],
    ["loot_groups", "group_id", "loot_groups"],
  ] as const) {
    for (const row of monsterReferenceRows(attributes[field], idField) ?? [])
      if (isReferenceId(row.id)) add(table, row.id, `${field}.${row.key}`)
  }
  if (typeof attributes.trait_power === "string")
    add("traits", attributes.trait_power, "trait_power")
  for (const key of Object.keys(monsterObject(attributes.trait_stat) ?? {}))
    add("traits", key, `trait_stat.${key}`)
  for (const link of monsterNestedLinks(attributes))
    if (
      !links.some(
        (entry) =>
          entry.table === link.table &&
          entry.id === link.id &&
          entry.path === link.path
      )
    )
      links.push(link)
  return links
}

export function monsterNestedLinks(value: unknown, path = ""): MonsterLink[] {
  const result: MonsterLink[] = []
  const tables: Record<string, string> = {
    effect_id: "effects",
    ability_id: "abilities",
    perk_id: "perks",
    quest_id: "quests",
    modifier_id: "ability_modifiers",
    item_id: "items",
    group_id: "loot_groups",
  }
  const visit = (entry: unknown, at: string) => {
    if (Array.isArray(entry)) {
      entry.forEach((child, index) => visit(child, `${at}[${index}]`))
      return
    }
    const object = monsterObject(entry)
    if (!object) return
    for (const [key, child] of Object.entries(object)) {
      const nextPath = at ? `${at}.${key}` : key
      if (monsterHas(tables, key) && isReferenceId(child))
        result.push({ table: tables[key], id: String(child), path: nextPath })
      if (key === "self_effects" || key === "target_effects") {
        for (const id of Object.keys(monsterObject(child) ?? {}))
          if (isReferenceId(id))
            result.push({ table: "effects", id, path: `${nextPath}.${id}` })
      }
      if (key === "modifiers" && Array.isArray(child)) {
        child.forEach((id, index) => {
          if (isReferenceId(id))
            result.push({
              table: "ability_modifiers",
              id: String(id),
              path: `${nextPath}[${index}]`,
            })
        })
      }
      visit(child, nextPath)
    }
  }
  visit(value, path)
  return result
}

export const MONSTER_STAT_LABELS: Record<string, string> = {
  level: "Уровень",
  max_hp: "Максимум HP",
  hp: "Текущие HP",
  max_ap: "Очки действия (ОД)",
  ap: "Текущие ОД",
  max_mp: "Очки перемещения (ОП)",
  mp: "Текущие ОП",
  max_rage: "Максимум ярости",
  rage: "Текущая ярость",
  strength: "Сила",
  agility: "Ловкость",
  faith: "Вера",
  mind: "Разум",
  vitality: "Живучесть",
  power: "Атака",
  skill: "Мастерство",
  critical: "Критический удар",
  resilence: "Стойкость",
  dodge: "Уворот",
  block: "Блок",
  armor: "Броня",
  resist: "Сопротивление",
  critical_power: "Сила критического удара",
  absorb: "Поглощение",
  armor_ignore: "Игнорирование брони",
  resist_ignore: "Игнорирование сопротивления",
  base_damage: "Базовый урон",
  damage_mod: "Множитель урона, %",
  damage_seed: "Разброс урона",
}

export const MONSTER_EDITABLE_STATS = [
  "max_ap",
  "max_mp",
  "max_rage",
  "damage_mod",
  "damage_seed",
]

const CLASS_GROWTH: Record<string, number[]> = {
  "Monster::Warrior": [75, 20, 20, 0, 50],
  "Monster::Mage": [0, 35, 35, 80, 15],
  "Monster::Mage2": [0, 35, 35, 80, 15],
  "Monster::Diversant": [25, 75, 0, 40, 25],
  "Monster::Shaman": [25, 0, 75, 25, 40],
  "Monster::Doll": [0, 0, 0, 0, 0],
  "Monster::Doll2": [1, 300, 1, 1, 1],
}

export function monsterBaseStats(
  attributes: EntityAttributes,
  effective: EntityAttributes
) {
  const className = monsterText(monsterColumn(attributes, effective, "class"))
  const growth = monsterHas(CLASS_GROWTH, className)
    ? CLASS_GROWTH[className]
    : null
  const level = monsterHas(attributes, "default_level")
    ? monsterNumber(attributes.default_level)
    : 1
  const quality = monsterHas(attributes, "quality")
    ? monsterNumber(attributes.quality)
    : 0
  if (
    !growth ||
    level === null ||
    quality === null ||
    level < 1 ||
    !Number.isInteger(level) ||
    quality < 0
  )
    return null
  const primary = Object.fromEntries(
    ["strength", "agility", "faith", "mind", "vitality"].map((key, index) => [
      key,
      Math.trunc((growth[index] * (level + 5)) / 20),
    ])
  )
  return {
    level,
    ...primary,
    max_hp: Math.trunc(50 + 20 * (level - 1) + primary.vitality * 2),
    base_damage: Math.trunc(((500 + 100 * (3 + quality)) * (level + 4)) / 500),
  }
}

export function monsterRewardPreview(attributes: EntityAttributes) {
  const level = monsterHas(attributes, "default_level")
    ? monsterNumber(attributes.default_level)
    : 1
  const exp = monsterHas(attributes, "exp_mod")
    ? monsterNumber(attributes.exp_mod)
    : 1
  const loot = monsterHas(attributes, "loot_mod")
    ? monsterNumber(attributes.loot_mod)
    : 1
  const costs = [
    3, 5, 10, 14, 18, 22, 26, 31, 36, 40, 40, 40, 40, 40, 40, 44, 48, 52, 56,
    60, 64, 68, 72, 76,
  ]
  const validLevel = level !== null && level >= 1 && Number.isInteger(level)
  return {
    exp: validLevel && exp !== null ? exp * 5 * (level + 4) : null,
    loot: validLevel && loot !== null ? loot * (costs[level - 1] ?? 80) : null,
  }
}

export function monsterConditionText(value: unknown): string | null {
  if (!Array.isArray(value)) return null
  if (value.length === 1 && value[0] === "direct_sight")
    return "Прямая видимость"
  if (
    value.length === 2 &&
    value[0] === "effect" &&
    typeof value[1] === "string"
  )
    return `Есть группа эффекта «${value[1]}»`
  if (value.length === 2 && value[0] === "none") {
    const inner = monsterConditionText(value[1])
    if (inner && Array.isArray(value[1]) && value[1][0] === "effect")
      return `Нет группы эффекта «${value[1][1]}»`
  }
  return null
}

export function monsterValidation(
  attributes: EntityAttributes,
  totem = attributes.schema === "Totem" || attributes.class === "Totem"
): string[] {
  const errors: string[] = []
  const numeric = (
    value: unknown,
    label: string,
    min = 0,
    integer = false,
    max = Infinity
  ) => {
    if (
      value === undefined ||
      value === null ||
      (typeof value !== "number" && typeof value !== "string")
    )
      return
    const number = monsterNumber(value)
    if (number === null)
      errors.push(`${label}: требуется число; пустое значение не равно нулю.`)
    else if (
      number < min ||
      number > max ||
      (integer && !Number.isInteger(number))
    )
      errors.push(
        `${label}: ${integer ? "целое число" : "число"} ${max === Infinity ? `не меньше ${min}` : `от ${min} до ${max}`}.`
      )
  }
  if (typeof attributes.name === "string" && !attributes.name.trim())
    errors.push("Название монстра не может быть пустым.")
  if (!totem) {
    numeric(attributes.default_level, "Уровень", 1, true)
    for (const field of [
      "quality",
      "exp_mod",
      "loot_mod",
      "agro_attack",
      "agro_warn",
    ])
      numeric(attributes[field], field)
    numeric(attributes.kill_number, "kill_number", 1, true)
    numeric(monsterObject(attributes.ai)?.view_dist, "ai.view_dist", 0)
    for (const [key, value] of Object.entries(
      monsterObject(attributes.trait_stat) ?? {}
    ))
      numeric(value, `trait_stat.${key}`)
  }
  for (const [key, value] of Object.entries(
    monsterObject(attributes.stats) ?? {}
  ))
    if (
      MONSTER_EDITABLE_STATS.includes(key) &&
      (!totem || key === "damage_mod" || key === "damage_seed")
    )
      numeric(value, `stats.${key}`)
  if (totem) {
    numeric(
      monsterObject(attributes.ability)?.ability_id,
      "ability.ability_id",
      1,
      true
    )
    return errors
  }
  for (const [field, idField] of [
    ["abilities", "ability_id"],
    ["perks", "perk_id"],
    ["loot_groups", "group_id"],
  ] as const) {
    const rows = monsterReferenceRows(attributes[field], idField)
    for (const row of rows ?? []) {
      if (!row.supported) continue
      numeric(row.id, `${field}.${row.key}.${idField}`, 1, true)
      if (!row.object) continue
      if (field === "abilities") {
        for (const key of ["weight", "pre_cooldown", "cooldown"])
          numeric(row.object[key], `${field}.${row.key}.${key}`)
      }
      if (field === "loot_groups") {
        numeric(row.object.weight, `loot_groups.${row.key}.weight`)
        numeric(row.object.prob, `loot_groups.${row.key}.prob`)
      }
    }
  }
  return errors
}
