import { describe, expect, it } from "vitest"
import {
  lootAppendRow,
  lootEditedNumber,
  lootIconFile,
  lootMoveRow,
  lootNewRow,
  lootNumber,
  lootNumberDraftText,
  lootPatchRow,
  lootPickerIsCurrent,
  lootPickerSnapshot,
  lootReferenceId,
  lootRemoveRow,
  lootSelectedId,
  lootSet,
  lootTrackRows,
  lootUnsetRowField,
  lootValidate,
  lootValue,
  lootWeights,
} from "./loot-editor-model"

describe("редактирование реальных строк лута без потери JSON", () => {
  const source = {
    group_id: "380",
    parent_id: null,
    schema: "LootGroup",
    cost: "0",
    empty: null,
    future: { enabled: true, tuple: [null, "02", 3] },
    subitems: [
      {
        item_id: "4184",
        weight: "01",
        min_count: null,
        req: { class: "Char::Warrior" },
        announce: "mob",
        future: [false, { x: 1 }],
      },
      null,
      ["legacy", 2],
      { item_id: 251, weight: 3, max_count: "5" },
    ],
    subgroups: [{ group_id: 374, min_count: "2", weight: "1", future: true }],
  }

  it("частичная правка сохраняет неизвестные свойства, формы и числовые типы", () => {
    const before = JSON.stringify(source)
    const result = lootPatchRow(source, {}, "subitems", 0, { weight: "2.5" })
    expect(JSON.parse(JSON.stringify(result))).toEqual({
      ...source,
      subitems: [
        { ...source.subitems[0], weight: "2.5" },
        ...source.subitems.slice(1),
      ],
    })
    expect(JSON.stringify(source)).toBe(before)
    expect(result.future).toBe(source.future)
    expect(result.subgroups).toBe(source.subgroups)
    expect((result.subitems as unknown[])[1]).toBeNull()
    expect(lootPatchRow(source, {}, "subitems", 2, { weight: 2 })).toBe(source)
  })

  it("переставляет и удаляет только выбранную строку", () => {
    const moved = lootMoveRow(source, {}, "subitems", 2, -1)
    expect(moved.subitems).toEqual([
      source.subitems[0],
      source.subitems[2],
      null,
      source.subitems[3],
    ])
    const back = lootMoveRow(moved, {}, "subitems", 1, 1)
    expect(back).toEqual(source)
    expect(lootMoveRow(source, {}, "subitems", 0, -1)).toBe(source)
    expect(lootRemoveRow(source, {}, "subitems", 1).subitems).toEqual([
      source.subitems[0],
      source.subitems[2],
      source.subitems[3],
    ])
    expect(lootRemoveRow(source, {}, "subitems", 99)).toBe(source)
  })

  it("снятие min_count не трогает ограничения и другие поля строки", () => {
    const next = lootUnsetRowField(source, {}, "subitems", 0, "min_count")
    const row = (next.subitems as Record<string, unknown>[])[0]
    expect(Object.hasOwn(row, "min_count")).toBe(false)
    expect(row.req).toEqual({ class: "Char::Warrior" })
    expect(row.weight).toBe("01")
    expect(lootUnsetRowField(source, {}, "subitems", 0, "req")).toBe(source)
    expect(lootUnsetRowField(source, {}, "subitems", 0, "weight")).toBe(source)
  })

  it("явно меняет optional counts подгруппы без удаления top-level и unknown ключей", () => {
    const attrs = {
      ...source,
      subgroups: [
        {
          group_id: "374",
          weight: "1",
          min_count: { legacy: true },
          max_count: [2],
          req: { class: "Char::Warrior" },
        },
      ],
    }
    const next = lootPatchRow(attrs, {}, "subgroups", 0, { min_count: null })
    const result = lootUnsetRowField(next, {}, "subgroups", 0, "max_count")
    expect(Object.keys(result)).toEqual(Object.keys(attrs))
    expect(result.future).toBe(attrs.future)
    expect(result.subgroups).toEqual([
      {
        group_id: "374",
        weight: "1",
        min_count: null,
        req: { class: "Char::Warrior" },
      },
    ])
    expect(attrs.subgroups[0].max_count).toEqual([2])
  })

  it("отвергает выбор после смены состава, закрытия или disabled", () => {
    const picker = lootPickerSnapshot(source.subitems)
    expect(
      lootPickerIsCurrent(
        picker,
        JSON.parse(JSON.stringify(source.subitems)),
        false
      )
    ).toBe(true)
    const changed = lootPatchRow(source, {}, "subitems", 0, { item_id: "252" })
    expect(lootPickerIsCurrent(picker, changed.subitems, false)).toBe(false)
    expect(lootPickerIsCurrent(picker, source.subitems, true)).toBe(false)
    expect(lootPickerIsCurrent(null, source.subitems, false)).toBe(false)
    const parent = lootPickerSnapshot("374")
    expect(lootPickerIsCurrent(parent, "374", false)).toBe(true)
    expect(lootPickerIsCurrent(parent, "375", false)).toBe(false)
    expect(lootPickerIsCurrent(parent, null, false)).toBe(false)
  })

  it("не копирует колонки и fallback целиком; null не подменяется fallback", () => {
    const effective = {
      parent_id: 33,
      test: "1",
      class: "other",
      subitems: [{ item_id: "251", weight: "1" }],
    }
    const attributes = { empty: null, future: true }
    expect(lootValue(attributes, { empty: 10 }, "empty")).toBeNull()
    expect(
      lootPatchRow(attributes, effective, "subitems", 0, { weight: "2" })
    ).toEqual({
      ...attributes,
      subitems: [{ item_id: "251", weight: "2" }],
    })
    expect(lootSet(attributes, "name", "Группа")).toEqual({
      ...attributes,
      name: "Группа",
    })
  })

  it("добавляет только подтверждённые поля, не заменяет неизвестный состав", () => {
    expect(lootNewRow("subitems", "251")).toEqual({ item_id: "251", weight: 1 })
    expect(lootNewRow("subgroups", "374")).toEqual({ group_id: 374, weight: 1 })
    const attrs = { subitems: null, future: false }
    expect(
      lootAppendRow(attrs, {}, "subitems", lootNewRow("subitems", "251"))
    ).toEqual({ ...attrs, subitems: [{ item_id: "251", weight: 1 }] })
    const unknown = { subitems: { legacy: true } }
    expect(lootAppendRow(unknown, {}, "subitems", lootNewRow("subitems"))).toBe(
      unknown
    )
  })

  it("сохраняет ключ строки при частичной правке и перемещении", () => {
    const first = lootTrackRows(undefined, source.subitems)
    const changed = lootPatchRow(source, {}, "subitems", 0, { item_id: "252" })
    const second = lootTrackRows(first, changed.subitems)
    expect(second.rows.map((row) => row.key)).toEqual(
      first.rows.map((row) => row.key)
    )
    const moved = lootMoveRow(changed, {}, "subitems", 0, 1)
    const third = lootTrackRows(second, moved.subitems)
    expect(third.rows[1].key).toBe(first.rows[0].key)
    expect(third.rows[0].key).toBe(first.rows[1].key)
  })

  it("сохраняет ключи после controlled-эхо через JSON, включая порядок и дубликаты", () => {
    const rows = [
      { item_id: "1", weight: 1 },
      { item_id: "2", weight: 2 },
      { item_id: "2", weight: 2 },
    ]
    const first = lootTrackRows(undefined, rows)
    const echo = JSON.parse(JSON.stringify([rows[1], rows[0], rows[2]]))
    const second = lootTrackRows(first, echo)
    expect(second.rows.map((row) => row.key)).toEqual([
      first.rows[1].key,
      first.rows[0].key,
      first.rows[2].key,
    ])
    const changed = JSON.parse(JSON.stringify(echo))
    changed[1].weight = 5
    const third = lootTrackRows(second, changed)
    expect(third.rows.map((row) => row.key)).toEqual(
      second.rows.map((row) => row.key)
    )
  })
})

describe("числа, веса и ограничения — без выдуманных шансов", () => {
  it("понимает numeric strings, но не превращает null, boolean и пустоту в ноль", () => {
    expect(lootNumber(" 1.25e2 ")).toBe(125)
    for (const value of [
      null,
      true,
      [],
      "",
      " ",
      "1,5",
      "NaN",
      "Infinity",
      Infinity,
    ]) {
      expect(lootNumber(value)).toBeNull()
    }
    expect(lootEditedNumber("02.50", "string")).toBe("02.50")
    expect(lootEditedNumber("2.50", "number")).toBe(2.5)
    expect(lootEditedNumber("-", "number")).toBe("-")
    expect(lootSelectedId(251, "252")).toBe(252)
    expect(lootSelectedId("251", "252")).toBe("252")
    expect(lootReferenceId("0251")).toBe("251")
    expect(lootReferenceId(0)).toBeNull()
  })

  it("не теряет точку и leading zero при числовом controlled-эхо", () => {
    const draft = { text: "02.", value: lootEditedNumber("02.", "number") }
    expect(draft.value).toBe(2)
    expect(lootNumberDraftText(2, draft)).toBe("02.")
    expect(lootNumberDraftText(3, draft)).toBe("3")
    expect(lootNumberDraftText(2, null)).toBe("2")
    const incomplete = { text: "2e-", value: lootEditedNumber("2e-", "number") }
    expect(lootNumberDraftText("2e-", incomplete)).toBe("2e-")
    expect(lootNumberDraftText(null, incomplete)).toBe("")
    const stringDraft = {
      text: "02.50",
      value: lootEditedNumber("02.50", "string"),
    }
    expect(lootNumberDraftText("02.50", stringDraft)).toBe("02.50")
  })

  it("суммирует только читаемые веса и честно отмечает неполную сумму", () => {
    expect(
      lootWeights([{ weight: "2.5" }, { weight: 3 }, { weight: "0" }])
    ).toEqual({ total: 5.5, readable: 3, unreadable: 0, complete: true })
    expect(
      lootWeights([
        { weight: "2" },
        null,
        { weight: "" },
        { weight: -1 },
        { future: true },
      ])
    ).toEqual({ total: 2, readable: 1, unreadable: 4, complete: false })
    expect(lootWeights(null).total).toBe(0)
    expect(lootWeights({ legacy: true }).complete).toBe(false)
  })

  it("принимает старые null, optional counts и unknown rows без нормализации", () => {
    const attrs = {
      name: "Группа",
      empty: null,
      cost: "0",
      kill_count: null,
      parent_id: null,
      subitems: [
        null,
        {
          item_id: "4",
          weight: "1",
          min_count: "0",
          max_count: "0",
          unknown: false,
        },
      ],
      subgroups: null,
    }
    const before = JSON.stringify(attrs)
    expect(lootValidate(attrs, {}, "380").errors).toEqual([])
    expect(lootValidate(attrs, {}, "380").warnings).toHaveLength(1)
    expect(JSON.stringify(attrs)).toBe(before)
  })

  it("проверяет пустые/неверные числа; серверный fallback диапазона и самоссылки — предупреждения", () => {
    const result = lootValidate(
      {
        parent_id: "380",
        cost: "",
        kill_count: "1.5",
        subitems: [
          { item_id: "", weight: "bad", min_count: "5", max_count: "2" },
        ],
        subgroups: [{ group_id: 380, weight: "1", min_count: "2" }],
      },
      {},
      "380"
    )
    expect(result.errors.map((issue) => issue.path)).toEqual([
      "cost",
      "kill_count",
      "subitems[0].item_id",
      "subitems[0].weight",
    ])
    expect(result.warnings.map((issue) => issue.path)).toEqual([
      "parent_id",
      "subitems[0].max_count",
      "subgroups[0].group_id",
    ])
  })

  it("не блокирует исходный обратный диапазон, который сервер обрабатывает через min_count", () => {
    const attrs = {
      subitems: [
        { item_id: "4", weight: "1", min_count: "100", max_count: "1" },
      ],
      subgroups: [{ group_id: 374, weight: 1, min_count: 3, max_count: 1 }],
    }
    expect(lootValidate(attrs, {}, "360").errors).toEqual([])
    expect(
      lootValidate(attrs, {}, "360").warnings.map((issue) => issue.path)
    ).toEqual(["subitems[0].max_count", "subgroups[0].max_count"])
    expect(
      lootValidate(
        { subgroups: [{ group_id: 374, weight: 1, max_count: "1.5" }] },
        {},
        "360"
      ).errors.map((issue) => issue.path)
    ).toEqual(["subgroups[0].max_count"])
  })

  it("разрешает только точные PNG пути и реальные символы ! и +", () => {
    expect(
      lootIconFile("grafic.itemicons.bitmaps.green_tier_02_amulet.png")
    ).toBe("itemicons/bitmaps/green_tier_02_amulet.png")
    expect(lootIconFile("grafic.itemicons.bitmaps.!unused1.png")).toBe(
      "itemicons/bitmaps/!unused1.png"
    )
    expect(lootIconFile("grafic/itemicons/bitmaps/t2_hand+right.png")).toBe(
      "itemicons/bitmaps/t2_hand+right.png"
    )
    expect(lootIconFile("itemicons/bitmaps/woodenstick.png")).toBe(
      "itemicons/bitmaps/woodenstick.png"
    )
  })

  it("не выдумывает PNG для SWF и блокирует неточные/внешние пути", () => {
    for (const icon of [
      null,
      undefined,
      12,
      "",
      "woodenstick",
      "grafic.itemicons.bitmaps.blackcat_anim.swf",
      "grafic.itemicons.bitmaps.woodenstick",
      "https://example.com/icon.png",
      "//example.com/icon.png",
      "data:image/png;base64,AAAA",
      "file:///C:/image.png",
      "grafic.itemicons.bitmaps...secret.png",
      "grafic.itemicons.bitmaps.foo/bar.png",
      "grafic.itemicons.bitmaps.foo%2fbar.png",
      "itemicons/bitmaps/../woodenstick.png",
      "itemicons\\bitmaps\\woodenstick.png",
      "/itemicons/bitmaps/woodenstick.png",
      "itemicons/bitmaps/woodenstick.png?x=1",
      "grafic.itemicons.bitmaps.woodenstick.png\n",
      " grafic.itemicons.bitmaps.woodenstick.png",
      "grafic.abilities.bitmaps.woodenstick.png",
      "grafic.itemicons.bitmaps.woodenstick.svg",
    ])
      expect(lootIconFile(icon), String(icon)).toBeNull()
  })
})
