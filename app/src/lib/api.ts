// Shared transport: Tauri keeps invoke semantics; browsers use same-origin RPC.
import { invoke } from "@tauri-apps/api/core"
import type { Issue, Room, RoomData, RoomObject, RoomSummary, SaveResult, WorldInfo } from "@/lib/types"
import { browserCommand, getWebRole as currentWebRole, subscribeWorldEvents as subscribeBrowserEvents, type RoomSavedEvent, type WebRole } from "@/lib/api-web"

export const isTauri = () => typeof window !== "undefined" && ("__TAURI_INTERNALS__" in window || "__TAURI_INTERNALS__" in globalThis)
/** True when running the web editor transport (including viewer sessions). */
export const isBrowserEditor = () => !isTauri()
export const getWebRole = (): WebRole => currentWebRole()
export const subscribeWorldEvents = (callback: (event: RoomSavedEvent) => void): (() => void) =>
  isBrowserEditor() ? subscribeBrowserEvents(callback) : () => {}
const call = <T>(command: string, args?: Record<string, unknown>) =>
  isTauri() ? invoke<T>(command, args) : browserCommand<T>(command, args)

const revisions = new Map<number, string>()
const bases = new Map<number, { room: Room; objects: RoomObject[] }>()

export const worldInfo = () => call<WorldInfo>("world_info")
export const listRooms = () => call<RoomSummary[]>("list_rooms")
export const acceptRoomData = (result: RoomData) => {
  const id = result.room.id
  if (result.revision) revisions.set(id, result.revision)
  bases.set(id, { room: result.room, objects: result.objects })
}
export const peekRoom = (id: number) => call<RoomData>("load_room", { id })
export const roomBaseData = (id: number): RoomData | null => {
  const snapshot = bases.get(id)
  return snapshot ? { ...snapshot, revision: revisions.get(id) } : null
}
export const loadRoom = async (id: number): Promise<RoomData> => {
  const result = await call<RoomData>("load_room", { id })
  acceptRoomData(result)
  return result
}
export const newRoomId = () => call<number>("new_room_id")
export const validateRoom = (room: Room, objects: RoomObject[]) => call<Issue[]>("validate_room", { room, objects })
/** Browser saves create/update a sidecar draft; Tauri semantics are unchanged. */
export const saveRoom = async (room: Room, objects: RoomObject[], dryRun: boolean): Promise<SaveResult> => {
  if (isTauri()) return invoke<SaveResult>("save_room", { room, objects, dryRun })
  const result = await browserCommand<SaveResult>("save_room", { room, objects, dryRun, baseRevision: revisions.get(room.id) ?? null, baseSnapshot: bases.get(room.id) ?? null })
  if (!dryRun && result.revision) revisions.set(room.id, result.revision)
  if (!dryRun) bases.set(room.id, result.snapshot ?? { room, objects })
  return result
}
export const deleteRoom = (id: number) => call<number>("delete_room", isTauri() ? { id } : { id, baseRevision: revisions.get(id) ?? null })
