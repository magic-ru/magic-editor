// Операции над черновиком комнаты. Все функции чистые: возвращают новый черновик, а исходный не меняют.

import { CELLS } from "@/lib/grid"
import type { Room, RoomObject } from "@/lib/types"
import type { Draft } from "@/lib/view"

/** Веб-черновикам нужен стабильный ID до сохранения; игровые ID выдаются отдельно. */
export function editorObjectId(): number | null {
  if (typeof window === "undefined" || !window.location || "__TAURI_INTERNALS__" in window) return null
  const random = crypto.getRandomValues(new Uint32Array(2))
  return -((random[0] & 0xfffff) * 0x100000000 + random[1] + 1)
}

/** Пустая комната: всё непроходимо, тайлов нет, свет нулевой. */
export const blankRoom = (id: number, name: string, worldId: string): Room => ({
  id,
  name,
  zone_id: null,
  world_id: worldId,
  world_x: null,
  world_y: null,
  cemetery: 0,
  schema: "Room",
  test: null,
  cells: Array(CELLS).fill(0),
  tiles: Array(CELLS).fill("blank"),
  subtiles: Array(CELLS).fill("blank"),
  light: Array(CELLS).fill("0.00"),
  sublight: Array(CELLS).fill("0.00"),
  extra: {},
})

/** Заменяет объект с заданным номером в списке. */
export const updateObject = (
  draft: Draft,
  index: number,
  patch: Partial<RoomObject>
): Draft => ({
  ...draft,
  objects: draft.objects.map((object, i) =>
    i === index ? { ...object, ...patch } : object
  ),
})

export const moveObject = (
  draft: Draft,
  index: number,
  x: number,
  y: number
): Draft => {
  const object = draft.objects[index]
  if (!object) return draft
  const coords = object.attributes.coords
  return updateObject(draft, index, {
    attributes: {
      ...object.attributes,
      coords: { ...(coords && typeof coords === "object" ? coords : {}), x, y },
    },
  })
}

export const addObject = (draft: Draft, object: RoomObject): Draft => ({
  ...draft,
  objects: [...draft.objects, object],
})

export const removeObject = (draft: Draft, index: number): Draft => ({
  ...draft,
  objects: draft.objects.filter((_, i) => i !== index),
})

/** Копия сохраняет все атрибуты, но получает новые номера при записи. */
export function duplicateRoom(draft: Draft, id: number): Draft {
  const copy = structuredClone(draft)
  copy.room.id = id
  copy.room.name = `${copy.room.name.trim() || "Локация"} (копия)`
  copy.objects = copy.objects.map((object) => ({
    ...object,
    id: editorObjectId(),
    room_id: id,
  }))
  return copy
}

export function duplicateObject(
  source: RoomObject,
  roomId: number,
  x: number,
  y: number
): RoomObject {
  const object = structuredClone(source)
  const coords = object.attributes.coords
  return {
    ...object,
    id: editorObjectId(),
    room_id: roomId,
    attributes: {
      ...object.attributes,
      coords: {
        ...(coords && typeof coords === "object" ? coords : {}),
        x,
        y,
      },
    },
  }
}
