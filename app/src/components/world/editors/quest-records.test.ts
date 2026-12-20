import { describe, expect, it, vi } from "vitest"
import { checkQuestReferences, useQuestRecord, useQuestReferenceValidation } from "./quest-records"

const hookHarness = vi.hoisted(() => {
  type Slot = { value?: unknown; deps?: readonly unknown[]; cleanup?: () => void }
  let slots: Slot[] = []
  let cursor = 0
  let effects: (() => void)[] = []
  const changed = (slot: Slot | undefined, deps: readonly unknown[]) => !slot || slot.deps?.length !== deps.length || deps.some((dep, index) => !Object.is(dep, slot.deps?.[index]))
  return {
    load: vi.fn<(table: string, id: string) => Promise<unknown>>(),
    reset: () => { for (const slot of slots) slot.cleanup?.(); slots = []; cursor = 0 },
    render: <T,>(hook: () => T): T => {
      cursor = 0
      effects = []
      const value = hook()
      for (const effect of effects) effect()
      return value
    },
    useState: (initial: unknown) => {
      const index = cursor++
      const slot = slots[index] ??= { value: typeof initial === "function" ? initial() : initial }
      return [slot.value, (next: unknown) => { slot.value = typeof next === "function" ? next(slot.value) : next }]
    },
    useMemo: (factory: () => unknown, deps: readonly unknown[]) => {
      const index = cursor++
      if (changed(slots[index], deps)) slots[index] = { value: factory(), deps }
      return slots[index].value
    },
    useEffect: (effect: () => (() => void) | undefined, deps: readonly unknown[]) => {
      const index = cursor++
      if (changed(slots[index], deps)) effects.push(() => {
        slots[index]?.cleanup?.()
        slots[index] = { deps, cleanup: effect() }
      })
    },
  }
})

vi.mock("react", async original => ({ ...await original<typeof import("react")>(), useState: hookHarness.useState, useMemo: hookHarness.useMemo, useEffect: hookHarness.useEffect }))
vi.mock("@/lib/catalog-api", () => ({ catalogRecord: hookHarness.load }))

const flush = async () => { for (let index = 0; index < 12; index++) await Promise.resolve() }
const deferred = () => {
  let resolve!: (value: unknown) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<unknown>((accept, fail) => { resolve = accept; reject = fail })
  return { promise, resolve, reject }
}

describe("quest reference validation", () => {
  it("deduplicates catalog requests and returns stable path-specific missing errors", async () => {
    const load = vi.fn(async (_table: string, id: string) => {
      if (id === "404") throw new Error("Catalog record not found")
      return { id }
    })
    const references = [
      { path: ["reward", "items", 0], table: "items", id: "2534" },
      { path: ["reward", "items", 1], table: "items", id: "404" },
      { path: ["tasks", 0, "item_id"], table: "items", id: "404" },
    ]
    const result = await checkQuestReferences(references, load)
    expect(load).toHaveBeenCalledTimes(2)
    expect(result.unavailable).toBe(false)
    expect(result.issues).toEqual([
      { path: ["reward", "items", 1], message: "Запись items #404 не найдена." },
      { path: ["tasks", 0, "item_id"], message: "Запись items #404 не найдена." },
    ])
  })

  it("does not treat a transport failure as a missing historical reference", async () => {
    const result = await checkQuestReferences([{ path: ["tasks", 0, "object_id"], table: "rooms", id: "17" }], async () => {
      throw new Error("Failed to fetch")
    })
    expect(result).toEqual({ issues: [], unavailable: true })
  })

  it("handles structured not_found errors without dropping the edited reference", async () => {
    const result = await checkQuestReferences([{ path: ["reward", "rank", "missing"], table: "ranks", id: "missing" }], async () => {
      throw { code: "not_found", message: "Нет записи" }
    })
    expect(result.unavailable).toBe(false)
    expect(result.issues[0].message).toBe("Запись ranks #missing не найдена.")
  })
})

describe("quest lookup lifecycle", () => {
  it("ignores late ID responses and rechecks A after switching A → B → A", async () => {
    hookHarness.reset()
    hookHarness.load.mockReset()
    const first = deferred()
    const second = deferred()
    const again = deferred()
    hookHarness.load.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockReturnValueOnce(again.promise)
    let id = "A"
    const render = () => hookHarness.render(() => useQuestRecord("items", id))
    expect(render().status).toBe("loading")
    await flush()
    first.resolve({ id: "A", name: "Старый A" })
    await flush()
    expect(render().status).toBe("loaded")
    id = "B"
    expect(render().status).toBe("loading")
    await flush()
    id = "A"
    expect(render().status).toBe("loading")
    await flush()
    second.resolve({ id: "B", name: "Поздний B" })
    await flush()
    expect(render().status).toBe("loading")
    again.resolve({ id: "A", name: "Новый A" })
    await flush()
    const loaded = render()
    expect(loaded.status).toBe("loaded")
    expect(loaded.record?.name).toBe("Новый A")
    id = ""
    expect(render().status).toBe("idle")
    hookHarness.reset()
  })

  it("drops stale validation errors through invalid input, task removal and repeated references", async () => {
    hookHarness.reset()
    hookHarness.load.mockReset()
    const old = deferred()
    const next = deferred()
    hookHarness.load.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise)
    let attributes = { tasks: [{ class: "FindLocation", object_id: "17" }] }
    const touched = new Set(['["tasks",0,"object_id"]'])
    const render = () => hookHarness.render(() => useQuestReferenceValidation(attributes, touched))
    expect(render().pending).toBe(true)
    await flush()
    old.reject(new Error("Catalog record not found"))
    await flush()
    expect(render().issues).toHaveLength(1)
    attributes = { tasks: [{ class: "FindLocation", object_id: "-" }] }
    expect(render()).toEqual({ issues: [], unavailable: false, pending: false })
    attributes = { tasks: [{ class: "FindLocation", object_id: "17" }] }
    expect(render()).toEqual({ issues: [], unavailable: false, pending: true })
    await flush()
    attributes = { tasks: [] }
    expect(render()).toEqual({ issues: [], unavailable: false, pending: false })
    next.reject(new Error("Catalog record not found"))
    await flush()
    expect(render()).toEqual({ issues: [], unavailable: false, pending: false })
    hookHarness.reset()
  })
})
