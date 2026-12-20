import { afterEach, describe, expect, it } from "vitest"
import {
  beginPaletteDrag,
  cancelPaletteDrag,
  endPaletteDrag,
  movePaletteDrag,
  paletteDragSnapshot,
} from "./paletteDrag"
import { DEFAULT_TOOL } from "./tools"

afterEach(cancelPaletteDrag)
describe("перенос из палитры", () => {
  it("клик до порога только выбирает модель, движение мыши и пера включает перенос", () => {
    beginPaletteDrag(DEFAULT_TOOL, {
      pointerId: 1,
      pointerType: "mouse",
      clientX: 10,
      clientY: 10,
    })
    movePaletteDrag({ pointerId: 1, clientX: 15, clientY: 10, shiftKey: false })
    expect(paletteDragSnapshot()?.active).toBe(false)
    expect(endPaletteDrag(1)).toBeNull()
    beginPaletteDrag(DEFAULT_TOOL, {
      pointerId: 2,
      pointerType: "pen",
      clientX: 10,
      clientY: 10,
    })
    movePaletteDrag({ pointerId: 2, clientX: 20, clientY: 10, shiftKey: true })
    expect(endPaletteDrag(2)?.shift).toBe(true)
  })
  it("не перехватывает палец и отменяется без постановки", () => {
    beginPaletteDrag(DEFAULT_TOOL, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 0,
      clientY: 0,
    })
    expect(paletteDragSnapshot()).toBeNull()
    beginPaletteDrag(DEFAULT_TOOL, {
      pointerId: 2,
      pointerType: "mouse",
      clientX: 0,
      clientY: 0,
    })
    movePaletteDrag({ pointerId: 2, clientX: 20, clientY: 0, shiftKey: false })
    expect(endPaletteDrag(2, true)).toBeNull()
  })
  it("чужой указатель не заканчивает перенос, повторное отпускание не дублирует drop", () => {
    beginPaletteDrag(DEFAULT_TOOL, {
      pointerId: 1,
      pointerType: "mouse",
      button: 2,
      clientX: 0,
      clientY: 0,
    })
    expect(paletteDragSnapshot()).toBeNull()
    beginPaletteDrag(DEFAULT_TOOL, {
      pointerId: 1,
      pointerType: "pen",
      button: 0,
      clientX: 0,
      clientY: 0,
    })
    movePaletteDrag({ pointerId: 1, clientX: 30, clientY: 0, shiftKey: false })
    expect(endPaletteDrag(2)).toBeNull()
    expect(paletteDragSnapshot()?.active).toBe(true)
    expect(endPaletteDrag(1)?.active).toBe(true)
    expect(endPaletteDrag(1)).toBeNull()
  })
})
