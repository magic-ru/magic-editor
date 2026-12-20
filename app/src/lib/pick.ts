// Какая клетка под указателем. Приподнятый тайл нарисован выше своей клетки, и целиться надо в то, что видно.

import { SIZE, cellIndex } from "@/lib/grid"
import {
  TILE_H,
  TILE_W,
  cellAtPoint,
  cellCenter,
  isFloorDrawn,
} from "@/lib/iso"
import { isBlank, parseLegend } from "@/lib/tools"

/** Порядок отрисовки пола: по x+y, внутри суммы по y. Кто позже, тот сверху. */
const drawOrder = (x: number, y: number) => (x + y) * SIZE + y

/**
 * Клетка под точкой (px, py) в координатах холста. С withHeights верхняя грань приподнятого тайла
 * ловит указатель там, где она нарисована; из перекрывающихся клеток выбирается нарисованная последней.
 */
export function cellUnderPoint(
  tiles: string[],
  px: number,
  py: number,
  withHeights: boolean
): [number, number] {
  const flat = cellAtPoint(px, py)
  if (!withHeights) return flat

  let best = flat
  let bestOrder = drawOrder(...flat)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const legend = tiles[cellIndex(x, y)]
      if (isBlank(legend) || !isFloorDrawn(x, y)) continue
      const z = parseLegend(legend).z
      if (z === 0 || drawOrder(x, y) <= bestOrder) continue
      const [cx, cy] = cellCenter(x, y)
      if (
        Math.abs(px - cx) / (TILE_W / 2) +
          Math.abs(py - (cy + z)) / (TILE_H / 2) <=
        1
      ) {
        best = [x, y]
        bestOrder = drawOrder(x, y)
      }
    }
  }
  return best
}
