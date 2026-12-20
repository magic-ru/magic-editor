// Типы повторяют структуры ядра (crates/magic_core): имена полей те же, что в JSON команд.

export type Attributes = Record<string, unknown>

export interface Room {
  id: number
  name: string
  zone_id: string | null
  world_id: string
  world_x: number | null
  world_y: number | null
  cemetery: number
  schema: string
  test: string | null
  /** Типы ячеек 0..5, построчно: y * 37 + x. */
  cells: number[]
  tiles: string[]
  subtiles: string[]
  light: string[]
  sublight: string[]
  extra: Attributes
}

export interface RoomObject {
  /** null у нового объекта: номер выдаётся при сохранении. */
  id: number | null
  room_id: number
  dest_id: number | null
  class: string
  name: string | null
  hidden: boolean
  schema: string
  test: string | null
  attributes: Attributes
}

export interface RoomSummary {
  id: number
  name: string
  zone_id: string | null
  world_id: string
  world_x: number | null
  world_y: number | null
  objects: number
}

export interface RoomData {
  room: Room
  objects: RoomObject[]
  /** Present for browser-side draft concurrency; omitted by legacy Tauri responses. */
  revision?: string
}

export interface SaveReport {
  room_created: boolean
  objects_created: number[]
  objects_updated: number
  objects_deleted: number
}

export interface SaveResult {
  snapshot?: RoomData
  report: SaveReport
  backup: string | null
  revision?: string
}

export interface Issue {
  severity: "Error" | "Warning"
  code: string
  message: string
  /** Номер объекта, если замечание про объект. */
  object: number | null
  /** Клетка (x, y), если замечание про клетку. */
  cell: [number, number] | null
}

export interface WorldInfo {
  data_dir: string | null
  rooms: number
}
