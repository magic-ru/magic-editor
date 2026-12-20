import { describe, expect, it } from "vitest"
import type { EntityAttributes } from "@/components/world/entity-editor-types"
import {
  monsterAddReference,
  monsterBaseStats,
  monsterChangeReferenceId,
  monsterColumn,
  monsterConditionText,
  monsterEditedFlag,
  monsterEditedNumber,
  monsterLinks,
  monsterMoveReference,
  monsterNestedLinks,
  monsterNumber,
  monsterReferenceIdPath,
  monsterReferenceRows,
  monsterRewardPreview,
  monsterValidation,
  monsterValue,
  withMonsterValue,
  withoutMonsterValue,
  type MonsterPath,
  type MonsterReferenceIdField,
} from "./monster-editor-model"

function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

function row(
  attributes: EntityAttributes,
  field: string,
  idField: MonsterReferenceIdField,
  index = 0
) {
  const result = monsterReferenceRows(attributes[field], idField)?.[index]
  if (!result) throw new Error("Отсутствует тестовая связь")
  return result
}

describe("полные attributes и неизменяемые вложенные поля", () => {
  it("меняет только заданный путь, сохраняя неизвестные поля и JSON-типы", () => {
    const source = freeze({
      name: "Раккудус",
      stats: {
        max_ap: "5",
        max_mp: "4",
        custom: { enabled: false, count: null },
      },
      ai: { class: "Furious", extra: [1, "2", null] },
      abilities: [
        { ability_id: 106, weight: "3", param: { nested: { value: "raw" } } },
      ],
      perks: null,
      kill_number: [163, 166],
      unknown: { empty: "", zero: 0, boolean: true, null: null },
    })
    const snapshot = JSON.stringify(source)
    const next = withMonsterValue(source, ["stats", "max_ap"], "6")
    expect(next).toEqual({ ...source, stats: { ...source.stats, max_ap: "6" } })
    expect(next).not.toBe(source)
    expect(next.stats).not.toBe(source.stats)
    expect(monsterValue(next, ["stats", "custom"])).toBe(source.stats.custom)
    expect(next.abilities).toBe(source.abilities)
    expect(next.unknown).toBe(source.unknown)
    expect(JSON.stringify(source)).toBe(snapshot)
    expect(next).not.toHaveProperty("hp")
  })

  it("сохраняет вложенные переопределения при изменении списка", () => {
    const source = freeze({
      abilities: [
        {
          ability_id: "106",
          weight: "3",
          param: { target_effects: { "6": { ttl: null } } },
          custom: [false, ""],
        },
      ],
      extra: true,
    })
    const next = withMonsterValue(source, ["abilities", 0, "weight"], "4")
    expect(next).toEqual({
      ...source,
      abilities: [{ ...source.abilities[0], weight: "4" }],
    })
    expect(monsterValue(next, ["abilities", 0, "param"])).toBe(
      source.abilities[0].param
    )
  })

  it("создаёт только отсутствующие объекты, но не заменяет null или нестандартную структуру", () => {
    expect(withMonsterValue({ extra: false }, ["stats", "max_ap"], 5)).toEqual({
      extra: false,
      stats: { max_ap: 5 },
    })
    for (const stats of [null, "raw", 0, false, []]) {
      const source = { stats, extra: { untouched: true } }
      expect(withMonsterValue(source, ["stats", "max_ap"], 5)).toBe(source)
    }
  })

  it("не меняет исходник при пустом пути, прежнем значении и некорректном индексе", () => {
    const source = { stats: { max_ap: "5" }, perks: [1, 2] }
    expect(withMonsterValue(source, [], {})).toBe(source)
    expect(withMonsterValue(source, ["stats", "max_ap"], "5")).toBe(source)
    for (const index of [-1, 2, 0.5, NaN])
      expect(withMonsterValue(source, ["perks", index], 3)).toBe(source)
    expect(withMonsterValue(source, ["perks", "0"], 3)).toBe(source)
    expect(monsterValue(source, ["perks", "0"])).toBeUndefined()
  })

  it("удаляет только переопределение или строку массива без нормализации соседей", () => {
    const source = freeze({
      stats: { max_ap: "5", max_mp: null, unknown: true },
      perks: ["2", { perk_id: 3, custom: null }, false],
      extra: "raw",
    })
    expect(withoutMonsterValue(source, ["stats", "max_mp"])).toEqual({
      ...source,
      stats: { max_ap: "5", unknown: true },
    })
    const removed = withoutMonsterValue(source, ["perks", 0])
    expect(removed.perks).toEqual([source.perks[1], false])
    expect(monsterValue(removed, ["perks", 0])).toBe(source.perks[1])
    expect(withoutMonsterValue(source, ["extra"])).toBe(source)
    for (const path of [
      [],
      ["absent"],
      ["perks", 0.5],
      ["perks", 99],
    ] as MonsterPath[])
      expect(withoutMonsterValue(source, path)).toBe(source)
  })

  it("не удаляет существующие верхнеуровневые ключи и не создаёт undefined в JSON", () => {
    const source = freeze({
      name: "Монстр",
      trait_power: "normal",
      no_turn: "0",
      old_field: null,
      unknown: { enabled: false },
      stats: { max_ap: "5" },
    })
    for (const key of Object.keys(source)) {
      expect(withoutMonsterValue(source, [key])).toBe(source)
      expect(withMonsterValue(source, [key], undefined)).toBe(source)
    }
    expect(withMonsterValue(source, ["stats", "max_ap"], undefined)).toBe(
      source
    )
    const next = withoutMonsterValue(source, ["stats", "max_ap"])
    expect(Object.keys(JSON.parse(JSON.stringify(next)))).toEqual(
      Object.keys(source)
    )
    expect(next.old_field).toBeNull()
    expect(next.unknown).toBe(source.unknown)
  })

  it("использует effective только для отсутствующих колонок", () => {
    const effective = {
      name: "Колонка",
      class: "Monster::Mage",
      stats: { max_ap: 99 },
      extra: "column",
    }
    expect(monsterColumn({}, effective, "name")).toBe("Колонка")
    for (const value of [null, "", 0, false, undefined])
      expect(monsterColumn({ name: value }, effective, "name")).toBe(value)
    const next = withMonsterValue({}, ["name"], "Черновик")
    expect(next).toEqual({ name: "Черновик" })
    expect(next).not.toHaveProperty("stats")
    expect(next).not.toHaveProperty("extra")
  })

  it("не читает и не меняет прототип при JSON-ключах __proto__ и constructor", () => {
    const source = JSON.parse(
      '{"__proto__":{"custom":true},"constructor":{"raw":null},"stats":{"max_ap":"5"}}'
    ) as EntityAttributes
    const next = withMonsterValue(source, ["__proto__", "custom"], false)
    expect(monsterValue(next, ["__proto__", "custom"])).toBe(false)
    expect(monsterValue(source, ["__proto__", "custom"])).toBe(true)
    expect(monsterValue({}, ["constructor"])).toBeUndefined()
    expect(Object.getPrototypeOf(next)).toBe(Object.prototype)
    expect(Object.prototype).not.toHaveProperty("custom")
  })
})

describe("числа, строки, пустые значения и флаги", () => {
  it.each([
    ["6", "5", "6"],
    ["0.39", "100", "0.39"],
    ["6", 5, 6],
    ["0", null, 0],
    ["3", undefined, 3],
    ["", 5, ""],
    ["  ", null, "  "],
    ["-", 5, "-"],
    ["1e", 1, "1e"],
  ])("правка %j при исходном %j возвращает %j", (text, previous, expected) => {
    expect(monsterEditedNumber(text as string, previous)).toBe(expected)
  })

  it.each([
    undefined,
    null,
    "",
    " ",
    false,
    [],
    {},
    NaN,
    Infinity,
    "0xff",
    "1e",
    "NaN",
  ])("не трактует %j как ноль или допустимое число", (value) => {
    expect(monsterNumber(value)).toBeNull()
  })

  it("разбирает конечные десятичные числа без изменения сохранённого значения", () => {
    expect(monsterNumber(" 0.39 ")).toBe(0.39)
    expect(monsterNumber("1e2")).toBe(100)
    expect(monsterNumber(0)).toBe(0)
    expect(monsterEditedFlag(false, true)).toBe(false)
    expect(monsterEditedFlag(true, "0")).toBe("1")
    expect(monsterEditedFlag(false, 1)).toBe(0)
    expect(monsterEditedFlag(true, null)).toBe(1)
  })
})

describe("массивы, словари и скалярные ссылки", () => {
  it("распознаёт смешанный массив без преобразования записей", () => {
    const values = [
      { ability_id: "5", weight: "2" },
      106,
      "107",
      null,
      false,
      { ability_id: [1, 2], custom: true },
    ]
    const rows = monsterReferenceRows(values, "ability_id")!
    expect(rows.map((entry) => entry.mode)).toEqual([
      "array-object",
      "array-id",
      "array-id",
      "array-id",
      "array-id",
      "array-object",
    ])
    expect(rows.map((entry) => entry.supported)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
    ])
    rows.forEach((entry, index) => expect(entry.value).toBe(values[index]))
    expect(monsterReferenceRows(undefined, "ability_id")).toEqual([])
    for (const value of [null, true, 5, "5"])
      expect(monsterReferenceRows(value, "ability_id")).toBeNull()
  })

  it("замена ID сохраняет объект, его поля и тип ID", () => {
    const source = freeze({
      abilities: [
        {
          ability_id: "106",
          weight: "3",
          param: { movie: "special" },
          custom: null,
        },
      ],
      extra: false,
    })
    const next = monsterChangeReferenceId(
      source,
      "abilities",
      row(source, "abilities", "ability_id"),
      "ability_id",
      "1123"
    )
    expect(next).toEqual({
      ...source,
      abilities: [{ ...source.abilities[0], ability_id: "1123" }],
    })
    expect(monsterValue(next, ["abilities", 0, "param"])).toBe(
      source.abilities[0].param
    )
    const ids = { perks: ["12", 13], unknown: true }
    expect(
      monsterChangeReferenceId(
        ids,
        "perks",
        row(ids, "perks", "perk_id"),
        "perk_id",
        "14"
      )
    ).toEqual({ perks: ["14", 13], unknown: true })
  })

  it("переименовывает ключ словаря, не создавая массив или лишний ability_id", () => {
    const source = freeze({
      abilities: {
        "267": { weight: 10, pre_cooldown: 2, custom: { bool: false } },
        "266": { weight: 1 },
      },
      extra: null,
    })
    const rows = monsterReferenceRows(source.abilities, "ability_id")!
    const target = rows.find((entry) => entry.key === "267")!
    const next = monsterChangeReferenceId(
      source,
      "abilities",
      target,
      "ability_id",
      "300"
    )
    expect(next).toEqual({
      ...source,
      abilities: {
        "266": source.abilities["266"],
        "300": source.abilities["267"],
      },
    })
    expect(monsterValue(next, ["abilities", "300"])).toBe(
      source.abilities["267"]
    )
    expect(
      monsterValue(next, ["abilities", "300", "ability_id"])
    ).toBeUndefined()
    expect(
      monsterChangeReferenceId(source, "abilities", target, "ability_id", "266")
    ).toBe(source)
  })

  it("сохраняет явный ID и неизвестные значения словаря", () => {
    const source = freeze({
      perks: {
        "12": { perk_id: "12", modifiers: { raw: null } },
        "13": false,
        "14": null,
      },
    })
    const next = monsterChangeReferenceId(
      source,
      "perks",
      row(source, "perks", "perk_id"),
      "perk_id",
      "15"
    )
    expect(next.perks).toEqual({
      "13": false,
      "14": null,
      "15": { perk_id: "15", modifiers: { raw: null } },
    })
    const unsupported = monsterReferenceRows(source.perks, "perk_id")!.find(
      (entry) => entry.key === "13"
    )!
    expect(unsupported.supported).toBe(false)
    expect(
      monsterChangeReferenceId(source, "perks", unsupported, "perk_id", "16")
    ).toBe(source)
    expect(monsterAddReference(source, "perks", "13")).toBe(source)
  })

  it("добавляет запись в исходную форму списка без нормализации соседей", () => {
    expect(
      monsterAddReference({ abilities: ["5"], raw: null }, "abilities", "6")
    ).toEqual({ abilities: ["5", "6"], raw: null })
    expect(
      monsterAddReference(
        { abilities: [{ ability_id: "5", weight: "2" }] },
        "abilities",
        "6"
      )
    ).toEqual({
      abilities: [
        { ability_id: "5", weight: "2" },
        { ability_id: "6", weight: 1 },
      ],
    })
    expect(
      monsterAddReference(
        { perks: [{ perk_id: "12", raw: true }] },
        "perks",
        "13"
      )
    ).toEqual({ perks: [{ perk_id: "12", raw: true }, { perk_id: "13" }] })
    expect(
      monsterAddReference({ perks: { "12": { raw: true } } }, "perks", "13")
    ).toEqual({ perks: { "12": { raw: true }, "13": {} } })
    expect(monsterAddReference({ raw: false }, "abilities", "5")).toEqual({
      raw: false,
      abilities: [{ ability_id: 5, weight: 1 }],
    })
  })

  it("блокирует дубли, неверные ID, устаревшие строки и замену нестандартного контейнера", () => {
    const source = {
      abilities: [{ ability_id: "005", custom: true }, { ability_id: 6 }],
    }
    const target = row(source, "abilities", "ability_id")
    expect(monsterAddReference(source, "abilities", "5")).toBe(source)
    expect(
      monsterChangeReferenceId(source, "abilities", target, "ability_id", "006")
    ).toBe(source)
    for (const id of ["0", "", "-1", "1.5", "bad", "9007199254740993"])
      expect(
        monsterChangeReferenceId(source, "abilities", target, "ability_id", id)
      ).toBe(source)
    const changed = { abilities: [{ ability_id: 7 }, { ability_id: 6 }] }
    expect(
      monsterChangeReferenceId(changed, "abilities", target, "ability_id", "8")
    ).toBe(changed)
    for (const value of [null, "raw", 5, false]) {
      const unsupported = { abilities: value, extra: { preserve: true } }
      expect(monsterAddReference(unsupported, "abilities", "5")).toBe(
        unsupported
      )
    }
  })

  it("перемещает и удаляет целую строку массива вместе со всеми неизвестными полями", () => {
    const first = freeze({ ability_id: "5", custom: { nullable: null } })
    const source = freeze({ abilities: [first, "6", false], unknown: true })
    const next = monsterMoveReference(source, "abilities", 0, 2)
    expect(next.abilities).toEqual(["6", false, first])
    expect(monsterValue(next, ["abilities", 2])).toBe(first)
    expect(withoutMonsterValue(next, ["abilities", 0]).abilities).toEqual([
      false,
      first,
    ])
    for (const [from, to] of [
      [0, 0],
      [-1, 0],
      [0, 3],
      [0.5, 1],
    ])
      expect(monsterMoveReference(source, "abilities", from, to)).toBe(source)
    const map = { abilities: { "5": { weight: 1 } } }
    expect(monsterMoveReference(map, "abilities", 0, 1)).toBe(map)
  })

  it.each(["abilities", "perks", "loot_groups"] as const)(
    "сохраняет unknown/типы смешанного массива %s при замене и удалении",
    (field) => {
      const idField =
        field === "abilities"
          ? "ability_id"
          : field === "perks"
            ? "perk_id"
            : "group_id"
      const entries = [
        "5",
        {
          [idField]: "6",
          weight: "3",
          custom: { values: [0, "", null, false] },
        },
        null,
        false,
        { legacy: [1, "2"] },
      ]
      const source = freeze({ [field]: entries, old_field: null, extra: false })
      const before = JSON.stringify(source)
      const next = monsterChangeReferenceId(
        source,
        field,
        row(source, field, idField, 1),
        idField,
        "7"
      )
      expect(next[field]).toEqual([
        entries[0],
        { ...(entries[1] as EntityAttributes), [idField]: "7" },
        ...entries.slice(2),
      ])
      expect(monsterValue(next, [field, 1, "custom"])).toBe(
        (entries[1] as EntityAttributes).custom
      )
      const removed = withoutMonsterValue(next, [field, 0])
      expect(Array.isArray(removed[field])).toBe(true)
      expect(Object.keys(removed)).toEqual(Object.keys(source))
      expect(monsterValue(removed, [field, 1])).toBeNull()
      expect(monsterValue(removed, [field, 2])).toBe(false)
      expect(JSON.stringify(source)).toBe(before)
    }
  )
})

describe("лут: group / group_id, prob и неподдерживаемые поля", () => {
  it("меняет только исходный alias, сохраняя вероятность, количество и типы", () => {
    const source = freeze({
      loot_groups: [
        {
          group: "250",
          prob: "75",
          weight: 0,
          min_count: "1",
          max_count: "1",
          raw: { null: null },
        },
      ],
      loot_count: { unsupported: true },
    })
    const target = row(source, "loot_groups", "group_id")
    expect(monsterReferenceIdPath("loot_groups", target, "group_id")).toEqual([
      "loot_groups",
      0,
      "group",
    ])
    const next = monsterChangeReferenceId(
      source,
      "loot_groups",
      target,
      "group_id",
      "251"
    )
    expect(next).toEqual({
      ...source,
      loot_groups: [{ ...source.loot_groups[0], group: "251" }],
    })
    expect(monsterValue(next, ["loot_groups", 0, "group_id"])).toBeUndefined()
    expect(next.loot_count).toBe(source.loot_count)
    expect(
      monsterAddReference(source, "loot_groups", "251").loot_groups
    ).toEqual([source.loot_groups[0], { group: "251" }])
  })

  it("обновляет согласованные aliases независимо, сохраняя их JSON-типы", () => {
    const source = { loot_groups: [{ group: "250", group_id: 250, prob: 0 }] }
    expect(
      monsterChangeReferenceId(
        source,
        "loot_groups",
        row(source, "loot_groups", "group_id"),
        "group_id",
        "251"
      )
    ).toEqual({ loot_groups: [{ group: "251", group_id: 251, prob: 0 }] })
  })

  it("учитывает серверный fallback из пустого group, но не исправляет конфликтующие aliases", () => {
    const source = {
      loot_groups: [{ group: null, group_id: "250", raw: true }],
    }
    expect(row(source, "loot_groups", "group_id").id).toBe("250")
    expect(
      monsterChangeReferenceId(
        source,
        "loot_groups",
        row(source, "loot_groups", "group_id"),
        "group_id",
        "251"
      )
    ).toEqual({ loot_groups: [{ group: null, group_id: "251", raw: true }] })
    const conflict = {
      loot_groups: [{ group: 250, group_id: "251", prob: "75" }],
    }
    const target = row(conflict, "loot_groups", "group_id")
    expect(target.supported).toBe(false)
    expect(
      monsterChangeReferenceId(
        conflict,
        "loot_groups",
        target,
        "group_id",
        "252"
      )
    ).toBe(conflict)
    expect(monsterReferenceRows({ "250": { prob: 50 } }, "group_id")).toBeNull()
  })

  it("не превращает скалярную лут-ссылку в объект и не записывает проценты в weight", () => {
    const source = { loot_groups: ["250", 251], stats: { max_ap: "5" } }
    expect(
      monsterChangeReferenceId(
        source,
        "loot_groups",
        row(source, "loot_groups", "group_id"),
        "group_id",
        "252"
      )
    ).toEqual({ ...source, loot_groups: ["252", 251] })
    expect(
      monsterAddReference(source, "loot_groups", "252").loot_groups
    ).toEqual(["250", 251, "252"])
    const object = {
      loot_groups: [{ group_id: 250, weight: "1000", prob: null }],
    }
    const next = withMonsterValue(object, ["loot_groups", 0, "prob"], "0.39")
    expect(next.loot_groups).toEqual([
      { group_id: 250, weight: "1000", prob: "0.39" },
    ])
  })
})

describe("подтверждённые игровые ссылки и условия", () => {
  it("находит эффекты в полях и ID-словарях, но не в именах групп удаления", () => {
    const attrs = freeze({
      param: {
        target_effects: { "6": { chance: 100 }, physical: { remove: 1 } },
        self_effects: { "7": { ttl: null }, stat_buff: { remove: 1 } },
        meteor_effect: { effect_id: 8 },
        quest_id: "9",
      },
      modifiers: [1002, "1007", { percent: 10 }],
      subitems: [{ item_id: "251", weight: 1 }],
      subgroups: [{ group_id: 113 }],
      ability_id: 0,
      reqs: [["effect", "dot"]],
      constructor: 10,
    })
    const before = JSON.stringify(attrs)
    expect(monsterNestedLinks(attrs)).toEqual([
      { table: "effects", id: "6", path: "param.target_effects.6" },
      { table: "effects", id: "7", path: "param.self_effects.7" },
      { table: "effects", id: "8", path: "param.meteor_effect.effect_id" },
      { table: "quests", id: "9", path: "param.quest_id" },
      { table: "ability_modifiers", id: "1002", path: "modifiers[0]" },
      { table: "ability_modifiers", id: "1007", path: "modifiers[1]" },
      { table: "items", id: "251", path: "subitems[0].item_id" },
      { table: "loot_groups", id: "113", path: "subgroups[0].group_id" },
    ])
    expect(JSON.stringify(attrs)).toBe(before)
  })

  it("различает таблицы при одинаковом ID, включая одиночную ability тотема", () => {
    const links = monsterLinks({
      abilities: [6],
      perks: [6],
      loot_groups: [{ group: "6" }],
      trait_power: "normal",
      trait_stat: { warrior: 1 },
      ability: { ability_id: 7 },
      extra: { effect_id: 6 },
      kill_number: [163, 166],
    })
    expect(links).toEqual(
      expect.arrayContaining([
        { table: "abilities", id: "6", path: "abilities.0" },
        { table: "perks", id: "6", path: "perks.0" },
        { table: "loot_groups", id: "6", path: "loot_groups.0" },
        { table: "traits", id: "normal", path: "trait_power" },
        { table: "traits", id: "warrior", path: "trait_stat.warrior" },
        { table: "abilities", id: "7", path: "ability.ability_id" },
        { table: "effects", id: "6", path: "extra.effect_id" },
      ])
    )
    expect(links.some((link) => link.id === "163" || link.id === "166")).toBe(
      false
    )
  })

  it("разбирает только проверенные условия и не нормализует неизвестные", () => {
    expect(monsterConditionText(["direct_sight"])).toBe("Прямая видимость")
    expect(monsterConditionText(["effect", "dot"])).toBe(
      "Есть группа эффекта «dot»"
    )
    expect(monsterConditionText(["none", ["effect", "no_action"]])).toBe(
      "Нет группы эффекта «no_action»"
    )
    for (const value of [null, "raw", ["all", ["unknown"]], ["effect", 6]])
      expect(monsterConditionText(value)).toBeNull()
  })
})

describe("расчёты и валидация без выдуманных полей", () => {
  it("рассчитывает базу Warrior до склонностей и не записывает HP в attributes", () => {
    const attrs = freeze({
      class: "Monster::Warrior",
      default_level: "11",
      quality: "2",
      stats: { max_ap: "5", max_mp: "5", max_hp: "999" },
    })
    expect(monsterBaseStats(attrs, {})).toEqual({
      level: 11,
      strength: 60,
      agility: 16,
      faith: 16,
      mind: 0,
      vitality: 40,
      max_hp: 330,
      base_damage: 30,
    })
    expect(attrs.stats.max_hp).toBe("999")
    expect(
      monsterBaseStats({}, { class: "Monster::Doll", default_level: 20 })?.level
    ).toBe(1)
    expect(
      monsterBaseStats({ class: null }, { class: "Monster::Mage" })
    ).toBeNull()
    for (const attrs of [
      { class: "Totem" },
      { class: "Unknown" },
      { class: "constructor" },
      { class: "Monster::Mage", quality: null },
      { class: "Monster::Mage", default_level: "" },
      { class: "Monster::Mage", default_level: 1.5 },
    ])
      expect(monsterBaseStats(attrs, {})).toBeNull()
  })

  it("различает отсутствующие множители, null, ноль и пустую строку", () => {
    expect(monsterRewardPreview({})).toEqual({ exp: 25, loot: 3 })
    expect(
      monsterRewardPreview({ default_level: "11", exp_mod: "2", loot_mod: "0" })
    ).toEqual({ exp: 150, loot: 0 })
    expect(monsterRewardPreview({ default_level: "25" })).toEqual({
      exp: 145,
      loot: 80,
    })
    expect(monsterRewardPreview({ exp_mod: null, loot_mod: null })).toEqual({
      exp: null,
      loot: null,
    })
    expect(monsterRewardPreview({ default_level: "" })).toEqual({
      exp: null,
      loot: null,
    })
    expect(monsterRewardPreview({ default_level: 1.5 })).toEqual({
      exp: null,
      loot: null,
    })
  })

  it("принимает нулевые лимиты и веса, не превращая их в проценты", () => {
    expect(
      monsterValidation({
        name: "Турель",
        default_level: "1",
        quality: "2",
        stats: { max_ap: "5", max_mp: "0" },
        exp_mod: "0",
        loot_mod: "0",
        abilities: { "267": { weight: 1000, pre_cooldown: 2 } },
        loot_groups: [{ group_id: 250, prob: 0, weight: "1000" }],
      })
    ).toEqual([])
  })

  it("сохраняет проверенное prob = 150 без выдуманного потолка черновика", () => {
    const attrs = { loot_groups: [{ group_id: 332, prob: 150 }] }
    expect(monsterValidation(attrs)).toEqual([])
    expect(withMonsterValue(attrs, ["name"], "Монстр").loot_groups).toBe(
      attrs.loot_groups
    )
  })

  it("сохраняет неподдерживаемые структуры без ложных ошибок сохранения", () => {
    const attrs = freeze({
      name: "Монстр",
      stats: { max_ap: "5", max_hp: "custom", unknown: { raw: true } },
      exp_mod: null,
      loot_mod: null,
      kill_number: [163, 166],
      abilities: [{ ability_id: [5], weight: "raw" }, false],
      perks: null,
      ai: ["custom"],
      loot_count: "legacy",
      trait_stat: { custom: { raw: true } },
    })
    expect(monsterValidation(attrs)).toEqual([])
  })

  it("не блокирует Totem по полям чужой схемы или принудительным лимитам", () => {
    const attrs = {
      schema: "Totem",
      ability: { ability_id: "290", raw: true },
      stats: { max_ap: "raw", max_mp: -1 },
      default_level: "bad",
      exp_mod: "bad",
      abilities: [{ ability_id: 5, weight: -1 }],
      loot_groups: [{ group_id: 250, prob: -1 }],
    }
    expect(monsterValidation(attrs)).toEqual([])
    expect(
      monsterValidation({ ...attrs, ability: { ability_id: "0" } })[0]
    ).toContain("ability.ability_id")
  })

  it("сообщает об ошибках только в редактируемых числах", () => {
    const errors = monsterValidation({
      name: " ",
      default_level: "1.5",
      quality: "",
      stats: { max_ap: "", max_mp: -1 },
      abilities: [{ ability_id: 5, cooldown: "-1" }],
      loot_groups: [{ group_id: 250, prob: "-1" }],
      ai: { view_dist: "raw" },
      kill_number: "0",
    })
    for (const label of [
      "Название",
      "Уровень",
      "quality",
      "stats.max_ap",
      "stats.max_mp",
      "cooldown",
      "prob",
      "view_dist",
      "kill_number",
    ])
      expect(errors.some((error) => error.includes(label))).toBe(true)
    expect(
      errors.some(
        (error) =>
          error.includes("loot_count") || error.includes("stats.max_hp")
      )
    ).toBe(false)
  })
})
