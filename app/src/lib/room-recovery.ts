import type { RoomData } from "@/lib/types"
import type { Draft } from "@/lib/view"

export type RoomRecovery = {
  version: 1
  id: number
  base: RoomData | null
  local: Draft
  updatedAt: number
}
const key = (id: number) => `magic-editor:room-recovery:${id}`

const draftShape = (value: unknown): value is Draft => {
  if (!value || typeof value !== "object") return false
  const draft = value as Draft
  return (
    !!draft.room &&
    Number.isSafeInteger(draft.room.id) &&
    typeof draft.room.name === "string" &&
    [
      draft.room.cells,
      draft.room.tiles,
      draft.room.subtiles,
      draft.room.light,
      draft.room.sublight,
    ].every((layer) => Array.isArray(layer) && layer.length === 1369) &&
    Array.isArray(draft.objects) &&
    draft.objects.every(
      (object) =>
        object &&
        object.room_id === draft.room.id &&
        object.attributes &&
        typeof object.attributes === "object"
    )
  )
}

export function readRoomRecovery(id: number): RoomRecovery | null {
  try {
    const value = JSON.parse(
      localStorage.getItem(key(id)) ?? "null"
    ) as RoomRecovery | null
    return value?.version === 1 &&
      value.id === id &&
      draftShape(value.local) &&
      value.local.room.id === id &&
      (value.base === null ||
        (draftShape(value.base) && value.base.room.id === id))
      ? value
      : null
  } catch {
    return null
  }
}

export function writeRoomRecovery(
  base: RoomData | null,
  local: Draft
): boolean {
  try {
    localStorage.setItem(
      key(local.room.id),
      JSON.stringify({
        version: 1,
        id: local.room.id,
        base,
        local,
        updatedAt: Date.now(),
      } satisfies RoomRecovery)
    )
    return true
  } catch {
    return false
  }
}

export function clearRoomRecovery(id: number): void {
  try {
    localStorage.removeItem(key(id))
  } catch {
    /* Рабочая карта остаётся в памяти. */
  }
}
