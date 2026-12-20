// Инструменты правки карты: что делает кисть, заливка и ластик на каждом слое. Чистые функции над черновиком.

import { SIZE, cellIndex, inGrid } from "@/lib/grid"
import type { Draft } from "@/lib/view"

/** Что правим. */
export type Layer =
  "cells" | "tiles" | "subtiles" | "height" | "light" | "sublight" | "objects"

/** Как правим: кисть, заливка, ластик, пипетка. */
export type Action = "paint" | "fill" | "erase" | "pick"

export interface ToolState {
  layer: Layer
  action: Action
  /** Тип клетки 0..5. */
  cellKind: number
  /** Тайл без высоты: `Имя_кадр`, например `RaftSandTile1_2`. */
  tile: string
  /** Шаг или значение высоты в пикселях; выше земли это плюс. */
  height: number
  /** Поднять или опустить на шаг, либо задать высоту точно. */
  heightMode: "raise" | "lower" | "set"
  /** Яркость от -0.3 до 0.9. */
  light: number
  /** Сторона квадратной кисти в клетках: от `BRUSH_MIN` до `BRUSH_MAX`. */
  size: number
  /** Модель нового объекта (`grafic.landscape...` или имя тайлспрайта). */
  model: string
  /** Класс нового объекта (`Room::Landscape` и т.д.). */
  objectClass: string
  /** Схема нового объекта (`RoomObject`, `RoomObject::Exit` и т.д.). */
  objectSchema: string
}

export const DEFAULT_TOOL: ToolState = {
  layer: "cells",
  action: "paint",
  cellKind: 2,
  tile: "",
  height: 4,
  heightMode: "raise",
  light: 0.3,
  size: 1,
  model: "",
  objectClass: "Room::Landscape",
  objectSchema: "RoomObject",
}

/** На слое объектов доступна только постановка; клавиши не включают отключённые действия. */
export const normalizeTool = (tool: ToolState): ToolState =>
  tool.layer === "objects" && tool.action !== "paint"
    ? { ...tool, action: "paint" }
    : tool

export const LIGHT_MIN = -0.3
export const LIGHT_MAX = 0.9

/** Пределы стороны квадратной кисти: больше девяти клеток неудобно вести мышью. */
export const BRUSH_MIN = 1
export const BRUSH_MAX = 9

/** Клетки квадратной кисти с центром в (x, y); за пределы сетки не выходит. */
export function brushCells(x: number, y: number, size: number): number[] {
  // Размер из старого состояния или из кода может выйти за пределы — подрезаем.
  const side = Math.min(
    BRUSH_MAX,
    Math.max(BRUSH_MIN, Math.trunc(size) || BRUSH_MIN)
  )
  const low = Math.floor((side - 1) / 2)
  const high = side - 1 - low
  const cells: number[] = []
  for (let dy = -low; dy <= high; dy++)
    for (let dx = -low; dx <= high; dx++)
      if (inGrid(x + dx, y + dy)) cells.push(cellIndex(x + dx, y + dy))
  return cells
}

interface Legend {
  name: string
  frame: string
  z: number
}

/** Значение тайла `Имя_кадр_сдвиг`. */
export function parseLegend(legend: string): Legend {
  const [name = "", frame = "", z = ""] = legend.split("_")
  return { name, frame, z: Number(z) || 0 }
}

export const isBlank = (legend: string) => {
  const name = legend.split("_")[0]
  return name === "blank" || name === "cycle"
}

/** Собирает значение тайла; у пустого тайла кадра нет, но высота сохраняется (`blank__32`). */
export const formatLegend = (name: string, frame: string, z: number) =>
  `${name}_${frame}_${z}`

const withHeight = (legend: string, z: number) => {
  const { name, frame } = parseLegend(legend)
  return formatLegend(name, frame, z)
}

/** Куда запишется значение для клетки в слое; null, если слой тут не редактируется. */
function nextValue(
  draft: Draft,
  tool: ToolState,
  index: number,
  erase: boolean
): string | number | null {
  const { room } = draft
  switch (tool.layer) {
    case "cells":
      return erase ? 0 : tool.cellKind
    case "tiles": {
      const { z } = parseLegend(room.tiles[index])
      if (erase || !tool.tile) return formatLegend("blank", "", z)
      const { name, frame } = parseLegend(tool.tile)
      return formatLegend(name, frame, z)
    }
    case "subtiles":
      return erase || !tool.tile ? "blank" : tool.tile
    case "height": {
      // В данных высота идёт сдвигом по экрану: минус это выше. Для пользователя наоборот: выше это плюс.
      const { z } = parseLegend(room.tiles[index])
      const next = {
        raise: z - tool.height,
        lower: z + tool.height,
        set: -tool.height,
      }[tool.heightMode]
      return withHeight(room.tiles[index], erase ? 0 : next)
    }
    // Свет основной карты и подтайлов пишется одинаково, но в разные поля комнаты.
    case "light":
    case "sublight":
      return (
        erase ? 0 : Math.min(LIGHT_MAX, Math.max(LIGHT_MIN, tool.light))
      ).toFixed(2)
    default:
      return null
  }
}

function write(
  draft: Draft,
  tool: ToolState,
  indices: number[],
  erase: boolean
): Draft {
  const room = { ...draft.room }
  const target = {
    cells: room.cells,
    tiles: room.tiles,
    subtiles: room.subtiles,
    height: room.tiles,
    light: room.light,
    sublight: room.sublight,
    objects: null,
  }[tool.layer]
  if (!target) return draft

  const copy = target.slice() as (string | number)[]
  let changed = false
  for (const index of indices) {
    const value = nextValue(draft, tool, index, erase)
    if (value !== null && value !== copy[index]) {
      copy[index] = value
      changed = true
    }
  }
  if (!changed) return draft
  switch (tool.layer) {
    case "cells":
      room.cells = copy as number[]
      break
    case "tiles":
    case "height":
      room.tiles = copy as string[]
      break
    case "subtiles":
      room.subtiles = copy as string[]
      break
    case "light":
      room.light = copy as string[]
      break
    case "sublight":
      room.sublight = copy as string[]
      break
  }
  return { ...draft, room }
}

/** Значение клетки в слое для сравнения при заливке. */
function layerValue(
  draft: Draft,
  layer: Layer,
  index: number
): string | number {
  const { room } = draft
  switch (layer) {
    case "cells":
      return room.cells[index]
    case "subtiles":
      return room.subtiles[index]
    case "light":
      return room.light[index]
    case "sublight":
      return room.sublight[index]
    default:
      return room.tiles[index]
  }
}

/** Связная область клеток с тем же значением (по сторонам). */
export function floodCells(
  draft: Draft,
  layer: Layer,
  x: number,
  y: number
): number[] {
  const start = cellIndex(x, y)
  const wanted = layerValue(draft, layer, start)
  const seen = new Set<number>([start])
  const queue = [start]
  while (queue.length) {
    const index = queue.pop()!
    const cx = index % SIZE
    const cy = Math.floor(index / SIZE)
    for (const [nx, ny] of [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ]) {
      if (!inGrid(nx, ny)) continue
      const next = cellIndex(nx, ny)
      if (!seen.has(next) && layerValue(draft, layer, next) === wanted) {
        seen.add(next)
        queue.push(next)
      }
    }
  }
  return [...seen]
}

/** Применяет кисть, ластик или заливку в клетке (x, y). Для пипетки и слоя объектов возвращает черновик как есть. */
export function applyTool(
  draft: Draft,
  tool: ToolState,
  x: number,
  y: number,
  cells?: number[]
): Draft {
  if (!inGrid(x, y) || tool.action === "pick" || tool.layer === "objects")
    return draft
  if (tool.action === "fill")
    return write(draft, tool, floodCells(draft, tool.layer, x, y), false)
  return write(
    draft,
    tool,
    cells ?? brushCells(x, y, tool.size),
    tool.action === "erase"
  )
}

/** Что взять пипеткой из клетки: новые значения для ToolState. */
export function pickFrom(
  draft: Draft,
  layer: Layer,
  x: number,
  y: number
): Partial<ToolState> {
  if (!inGrid(x, y)) return {}
  const index = cellIndex(x, y)
  const { room } = draft
  switch (layer) {
    case "cells":
      return { cellKind: room.cells[index] }
    case "tiles": {
      const { name, frame } = parseLegend(room.tiles[index])
      return isBlank(room.tiles[index])
        ? { tile: "" }
        : { tile: `${name}_${frame}` }
    }
    case "subtiles":
      return { tile: isBlank(room.subtiles[index]) ? "" : room.subtiles[index] }
    case "height":
      return { height: -parseLegend(room.tiles[index]).z, heightMode: "set" }
    case "light":
      return { light: Number(room.light[index]) || 0 }
    case "sublight":
      return { light: Number(room.sublight[index]) || 0 }
    default:
      return {}
  }
}

/** Сбрасывает высоту всех тайлов комнаты в ноль. */
export function resetHeights(draft: Draft): Draft {
  let changed = false
  const tiles = draft.room.tiles.map((legend) => {
    if (parseLegend(legend).z === 0) return legend
    changed = true
    return withHeight(legend, 0)
  })
  if (!changed) return draft
  return { ...draft, room: { ...draft.room, tiles } }
}
