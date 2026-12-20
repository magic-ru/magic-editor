import { describe, expect, it } from "vitest"

import { CELLS, SIZE, cellIndex } from "@/lib/grid"
import {
  DEFAULT_TOOL,
  applyTool,
  brushCells,
  floodCells,
  formatLegend,
  normalizeTool,
  parseLegend,
  pickFrom,
  resetHeights,
  type ToolState,
} from "@/lib/tools"
import type { Room } from "@/lib/types"
import type { Draft } from "@/lib/view"

function blankDraft(): Draft {
  const room: Room = {
    id: 1,
    name: "тест",
    zone_id: null,
    world_id: "plot",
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
  }
  return { room, objects: [] }
}

const at = (x: number, y: number) => cellIndex(x, y)

describe("смена слоя и действия", () => {
  it.each(["fill", "erase", "pick"] as const)(
    "%s на слое объектов заменяется постановкой, не меняя модель и класс",
    (action) => {
      const tool: ToolState = {
        ...DEFAULT_TOOL,
        layer: "objects",
        action,
        model: "guitarman",
        objectClass: "Room::NPC",
        objectSchema: "RoomObject::NPC",
      }
      const next = normalizeTool(tool)
      expect(next).toEqual({ ...tool, action: "paint" })
      expect(tool.action).toBe(action)
      expect(normalizeTool(next)).toBe(next)
    }
  )

  it.each([
    "cells",
    "tiles",
    "subtiles",
    "height",
    "light",
    "sublight",
  ] as const)("все действия слоя %s остаются доступными", (layer) => {
    for (const action of ["paint", "fill", "erase", "pick"] as const) {
      const tool = { ...DEFAULT_TOOL, layer, action }
      expect(normalizeTool(tool)).toBe(tool)
    }
  })

  it("допустимый режим постановки не создаёт новое состояние", () => {
    const tool: ToolState = { ...DEFAULT_TOOL, layer: "objects" }
    expect(normalizeTool(tool)).toBe(tool)
  })
})

describe("кисть", () => {
  it("покрывает квадрат нужного размера и не выходит за сетку", () => {
    expect(brushCells(5, 5, 1)).toEqual([at(5, 5)])
    expect(brushCells(5, 5, 3)).toHaveLength(9)
    expect(brushCells(0, 0, 3)).toHaveLength(4)
    expect(brushCells(SIZE - 1, SIZE - 1, 5)).toHaveLength(9)
  })

  it("подрезает размер кисти до допустимых пределов", () => {
    expect(brushCells(18, 18, 37)).toHaveLength(81)
    expect(brushCells(18, 18, 0)).toHaveLength(1)
  })

  it("красит тип клетки и не меняет исходный черновик", () => {
    const draft = blankDraft()
    const next = applyTool(draft, { ...DEFAULT_TOOL, cellKind: 3 }, 4, 4)
    expect(next.room.cells[at(4, 4)]).toBe(3)
    expect(draft.room.cells[at(4, 4)]).toBe(0)
  })

  it("ластик возвращает клетку в непроходимую", () => {
    const painted = applyTool(
      blankDraft(),
      { ...DEFAULT_TOOL, cellKind: 2 },
      1,
      1
    )
    const erased = applyTool(
      painted,
      { ...DEFAULT_TOOL, action: "erase" },
      1,
      1
    )
    expect(erased.room.cells[at(1, 1)]).toBe(0)
  })
})

describe("тайлы и высота", () => {
  it("ставит тайл с сохранением высоты клетки", () => {
    let draft = blankDraft()
    draft.room.tiles[at(2, 2)] = "blank__32"
    draft = applyTool(
      draft,
      { ...DEFAULT_TOOL, layer: "tiles", tile: "RaftSandTile1_2" },
      2,
      2
    )
    expect(draft.room.tiles[at(2, 2)]).toBe("RaftSandTile1_2_32")
  })

  it("ластик тайла оставляет высоту, ластик подтайла пишет blank", () => {
    let draft = blankDraft()
    draft.room.tiles[at(2, 2)] = "RaftSandTile1_2_-32"
    draft.room.subtiles[at(2, 2)] = "RaftWaterTile1_3"
    draft = applyTool(
      draft,
      { ...DEFAULT_TOOL, layer: "tiles", action: "erase" },
      2,
      2
    )
    draft = applyTool(
      draft,
      { ...DEFAULT_TOOL, layer: "subtiles", action: "erase" },
      2,
      2
    )
    expect(draft.room.tiles[at(2, 2)]).toBe("blank__-32")
    expect(draft.room.subtiles[at(2, 2)]).toBe("blank")
  })

  it("поднять и опустить меняют высоту на шаг, выше это минус в данных", () => {
    let draft = blankDraft()
    draft.room.tiles[at(3, 3)] = "RaftSandTile1_2_-32"
    draft = applyTool(
      draft,
      { ...DEFAULT_TOOL, layer: "height", heightMode: "raise", height: 4 },
      3,
      3
    )
    expect(parseLegend(draft.room.tiles[at(3, 3)]).z).toBe(-36)
    draft = applyTool(
      draft,
      { ...DEFAULT_TOOL, layer: "height", heightMode: "lower", height: 8 },
      3,
      3
    )
    expect(parseLegend(draft.room.tiles[at(3, 3)]).z).toBe(-28)
  })

  it("задать ставит высоту точно, ластик и сброс обнуляют", () => {
    let draft = blankDraft()
    draft.room.tiles[at(3, 3)] = "RaftSandTile1_2_-32"
    draft.room.tiles[at(4, 4)] = "RaftSandTile1_2_64"
    draft = applyTool(
      draft,
      { ...DEFAULT_TOOL, layer: "height", heightMode: "set", height: 10 },
      3,
      3
    )
    expect(parseLegend(draft.room.tiles[at(3, 3)]).z).toBe(-10)
    draft = applyTool(
      draft,
      { ...DEFAULT_TOOL, layer: "height", action: "erase" },
      3,
      3
    )
    expect(parseLegend(draft.room.tiles[at(3, 3)]).z).toBe(0)
    draft = resetHeights(draft)
    expect(draft.room.tiles[at(4, 4)]).toBe("RaftSandTile1_2_0")
  })

  it("сброс нулевых высот сохраняет исходный черновик", () => {
    const draft = blankDraft()
    expect(resetHeights(draft)).toBe(draft)
  })

  it("пипетка берёт высоту в понятных единицах и переключает на задание", () => {
    const draft = blankDraft()
    draft.room.tiles[at(5, 5)] = "RaftSandTile1_2_-32"
    expect(pickFrom(draft, "height", 5, 5)).toEqual({
      height: 32,
      heightMode: "set",
    })
  })

  it("пустой тайл при подъёме остаётся пустым, но с высотой", () => {
    const draft = applyTool(
      blankDraft(),
      { ...DEFAULT_TOOL, layer: "height", heightMode: "raise", height: 32 },
      3,
      3
    )
    expect(draft.room.tiles[at(3, 3)]).toBe("blank__-32")
  })

  it("формат значения тайла совпадает с серверным", () => {
    expect(formatLegend("RaftWaterTile1", "3", 0)).toBe("RaftWaterTile1_3_0")
  })
})

describe("яркость", () => {
  it("ограничивает значение и пишет два знака", () => {
    const draft = applyTool(
      blankDraft(),
      { ...DEFAULT_TOOL, layer: "light", light: 5 },
      0,
      0
    )
    expect(draft.room.light[at(0, 0)]).toBe("0.90")
    const dark = applyTool(
      blankDraft(),
      { ...DEFAULT_TOOL, layer: "light", light: -1 },
      0,
      0
    )
    expect(dark.room.light[at(0, 0)]).toBe("-0.30")
  })

  it("слой подтайлов пишет sublight и не трогает lightmap", () => {
    const draft = applyTool(
      blankDraft(),
      { ...DEFAULT_TOOL, layer: "sublight", light: 0.2 },
      1,
      1
    )
    expect(draft.room.sublight[at(1, 1)]).toBe("0.20")
    expect(draft.room.light[at(1, 1)]).toBe("0.00")
  })

  it("подтайлы: ластик обнуляет, пипетка берёт яркость своего слоя", () => {
    let draft = blankDraft()
    draft.room.sublight[at(2, 2)] = "-0.15"
    draft.room.light[at(2, 2)] = "0.40"
    expect(pickFrom(draft, "sublight", 2, 2)).toEqual({ light: -0.15 })
    draft = applyTool(
      draft,
      { ...DEFAULT_TOOL, layer: "sublight", action: "erase" },
      2,
      2
    )
    expect(draft.room.sublight[at(2, 2)]).toBe("0.00")
    expect(draft.room.light[at(2, 2)]).toBe("0.40")
  })
})

describe("заливка", () => {
  it("заливает только связную область с тем же значением", () => {
    let draft = blankDraft()
    // стена из проходимых клеток делит поле на две части по x = 10
    for (let y = 0; y < SIZE; y++)
      draft = applyTool(draft, { ...DEFAULT_TOOL, cellKind: 2 }, 10, y)
    expect(floodCells(draft, "cells", 0, 0)).toHaveLength(10 * SIZE)
    const filled = applyTool(
      draft,
      { ...DEFAULT_TOOL, action: "fill", cellKind: 5 },
      0,
      0
    )
    expect(filled.room.cells[at(0, 0)]).toBe(5)
    expect(filled.room.cells[at(9, 36)]).toBe(5)
    expect(filled.room.cells[at(11, 0)]).toBe(0)
    expect(filled.room.cells[at(10, 0)]).toBe(2)
  })
})

describe("пипетка", () => {
  it("берёт значение клетки", () => {
    const draft = blankDraft()
    draft.room.cells[at(6, 6)] = 4
    draft.room.tiles[at(6, 6)] = "RaftStoneTile2_3_-32"
    expect(pickFrom(draft, "cells", 6, 6)).toEqual({ cellKind: 4 })
    expect(pickFrom(draft, "tiles", 6, 6)).toEqual({ tile: "RaftStoneTile2_3" })
    expect(pickFrom(draft, "tiles", 0, 0)).toEqual({ tile: "" })
  })
})
