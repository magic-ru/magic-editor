import {
  boundsOf,
  fadeOf,
  imageOf,
  modelFile,
  tileElevation,
  tileFile,
  spriteContains,
} from "@/lib/assets"
import { zoomView as boundedZoomView } from "@/components/roomCanvasView"
import { BULKY_CLASSES, classInfo } from "@/lib/classes"
import { cellKind, SIZE, cellIndex } from "@/lib/grid"
import { cellCenter, cellOrigin, cellShape, isFloorDrawn } from "@/lib/iso"
import { placementAvailable } from "@/lib/placementPreview"
import { brushCells, type ToolState } from "@/lib/tools"
import type { Room, RoomObject } from "@/lib/types"
import type { Draft, Hover, ViewOptions } from "@/lib/view"

export interface View {
  x: number
  y: number
  scale: number
}

/** Насколько цвет проходимости перекрывает графику. */
const ZONE_ALPHA = 0.35
/** Клетка без графики: ровный фон вместо сплошного цвета проходимости. */
const EMPTY = "#111418"
const MARKER = 6
const MARKER_BULKY = 3
const MARGIN = 24
const GRID = "#0008"
const HOVER = "#fff"
const SELECT = "#ffd60a"
/** Площадь объекта при постановке и переносе: свободно и занято. */
const AREA_FREE = "#3ddc84"
const AREA_BUSY = "#ff4d4f"
const AREA_ALPHA = 0.3
const FOCUS = "#ff453a"

// Клетки от дальних к ближним: так клиент перекрывает тайлы.
const ORDER: [number, number][] = Array.from(
  { length: SIZE * SIZE },
  (_, i): [number, number] => [i % SIZE, Math.floor(i / SIZE)]
)
ORDER.sort(([ax, ay], [bx, by]) => ax + ay - bx - by)

/** Прямоугольник, который занимает пол комнаты в координатах холста; считается один раз. */
const ROOM = (() => {
  const xs: number[] = []
  const ys: number[] = []
  for (const [x, y] of ORDER) {
    if (!isFloorDrawn(x, y)) continue
    for (const [px, py] of cellShape(x, y)) {
      xs.push(px)
      ys.push(py)
    }
  }
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  return {
    minX,
    minY,
    w: Math.max(...xs) - minX,
    h: Math.max(...ys) - minY,
  }
})()

const coord = (value: unknown) =>
  typeof value === "number" || typeof value === "string" ? Number(value) : NaN

/** Контур ромба клетки; `lift` сдвигает его по вертикали вместе с приподнятым тайлом. */
function traceCell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  lift = 0
) {
  const [first, ...rest] = cellShape(x, y)
  ctx.beginPath()
  ctx.moveTo(first[0], first[1] + lift)
  for (const [px, py] of rest) ctx.lineTo(px, py + lift)
  ctx.closePath()
}

/** Рисует картинку в рамке из manifest (или в натуральном размере) относительно точки привязки. Возвращает false, если картинки нет или она ещё не загружена. */
function drawSprite(
  ctx: CanvasRenderingContext2D,
  file: string | null,
  ax: number,
  ay: number,
  onLoad: () => void
) {
  if (!file) return false
  const img = imageOf(file, onLoad)
  if (!img) return false
  const b = boundsOf(file)
  const previousAlpha = ctx.globalAlpha
  const fade = fadeOf(file)
  if (fade < 1) {
    ctx.globalAlpha = previousAlpha * fade
    onLoad() // следующий кадр продолжит появление
  }
  if (b) ctx.drawImage(img, ax + b.x, ay + b.y, b.w, b.h)
  else ctx.drawImage(img, ax - img.width / 2, ay - img.height)
  ctx.globalAlpha = previousAlpha
  return true
}

/** Подъём клетки по главному тайлу: blank и cycle высоту не задают. */
function cellLift(tile: string | undefined) {
  const value = tile ?? ""
  const name = value.split("_")[0]
  return !name || name === "blank" || name === "cycle"
    ? 0
    : tileElevation(value)
}

function drawFloor(
  ctx: CanvasRenderingContext2D,
  room: Room,
  options: ViewOptions,
  scale: number,
  onLoad: () => void
) {
  for (const [x, y] of ORDER) {
    const k = cellIndex(x, y)
    const kind = room.cells[k]
    const lift = options.art ? cellLift(room.tiles[k]) : 0
    if (options.art) {
      if (!isFloorDrawn(x, y)) continue
      const [px, py] = cellOrigin(x, y)
      const sub = room.subtiles[k]
      const tile = room.tiles[k]
      const subPath = tileFile(sub)
      const tilePath = tileFile(tile)
      if (subPath || tilePath) {
        drawSprite(ctx, subPath, px, py - tileElevation(sub), onLoad)
        drawSprite(ctx, tilePath, px, py + lift, onLoad)
        if (options.zones) drawZone(ctx, x, y, kind, lift, options.hiddenKinds)
        if (options.grid) strokeCell(ctx, x, y, lift, scale)
        continue
      }
      // Клетка без графики: ровный тёмный фон, иначе цвет проходимости заливал бы всю карту.
      traceCell(ctx, x, y, lift)
      ctx.fillStyle = EMPTY
      ctx.fill()
      if (options.zones) drawZone(ctx, x, y, kind, lift, options.hiddenKinds)
      if (options.grid) strokeCell(ctx, x, y, lift, scale)
      continue
    }
    traceCell(ctx, x, y)
    ctx.fillStyle = options.hiddenKinds.has(kind) ? EMPTY : cellKind(kind).color
    ctx.fill()
    strokeCell(ctx, x, y, 0, scale)
  }
}

/** Контур клетки для сетки поверх графики. */
function strokeCell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  lift: number,
  scale: number
) {
  ctx.strokeStyle = GRID
  ctx.lineWidth = 1 / scale
  traceCell(ctx, x, y, lift)
  ctx.stroke()
}

/** Цвет проходимости на верхней грани клетки; скрытые типы не рисуются. */
function drawZone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  kind: number,
  lift: number,
  hidden: ReadonlySet<number>
) {
  if (hidden.has(kind)) return
  ctx.globalAlpha = ZONE_ALPHA
  traceCell(ctx, x, y, lift)
  ctx.fillStyle = cellKind(kind).color
  ctx.fill()
  ctx.globalAlpha = 1
}

interface Placed {
  object: RoomObject
  index: number
  x: number
  y: number
}

/** Клетка объекта из attributes.coords; null, если координаты не целые. */
function cellOfObject(object: RoomObject): [number, number] | null {
  const coords = object.attributes.coords as Record<string, unknown> | undefined
  const x = coord(coords?.x)
  const y = coord(coords?.y)
  return Number.isInteger(x) && Number.isInteger(y) ? [x, y] : null
}

/**
 * Клетки площади объекта, который ставится или переносится в (x, y).
 * Пока это одна клетка: площадь shapeTF не разобрана, но подсветка уже идёт по списку клеток.
 */
export function areaCells(x: number, y: number): [number, number][] {
  return [[x, y]]
}

/** Объекты с координатами из attributes.coords (в JSON бывают и числа, и строки), без скрытых классов, в порядке отрисовки. */
function placedObjects(
  objects: RoomObject[],
  hidden: ReadonlySet<string>
): Placed[] {
  const placed: Placed[] = []
  for (const [index, object] of objects.entries()) {
    const cell = cellOfObject(object)
    if (cell && !hidden.has(object.class))
      placed.push({ object, index, x: cell[0], y: cell[1] })
  }
  return placed.sort((a, b) => a.x + a.y - b.x - b.y || a.y - b.y)
}

/** Индекс верхнего видимого объекта в клетке (x, y) или null. */
export function objectAt(
  objects: RoomObject[],
  hidden: ReadonlySet<string>,
  x: number,
  y: number
): number | null {
  let found: number | null = null
  for (const p of placedObjects(objects, hidden))
    if (p.x === x && p.y === y) found = p.index
  return found
}

/** Попадание в видимый спрайт в координатах комнаты, с учётом рамок и порядка отрисовки. */
export function objectAtPoint(
  objects: RoomObject[],
  room: Room,
  options: ViewOptions,
  x: number,
  y: number,
  scale: number,
  onLoad: () => void
): number | null {
  const placed = placedObjects(objects, options.hiddenClasses)
  for (let i = placed.length - 1; i >= 0; i--) {
    const { object, index, x: ox, y: oy } = placed[i]
    const file = options.art
      ? modelFile(String(object.attributes.model ?? ""))
      : null
    const [cx, cy] = cellCenter(ox, oy)
    const lift = options.art ? cellLift(room.tiles[cellIndex(ox, oy)]) : 0
    if (!file) {
      const radius =
        (BULKY_CLASSES.includes(object.class) ? MARKER_BULKY : MARKER) / scale
      if (Math.hypot(x - cx, y - (cy + lift)) <= radius) return index
      continue
    }
    const image = imageOf(file, onLoad)
    if (!image) {
      const radius =
        (BULKY_CLASSES.includes(object.class) ? MARKER_BULKY : MARKER) / scale
      if (Math.hypot(x - cx, y - (cy + lift)) <= radius) return index
      continue
    }
    const b = boundsOf(file)
    const left = b ? cx + b.x : cx - image.width / 2
    const top = b ? cy + lift + b.y : cy + lift - image.height
    const width = b?.w ?? image.width
    const height = b?.h ?? image.height
    if (spriteContains(image, (x - left) / width, (y - top) / height))
      return index
  }
  return null
}

function drawObjects(
  ctx: CanvasRenderingContext2D,
  objects: RoomObject[],
  room: Room,
  options: ViewOptions,
  scale: number,
  onLoad: () => void
) {
  for (const { object, x, y } of placedObjects(
    objects,
    options.hiddenClasses
  )) {
    const [cx, cy] = cellCenter(x, y)
    const lift = options.art ? cellLift(room.tiles[cellIndex(x, y)]) : 0
    const file = options.art
      ? modelFile(String(object.attributes.model ?? ""))
      : null
    if (drawSprite(ctx, file, cx, cy + lift, onLoad)) continue
    ctx.beginPath()
    ctx.arc(
      cx,
      cy + lift,
      (BULKY_CLASSES.includes(object.class) ? MARKER_BULKY : MARKER) / scale,
      0,
      2 * Math.PI
    )
    ctx.fillStyle = classInfo(object.class).color
    ctx.fill()
  }
}

/** Подсветка кисти, площади объекта, выделения и клетки из замечания. */
export interface Marks {
  peers?: { id: string; name: string; x: number; y: number }[]
  hover: Hover | null
  tool: ToolState
  selected: number | null
  moving: number | null
  focus: Hover | null
  palette?: { tool: ToolState; active: boolean } | null
}

/** Подъём клетки для подсветки: тот же, что у тайла и объектов под ним. */
function markLift(draft: Draft, options: ViewOptions, k: number) {
  return options.art ? cellLift(draft.room.tiles[k]) : 0
}

/** Подсветка площади при постановке или переносе объекта: свободно — зелёным, занято — красным. */
function drawArea(
  ctx: CanvasRenderingContext2D,
  draft: Draft,
  options: ViewOptions,
  x: number,
  y: number,
  cls: string,
  skip: number | null,
  scale: number
) {
  for (const [cx, cy] of areaCells(x, y)) {
    const busy = !placementAvailable(draft, cls, cx, cy, skip)
    traceCell(ctx, cx, cy, markLift(draft, options, cellIndex(cx, cy)))
    ctx.globalAlpha = AREA_ALPHA
    ctx.fillStyle = busy ? AREA_BUSY : AREA_FREE
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.strokeStyle = busy ? AREA_BUSY : AREA_FREE
    ctx.lineWidth = 2 / scale
    ctx.stroke()
  }
}

function drawMarks(
  ctx: CanvasRenderingContext2D,
  draft: Draft,
  options: ViewOptions,
  marks: Marks,
  scale: number,
  onLoad: () => void
) {
  const { hover, tool, selected, moving, focus } = marks
  for (const peer of marks.peers ?? []) {
    const [x,y] = cellCenter(peer.x,peer.y)
    ctx.save()
    ctx.strokeStyle = "#60d4ff"
    ctx.fillStyle = "#60d4ff"
    ctx.lineWidth = 2 / scale
    traceCell(ctx,peer.x,peer.y,markLift(draft,options,cellIndex(peer.x,peer.y)))
    ctx.stroke()
    ctx.font = `${12 / scale}px sans-serif`
    ctx.fillText(peer.name,x + 8 / scale,y - 8 / scale)
    ctx.restore()
  }
  if (hover && marks.palette?.active) {
    const ghostTool = marks.palette.tool
    const [cx, cy] = cellCenter(hover.x, hover.y)
    const lift = markLift(draft, options, cellIndex(hover.x, hover.y))
    const file =
      ghostTool.layer === "objects"
        ? modelFile(ghostTool.model)
        : tileFile(ghostTool.tile)
    const valid =
      ghostTool.layer !== "objects" ||
      placementAvailable(draft, ghostTool.objectClass, hover.x, hover.y, null)
    traceCell(ctx, hover.x, hover.y, lift)
    ctx.globalAlpha = 0.28
    ctx.fillStyle = valid ? AREA_FREE : AREA_BUSY
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.save()
    ctx.globalAlpha = 0.55
    if (ghostTool.layer === "objects")
      drawSprite(ctx, file, cx, cy + lift, onLoad)
    else {
      const [px, py] = cellOrigin(hover.x, hover.y)
      const subtile = ghostTool.layer === "subtiles"
      drawSprite(
        ctx,
        file,
        px,
        py + (subtile ? -tileElevation(ghostTool.tile) : lift),
        onLoad
      )
    }
    ctx.restore()
  }
  if (hover && !marks.palette?.active && tool.layer === "objects") {
    // При постановке и переносе вместо контура кисти видно, свободна ли площадь объекта.
    const cls =
      moving === null ? tool.objectClass : draft.objects[moving]?.class
    const cells =
      moving === null
        ? brushCells(hover.x, hover.y, tool.size).map((k): [number, number] => [
            k % SIZE,
            Math.floor(k / SIZE),
          ])
        : [[hover.x, hover.y]]
    for (const [x, y] of cells)
      drawArea(
        ctx,
        draft,
        options,
        x,
        y,
        cls ?? tool.objectClass,
        moving,
        scale
      )
  } else if (hover && !marks.palette?.active) {
    const brush = tool.action === "paint" || tool.action === "erase"
    const cells = brush
      ? brushCells(hover.x, hover.y, tool.size)
      : [cellIndex(hover.x, hover.y)]
    ctx.strokeStyle = HOVER
    ctx.lineWidth = 2 / scale
    for (const k of cells) {
      traceCell(
        ctx,
        k % SIZE,
        Math.floor(k / SIZE),
        markLift(draft, options, k)
      )
      ctx.stroke()
    }
  }
  // Клетка из замечания: заметная заливка с контуром, чтобы её было видно на любой графике.
  if (focus) {
    const k = cellIndex(focus.x, focus.y)
    traceCell(ctx, focus.x, focus.y, markLift(draft, options, k))
    ctx.fillStyle = "rgba(255, 69, 58, 0.25)"
    ctx.fill()
    ctx.strokeStyle = FOCUS
    ctx.lineWidth = 3 / scale
    ctx.stroke()
  }
  const object = selected === null ? undefined : draft.objects[selected]
  const cell = object ? cellOfObject(object) : null
  if (cell && object && !options.hiddenClasses.has(object.class)) {
    const [x, y] = cell
    const [cx, cy] = cellCenter(x, y)
    const lift = markLift(draft, options, cellIndex(x, y))
    ctx.strokeStyle = SELECT
    ctx.lineWidth = 3 / scale
    traceCell(ctx, x, y, lift)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx, cy + lift, 10 / scale, 0, 2 * Math.PI)
    ctx.stroke()
  }
}

/** Рисует комнату с учётом вида. Очистку холста делает вызывающий; ctx уже масштабирован под devicePixelRatio. */
export function paintRoom(
  ctx: CanvasRenderingContext2D,
  draft: Draft,
  options: ViewOptions,
  view: View,
  marks: Marks,
  width: number,
  height: number,
  onLoad: () => void
) {
  ctx.save()
  ctx.translate(view.x, view.y)
  ctx.scale(view.scale, view.scale)
  drawFloor(ctx, draft.room, options, view.scale, onLoad)
  drawObjects(ctx, draft.objects, draft.room, options, view.scale, onLoad)
  drawMarks(ctx, draft, options, marks, view.scale, onLoad)
  ctx.restore()
  // Миникарта рисуется поверх карты и в координатах холста, а не комнаты.
  drawMinimap(ctx, draft, options, view, width, height)
}

/** Ниже этого масштаба карта уже не читается, а на узкой панели масштаб мог стать нулевым. */
const MIN_SCALE = 0.05

/** Зум вокруг точки холста; пределы не сдвигают точку под курсором. */
export function zoomView(view: View, x: number, y: number, factor: number) {
  Object.assign(view, boundedZoomView(view, view.scale * factor, x, y))
}

/** Вид, при котором внутренний ромб комнаты целиком видно с отступами. */
export function fitView(width: number, height: number): View {
  const scale = Math.max(
    MIN_SCALE,
    Math.min((width - 2 * MARGIN) / ROOM.w, (height - 2 * MARGIN) / ROOM.h)
  )
  return {
    x: (width - ROOM.w * scale) / 2 - ROOM.minX * scale,
    y: (height - ROOM.h * scale) / 2 - ROOM.minY * scale,
    scale,
  }
}

/** Ширина миникарты в CSS-пикселях; высота получается из пропорций комнаты. */
const MINIMAP_WIDTH = 168
/** Отступ миникарты от края холста. */
const MINIMAP_MARGIN = 12
/** На панели уже этого миникарта закрыла бы почти всю карту. */
const MINIMAP_MIN_WIDTH = 96
/** Нижняя плашка координат остаётся свободной даже на низкой панели. */
const MINIMAP_BOTTOM_SPACE = 36
const MINIMAP_BG = "#0b0e12d9"
const MINIMAP_BORDER = "#ffffff40"
const MINIMAP_VIEW = "#ffffff"
const MINIMAP_CELL_ALPHA = 0.55

/** Обзор комнаты в углу холста: прямоугольник текущего вида и карта клеток. */
export interface Minimap {
  /** Левый верхний угол рамки в CSS-пикселях холста. */
  x: number
  y: number
  width: number
  height: number
  /** Пикселей миникарты на пиксель комнаты. */
  scale: number
}

/** Миникарта в правом верхнем углу; null, если панель слишком узкая или низкая. */
export function minimapOf(width: number, height: number): Minimap | null {
  const mapWidth = Math.min(MINIMAP_WIDTH, width - 2 * MINIMAP_MARGIN)
  if (mapWidth < MINIMAP_MIN_WIDTH) return null
  const scale = mapWidth / ROOM.w
  const mapHeight = ROOM.h * scale
  if (mapHeight + MINIMAP_MARGIN + MINIMAP_BOTTOM_SPACE > height) return null
  return {
    x: width - mapWidth - MINIMAP_MARGIN,
    y: MINIMAP_MARGIN,
    width: mapWidth,
    height: mapHeight,
    scale,
  }
}

/** Точка комнаты в пикселях миникарты. */
export const minimapPoint = (
  map: Minimap,
  x: number,
  y: number
): [number, number] => [
  map.x + (x - ROOM.minX) * map.scale,
  map.y + (y - ROOM.minY) * map.scale,
]

/** Обратное к minimapPoint: координаты комнаты по точке миникарты. */
export const minimapWorld = (
  map: Minimap,
  x: number,
  y: number
): [number, number] => [
  (x - map.x) / map.scale + ROOM.minX,
  (y - map.y) / map.scale + ROOM.minY,
]

/** Попадает ли точка холста в миникарту. */
export const inMinimap = (map: Minimap, x: number, y: number) =>
  x >= map.x && y >= map.y && x <= map.x + map.width && y <= map.y + map.height

/** Ставит точку комнаты в центр холста: так двойной клик по миникарте центрирует вид. */
export function centerView(
  view: View,
  width: number,
  height: number,
  x: number,
  y: number
) {
  view.x = width / 2 - x * view.scale
  view.y = height / 2 - y * view.scale
}

/** Клетки комнаты и рамка текущего вида поверх них; клип не даёт обзору вылезти за скругление. */
function drawMinimap(
  ctx: CanvasRenderingContext2D,
  draft: Draft,
  options: ViewOptions,
  view: View,
  width: number,
  height: number
) {
  const map = minimapOf(width, height)
  if (!map) return
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(map.x, map.y, map.width, map.height, 4)
  ctx.fillStyle = MINIMAP_BG
  ctx.fill()
  ctx.save()
  ctx.clip()
  ctx.globalAlpha = MINIMAP_CELL_ALPHA
  for (const [x, y] of ORDER) {
    if (!isFloorDrawn(x, y)) continue
    const kind = draft.room.cells[cellIndex(x, y)]
    if (options.hiddenKinds.has(kind)) continue
    ctx.beginPath()
    for (const [i, [px, py]] of cellShape(x, y).entries()) {
      const [mx, my] = minimapPoint(map, px, py)
      if (i === 0) ctx.moveTo(mx, my)
      else ctx.lineTo(mx, my)
    }
    ctx.closePath()
    ctx.fillStyle = cellKind(kind).color
    ctx.fill()
  }
  ctx.globalAlpha = 1
  // Границы холста в координатах комнаты — это и есть текущий вид.
  const [x0, y0] = minimapPoint(map, -view.x / view.scale, -view.y / view.scale)
  const [x1, y1] = minimapPoint(
    map,
    (width - view.x) / view.scale,
    (height - view.y) / view.scale
  )
  ctx.strokeStyle = MINIMAP_VIEW
  ctx.lineWidth = 1
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0)
  ctx.restore()
  ctx.beginPath()
  ctx.roundRect(map.x + 0.5, map.y + 0.5, map.width - 1, map.height - 1, 4)
  ctx.strokeStyle = MINIMAP_BORDER
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.restore()
}
