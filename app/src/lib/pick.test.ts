import { describe, expect, it } from "vitest"

import { CELLS, SIZE, cellIndex } from "@/lib/grid"
import { TILE_H, TILE_W, cellCenter } from "@/lib/iso"
import { cellUnderPoint } from "@/lib/pick"

const flatTiles = () => Array<string>(CELLS).fill("blank")

describe("клетка под указателем", () => {
  it("центр и точки внутри ромба каждой клетки дают эту же клетку", () => {
    const tiles = flatTiles()
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const [cx, cy] = cellCenter(x, y)
        expect(cellUnderPoint(tiles, cx, cy, true)).toEqual([x, y])
        // углы ромба чуть внутри
        const k = 0.9
        for (const [dx, dy] of [
          [k, 0],
          [-k, 0],
          [0, k],
          [0, -k],
        ]) {
          expect(
            cellUnderPoint(
              tiles,
              cx + (dx * TILE_W) / 2,
              cy + (dy * TILE_H) / 2,
              true
            )
          ).toEqual([x, y])
        }
      }
    }
  })

  it("приподнятый тайл ловит указатель там, где нарисован", () => {
    const tiles = flatTiles()
    tiles[cellIndex(10, 10)] = "RaftStoneTile1_1_-64"
    const [cx, cy] = cellCenter(10, 10)
    // высота -64 поднимает ромб на 64 пикселя; без учёта высоты тут была бы другая клетка
    expect(cellUnderPoint(tiles, cx, cy - 64, false)).not.toEqual([10, 10])
    expect(cellUnderPoint(tiles, cx, cy - 64, true)).toEqual([10, 10])
    expect(cellUnderPoint(tiles, cx, cy, true)).toEqual([10, 10])
  })

  it("при наложении побеждает клетка, нарисованная позже", () => {
    const tiles = flatTiles()
    tiles[cellIndex(10, 10)] = "RaftStoneTile1_1_-32"
    // обычная клетка (11, 11) нарисована позже и перекрывает верхнюю часть тайла
    const [cx, cy] = cellCenter(10, 10)
    const [fx, fy] = cellCenter(11, 11)
    expect(cellUnderPoint(tiles, fx, fy, true)).toEqual([11, 11])
    expect(cellUnderPoint(tiles, cx, cy - 32, true)).toEqual([10, 10])
  })
})
