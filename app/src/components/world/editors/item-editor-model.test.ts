import { describe, expect, it } from "vitest"
import {
  itemDefaultSlots,
  itemFlagEdit,
  itemJsonInput,
  itemMembership,
  itemNumber,
  itemNumberEdit,
  itemNumberInput,
  itemNumericLeaves,
  itemReferenceId,
  itemValue,
  sameItemValue,
  validateItem,
  withItemField,
  withItemPath,
  withoutItemPath,
} from "./item-editor-model"

describe("controlled-данные редактора предметов", () => {
  it("показывает колонку только при отсутствующем JSON-поле, не вместо null", () => {
    expect(itemValue({}, { quality: "3.55" }, "quality")).toBe("3.55")
    expect(
      itemValue({ quality: null }, { quality: "3.55" }, "quality")
    ).toBeNull()
    const next = withItemField({ unknown: [null, "1"] }, "name", "Предмет")
    expect(next).toEqual({ unknown: [null, "1"], name: "Предмет" })
    expect(next).not.toHaveProperty("quality")
  })

  it("не меняет неизвестные поля и запрещает запись идентификатора, класса и схемы", () => {
    const attributes = {
      item_id: "100",
      class: "Item::Equipment",
      schema: "Item",
      custom: { n: "03" },
    }
    const changed = withItemField(attributes, "weight", "1.5")
    expect(changed.custom).toBe(attributes.custom)
    for (const key of ["item_id", "class", "schema"]) {
      expect(withItemField(attributes, key, "different")).toBe(attributes)
    }
  })

  it("оставляет неизвестные ключи прототипа обычными JSON-полями при обновлении ветки", () => {
    const modifiers = JSON.parse(
      '{"absolute":{"power":"001","__proto__":{"keep":false},"constructor":"03"},"unknown":[null,false,"01"]}'
    )
    const next = withItemPath(modifiers, ["absolute", "power"], "002")
    expect(next).toEqual({
      ...modifiers,
      absolute: { ...modifiers.absolute, power: "002" },
    })
    const absolute = next.absolute as Record<string, unknown>
    expect(Object.hasOwn(absolute, "__proto__")).toBe(true)
    expect(absolute.__proto__).toEqual({ keep: false })
    expect(absolute.constructor).toBe("03")
    expect(Object.getPrototypeOf(absolute)).toBe(Object.prototype)
    expect(JSON.parse(JSON.stringify(next)).absolute.__proto__).toEqual({
      keep: false,
    })
    expect(modifiers.absolute.power).toBe("001")
  })

  it("сохраняет числовые строки и промежуточный пустой ввод, не превращая его в ноль", () => {
    expect(itemNumber("3.55")).toBe(3.55)
    expect(itemNumber(" ")).toBeNull()
    expect(itemNumber("0x10")).toBeNull()
    expect(itemNumber("Infinity")).toBeNull()
    expect(itemNumberEdit("001.50", false)).toBe("001.50")
    expect(itemNumberEdit("1.5", true)).toBe(1.5)
    expect(itemNumberEdit("", true)).toBe("")
    expect(itemNumberEdit("-", true)).toBe("-")
    expect(itemFlagEdit("0", true)).toBe("1")
    expect(itemFlagEdit(1, false)).toBe(0)
    expect(itemFlagEdit(false, true)).toBe(true)
  })

  it("не применяет незавершённый числовой ввод, но сохраняет тип и дробную точку", () => {
    for (const text of ["", " ", "-", ".", "1e", "1e+", "3,55", "1e999"]) {
      const result = itemNumberInput(text, true)
      expect(result.error, text).not.toBeNull()
      expect(result, text).not.toHaveProperty("value")
    }
    expect(itemNumberInput("15.", true)).toEqual({ value: 15, error: null })
    expect(itemNumberInput("15.5", true)).toEqual({ value: 15.5, error: null })
    expect(itemNumberInput("001.50", false)).toEqual({
      value: "001.50",
      error: null,
    })
    expect(itemNumberInput("0", true)).toEqual({ value: 0, error: null })
    expect(itemNumberInput("-4", true)).toEqual({ value: -4, error: null })
  })

  it("сравнивает JSON после повторного parse, не смешивая типы и отсутствующие ключи", () => {
    const value = {
      param: { b: [null, "003", false], a: 1 },
      unknown: { keep: "001" },
    }
    expect(sameItemValue(value, JSON.parse(JSON.stringify(value)))).toBe(true)
    expect(sameItemValue(value.param, { a: 1, b: [null, "003", false] })).toBe(
      true
    )
    for (const [left, right] of [
      ["003", 3],
      [null, undefined],
      [{ x: undefined }, {}],
      [[], {}],
      [
        [1, 2],
        [2, 1],
      ],
      [{ x: false }, { x: 0 }],
    ])
      expect(sameItemValue(left, right)).toBe(false)
  })

  it("не применяет invalid JSON и числа, которые JSON.stringify превратил бы в null", () => {
    for (const text of ["", '{"keep":', "1e999", '{"nested":[1e999]}']) {
      const result = itemJsonInput(text)
      expect(result.error, text).not.toBeNull()
      expect(result, text).not.toHaveProperty("value")
    }
    expect(itemJsonInput('{"unknown":[null,"003",false,0]}')).toEqual({
      value: { unknown: [null, "003", false, 0] },
      error: null,
    })
    expect(itemJsonInput("null")).toEqual({ value: null, error: null })
  })

  it("меняет только выбранную ветку реальных вложенных модификаторов", () => {
    const original = {
      absolute: { power: "270", custom: null },
      maximum: { armor: { event: "20", equipment: 15 } },
      noseed: ["power"],
      art: { chest: { model: "mage_vendetta_tier_00_cuirass" } },
    }
    const next = withItemPath(original, ["maximum", "armor", "event"], "25")
    expect(next).toEqual({
      ...original,
      maximum: { armor: { event: "25", equipment: 15 } },
    })
    expect(next.absolute).toBe(original.absolute)
    expect(next.art).toBe(original.art)
    expect(original.maximum.armor.event).toBe("20")
    const removed = withoutItemPath(next, ["absolute", "power"])
    expect(removed.absolute).toEqual({ custom: null })
    expect(removed.noseed).toEqual(["power"])
    expect(withItemPath(null, ["absolute", "strength"], "2")).toEqual({
      absolute: { strength: "2" },
    })
    expect(() =>
      withItemPath({ absolute: [] }, ["absolute", "power"], "3")
    ).toThrow()
  })

  it("показывает серверные автоматические слоты, но сохраняет все неизвестные элементы массива", () => {
    expect(itemDefaultSlots("ring")).toEqual(["ring1", "ring2"])
    expect(itemDefaultSlots("bracer")).toEqual(["bracer1", "bracer2"])
    expect(itemDefaultSlots("helmet")).toEqual(["helmet"])
    expect(itemDefaultSlots("")).toEqual([""])
    expect(itemDefaultSlots("future_slot")).toEqual(["future_slot"])
    expect(itemDefaultSlots(null)).toEqual([])
    const list = ["mage", { custom: "01" }, "future_class"]
    expect(itemMembership(list, "warrior", true)).toEqual([...list, "warrior"])
    expect(itemMembership(list, "mage", false)).toEqual([
      { custom: "01" },
      "future_class",
    ])
    expect(list).toHaveLength(3)
  })

  it("находит числовые строки во вложенных группах, не преобразуя неизвестные массивы", () => {
    expect(
      itemNumericLeaves({ armor: { event: "20" }, unknown: ["1"] })
    ).toEqual([{ path: ["armor", "event"], value: "20" }])
  })

  it("проверяет числовые ошибки во всех вкладках, не навязывая целочисленное качество", () => {
    const attributes = {
      name: "Спецзаказ: шлем",
      quality: "3.55",
      max_level: "26",
      weight: null,
      req_class: ["mage"],
      req_rank: { kaktusklan: 4, future: { exp: "01" } },
      modifiers: { absolute: { power: "270" }, maximum: {}, noseed: [] },
    }
    expect(validateItem(attributes, {})).toEqual({})
    const errors = validateItem(
      { ...attributes, weight: "-", modifiers: { absolute: { power: "abc" } } },
      {}
    )
    expect(errors).toHaveProperty("weight")
    expect(errors).toHaveProperty("modifiers.absolute.power")
    expect(
      validateItem({ ...attributes, weight: "", ability_id: "12.3" }, {})
    ).toHaveProperty("ability_id")
  })

  it("получает ключ способности для навигации, не меняя исходное значение ID", () => {
    expect(itemReferenceId("001222")).toBe("1222")
    expect(itemReferenceId(null)).toBeNull()
    expect(itemReferenceId("-1")).toBeNull()
    expect(itemReferenceId("1e3")).toBeNull()
  })
})
