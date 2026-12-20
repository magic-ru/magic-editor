import { describe, expect, it } from "vitest"
import {
  clearEntityRecovery,
  entityRecoveryKey,
  mergeEntityAttributes,
  missingEntityFields,
  parseEntityAttributes,
  readEntityRecovery,
  sameEntityValue,
  setEntityPath,
  writeEntityRecovery,
  type EntityRecovery,
} from "./entity-drafts"

const storage = () => {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
    removeItem: (key: string) => {
      values.delete(key)
    },
  } as Storage
}

describe("локальные черновики сущностей", () => {
  it("парсит только конечные JSON-объекты", () => {
    expect(
      parseEntityAttributes('{"zero":0,"empty":null,"string":"001"}')
    ).toEqual({ zero: 0, empty: null, string: "001" })
    for (const value of ["null", "[]", "1", '{"overflow":1e999}', "{"])
      expect(parseEntityAttributes(value)).toBeNull()
  })
  it("сравнивает поля без зависимости от порядка ключей и без подмены типов", () => {
    expect(
      sameEntityValue(
        { a: 0, nested: { b: null, c: "1" } },
        { nested: { c: "1", b: null }, a: 0 }
      )
    ).toBe(true)
    expect(sameEntityValue({ a: "1" }, { a: 1 })).toBe(false)
    expect(sameEntityValue({ a: null }, {})).toBe(false)
  })
  it("объединяет независимые вложенные правки и сохраняет неизвестные данные", () => {
    const base = {
      name: "Исходник",
      modifiers: { absolute: { power: "01", armor: 3 } },
      future: { opaque: [null, "001"] },
    }
    const mine = { ...base, name: "Моё" }
    const theirs = {
      ...base,
      modifiers: { absolute: { power: "01", armor: 4 } },
    }
    const result = mergeEntityAttributes(base, mine, theirs)
    expect(result.conflicts).toEqual([])
    expect(result.attributes).toEqual({ ...mine, modifiers: theirs.modifiers })
    expect(result.attributes.future).toBe(base.future)
  })
  it("не объединяет массивы по индексам и требует выбора при совпавшем поле", () => {
    const result = mergeEntityAttributes(
      { name: "A", levels: [[0, 0]] },
      { name: "B", levels: [[0, 1]] },
      { name: "C", levels: [[1, 0]] }
    )
    expect(result.conflicts.map((conflict) => conflict.path)).toEqual([
      ["name"],
      ["levels"],
    ])
    const next = setEntityPath(result.attributes, ["name"], "C")
    expect(next.name).toBe("C")
    expect(result.attributes.name).toBe("B")
  })
  it("не теряет удаление и явный null", () => {
    const result = mergeEntityAttributes(
      { a: 1, b: 2 },
      { b: 2 },
      { a: 1, b: null }
    )
    expect(result.attributes).toEqual({ b: null })
    expect(
      setEntityPath({ nest: { a: 1, b: null } }, ["nest", "a"], undefined)
    ).toEqual({ nest: { b: null } })
    expect(missingEntityFields({ a: null, unknown: [] }, { a: null })).toEqual([
      "unknown",
    ])
  })
  it("восстанавливает невалидный текст и нерешённые конфликты отдельно для каждой записи", () => {
    const store = storage()
    const recovery: EntityRecovery = {
      version: 1,
      table: "items",
      id: "10",
      baseRevision: "old",
      baseAttributes: { name: "A" },
      text: "{ broken",
      updatedAt: 1,
      conflicts: [{ path: ["name"], local: "B", remote: "C" }],
    }
    expect(writeEntityRecovery(store, recovery)).toBe(true)
    expect(readEntityRecovery(store, "items", "10")).toEqual(recovery)
    expect(readEntityRecovery(store, "items", "20")).toBeNull()
    expect(readEntityRecovery(store, "ranks", "10")).toBeNull()
    clearEntityRecovery(store, "items", "10")
    expect(readEntityRecovery(store, "items", "10")).toBeNull()
  })
  it("отказ хранилища и некорректный snapshot не валят приложение", () => {
    const store = storage()
    store.setItem(
      entityRecoveryKey("items", "10"),
      '{"version":1,"table":"items","id":"20"}'
    )
    expect(readEntityRecovery(store, "items", "10")).toBeNull()
    const broken = {
      getItem: () => {
        throw Error()
      },
      setItem: () => {
        throw Error()
      },
      removeItem: () => {
        throw Error()
      },
    } as unknown as Storage
    expect(readEntityRecovery(broken, "items", "10")).toBeNull()
    expect(clearEntityRecovery(broken, "items", "10")).toBe(false)
  })
})
