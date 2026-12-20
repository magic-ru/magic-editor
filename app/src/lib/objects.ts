// Объекты комнаты: создание из палитры и проверки постановки.

import {
  classInfo,
  isStackable,
  needsWalkable,
  schemaDefaults,
} from "@/lib/classes"
import { CELL_KINDS, SIZE, cellIndex, inGrid, isWalkable } from "@/lib/grid"
import { addObject, editorObjectId, moveObject } from "@/lib/draft"
import type { ToolState } from "@/lib/tools"
import type { Attributes, RoomObject } from "@/lib/types"
import type { Draft } from "@/lib/view"

// Координаты в attributes бывают числом или строкой-числом.
const coord = (value: unknown) =>
  typeof value === "number" ||
  (typeof value === "string" && value.trim() !== "")
    ? Number(value)
    : NaN

/** Клетка объекта из `attributes.coords`; null, если координат нет или они не целые. */
export function objectCell(object: RoomObject): [number, number] | null {
  const coords = object.attributes.coords as
    { x?: unknown; y?: unknown } | undefined
  const x = coord(coords?.x)
  const y = coord(coords?.y)
  return Number.isInteger(x) && Number.isInteger(y) ? [x, y] : null
}

/** Новый объект выбранного в палитре класса: модель, координаты и умолчания схемы. */
export function newObject(
  roomId: number,
  tool: ToolState,
  x: number,
  y: number
): RoomObject {
  const info = classInfo(tool.objectClass)
  return {
    id: editorObjectId(),
    room_id: roomId,
    dest_id: null,
    class: tool.objectClass,
    name: null,
    hidden: info.hidden ?? false,
    schema: tool.objectSchema,
    test: null,
    attributes: {
      ...schemaDefaults(tool.objectSchema),
      model: tool.model,
      coords: { x, y },
      class: tool.objectClass,
      schema: tool.objectSchema,
    },
  }
}

/** Смена класса не стирает настроенные свойства и не сбрасывает скрытость. */
export function changeObjectClass(
  object: RoomObject,
  cls: string
): Partial<RoomObject> {
  if (object.class === cls) return {}
  const schema = classInfo(cls).schema
  return {
    class: cls,
    schema,
    attributes: {
      ...schemaDefaults(schema),
      ...object.attributes,
      class: cls,
      schema,
    },
  }
}

/** DungeonIncubator наследует Exit; вход в инстанс хранит отдельное instance. */
export function destinationKind(
  object: RoomObject
): "dest" | "instance" | null {
  if (object.schema === "RoomObject::InstanceEntrance") return "instance"
  if (
    object.schema === "RoomObject::Exit" ||
    object.schema === "RoomObject::DungeonIncubator"
  )
    return "dest"
  return null
}

export function destinationAttributes(object: RoomObject): Attributes {
  const kind = destinationKind(object)
  const value = kind ? object.attributes[kind] : null
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Attributes)
    : {}
}

/** Меняется только выбранная структура перехода, остальные поля сохраняются. */
export function changeDestination(
  object: RoomObject,
  roomId: number | null,
  worldId?: string
): Partial<RoomObject> {
  const kind = destinationKind(object)
  if (!kind) return {}
  const attributes = { ...object.attributes }
  if (roomId === null) {
    delete attributes[kind]
  } else {
    const target = destinationAttributes(object)
    attributes[kind] = {
      ...target,
      room_id: String(roomId),
      coords: target.coords ?? { x: 0, y: 0 },
      ...(kind === "instance" && worldId !== undefined
        ? { world_id: worldId }
        : {}),
    }
  }
  return kind === "dest" ? { dest_id: roomId, attributes } : { attributes }
}

/** Свойства проверяют постановку так же, как палитра и перенос. */
export function objectPatchError(
  draft: Draft,
  index: number,
  patch: Partial<RoomObject>
): string | null {
  const object = draft.objects[index]
  if (!object) return "Объект не найден"
  const next = { ...object, ...patch }
  const cell = objectCell(next)
  const previous = objectCell(object)
  const moved = cell?.[0] !== previous?.[0] || cell?.[1] !== previous?.[1]
  const changedCoords =
    patch.attributes !== undefined &&
    patch.attributes.coords !== object.attributes.coords
  if (next.class === object.class && !moved && !changedCoords) return null
  if (!cell) return "Координаты объекта должны быть целыми числами"
  return placementError(draft, next.class, ...cell, index)
}

/**
 * Почему объект нельзя поставить в клетку; null, если можно.
 * `ignore` — номер переносимого объекта: собственная клетка ему не мешает.
 */
export function placementError(
  draft: Draft,
  objectClass: string,
  x: number,
  y: number,
  ignore: number | null = null
): string | null {
  if (!Number.isInteger(x) || !Number.isInteger(y) || !inGrid(x, y))
    return "Клетка вне поля"
  const kind = draft.room.cells[cellIndex(x, y)]
  if (!Number.isInteger(kind) || kind < 0 || kind >= CELL_KINDS.length)
    return `Неизвестный тип клетки (${x}, ${y})`
  const info = classInfo(objectClass)
  if (
    needsWalkable(objectClass) &&
    !isWalkable(draft.room.cells[cellIndex(x, y)])
  )
    return `${info.title} можно ставить только на проходимую клетку (${x}, ${y})`
  // Ландшафт и тайлспрайт уживаются с другими объектами: клетку они не занимают.
  if (isStackable(objectClass)) return null
  const busy = draft.objects.find((object, index) => {
    if (index === ignore || isStackable(object.class)) return false
    const cell = objectCell(object)
    return cell !== null && cell[0] === x && cell[1] === y
  })
  if (!busy) return null
  return `Клетка (${x}, ${y}) занята: ${classInfo(busy.class).title}`
}

/** Ближайшая допустимая клетка для класса объекта; точка вне поля заменяется центром. */
export function nearestFreeCell(
  draft: Draft,
  objectClass: string,
  x: number,
  y: number
): [number, number] | null {
  const valid = Number.isInteger(x) && Number.isInteger(y) && inGrid(x, y)
  const startX = valid ? x : Math.floor(SIZE / 2)
  const startY = valid ? y : Math.floor(SIZE / 2)
  if (!placementError(draft, objectClass, startX, startY))
    return [startX, startY]
  for (let radius = 1; radius < SIZE; radius++) {
    let best: [number, number] | null = null
    let bestDistance = Infinity
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue
        const nx = startX + dx
        const ny = startY + dy
        if (placementError(draft, objectClass, nx, ny)) continue
        const distance = dx * dx + dy * dy
        if (distance < bestDistance) {
          best = [nx, ny]
          bestDistance = distance
        }
      }
    }
    if (best) return best
  }
  return null
}

/** Кисть не размножает ту же модель в клетке и пропускает недопустимые места. */
export function paintObjects(
  draft: Draft,
  tool: ToolState,
  cells: number[]
): Draft {
  if (!tool.model) return draft
  let next = draft
  for (const k of cells) {
    const x = k % SIZE
    const y = Math.floor(k / SIZE)
    const duplicate = next.objects.some((object) => {
      const cell = objectCell(object)
      return (
        object.class === tool.objectClass &&
        object.attributes.model === tool.model &&
        cell?.[0] === x &&
        cell[1] === y
      )
    })
    if (!duplicate && !placementError(next, tool.objectClass, x, y))
      next = addObject(next, newObject(next.room.id, tool, x, y))
  }
  return next
}

/** Превью не меняет историю; недопустимое отпускание отменяет весь перенос. */
export function objectMovePreview(
  draft: Draft,
  index: number,
  x: number,
  y: number
): Draft | null {
  const object = draft.objects[index]
  if (!object || placementError(draft, object.class, x, y, index)) return null
  const cell = objectCell(object)
  return cell?.[0] === x && cell[1] === y
    ? draft
    : moveObject(draft, index, x, y)
}
