import { describe, expect, it } from "vitest"

import { CELL_KINDS, UNKNOWN_CELL_KIND, cellKind } from "@/lib/grid"

describe("описание типа клетки", () => {
  it("известные типы 0..5 остаются как есть", () => {
    CELL_KINDS.forEach((kind, index) => expect(cellKind(index)).toBe(kind))
  })

  it("тип из битой базы получает нейтральное описание", () => {
    expect(cellKind(6)).toBe(UNKNOWN_CELL_KIND)
    expect(cellKind(9)).toBe(UNKNOWN_CELL_KIND)
    expect(cellKind(-1)).toBe(UNKNOWN_CELL_KIND)
    expect(UNKNOWN_CELL_KIND.title).toBe("Неизвестный тип")
    expect(CELL_KINDS).not.toContain(UNKNOWN_CELL_KIND)
  })
})
