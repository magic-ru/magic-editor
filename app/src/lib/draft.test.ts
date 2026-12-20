import { describe, expect, it } from "vitest"

import {
  blankRoom,
  duplicateObject,
  duplicateRoom,
  moveObject,
} from "@/lib/draft"
import { nearestFreeCell as findFreeCell } from "@/lib/objects"
import type { Draft } from "@/lib/view"
import type { RoomObject } from "@/lib/types"

const object = (x: unknown, y: unknown): RoomObject => ({
  id: null,
  room_id: 1,
  dest_id: null,
  class: "Room::ActiveObject",
  name: null,
  hidden: false,
  schema: "RoomObject",
  test: null,
  attributes: { coords: { x, y } },
})

const draftWith = (...objects: RoomObject[]) => ({
  room: blankRoom(1, "тест", "plot"),
  objects,
})

const nearestFreeCell = (draft: Draft, x: number, y: number) =>
  findFreeCell(draft, "Room::ActiveObject", x, y)

describe("свободная клетка для вставки", () => {
  it("возвращает саму клетку, если она свободна", () => {
    expect(nearestFreeCell(draftWith(), 5, 6)).toEqual([5, 6])
  })

  it("ищет ближайшую свободную рядом с занятой", () => {
    const draft = draftWith(object(5, 5), object(6, 5))
    expect(nearestFreeCell(draft, 5, 5)).toEqual([5, 4])
  })

  it("читает координаты-строки и пропускает испорченные", () => {
    const draft = draftWith(object("7", "7"), object("abc", 8))
    expect(nearestFreeCell(draft, 7, 7)).not.toEqual([7, 7])
    expect(nearestFreeCell(draft, 8, 8)).toEqual([8, 8])
  })

  it("точку вне поля заменяет центром карты", () => {
    expect(nearestFreeCell(draftWith(), -5, 100)).toEqual([18, 18])
  })

  it.each([NaN, Infinity, 1.5])(
    "не вставляет в некорректную клетку %s",
    (x) => {
      expect(nearestFreeCell(draftWith(), x, 2)).toEqual([18, 18])
    }
  )

  it("возвращает null для полностью занятой карты", () => {
    const objects = Array.from({ length: 37 * 37 }, (_, i) =>
      object(i % 37, Math.floor(i / 37))
    )
    expect(nearestFreeCell(draftWith(...objects), 18, 18)).toBeNull()
  })

  it("ландшафт и тайлспрайт не занимают клетку", () => {
    for (const cls of ["Room::Landscape", "Room::Tilesprite"]) {
      expect(nearestFreeCell(draftWith({ ...object(5, 5), class: cls }), 5, 5)).toEqual([5, 5])
      expect(findFreeCell(draftWith(object(5, 5)), cls, 5, 5)).toEqual([5, 5])
    }
  })

  it("NPC и инкубатор ищут проходимую клетку, а не просто пустую", () => {
    const draft = draftWith()
    draft.room.cells[4 * 37 + 5] = 2
    for (const cls of ["Room::NPC", "Room::Incubator"]) {
      expect(findFreeCell(draft, cls, 5, 5)).toEqual([5, 4])
      expect(findFreeCell(draftWith(), cls, 5, 5)).toBeNull()
    }
  })

  it("пропускает неизвестный тип клетки даже для ландшафта", () => {
    const draft = draftWith()
    draft.room.cells[5 * 37 + 5] = 99
    expect(findFreeCell(draft, "Room::Landscape", 5, 5)).toEqual([5, 4])
  })
})

describe("копирование", () => {
  it("перемещение сохраняет неизвестные дополнительные координаты", () => {
    const draft = draftWith({
      ...object(3, 4),
      attributes: { coords: { x: 3, y: 4, z: 5, custom: "keep" } },
    })
    const moved = moveObject(draft, 0, 8, 9)
    expect(moved.objects[0].attributes.coords).toEqual({
      x: 8,
      y: 9,
      z: 5,
      custom: "keep",
    })
    expect(draft.objects[0].attributes.coords).toEqual({
      x: 3,
      y: 4,
      z: 5,
      custom: "keep",
    })
  })

  it("сохраняет данные комнаты и внешние связи, сбрасывает только собственные номера", () => {
    const draft = draftWith({
      ...object(3, 4),
      id: 91,
      dest_id: 92,
      attributes: { coords: { x: 3, y: 4, z: 5 }, nested: { values: [1, 2] } },
    })
    draft.room.extra = { nested: { value: "исходное" } }
    const snapshot = structuredClone(draft)
    const copy = duplicateRoom(draft, 2)
    expect(copy.room).toEqual({ ...draft.room, id: 2, name: "тест (копия)" })
    expect(copy.objects).toEqual([
      { ...draft.objects[0], id: null, room_id: 2 },
    ])
    expect(copy.room.extra).not.toBe(draft.room.extra)
    expect(copy.room.tiles).not.toBe(draft.room.tiles)
    expect(copy.objects[0].attributes).not.toBe(draft.objects[0].attributes)
    expect(draft).toEqual(snapshot)
  })

  it("вставка сохраняет остальные координаты и не разделяет атрибуты с буфером", () => {
    const source = {
      ...object(3, 4),
      id: 91,
      dest_id: 92,
      attributes: { coords: { x: 3, y: 4, z: 5 }, nested: { value: 1 } },
    }
    const copy = duplicateObject(source, 7, 8, 9)
    expect(copy).toEqual({
      ...source,
      id: null,
      room_id: 7,
      attributes: { ...source.attributes, coords: { x: 8, y: 9, z: 5 } },
    })
    expect(copy.attributes.nested).not.toBe(source.attributes.nested)
    expect(source.attributes.coords).toEqual({ x: 3, y: 4, z: 5 })
  })
})
