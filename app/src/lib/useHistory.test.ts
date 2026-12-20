import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
  cursor: 0,
  slots: [] as { value: unknown }[],
}))

vi.mock("react", () => ({
  useCallback: <T>(fn: T) => fn,
  useState: <T>(initial: T | (() => T)) => {
    const index = state.cursor++
    state.slots[index] ??= {
      value: typeof initial === "function" ? (initial as () => T)() : initial,
    }
    const slot = state.slots[index]
    return [
      slot.value as T,
      (next: T | ((current: T) => T)) => {
        slot.value =
          typeof next === "function"
            ? (next as (current: T) => T)(slot.value as T)
            : next
      },
    ] as const
  },
}))

import { useHistory } from "@/lib/useHistory"

function RenderHistory<T>() {
  return useHistory<T>()
}

describe("история мазков", () => {
  beforeEach(() => {
    state.cursor = 0
    state.slots = []
  })

  const renderHistory = <T>() => {
    state.cursor = 0
    return RenderHistory<T>()
  }

  it("объединяет только изменения с тем же идентификатором группы", () => {
    const history = renderHistory<number>()
    history.reset(0)
    const stroke = {}
    history.push((value) => value + 1, stroke)
    history.push((value) => value + 1, stroke)
    expect(renderHistory<number>().present).toBe(2)
    expect(renderHistory<number>().canUndo).toBe(true)
    renderHistory<number>().undo()
    expect(renderHistory<number>().present).toBe(0)
  })

  it("пустая правка не добавляет снимок и не сливает новую группу с прошлой", () => {
    const history = renderHistory<number>()
    history.reset(0)
    history.push((value) => value + 1, {})
    history.push((value) => value, {})
    history.push((value) => value + 1, {})
    expect(renderHistory<number>().present).toBe(2)
    renderHistory<number>().undo()
    expect(renderHistory<number>().present).toBe(1)
  })
  it("перенос чужого состояния убирает пустые undo и сохраняет реальные локальные шаги", () => {
    let history = renderHistory<number>()
    history.reset(0)
    history.push(() => 1)
    history.push(() => 2)
    history.rebase((value) => (value === 1 ? 2 : value), 2)
    history = renderHistory<number>()
    expect(history.canUndo).toBe(true)
    history.undo()
    history = renderHistory<number>()
    expect(history.present).toBe(0)
    expect(history.canUndo).toBe(false)
    history.redo()
    expect(renderHistory<number>().present).toBe(2)
  })
})
