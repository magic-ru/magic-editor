import { describe, expect, it } from "vitest"

import { blankRoom } from "@/lib/draft"
import { cellIndex } from "@/lib/grid"
import {
  changeObjectClass,
  changeDestination,
  destinationKind,
  newObject,
  objectCell,
  objectMovePreview,
  objectPatchError,
  placementError,
  paintObjects,
} from "@/lib/objects"
import { DEFAULT_TOOL } from "@/lib/tools"
import type { RoomObject } from "@/lib/types"
import type { Draft } from "@/lib/view"

function blankDraft(): Draft {
  return { room: blankRoom(1, "тест", "plot"), objects: [] }
}

function object(index: number, cls: string, x: number, y: number): RoomObject {
  return {
    id: index + 1,
    room_id: 1,
    dest_id: null,
    class: cls,
    name: null,
    hidden: false,
    schema: "RoomObject",
    test: null,
    attributes: { coords: { x, y } },
  }
}

const walkable = (draft: Draft, x: number, y: number) => {
  draft.room.cells[cellIndex(x, y)] = 2
}

describe("новый объект", () => {
  it("ландшафт получает модель, координаты и схему", () => {
    const created = newObject(
      7,
      { ...DEFAULT_TOOL, model: "grafic.landscape.a.b" },
      3,
      4
    )
    expect(created.class).toBe("Room::Landscape")
    expect(created.schema).toBe("RoomObject")
    expect(created.hidden).toBe(false)
    expect(created.attributes).toMatchObject({
      model: "grafic.landscape.a.b",
      coords: { x: 3, y: 4 },
      class: "Room::Landscape",
      schema: "RoomObject",
    })
  })

  it("NPC получает схему и умолчания диалога", () => {
    const created = newObject(
      7,
      {
        ...DEFAULT_TOOL,
        model: "guitarman",
        objectClass: "Room::NPC",
        objectSchema: "RoomObject::NPC",
      },
      1,
      2
    )
    expect(created.schema).toBe("RoomObject::NPC")
    expect(created.attributes).toMatchObject({
      dialog: 1,
      tradeset: [],
      model: "guitarman",
    })
  })

  it("инкубатор создаётся скрытым и с пустым составом мобов", () => {
    const created = newObject(
      7,
      {
        ...DEFAULT_TOOL,
        model: "grafic.mobs.plot.mobs.mob",
        objectClass: "Room::Incubator",
        objectSchema: "RoomObject::Incubator",
      },
      1,
      2
    )
    expect(created.hidden).toBe(true)
    expect(created.attributes).toMatchObject({
      monsters: [],
      interval: 30,
      radius: 8,
    })
  })
})

describe("клетка объекта", () => {
  it("читает числа и строки-числа", () => {
    const found = object(0, "Room::Landscape", 0, 0)
    expect(objectCell(found)).toEqual([0, 0])
    found.attributes.coords = { x: "19", y: "12" }
    expect(objectCell(found)).toEqual([19, 12])
    found.attributes.coords = { x: "abc", y: null }
    expect(objectCell(found)).toBeNull()
    found.attributes.coords = { x: " ", y: "" }
    expect(objectCell(found)).toBeNull()
  })
})

describe("проверки постановки", () => {
  it("кисть ставит допустимые объекты, пропускает запретные и не дублирует модель в клетке", () => {
    const draft = blankDraft()
    const tool = { ...DEFAULT_TOOL, layer: "objects" as const, model: "tree" }
    const first = paintObjects(draft, tool, [cellIndex(4, 4), cellIndex(4, 4)])
    expect(first.objects).toHaveLength(1)
    expect(first.objects[0].attributes.model).toBe("tree")
    const sameModel = paintObjects(first, tool, [cellIndex(4, 4)])
    expect(sameModel).toBe(first)

    const npc = {
      ...tool,
      model: "npc",
      objectClass: "Room::NPC",
      objectSchema: "RoomObject::NPC",
    }
    expect(paintObjects(draft, npc, [cellIndex(5, 5)])).toBe(draft)
  })

  it.each([
    "Room::ActiveObject",
    "Room::ActiveObjectLandscape",
    "Room::LootObject",
  ])("%s допускается на непроходимой клетке", (cls) => {
    const draft = blankDraft()
    draft.objects = [object(0, cls, 4, 5)]
    for (const kind of [0, 1]) {
      draft.room.cells[cellIndex(5, 5)] = kind
      expect(placementError(draft, cls, 5, 5)).toBeNull()
      expect(objectMovePreview(draft, 0, 5, 5)).not.toBeNull()
      expect(
        objectPatchError(draft, 0, {
          attributes: { coords: { x: 5, y: 5 } },
        })
      ).toBeNull()
    }
  })

  it("NPC и инкубатор требуют проходимую клетку", () => {
    const draft = blankDraft()
    expect(placementError(draft, "Room::NPC", 5, 5)).toContain("проходимую")
    expect(placementError(draft, "Room::Incubator", 5, 5)).toContain(
      "проходимую"
    )
    walkable(draft, 5, 5)
    expect(placementError(draft, "Room::NPC", 5, 5)).toBeNull()
    expect(placementError(draft, "Room::Incubator", 5, 5)).toBeNull()
  })

  it("ландшафт и тайлспрайт ставятся на любую клетку и не занимают её", () => {
    const draft = blankDraft()
    expect(placementError(draft, "Room::Landscape", 5, 5)).toBeNull()
    expect(placementError(draft, "Room::Tilesprite", 5, 5)).toBeNull()
    draft.objects = [object(0, "Room::Tilesprite", 5, 5)]
    walkable(draft, 5, 5)
    // Тайлспрайт не мешает ни второму тайлспрайту, ни NPC.
    expect(placementError(draft, "Room::Tilesprite", 5, 5)).toBeNull()
    expect(placementError(draft, "Room::NPC", 5, 5)).toBeNull()
  })

  it("в занятую клетку второй объект не ставится", () => {
    const draft = blankDraft()
    walkable(draft, 5, 5)
    draft.objects = [object(0, "Room::NPC", 5, 5)]
    expect(placementError(draft, "Room::Exit", 5, 5)).toContain("занята")
    expect(placementError(draft, "Room::NPC", 5, 5)).toContain("занята")
    expect(placementError(draft, "Room::Exit", 6, 5)).toBeNull()
  })

  it("собственная клетка не мешает переносу", () => {
    const draft = blankDraft()
    walkable(draft, 5, 5)
    draft.objects = [object(0, "Room::NPC", 5, 5)]
    expect(placementError(draft, "Room::NPC", 5, 5, 0)).toBeNull()
  })

  it("клетка вне поля отклоняется", () => {
    expect(placementError(blankDraft(), "Room::Landscape", 37, 0)).toBe(
      "Клетка вне поля"
    )
    expect(placementError(blankDraft(), "Room::Landscape", -1, 0)).toBe(
      "Клетка вне поля"
    )
  })

  it("дробные координаты и неизвестные типы клеток отклоняются", () => {
    const draft = blankDraft()
    expect(placementError(draft, "Room::Landscape", 0.5, 0)).not.toBeNull()
    for (const kind of [-1, 6, 255, 2.5, NaN, Infinity]) {
      draft.room.cells[0] = kind
      expect(placementError(draft, "Room::NPC", 0, 0)).toContain("тип клетки")
      expect(placementError(draft, "Room::Landscape", 0, 0)).not.toBeNull()
    }
    for (const kind of [2, 3, 4, 5]) {
      draft.room.cells[0] = kind
      expect(placementError(draft, "Room::NPC", 0, 0)).toBeNull()
    }
  })

  it("умолчания разных объектов не разделяют массивы", () => {
    const tool = {
      ...DEFAULT_TOOL,
      objectClass: "Room::Incubator",
      objectSchema: "RoomObject::Incubator",
    }
    const first = newObject(1, tool, 0, 0)
    const second = newObject(1, tool, 1, 0)
    expect(first.attributes.monsters).not.toBe(second.attributes.monsters)
    expect(first.attributes.auto_level).toBe(0)
    expect(first.attributes.static).toBe(0)
  })
})

describe("смена класса и свойств", () => {
  it("добавляет умолчания, сохраняет модель, dest и настроенные значения", () => {
    const source = object(0, "Room::Landscape", 0, 0)
    source.attributes = {
      ...source.attributes,
      model: "custom",
      interval: 17,
      dest: { room_id: "2" },
      custom: [1],
    }
    const patch = changeObjectClass(source, "Room::DungeonIncubator")
    expect(patch).toMatchObject({
      class: "Room::DungeonIncubator",
      schema: "RoomObject::DungeonIncubator",
      attributes: {
        model: "custom",
        interval: 17,
        radius: 8,
        monsters: [],
        auto_level: 0,
        dest: { room_id: "2" },
        custom: [1],
      },
    })
    expect(patch.hidden).toBeUndefined()
    expect(source.attributes.radius).toBeUndefined()
    source.schema = "нестандартная"
    expect(changeObjectClass(source, source.class)).toEqual({})
  })

  it("нельзя превратить декор в NPC на стене или занятой клетке", () => {
    const draft = blankDraft()
    draft.objects = [object(0, "Room::Landscape", 0, 0)]
    const patch = changeObjectClass(draft.objects[0], "Room::NPC")
    expect(objectPatchError(draft, 0, patch)).toContain("проходимую")
    walkable(draft, 0, 0)
    expect(objectPatchError(draft, 0, patch)).toBeNull()
    draft.objects.push(object(1, "Room::Exit", 0, 0))
    expect(objectPatchError(draft, 0, patch)).toContain("занята")
  })

  it("ручные координаты проверяются, прочие правки старого объекта не блокируются", () => {
    const draft = blankDraft()
    draft.objects = [object(0, "Room::NPC", 0, 0)]
    expect(objectPatchError(draft, 0, { name: "Новое имя" })).toBeNull()
    expect(
      objectPatchError(draft, 0, { attributes: { coords: { x: 1, y: 0 } } })
    ).toContain("проходимую")
    expect(
      objectPatchError(draft, 0, { attributes: { coords: { x: NaN, y: 0 } } })
    ).toContain("целыми")
  })
})

describe("назначение перехода", () => {
  it("dungeon-инкубатор редактирует dest и сохраняет неизвестные поля", () => {
    const source = object(0, "Room::DungeonIncubator", 0, 0)
    source.schema = "RoomObject::DungeonIncubator"
    source.attributes.dest = {
      room_id: "2",
      coords: { x: 5, y: 6 },
      custom: true,
    }
    expect(destinationKind(source)).toBe("dest")
    expect(changeDestination(source, 3)).toMatchObject({
      dest_id: 3,
      attributes: {
        dest: { room_id: "3", coords: { x: 5, y: 6 }, custom: true },
      },
    })
    const cleared = changeDestination(source, null)
    expect(cleared.dest_id).toBeNull()
    expect(cleared.attributes).not.toHaveProperty("dest")
    expect(source.attributes).toHaveProperty("dest")
  })

  it("вход использует instance, не меняя dest_id и dest", () => {
    const source = object(0, "Room::GroupInstanceEntrance", 0, 0)
    source.schema = "RoomObject::InstanceEntrance"
    source.dest_id = 99
    source.attributes.dest = { room_id: "99" }
    source.attributes.instance = {
      room_id: "2",
      world_id: "old",
      coords: { x: 7, y: 8 },
      custom: 1,
    }
    expect(destinationKind(source)).toBe("instance")
    const patch = changeDestination(source, 4, "dungeon")
    expect(patch).not.toHaveProperty("dest_id")
    expect(patch.attributes).toMatchObject({
      dest: { room_id: "99" },
      instance: {
        room_id: "4",
        world_id: "dungeon",
        coords: { x: 7, y: 8 },
        custom: 1,
      },
    })
    expect(changeDestination(source, null).attributes).not.toHaveProperty(
      "instance"
    )
    expect(changeDestination(source, null).attributes).toHaveProperty("dest")
  })

  it("структура выбирается по реальной схеме, не по имени класса", () => {
    const source = object(0, "Room::Exit", 0, 0)
    source.schema = "RoomObject::InstanceEntrance"
    expect(destinationKind(source)).toBe("instance")
    source.class = "Room::Incubator"
    source.schema = "RoomObject::DungeonIncubator"
    expect(destinationKind(source)).toBe("dest")
    source.schema = "RoomObject::Incubator"
    expect(destinationKind(source)).toBeNull()
  })
})

describe("превью переноса", () => {
  it("не меняет исходный черновик, не сохраняет промежуточную клетку при отказе", () => {
    const source = blankDraft()
    source.objects = [
      object(0, "Room::NPC", 0, 0),
      object(1, "Room::Exit", 2, 0),
    ]
    for (const x of [0, 1, 2]) walkable(source, x, 0)
    const preview = objectMovePreview(source, 0, 1, 0)
    expect(preview && objectCell(preview.objects[0])).toEqual([1, 0])
    expect(objectCell(source.objects[0])).toEqual([0, 0])
    expect(objectMovePreview(source, 0, 2, 0)).toBeNull()
    expect(objectMovePreview(source, 0, 3, 0)).toBeNull()
    expect(objectMovePreview(source, 0, -1, 0)).toBeNull()
    expect(objectMovePreview(source, 0, 0, 0)).toBe(source)
  })
})
