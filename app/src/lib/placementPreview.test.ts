import { describe, expect, it } from "vitest"

import { blankRoom } from "@/lib/draft"
import { cellIndex } from "@/lib/grid"
import { placementAvailable } from "@/lib/placementPreview"
import type { RoomObject } from "@/lib/types"
import type { Draft } from "@/lib/view"

const object = (
  cls: string,
  x: number | string = 4,
  y: number | string = 4
): RoomObject => ({
  id: null,
  room_id: 1,
  dest_id: null,
  class: cls,
  name: null,
  hidden: false,
  schema: "RoomObject",
  test: null,
  attributes: { coords: { x, y } },
})
const draftOf = (objects: RoomObject[] = []): Draft => {
  const room = blankRoom(1, "тест", "plot")
  room.cells[cellIndex(4, 4)] = 2
  return { room, objects }
}

describe("доступность площади для подсветки", () => {
  it.each(["Room::Landscape", "Room::Tilesprite"])(
    "%s допускает наложение и не блокирует NPC",
    (cls) => {
      expect(
        placementAvailable(draftOf([object("Room::NPC")]), cls, 4, 4)
      ).toBe(true)
      expect(
        placementAvailable(draftOf([object(cls)]), "Room::NPC", 4, 4)
      ).toBe(true)
    }
  )

  it.each([
    "Room::NPC",
    "Room::Incubator",
    "Room::HiddenIncubator",
    "Room::DungeonIncubator",
    "Room::DungeonBossIncubator",
  ])("%s требует известный проходимый тип", (cls) => {
    const draft = draftOf()
    for (const kind of [0, 1, -1, 6, 99, NaN]) {
      draft.room.cells[cellIndex(4, 4)] = kind
      expect(placementAvailable(draft, cls, 4, 4)).toBe(false)
    }
    for (const kind of [2, 3, 4, 5]) {
      draft.room.cells[cellIndex(4, 4)] = kind
      expect(placementAvailable(draft, cls, 4, 4)).toBe(true)
    }
    expect(placementAvailable(draft, cls, -1, 4)).toBe(false)
    expect(placementAvailable(draft, cls, 37, 4)).toBe(false)
    expect(placementAvailable(draft, cls, 4.5, 4)).toBe(false)
  })

  it("исключает самого переносимого, но не соседний объект и не скрытый объект", () => {
    const self = object("Room::NPC", "4", "4")
    expect(placementAvailable(draftOf([self]), self.class, 4, 4)).toBe(false)
    expect(placementAvailable(draftOf([self]), self.class, 4, 4, 0)).toBe(true)
    const other = { ...object("Room::NPC"), hidden: true }
    expect(
      placementAvailable(draftOf([self, other]), self.class, 4, 4, 0)
    ).toBe(false)
  })
})
