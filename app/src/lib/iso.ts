// Изометрия клиента игры: ромб клетки 64x32 (Room.as: sx = 32 * (x - y), sy = 16 * (x + y)).

import { SIZE } from "@/lib/grid"

export const TILE_W = 64
export const TILE_H = 32

/** Левый верхний угол рамки клетки. */
export const cellOrigin = (x: number, y: number): [number, number] => [
  (x - y) * (TILE_W / 2),
  (x + y) * (TILE_H / 2),
]

/** Центр ромба: точка привязки объектов. */
export const cellCenter = (x: number, y: number): [number, number] => {
  const [px, py] = cellOrigin(x, y)
  return [px + TILE_W / 2, py + TILE_H / 2]
}

/** Вершины ромба клетки. */
export const cellShape = (x: number, y: number): [number, number][] => {
  const [px, py] = cellOrigin(x, y)
  return [
    [px + TILE_W / 2, py],
    [px + TILE_W, py + TILE_H / 2],
    [px + TILE_W / 2, py + TILE_H],
    [px, py + TILE_H / 2],
  ]
}

/** Клетка по точке в координатах холста (обратное к cellCenter, с округлением до ближайшей клетки). */
export const cellAtPoint = (px: number, py: number): [number, number] => {
  const u = (px - TILE_W / 2) / (TILE_W / 2) // x - y
  const v = (py - TILE_H / 2) / (TILE_H / 2) // x + y
  // `+ 0` превращает -0 в 0.
  return [Math.round((v + u) / 2) + 0, Math.round((v - u) / 2) + 0]
}

/** Клиент рисует тайлы только внутри этого ромба. */
const FLOOR_EDGE = 14
const LAST = SIZE - 1
export const isFloorDrawn = (x: number, y: number) =>
  x + y >= FLOOR_EDGE &&
  LAST - x + y >= FLOOR_EDGE &&
  x + LAST - y >= FLOOR_EDGE &&
  2 * LAST - x - y >= FLOOR_EDGE
