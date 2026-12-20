/// <reference types="node" />

import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { EntityEditorProps } from "@/components/world/entity-editor-types"
import { AchievementEditor } from "./AchievementEditor"
import {
  ACHIEVEMENT_CLASS,
  achievementIconFile,
  appendRankArrayEntry,
  filterAchievementRecords,
  isAchievementRecord,
  isReputationRecord,
  moveRankArrayEntry,
  moveRankModifier,
  patchRankLevelTuple,
  rankChannelTarget,
  rankFieldValue,
  rankFlagChecked,
  rankFlagEdit,
  rankIdEdit,
  rankJsonEdit,
  rankListLink,
  rankModifierEntries,
  rankNumber,
  rankNumericEdit,
  readRankLevelTuple,
  removeRankArrayEntry,
  replaceRankArrayEntry,
  validateRankLevels,
  withRankAttribute,
  withRankLevelOption,
  withRankModifier,
} from "./achievement-ranks"

const moneyBox = () => ({
  class: ACHIEVEMENT_CLASS,
  rank_id: "money_box",
  icon: "pve_moneybox",
  schema: "Rank",
  name: "Копилка",
  start_level: 0,
  start_exp: 0,
  is_default: 1,
  is_active: 1,
  levels: [
    [0, 0, ""],
    [
      1,
      10,
      "Начинающий",
      { req_level: "4", modifiers: { absolute: { vitality: 1 } } },
    ],
    [
      2,
      50,
      "Продвинутый",
      { req_level: "9", modifiers: { absolute: { vitality: 2 } } },
    ],
  ],
  tier: "pve",
  type: "once",
})

function rankEditorProps(
  attributes: EntityEditorProps["attributes"] = moneyBox()
): EntityEditorProps {
  return {
    table: "ranks",
    record: {
      id: String(attributes.rank_id ?? "test_rank"),
      name: typeof attributes.name === "string" ? attributes.name : "Ранг",
      columns: {},
      attributes,
      effective: attributes,
      mismatches: [],
      revision: "test-revision",
      draft: false,
    },
    attributes,
    effective: attributes,
    disabled: false,
    onChange: vi.fn(),
    onNavigate: vi.fn(),
    onValidationChange: vi.fn(),
  }
}

describe("рендер специализированного редактора", () => {
  it("отображает настоящий PNG и держит неактивные вкладки скрытыми и смонтированными", () => {
    const props = rankEditorProps()
    const snapshot = structuredClone(props.attributes)
    const html = renderToStaticMarkup(createElement(AchievementEditor, props))
    expect(html).toContain('aria-label="Редактор: Достижение"')
    expect(html).toContain('src="/game-assets/utils/bitmaps/pve_moneybox.png"')
    expect(html.match(/data-slot="tabs-content"/g)).toHaveLength(4)
    expect(html.match(/\shidden=""/g)).toHaveLength(3)
    expect(props.attributes).toEqual(snapshot)
    expect(props.onChange).not.toHaveBeenCalled()
    expect(props.onNavigate).not.toHaveBeenCalled()
  })

  it("disabled оставляет только readonly/disabled поля, не отключая просмотр вкладок", () => {
    const props = { ...rankEditorProps(), disabled: true }
    const html = renderToStaticMarkup(createElement(AchievementEditor, props))
    expect(html).toContain("Только просмотр")
    const controls = html.match(/<(?:input|textarea)\b[^>]*>/g) ?? []
    expect(controls.length).toBeGreaterThan(10)
    for (const control of controls) {
      expect(control).toMatch(/(?:disabled|readOnly)=""/)
    }
    const tabs = html.match(/<button\b[^>]*role="tab"[^>]*>/g) ?? []
    expect(tabs).toHaveLength(4)
    expect(tabs.every((tab) => !tab.includes('disabled=""'))).toBe(true)
    expect(props.onChange).not.toHaveBeenCalled()
  })

  it("различает репутацию и readonly PvP-ранг, не преобразуя чужой формат уровней", () => {
    const reputation = rankEditorProps({
      ...moneyBox(),
      class: "Rank::Reputation",
    })
    const reputationHtml = renderToStaticMarkup(
      createElement(AchievementEditor, reputation)
    )
    expect(reputationHtml).toContain('aria-label="Редактор: Репутация"')
    expect(reputationHtml).not.toContain("Только просмотр")
    const pvp = rankEditorProps({
      ...moneyBox(),
      class: "Rank::PvP",
      levels: [{ level: 1, honour: 500, future: ["keep"] }],
    })
    const snapshot = structuredClone(pvp.attributes)
    const pvpHtml = renderToStaticMarkup(createElement(AchievementEditor, pvp))
    expect(pvpHtml).toContain('aria-label="Редактор: PvP-ранг"')
    expect(pvpHtml).toContain("Только просмотр")
    expect(pvpHtml).toContain("Исходный элемент уровня")
    expect(pvp.attributes).toEqual(snapshot)
    expect(pvp.onChange).not.toHaveBeenCalled()
  })

  it("отображает effective только для отсутствующих полей, сохраняя null, пустые значения и неизвестные данные", () => {
    const props = rankEditorProps({
      ...moneyBox(),
      name: "",
      description: null,
      future: { flags: [null, false, "01", 1] },
    })
    props.effective = {
      ...props.attributes,
      name: "ИМЯ_ИЗ_КОЛОНКИ",
      description: "ОПИСАНИЕ_ИЗ_КОЛОНКИ",
      sortby: 42,
    }
    const snapshot = structuredClone(props.attributes)
    const html = renderToStaticMarkup(createElement(AchievementEditor, props))
    expect(html).not.toContain("ИМЯ_ИЗ_КОЛОНКИ")
    expect(html).not.toContain("ОПИСАНИЕ_ИЗ_КОЛОНКИ")
    expect(html).toContain('value="42"')
    expect(html).toContain("future")
    expect(props.attributes).toEqual(snapshot)
    expect(props.attributes).not.toHaveProperty("sortby")
    expect(props.onChange).not.toHaveBeenCalled()
  })

  it("не предлагает менять или обнулять неизвестный top-level атрибут", () => {
    const props = rankEditorProps({
      ...moneyBox(),
      future: { keep: ["01", null] },
    })
    const html = renderToStaticMarkup(createElement(AchievementEditor, props))
    const field = html.match(
      /<label[^>]*for="([^"]+)"[^>]*>future<\/label>[\s\S]*?<textarea([^>]*)>/
    )
    expect(field).not.toBeNull()
    expect(field![2]).toContain('disabled=""')
    expect(html).toContain("нельзя заменить, удалить или обнулить")
    expect(props.onChange).not.toHaveBeenCalled()
  })

  it("показывает сохранённую числовую ошибку на поле, а не только в общей сводке", () => {
    const html = renderToStaticMarkup(
      createElement(
        AchievementEditor,
        rankEditorProps({ ...moneyBox(), start_exp: "1e" })
      )
    )
    const input = html.match(/<input\b[^>]*value="1e"[^>]*>/)
    expect(input).not.toBeNull()
    expect(input![0]).toContain('aria-invalid="true"')
    expect(html).toContain("Значение должно быть конечным числом.")
  })

  it("имеет сжимаемые выбранные значения и одноколоночные поля для узкой панели", () => {
    const html = renderToStaticMarkup(
      createElement(
        AchievementEditor,
        rankEditorProps({
          ...moneyBox(),
          tier: "custom_".repeat(60),
          type: "future_".repeat(60),
        })
      )
    )
    expect(html).toContain("wrap-anywhere")
    expect(html).toContain("grid-cols-1")
    expect(html).toContain("select-value]]:min-w-0")
    expect(html).toContain("select-value]]:flex-1")
    expect(html).toContain('class="truncate"')
  })
})

describe("классификация рангов", () => {
  it("отличает достижения по точному class, а не по tier, названию или наличию уровней", () => {
    expect(isAchievementRecord(moneyBox())).toBe(true)
    for (const value of [
      { class: "Rank::Reputation", tier: "pve", levels: moneyBox().levels },
      { class: "Rank::PvP", tier: "pvp" },
      { class: "Rank::Achievement" },
      { class: "CharRank::Achivement" },
      { name: "Достижение", tier: "hunter" },
      null,
    ])
      expect(isAchievementRecord(value)).toBe(false)
    expect(isReputationRecord({ class: "Rank::Reputation" })).toBe(true)
    expect(isReputationRecord(moneyBox())).toBe(false)
  })

  it("читает CatalogRecord, уважая собственный class JSON и fallback при отсутствии", () => {
    expect(
      isAchievementRecord({
        attributes: moneyBox(),
        columns: { class: "Rank::PvP" },
      })
    ).toBe(true)
    expect(
      isAchievementRecord({
        attributes: {},
        effective: { class: ACHIEVEMENT_CLASS },
      })
    ).toBe(true)
    expect(
      isAchievementRecord({
        attributes: null,
        columns: { class: ACHIEVEMENT_CLASS },
      })
    ).toBe(true)
    expect(
      isAchievementRecord({
        attributes: { class: null },
        effective: { class: ACHIEVEMENT_CLASS },
      })
    ).toBe(false)
    expect(
      isAchievementRecord({
        attributes: { class: "Rank::Reputation" },
        effective: { class: ACHIEVEMENT_CLASS },
      })
    ).toBe(false)
    const records = [
      { id: 1, attributes: moneyBox() },
      { id: 2, attributes: { class: "Rank::Reputation" } },
    ]
    expect(filterAchievementRecords(records)).toEqual([records[0]])
    expect(filterAchievementRecords(records)[0]).toBe(records[0])
  })
})

describe("roundtrip tuple-уровней", () => {
  it("читает эталонные достижения и репутации без изменения уровней", () => {
    const readRanks = (file: string) =>
      runInNewContext(
        readFileSync(
          new URL(
            `../../../../tests/fixtures/ranks/${file}`,
            import.meta.url
          ),
          "utf8"
        ),
        {},
        { timeout: 1000 }
      ) as EntityEditorProps["attributes"][]
    const achievements = [
      ...readRanks("Achivement.js"),
      ...readRanks("Monsters.js"),
    ]
    const reputations = readRanks("Reputation.js")
    expect(achievements).toHaveLength(37)
    expect(reputations).toHaveLength(10)
    expect(achievements.every(isAchievementRecord)).toBe(true)
    expect(reputations.every(isReputationRecord)).toBe(true)
    for (const record of [...achievements, ...reputations]) {
      const levels = record.levels as unknown[]
      const snapshot = JSON.stringify(levels)
      expect(levels.every((tuple) => readRankLevelTuple(tuple) !== null)).toBe(
        true
      )
      expect(validateRankLevels(levels).errors).toEqual([])
      expect(
        JSON.stringify(levels.map((tuple) => readRankLevelTuple(tuple)!.tuple))
      ).toBe(snapshot)
      const changed = withRankAttribute(record, "name", "Правка названия")
      expect(changed.levels).toBe(levels)
      expect(JSON.stringify(record.levels)).toBe(snapshot)
    }
  })

  it("читает реальные [level,exp,name,{options}] и нулевой tuple без добавления объекта", () => {
    const attributes = moneyBox()
    const initial = structuredClone(attributes)
    const views = attributes.levels.map(readRankLevelTuple)
    expect(views[0]).toMatchObject({
      level: 0,
      exp: 0,
      name: "",
      options: null,
      tail: [],
    })
    expect(views[1]).toMatchObject({
      level: 1,
      exp: 10,
      name: "Начинающий",
      reqLevel: "4",
      modifiers: { absolute: { vitality: 1 } },
    })
    expect(views.map((view) => view!.tuple)).toEqual(initial.levels)
    expect(
      JSON.parse(JSON.stringify(views.map((view) => view!.tuple)))
    ).toEqual(initial.levels)
    expect(attributes).toEqual(initial)
    expect(attributes.levels[0]).toHaveLength(3)
  })

  it("правки известных слотов и req_level сохраняют неизвестные ключи, tails и JSON-типы", () => {
    const tuple = [
      "01",
      "10",
      "Название",
      {
        req_level: "4",
        modifiers: {
          absolute: { vitality: 1 },
          custom: { nested: ["2", { flag: false }] },
        },
        custom: { array: [null, "01", 1, false] },
      },
      { future: ["tail", true] },
      null,
      "other",
    ]
    const snapshot = structuredClone(tuple)
    let edited = patchRankLevelTuple(tuple, 1, "20")
    edited = withRankLevelOption(edited, "req_level", "5")
    const view = readRankLevelTuple(edited)!
    expect(view.tuple[0]).toBe("01")
    expect(view.tuple[1]).toBe("20")
    expect(view.options!.req_level).toBe("5")
    expect(view.options!.custom).toEqual(
      snapshot[3] && (snapshot[3] as { custom: unknown }).custom
    )
    expect(view.modifiers).toEqual(
      (snapshot[3] as { modifiers: unknown }).modifiers
    )
    expect(view.tail).toEqual(snapshot.slice(4))
    expect(tuple).toEqual(snapshot)
  })

  it("добавляет options только при правке параметра и не переписывает чужой slot[3]", () => {
    const zero = [0, 0, ""]
    expect(patchRankLevelTuple(zero, 2, "Базовый")).toEqual([0, 0, "Базовый"])
    expect(withRankLevelOption(zero, "req_level", undefined)).toBe(zero)
    expect(withRankLevelOption(zero, "req_level", "1")).toEqual([
      0,
      0,
      "",
      { req_level: "1" },
    ])
    for (const value of [null, "unknown", ["legacy"]]) {
      const tuple = [0, 0, "", value, { future: 1 }]
      expect(withRankLevelOption(tuple, "req_level", "1")).toBe(tuple)
      expect(withRankModifier(tuple, "absolute", "vitality", 1)).toBe(tuple)
      expect(patchRankLevelTuple(tuple, 1, 10)).toEqual([
        0,
        10,
        "",
        value,
        { future: 1 },
      ])
    }
    expect(readRankLevelTuple({ level: 1, exp: 2, name: "PvP" })).toBeNull()
    expect(readRankLevelTuple([1, 2])).toBeNull()
  })

  it("удаление необязательного поля не удаляет другие option keys и хвост tuple", () => {
    const tuple = [
      1,
      10,
      "Уровень",
      { req_level: "4", modifiers: {}, other: [1, "2"] },
      "tail",
    ]
    expect(withRankLevelOption(tuple, "req_level", undefined)).toEqual([
      1,
      10,
      "Уровень",
      { modifiers: {}, other: [1, "2"] },
      "tail",
    ])
    expect(tuple[3]).toHaveProperty("req_level", "4")
  })

  it("защита top-level не блокирует удаление вложенного неизвестного параметра или бонуса", () => {
    const tuple = [
      "01",
      10,
      "Уровень",
      {
        future_option: ["remove"],
        keep: { flags: [null, false, "02"] },
        modifiers: { custom: { future_stat: "03", keep_stat: 2 } },
      },
      { tail: ["04", null] },
    ]
    const edited = withRankModifier(
      withRankLevelOption(tuple, "future_option", undefined),
      "custom",
      "future_stat",
      undefined
    )
    expect(readRankLevelTuple(edited)!.options).toEqual({
      keep: { flags: [null, false, "02"] },
      modifiers: { custom: { keep_stat: 2 } },
    })
    expect(readRankLevelTuple(edited)!.tail).toEqual([{ tail: ["04", null] }])
    expect(tuple[3]).toHaveProperty("future_option")
  })

  it("add/remove/reorder не переименовывают уровни и сохраняют неизвестные элементы", () => {
    const tuple = [1, 10, "A", { extra: { keep: true } }, ["tail"]]
    const unknown = { legacy: ["do not convert"] }
    const levels = [[0, 0, ""], tuple, unknown]
    const snapshot = structuredClone(levels)
    const moved = moveRankArrayEntry(levels, 1, 0) as unknown[]
    expect(moved).toEqual([tuple, [0, 0, ""], unknown])
    expect(moved[0]).toBe(tuple)
    expect(removeRankArrayEntry(moved, 1)).toEqual([tuple, unknown])
    expect(appendRankArrayEntry(levels, [3, 100, "C"])).toEqual([
      ...levels,
      [3, 100, "C"],
    ])
    expect(replaceRankArrayEntry(levels, 0, [0, 0, "База"])).toEqual([
      [0, 0, "База"],
      tuple,
      unknown,
    ])
    expect(levels).toEqual(snapshot)
    expect(appendRankArrayEntry(null, tuple)).toBeNull()
    expect(appendRankArrayEntry(undefined, tuple)).toEqual([tuple])
    expect(moveRankArrayEntry(levels, -1, 0)).toBe(levels)
    expect(removeRankArrayEntry(levels, 99)).toBe(levels)
  })
})

describe("модификаторы без потерь", () => {
  it("редактирует и перемещает бонусы, сохраняя остальные группы, option keys и tails", () => {
    const tuple = [
      1,
      10,
      "Уровень",
      {
        req_level: "4",
        custom: { keep: [null, "1"] },
        modifiers: {
          absolute: { vitality: "1", custom_stat: ["keep"] },
          percent: { power: 2 },
          grow: {},
          opaque: ["unknown"],
        },
      },
      { tail: true },
    ]
    const snapshot = structuredClone(tuple)
    let edited = withRankModifier(tuple, "absolute", "vitality", "3")
    expect(rankModifierEntries(edited)).toContainEqual({
      group: "absolute",
      stat: "vitality",
      value: "3",
    })
    edited = moveRankModifier(
      edited,
      { group: "absolute", stat: "vitality" },
      { group: "percent", stat: "vitality" }
    )
    edited = withRankModifier(edited, "percent", "power", undefined)
    expect(readRankLevelTuple(edited)!.options).toEqual({
      req_level: "4",
      custom: { keep: [null, "1"] },
      modifiers: {
        absolute: { custom_stat: ["keep"] },
        percent: { vitality: "3" },
        grow: {},
        opaque: ["unknown"],
      },
    })
    expect(readRankLevelTuple(edited)!.tail).toEqual([{ tail: true }])
    expect(tuple).toEqual(snapshot)
  })

  it("не затирает существующий бонус и неизвестные форматы modifiers/group", () => {
    const tuple = [
      1,
      10,
      "",
      { modifiers: { absolute: { vitality: 1, power: 2 }, strange: null } },
    ]
    expect(
      moveRankModifier(
        tuple,
        { group: "absolute", stat: "vitality" },
        { group: "absolute", stat: "power" }
      )
    ).toBe(tuple)
    expect(
      moveRankModifier(
        tuple,
        { group: "absolute", stat: "missing" },
        { group: "percent", stat: "power" }
      )
    ).toBe(tuple)
    expect(withRankModifier(tuple, "strange", "vitality", 1)).toBe(tuple)
    const opaque = [1, 10, "", { req_level: "4", modifiers: ["unknown"] }]
    expect(withRankModifier(opaque, "absolute", "vitality", 1)).toBe(opaque)
    expect(withRankModifier(tuple, "absolute", "missing", undefined)).toBe(
      tuple
    )
    const zero = [0, 0, ""]
    expect(withRankModifier(zero, "absolute", "missing", undefined)).toBe(zero)
    expect(withRankModifier([0, 0, ""], "absolute", "vitality", 1)).toEqual([
      0,
      0,
      "",
      { modifiers: { absolute: { vitality: 1 } } },
    ])
  })
})

describe("attributes и исходные JSON-типы", () => {
  it("блокирует замену, удаление и null для unknown top-level и readonly identity", () => {
    const attributes = {
      ...moneyBox(),
      future: { keep: [null, "01"] },
      test: "private",
    }
    for (const field of ["future", "rank_id", "class", "schema", "test"]) {
      for (const value of [undefined, null, "replacement", {}]) {
        expect(withRankAttribute(attributes, field, value)).toBe(attributes)
      }
    }
    expect(withRankAttribute(attributes, "future_new", { key: 1 })).toBe(
      attributes
    )
    expect(withRankAttribute(attributes, "param", { nested: null })).toEqual({
      ...attributes,
      param: { nested: null },
    })
  })

  it("effective — только fallback отсутствующего поля, не null/пустого значения", () => {
    const attributes = {
      name: "",
      description: null,
      start_level: "0",
      levels: [],
    }
    const effective = {
      ...attributes,
      name: "Колонка",
      description: "Колонка",
      sortby: 100,
      class: ACHIEVEMENT_CLASS,
    }
    expect(rankFieldValue(attributes, effective, "name")).toBe("")
    expect(rankFieldValue(attributes, effective, "description")).toBeNull()
    expect(rankFieldValue(attributes, effective, "sortby")).toBe(100)
    const changed = withRankAttribute(attributes, "name", "Новое имя")
    expect(changed).toEqual({ ...attributes, name: "Новое имя" })
    expect(changed).not.toHaveProperty("sortby")
    expect(changed).not.toHaveProperty("class")
  })

  it("изменение одного поля сохраняет неизвестные поля, null, вложенные элементы и readonly identity", () => {
    const attributes = {
      ...moneyBox(),
      param: null,
      chanel: "unknown",
      list: { ids: [1, "02"] },
      unknown: { flags: [false, null, "1"] },
    }
    const snapshot = structuredClone(attributes)
    const changed = withRankAttribute(attributes, "name", "Новое имя")
    expect(changed).toEqual({ ...snapshot, name: "Новое имя" })
    expect(changed.levels).toBe(attributes.levels)
    expect(changed.unknown).toBe(attributes.unknown)
    expect(changed.list).toBe(attributes.list)
    expect(attributes).toEqual(snapshot)
  })

  it("правки чисел сохраняют string/number, не записывают NaN и не конвертируют объекты", () => {
    expect(rankNumericEdit("4", "05")).toEqual({ ok: true, value: "05" })
    expect(rankNumericEdit(4, "5")).toEqual({ ok: true, value: 5 })
    expect(rankNumericEdit(undefined, "4", "string")).toEqual({
      ok: true,
      value: "4",
    })
    expect(rankNumericEdit(undefined, "4")).toEqual({ ok: true, value: 4 })
    for (const value of [
      "",
      " ",
      "-",
      "+",
      "1e",
      "1e-",
      ".",
      "NaN",
      "Infinity",
      "0x10",
      "1,5",
      "1e1000",
    ]) {
      expect(rankNumericEdit(1, value).ok).toBe(false)
      expect(rankNumber(value)).toBeNull()
    }
    expect(rankNumericEdit({ n: 4 }, "5").ok).toBe(false)
    expect(rankNumericEdit(false, "5").ok).toBe(false)
    expect(rankNumber("-2.5")).toBe(-2.5)
  })

  it("JSON-редактирование сохраняет вложенные типы и отклоняет переполнение чисел", () => {
    const value = {
      flags: [null, false, "01", 1],
      future: { number: "1e1000", data: [{ nested: true }] },
    }
    expect(rankJsonEdit(JSON.stringify(value))).toEqual({ ok: true, value })
    expect(rankJsonEdit("null")).toEqual({ ok: true, value: null })
    expect(rankJsonEdit('""')).toEqual({ ok: true, value: "" })
    expect(rankJsonEdit("1e3")).toEqual({ ok: true, value: 1000 })
    for (const text of ["1e1000", "-1e1000", '{"future":[1e1000]}']) {
      expect(rankJsonEdit(text)).toMatchObject({ ok: false })
      expect(rankJsonEdit(text)).not.toHaveProperty("value")
    }
    for (const text of ["", "undefined", "NaN", "{", "[1,]"]) {
      expect(rankJsonEdit(text).ok).toBe(false)
    }
  })

  it("флаги сохраняют boolean, числовую строку или число", () => {
    expect(rankFlagEdit(true, false)).toBe(false)
    expect(rankFlagEdit(1, false)).toBe(0)
    expect(rankFlagEdit("1", false)).toBe("0")
    expect(rankFlagEdit("false", true)).toBe("1")
    expect(rankFlagEdit("true", false)).toBe("0")
    expect(rankFlagEdit("false", false)).toBe("0")
    expect(rankFlagChecked("0")).toBe(false)
    expect(rankFlagChecked("false")).toBe(true)
    expect(rankFlagChecked("1")).toBe(true)
    for (const previous of [
      undefined,
      null,
      true,
      false,
      0,
      1,
      -2,
      "",
      "0",
      "1",
      "false",
      "true",
    ]) {
      for (const checked of [true, false]) {
        expect(rankFlagChecked(rankFlagEdit(previous, checked))).toBe(checked)
      }
    }
    const unknown = { custom: 1 }
    expect(rankFlagEdit(unknown, false)).toBe(unknown)
  })
})

describe("предупреждения уровней", () => {
  it("реальные уровни без изменений проходят без замечаний", () => {
    expect(validateRankLevels(moneyBox().levels)).toEqual({
      errors: [],
      warnings: [],
    })
    expect(
      validateRankLevels([
        [1, 0, "Репутация"],
        [2, 2000, "Незнакомец"],
      ])
    ).toEqual({ errors: [], warnings: [] })
  })

  it("дубликаты и убывающие пороги только предупреждают, без сортировки и перенумерации", () => {
    const levels = [
      [0, 0, ""],
      [1, 10, "A"],
      ["1", "10", "B"],
      [3, 5, "C"],
      [2, 20, "D"],
    ]
    const snapshot = structuredClone(levels)
    const result = validateRankLevels(levels)
    expect(result.errors).toEqual([])
    expect(result.warnings).toHaveLength(4)
    expect(result.warnings.map((warning) => warning.path)).toEqual([
      "levels[2][0]",
      "levels[2][1]",
      "levels[3][1]",
      "levels[4][0]",
    ])
    expect(levels).toEqual(snapshot)
  })

  it("не вводит неподтверждённых диапазонов и не портит неизвестные форматы", () => {
    expect(
      validateRankLevels([
        [-1, -10, "A"],
        [0.5, -2, "B"],
      ])
    ).toEqual({ errors: [], warnings: [] })
    expect(
      validateRankLevels([{ level: 1, honour: 500 }]).warnings
    ).toHaveLength(1)
    expect(validateRankLevels(null).errors).toEqual([])
    expect(
      validateRankLevels([
        ["NaN", 1, "A"],
        [1, "Infinity", "B"],
      ]).errors
    ).toHaveLength(2)
  })
})

describe("ресурсы и связанные IDs", () => {
  it("редактирует целочисленные IDs без потери string/number и точности", () => {
    expect(rankIdEdit(118, "00119")).toEqual({ ok: true, value: 119 })
    expect(rankIdEdit("00118", "00119")).toEqual({
      ok: true,
      value: "00119",
    })
    expect(rankIdEdit(undefined, "2138")).toEqual({ ok: true, value: 2138 })
    const exactString = "9007199254740993"
    expect(rankIdEdit("118", exactString)).toEqual({
      ok: true,
      value: exactString,
    })
    expect(rankIdEdit(118, exactString).ok).toBe(false)
    for (const text of [
      "",
      " ",
      " 118",
      "118 ",
      "118.0",
      "1e2",
      "0x76",
      "1.5",
    ]) {
      expect(rankIdEdit("118", text).ok).toBe(false)
    }
    expect(rankIdEdit({ id: 118 }, "119").ok).toBe(false)
    const result = rankIdEdit("118", "00119")
    expect(result.ok && rankListLink("monster_kill", result.value)).toEqual({
      table: "monsters",
      id: "00119",
    })
  })

  it("использует настоящий utils/bitmaps PNG и подтверждённый schema fallback по rank_id", () => {
    expect(achievementIconFile("pve_moneybox", "money_box")).toBe(
      "utils/bitmaps/pve_moneybox.png"
    )
    expect(achievementIconFile(null, "hunter01_esh")).toBe(
      "utils/bitmaps/hunter01_esh.png"
    )
    expect(achievementIconFile("", "love")).toBe("utils/bitmaps/love.png")
    expect(achievementIconFile("grafic.utils.bitmaps.pve_moneybox.png")).toBe(
      "utils/bitmaps/pve_moneybox.png"
    )
    expect(achievementIconFile("utils/bitmaps/pve_moneybox.png")).toBe(
      "utils/bitmaps/pve_moneybox.png"
    )
    expect(achievementIconFile("../../secret", "money_box")).toBeNull()
    expect(achievementIconFile("https://example.com/icon.png")).toBeNull()
    expect(achievementIconFile({ custom: "icon" }, "money_box")).toBeNull()
  })

  it("связывает IDs по реальному chanel и не угадывает неизвестные каналы/форматы", () => {
    expect(rankListLink("have_item", 2138)).toEqual({
      table: "items",
      id: "2138",
    })
    expect(rankListLink("monster_kill", 118)).toEqual({
      table: "monsters",
      id: "118",
    })
    expect(rankListLink("monster_kill", "00118")).toEqual({
      table: "monsters",
      id: "00118",
    })
    expect(rankChannelTarget("have_monster")).toBeNull()
    expect(rankChannelTarget("future_channel")).toBeNull()
    for (const value of [{ id: 118 }, [118], null, "monster:118", 1.5]) {
      expect(rankListLink("monster_kill", value)).toBeNull()
    }
    const list = [118, { future: ["keep"] }, "00119"]
    expect(replaceRankArrayEntry(list, 0, 120)).toEqual([
      120,
      { future: ["keep"] },
      "00119",
    ])
    expect(list).toEqual([118, { future: ["keep"] }, "00119"])
  })
})
