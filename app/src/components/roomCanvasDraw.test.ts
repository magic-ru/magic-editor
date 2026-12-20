import { describe, expect, it, vi } from "vitest"
import * as assets from "@/lib/assets"

import { CELLS, UNKNOWN_CELL_KIND } from "@/lib/grid"
import { cellCenter } from "@/lib/iso"
import { DEFAULT_TOOL } from "@/lib/tools"
import type { Draft } from "@/lib/view"
import { blankRoom } from "@/lib/draft"
import { newObject } from "@/lib/objects"
import {
  centerView,
  inMinimap,
  minimapOf,
  minimapPoint,
  minimapWorld,
  paintRoom,
  objectAtPoint,
  zoomView,
} from "./roomCanvasDraw"

/** Миникарта на холсте 800x600: если её нет, тест дальше бессмыслен. */
function mapOf(width = 800, height = 600) {
  const map = minimapOf(width, height)
  if (!map) throw new Error("миникарта не появилась")
  return map
}

describe("миникарта", () => {
  it("ограничивает зум и сохраняет точку под курсором", () => {
    const view = { x: 100, y: 50, scale: 1 }
    const worldX = (300 - view.x) / view.scale
    const worldY = (200 - view.y) / view.scale
    zoomView(view, 300, 200, 1000)
    expect(view.scale).toBe(8)
    expect(view.x + worldX * view.scale).toBeCloseTo(300)
    expect(view.y + worldY * view.scale).toBeCloseTo(200)
    zoomView(view, 300, 200, 0.000001)
    expect(view.scale).toBe(0.05)
    expect(view.x + worldX * view.scale).toBeCloseTo(300)
    expect(view.y + worldY * view.scale).toBeCloseTo(200)
  })

  it("рисует неизвестный тип клетки нейтральным цветом без падения", () => {
    const colors: unknown[] = []
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: () => vi.fn(),
      set: (_, key, value) => {
        if (key === "fillStyle") colors.push(value)
        return true
      },
    })
    const draft: Draft = {
      room: {
        id: 1,
        name: "тест",
        zone_id: null,
        world_id: "plot",
        world_x: null,
        world_y: null,
        cemetery: 0,
        schema: "Room",
        test: null,
        cells: Array(CELLS).fill(99),
        tiles: Array(CELLS).fill("blank"),
        subtiles: Array(CELLS).fill("blank"),
        light: Array(CELLS).fill("0.00"),
        sublight: Array(CELLS).fill("0.00"),
        extra: {},
      },
      objects: [],
    }
    paintRoom(
      ctx,
      draft,
      {
        art: false,
        zones: true,
        grid: true,
        coords: false,
        hiddenKinds: new Set(),
        hiddenClasses: new Set(),
      },
      { x: 0, y: 0, scale: 1 },
      {
        hover: null,
        selected: null,
        moving: null,
        focus: null,
        tool: DEFAULT_TOOL,
      },
      800,
      600,
      vi.fn()
    )
    expect(
      colors.filter((color) => color === UNKNOWN_CELL_KIND.color).length
    ).toBeGreaterThan(CELLS)
  })

  it("стоит в правом верхнем углу и сохраняет пропорции комнаты", () => {
    const map = mapOf()
    expect(map.x + map.width).toBeLessThanOrEqual(800)
    expect(map.y).toBeGreaterThan(0)
    expect(map.y + map.height).toBeLessThanOrEqual(600)
    // Комната — ромб, который вдвое шире, чем выше.
    expect(map.width / map.height).toBeCloseTo(2, 5)
  })

  it("не появляется, если панель слишком узкая или низкая", () => {
    expect(minimapOf(80, 600)).toBeNull()
    expect(minimapOf(800, 80)).toBeNull()
    expect(minimapOf(800, 110)).toBeNull()
  })

  it("переводит координаты комнаты в миникарту и обратно", () => {
    const map = mapOf()
    // Центр комнаты: клетка посередине поля.
    const [cx, cy] = cellCenter(18, 18)
    const [mx, my] = minimapPoint(map, cx, cy)
    expect(inMinimap(map, mx, my)).toBe(true)
    expect(inMinimap(map, map.x - 1, my)).toBe(false)
    const [x, y] = minimapWorld(map, mx, my)
    expect(x).toBeCloseTo(cx, 6)
    expect(y).toBeCloseTo(cy, 6)
  })

  it("центрирует вид на точке комнаты", () => {
    const view = { x: 0, y: 0, scale: 2 }
    centerView(view, 800, 600, 100, 50)
    expect(view.x + 100 * view.scale).toBeCloseTo(400, 6)
    expect(view.y + 50 * view.scale).toBeCloseTo(300, 6)
  })
})

describe("hit-test и preview спрайтов", () => {
  const opts = {
    art: true,
    zones: false,
    grid: false,
    coords: false,
    hiddenKinds: new Set<number>(),
    hiddenClasses: new Set<string>(),
  }

  it("схватывает marker объекта при незагруженной/отсутствующей графике и учитывает скрытый класс", () => {
    const tool = { ...DEFAULT_TOOL, layer: "objects" as const, model: "npc" }
    const object = newObject(1, tool, 8, 8)
    const draft = { room: blankRoom(1, "test", "plot"), objects: [object] }
    vi.spyOn(assets, "modelFile").mockReturnValue("missing.png")
    vi.spyOn(assets, "imageOf").mockReturnValue(null)
    const [x, y] = cellCenter(8, 8)
    expect(objectAtPoint([object], draft.room, opts, x, y, 1, vi.fn())).toBe(0)
    expect(
      objectAtPoint(
        [object],
        draft.room,
        { ...opts, hiddenClasses: new Set([object.class]) },
        x,
        y,
        1,
        vi.fn()
      )
    ).toBeNull()
    vi.restoreAllMocks()
  })

  it("не превращает прозрачную часть загруженного спрайта в marker-захват", () => {
    const tool = { ...DEFAULT_TOOL, layer: "objects" as const, model: "npc" }
    const object = newObject(1, tool, 8, 8)
    const draft = { room: blankRoom(1, "test", "plot"), objects: [object] }
    const image = {
      width: 20,
      height: 20,
      naturalWidth: 20,
      naturalHeight: 20,
    } as HTMLImageElement
    vi.spyOn(assets, "modelFile").mockReturnValue("sprite.png")
    vi.spyOn(assets, "imageOf").mockReturnValue(image)
    vi.spyOn(assets, "boundsOf").mockReturnValue(undefined)
    vi.spyOn(assets, "spriteContains").mockReturnValue(false)
    const [x, y] = cellCenter(8, 8)
    expect(
      objectAtPoint([object], draft.room, opts, x, y, 1, vi.fn())
    ).toBeNull()
    vi.restoreAllMocks()
  })

  it("сохраняет alpha ghost-спрайта при drawImage", () => {
    const tool = { ...DEFAULT_TOOL, layer: "objects" as const, model: "npc" }
    const image = {
      width: 10,
      height: 10,
      naturalWidth: 10,
      naturalHeight: 10,
    } as HTMLImageElement
    vi.spyOn(assets, "modelFile").mockReturnValue("sprite.png")
    vi.spyOn(assets, "imageOf").mockReturnValue(image)
    vi.spyOn(assets, "boundsOf").mockReturnValue(undefined)
    vi.spyOn(assets, "fadeOf").mockReturnValue(0.5)
    let alpha = 1
    const alphas: number[] = []
    const stack: number[] = []
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_, key) => {
        if (key === "globalAlpha") return alpha
        if (key === "save") return () => stack.push(alpha)
        if (key === "restore")
          return () => {
            alpha = stack.pop() ?? 1
          }
        if (key === "drawImage") return () => alphas.push(alpha)
        return () => {}
      },
      set: (_, key, value) => {
        if (key === "globalAlpha") alpha = value as number
        return true
      },
    })
    const draft: Draft = { room: blankRoom(1, "test", "plot"), objects: [] }
    paintRoom(
      ctx,
      draft,
      opts,
      { x: 0, y: 0, scale: 1 },
      {
        hover: { x: 8, y: 8 },
        tool: DEFAULT_TOOL,
        selected: null,
        moving: null,
        focus: null,
        palette: { tool, active: true },
      },
      800,
      600,
      vi.fn()
    )
    expect(alphas).toContain(0.275)
    vi.restoreAllMocks()
  })
})
