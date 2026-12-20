import { describe, expect, it } from "vitest"

import { zoomView } from "@/components/roomCanvasView"

describe("масштаб карты", () => {
  it("сохраняет точку под курсором и не меняет исходный вид", () => {
    const view = { x: 20, y: 30, scale: 2 }
    const next = zoomView(view, 4, 100, 200)
    expect((100 - next.x) / next.scale).toBe((100 - view.x) / view.scale)
    expect((200 - next.y) / next.scale).toBe((200 - view.y) / view.scale)
    expect(view).toEqual({ x: 20, y: 30, scale: 2 })
  })

  it.each([NaN, Infinity, -Infinity, 0, -1])(
    "безопасно обрабатывает масштаб %s",
    (scale) => {
      expect(zoomView({ x: 0, y: 0, scale: 1 }, scale, 100, 100)).toEqual({
        x: 0,
        y: 0,
        scale: 1,
      })
    }
  )

  it("ограничивает длинную прокрутку в обе стороны", () => {
    let view = { x: 20, y: 30, scale: 1 }
    for (let i = 0; i < 10000; i++)
      view = zoomView(view, view.scale * 1.15, 100, 100)
    expect(view.scale).toBe(8)
    expect(Number.isFinite(view.x)).toBe(true)
    for (let i = 0; i < 10000; i++)
      view = zoomView(view, view.scale / 1.15, 100, 100)
    expect(view.scale).toBe(0.05)
    expect(Number.isFinite(view.y)).toBe(true)
  })
})
