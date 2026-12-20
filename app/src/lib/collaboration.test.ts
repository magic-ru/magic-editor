import { describe, expect, it } from "vitest"
import { blankRoom } from "@/lib/draft"
import { mergeLocalDraft, rebaseDraft } from "./collaboration"
import type { Draft } from "./view"
import type { RoomObject } from "./types"

const draft = (): Draft => ({
  room: blankRoom(1, "Комната", "plot"),
  objects: [],
})
const object = (id: number | null, x = 1): RoomObject => ({
  id,
  room_id: 1,
  class: "Room::Landscape",
  name: null,
  dest_id: null,
  schema: "RoomObject",
  hidden: false,
  test: null,
  attributes: { coords: { x, y: 2 }, unknown: { keep: "01" } },
})

describe("безопасное обновление истории карты", () => {
  it("обновление грязной карты не заменяет конфликтующие локальные поля", () => {
    const base = draft(),
      mine = structuredClone(base),
      theirs = structuredClone(base)
    mine.room.cells[0] = 3
    theirs.room.cells[0] = 4
    theirs.room.cells[1] = 2
    const merged = mergeLocalDraft(base, mine, theirs)
    expect(merged.conflicts).toEqual(["room.cells[0]"])
    expect(merged.draft.room.cells[0]).toBe(3)
    expect(merged.draft.room.cells[1]).toBe(2)
    expect(mine.room.cells[1]).toBe(0)
  })
  it("undo убирает собственный мазок, не отменяя чужую клетку", () => {
    const before = draft(),
      submitted = structuredClone(before),
      accepted = structuredClone(before)
    submitted.room.cells[0] = 2
    accepted.room.cells[0] = 2
    accepted.room.cells[1] = 3
    const undo = rebaseDraft(submitted, before, accepted)
    expect(undo.room.cells[0]).toBe(0)
    expect(undo.room.cells[1]).toBe(3)
  })
  it("совпавшее чужое поле имеет приоритет при обновлении undo", () => {
    const base = draft(),
      past = structuredClone(base),
      remote = structuredClone(base)
    base.room.cells[0] = 2
    past.room.cells[0] = 0
    remote.room.cells[0] = 4
    expect(rebaseDraft(base, past, remote).room.cells[0]).toBe(4)
  })
  it("undo перемещения сохраняет чужое имя и не объединяет координаты по осям", () => {
    const base = draft()
    base.objects = [object(10, 4)]
    const past = structuredClone(base)
    past.objects[0].attributes.coords = { x: 1, y: 2 }
    const remote = structuredClone(base)
    remote.objects[0].name = "Имя другого участника"
    const rebased = rebaseDraft(base, past, remote)
    expect(rebased.objects[0].attributes.coords).toEqual({ x: 1, y: 2 })
    expect(rebased.objects[0].name).toBe("Имя другого участника")
    remote.objects[0].attributes.coords = { x: 4, y: 8 }
    expect(
      rebaseDraft(base, past, remote).objects[0].attributes.coords
    ).toEqual({ x: 4, y: 8 })
  })
  it("чужое удаление остаётся удалением в истории", () => {
    const base = draft()
    base.objects = [object(10)]
    const past = structuredClone(base),
      remote = draft()
    expect(rebaseDraft(base, past, remote).objects).toEqual([])
  })
  it("независимые новые объекты с ID остаются отдельно", () => {
    const base = draft(),
      local = draft(),
      remote = draft()
    local.objects = [object(-100, 3), object(-101, 4)]
    remote.objects = [object(-102, 5)]
    expect(
      rebaseDraft(base, local, remote)
        .objects.map((value) => value.id)
        .sort((a, b) => a! - b!)
    ).toEqual([-102, -101, -100])
  })
  it("возвращает принятую ссылку при полном совпадении независимо от порядка ключей", () => {
    const base = draft(),
      remote = structuredClone(base)
    const local = { objects: [], room: { ...base.room } }
    expect(rebaseDraft(base, local, remote)).toBe(remote)
  })
})
