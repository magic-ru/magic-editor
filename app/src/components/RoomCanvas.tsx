import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  type MouseEvent,
  type PointerEvent,
  type Ref,
} from "react"

import {
  centerView,
  fitView,
  inMinimap,
  minimapOf,
  minimapWorld,
  objectAtPoint,
  objectAt,
  paintRoom,
  zoomView,
  type View,
} from "@/components/roomCanvasDraw"
import { cellIndex, inGrid } from "@/lib/grid"
import { cellCenter } from "@/lib/iso"
import { cellUnderPoint } from "@/lib/pick"
import type { ToolState } from "@/lib/tools"
import type { Draft, Hover, ViewOptions } from "@/lib/view"
import {
  cancelPaletteDrag,
  endPaletteDrag,
  paletteDragSnapshot,
  subscribePaletteDrag,
} from "@/lib/paletteDrag"

/** Команды вида, которые панель карты вызывает кнопками. */
export interface RoomCanvasHandle {
  /** Вписать комнату в панель. */
  fit: () => void
  /** Поставить масштаб 1:1, сохранив центр панели. */
  zoom: (scale: number) => void
}

interface Props {
  active?: boolean
  peers?: import("@/lib/usePresence").PeerCursor[]
  ref?: Ref<RoomCanvasHandle>
  draft: Draft
  options: ViewOptions
  tool: ToolState
  editing: boolean
  selectedObject: number | null
  /** Клетка из замечания: подсвечивается и центрируется. */
  focus: Hover | null
  onScaleChange?: (scale: number) => void
  onHover: (hover: Hover | null) => void
  onCell: (
    x: number,
    y: number,
    phase: "down" | "move" | "up" | "cancel"
  ) => void
  onObjectPick: (index: number | null) => void
  onPaletteDrop: (tool: ToolState, x: number, y: number) => void
  onObjectMove: (
    index: number,
    x: number,
    y: number,
    phase: "move" | "end" | "cancel"
  ) => void
  touchMode?: "draw" | "pan"
}

/** Жест мыши: сдвиг вида, мазок кистью, перенос объекта или рамка миникарты. */
type Drag =
  | { kind: "pan"; clientX: number; clientY: number }
  | { kind: "minimap"; clientX: number; clientY: number }
  // seen: клетки мазка, по которым уже вызван onCell; одна клетка за мазок.
  | { kind: "paint"; x: number; y: number; seen: Set<number>; paused: boolean }
  | {
      kind: "object"
      index: number
      x: number
      y: number
      originX: number
      originY: number
      offsetX: number
      offsetY: number
    }

interface State {
  draft: Draft
  options: ViewOptions
  view: View
  /** Размер холста в CSS-пикселях. */
  width: number
  height: number
  hover: Hover | null
  space: boolean
  drag: Drag | null
  palette: ReturnType<typeof paletteDragSnapshot>
  objectHover: boolean
}

/** Пробел в поле, ссылке или кнопке принадлежит элементу управления, а не карте. */
const inControl = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest(
    'input, textarea, select, button, a[href], [contenteditable], [role="button"]'
  ) !== null

/** Клетки отрезка между (x0, y0) и (x1, y1), включая оба конца (алгоритм Брезенхема). */
function cellLine(
  x0: number,
  y0: number,
  x1: number,
  y1: number
): [number, number][] {
  const cells: [number, number][] = []
  const dx = Math.abs(x1 - x0)
  const dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1
  const sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  let x = x0
  let y = y0
  for (;;) {
    cells.push([x, y])
    if (x === x1 && y === y1) return cells
    const e2 = 2 * err
    if (e2 >= dy) {
      err += dy
      x += sx
    }
    if (e2 <= dx) {
      err += dx
      y += sy
    }
  }
}

// Вид и состояние мыши живут в ref и не попадают в React-состояние: иначе каждое движение мыши перерисовывало бы компонент.
export function RoomCanvas(props: Props) {
  const { ref, draft, options, tool, selectedObject, focus } = props
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const frame = useRef(0)
  const pointer = useRef<number | null>(null)
  const penActiveUntil = useRef(0)
  const touchPoints = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{
    distance: number
    scale: number
    x: number
    y: number
  } | null>(null)
  const penActive = useRef(false)
  const penSeen = useRef(false)
  const state = useRef<State>({
    draft,
    options,
    view: { x: 0, y: 0, scale: 1 },
    width: 0,
    height: 0,
    hover: null,
    space: false,
    drag: null,
    palette: null,
    objectHover: false,
  })
  // Обработчики читают свежие props отсюда, поэтому не пересоздаются при каждом рендере.
  const latest = useRef(props)
  // Текущая функция рисования: нужна перерисовке по кадру, которая объявлена раньше.
  const paintRef = useRef<() => void>(() => {})

  // Перерисовка не чаще одного раза за кадр; картинки просят её же по мере загрузки.
  const redraw = useCallback(function redraw(): void {
    if (!canvas.current || frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      paintRef.current()
    })
  }, [])

  /** Рисует комнату прямо сейчас, без ожидания кадра. */
  const paint = useCallback(
    function paint(): void {
      const st = state.current
      const cv = canvas.current
      const ctx = cv?.getContext("2d")
      if (!ctx || !cv) return
      const dpr = devicePixelRatio
      const width = Math.round(st.width * dpr)
      const height = Math.round(st.height * dpr)
      if (cv.width !== width) cv.width = width
      if (cv.height !== height) cv.height = height
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, st.width, st.height)
      const marks = {
        peers: latest.current.peers,
        hover: st.hover,
        tool: latest.current.tool,
        selected: latest.current.selectedObject,
        moving: st.drag?.kind === "object" ? st.drag.index : null,
        focus: latest.current.focus,
        palette: st.palette,
      }
      paintRoom(
        ctx,
        st.draft,
        st.options,
        st.view,
        marks,
        st.width,
        st.height,
        redraw
      )
    },
    [redraw]
  )

  useEffect(() => {
    paintRef.current = paint
  }, [paint])

  /** Сообщает панели новый масштаб: индикатор живёт в React-состоянии. */
  const notifyScale = useCallback(() => {
    latest.current.onScaleChange?.(state.current.view.scale)
  }, [])

  /** Вписывает комнату в текущий размер панели. */
  const fitToPanel = useCallback(() => {
    const st = state.current
    if (st.width < 1 || st.height < 1) return
    st.view = fitView(st.width, st.height)
    notifyScale()
    redraw()
  }, [notifyScale, redraw])

  /** Меняет масштаб вокруг центра панели. */
  const zoomTo = useCallback(
    (scale: number) => {
      const st = state.current
      zoomView(st.view, st.width / 2, st.height / 2, scale / st.view.scale)
      notifyScale()
      redraw()
    },
    [notifyScale, redraw]
  )

  useImperativeHandle(ref, () => ({ fit: fitToPanel, zoom: zoomTo }), [
    fitToPanel,
    zoomTo,
  ])

  /** Ставит клетку в центр панели. */
  const centerCell = useCallback(
    (x: number, y: number) => {
      const st = state.current
      if (st.width < 1 || st.height < 1) return
      const [cx, cy] = cellCenter(x, y)
      st.view.x = st.width / 2 - cx * st.view.scale
      st.view.y = st.height / 2 - cy * st.view.scale
      redraw()
    },
    [redraw]
  )

  useEffect(() => {
    if (focus) centerCell(focus.x, focus.y)
    else redraw()
  }, [focus, centerCell, redraw])

  const updateCursor = useCallback(function updateCursor(): void {
    const st = state.current
    const cursor =
      st.drag?.kind === "pan" || st.drag?.kind === "minimap"
        ? "grabbing"
        : st.drag?.kind === "object"
          ? "grabbing"
          : st.objectHover && latest.current.tool.layer === "objects"
            ? "grab"
            : latest.current.editing && !st.space
              ? "crosshair"
              : "grab"
    if (canvas.current) canvas.current.style.cursor = cursor
  }, [])

  const moveHover = useCallback(
    (hover: Hover | null) => {
      const st = state.current
      if (st.hover?.x === hover?.x && st.hover?.y === hover?.y) return
      st.hover = hover
      redraw()
      latest.current.onHover(hover)
    },
    [redraw]
  )

  useEffect(() => {
    latest.current = props
    updateCursor()
  })

  useEffect(() => {
    state.current.draft = draft
    state.current.options = options
    redraw()
  }, [draft, options, redraw])

  useEffect(() => {
    redraw()
  }, [tool, selectedObject, redraw])

  useEffect(() => { redraw() }, [props.peers, redraw])

  useEffect(
    () =>
      subscribePaletteDrag((palette) => {
        state.current.palette = palette
        const cv = canvas.current
        if (palette && cv) {
          const rect = cv.getBoundingClientRect()
          const mx = palette.x - rect.left
          const my = palette.y - rect.top
          const map = minimapOf(state.current.width, state.current.height)
          const inside =
            mx >= 0 &&
            my >= 0 &&
            mx < rect.width &&
            my < rect.height &&
            !(map && inMinimap(map, mx, my))
          const px =
            (palette.x - rect.left - state.current.view.x) /
            state.current.view.scale
          const py =
            (palette.y - rect.top - state.current.view.y) /
            state.current.view.scale
          const [x, y] = cellUnderPoint(
            state.current.draft.room.tiles,
            px,
            py,
            state.current.options.art
          )
          moveHover(palette.active && inside && inGrid(x, y) ? { x, y } : null)
          state.current.objectHover = false
        } else moveHover(null)
        redraw()
      }),
    [redraw, moveHover]
  )

  useEffect(() => {
    const drop = (event: globalThis.PointerEvent) => {
      const palette = paletteDragSnapshot()
      if (!palette?.active || event.pointerId !== palette.pointerId) return
      const cv = canvas.current
      if (!cv) {
        endPaletteDrag(event.pointerId, true)
        return
      }
      const rect = cv.getBoundingClientRect()
      const inside =
        event.clientX >= rect.left &&
        event.clientY >= rect.top &&
        event.clientX < rect.right &&
        event.clientY < rect.bottom
      const completed = endPaletteDrag(event.pointerId, !inside)
      if (!completed || !latest.current.editing) return
      const map = minimapOf(state.current.width, state.current.height)
      const mx = event.clientX - rect.left,
        my = event.clientY - rect.top
      if (map && inMinimap(map, mx, my)) return
      const xw = (mx - state.current.view.x) / state.current.view.scale
      const yw = (my - state.current.view.y) / state.current.view.scale
      const [x, y] = cellUnderPoint(
        state.current.draft.room.tiles,
        xw,
        yw,
        state.current.options.art
      )
      if (inGrid(x, y)) latest.current.onPaletteDrop(completed.tool, x, y)
    }
    window.addEventListener("pointerup", drop, true)
    return () => window.removeEventListener("pointerup", drop, true)
  }, [])

  useEffect(() => {
    fitToPanel()
    const st = state.current
    return () => {
      cancelPaletteDrag()
      const active = st.drag
      if (active?.kind === "paint")
        latest.current.onCell(active.x, active.y, "up")
      if (active?.kind === "object")
        latest.current.onObjectMove(
          active.index,
          active.originX,
          active.originY,
          "cancel"
        )
      st.drag = null
      pointer.current = null
      if (frame.current) cancelAnimationFrame(frame.current)
      frame.current = 0
      latest.current.onHover(null)
    }
  }, [draft.room.id, fitToPanel])

  useEffect(() => {
    if (props.editing) return
    const active = state.current.drag
    if (active?.kind === "paint")
      latest.current.onCell(active.x, active.y, "up")
    if (active?.kind === "object")
      latest.current.onObjectMove(
        active.index,
        active.originX,
        active.originY,
        "cancel"
      )
    state.current.drag = null
    pointer.current = null
    updateCursor()
    redraw()
  }, [props.editing, updateCursor, redraw])

  useEffect(() => {
    const el = wrap.current
    const cv = canvas.current
    if (!el || !cv) return
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width)
      const height = Math.round(entry.contentRect.height)
      // Свёрнутая панель: холст не трогаем, иначе последний кадр карты сотрётся в ноль.
      if (width < 1 || height < 1) return
      const st = state.current
      const first = st.width < 1 || st.height < 1
      // Карта остаётся на месте: сдвигаем вид на половину прироста панели.
      st.view.x += (width - st.width) / 2
      st.view.y += (height - st.height) / 2
      st.width = width
      st.height = height
      if (first) {
        fitToPanel()
        // Замечание могли выбрать при закрытой панели: показываем его клетку сразу.
        const target = latest.current.focus
        if (target) centerCell(target.x, target.y)
      }
      // Кадр по rAF может прийти уже после очистки холста, поэтому рисуем здесь же.
      paint()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [paint, fitToPanel, centerCell])

  // Переезд окна на другой монитор может изменить DPR без изменения CSS-размера.
  useEffect(() => {
    let query: MediaQueryList
    const watch = () => {
      query?.removeEventListener("change", watch)
      query = matchMedia(`(resolution: ${devicePixelRatio}dppx)`)
      query.addEventListener("change", watch)
      redraw()
    }
    watch()
    return () => query.removeEventListener("change", watch)
  }, [redraw])

  // Колесо нужно слушать без passive, иначе preventDefault не сработает и страница будет прокручиваться.
  useEffect(() => {
    const cv = canvas.current
    if (!cv) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.deltaY === 0) return
      const { left, top } = cv.getBoundingClientRect()
      const st = state.current
      if (st.drag || e.deltaY === 0) return
      const k = e.deltaY < 0 ? 1.15 : 1 / 1.15
      const mx = e.clientX - left
      const my = e.clientY - top
      const map = minimapOf(st.width, st.height)
      if (map && inMinimap(map, mx, my)) {
        zoomView(st.view, st.width / 2, st.height / 2, k)
      } else {
        zoomView(st.view, mx, my, k)
      }
      notifyScale()
      redraw()
    }
    cv.addEventListener("wheel", onWheel, { passive: false })
    return () => cv.removeEventListener("wheel", onWheel)
  }, [redraw, notifyScale])

  // Пробел на window: сдвиг левой кнопкой. Сбрасываем и при потере фокуса окна, иначе режим залипнет.
  useEffect(() => {
    const setSpace = (down: boolean) => {
      state.current.space = down
      updateCursor()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (latest.current.active === false) return
      if (e.key === "Escape") {
        const active = state.current.drag
        if (active?.kind === "paint") {
          latest.current.onCell(active.x, active.y, "cancel")
          state.current.drag = null
          if (
            pointer.current !== null &&
            canvas.current?.hasPointerCapture(pointer.current)
          )
            canvas.current.releasePointerCapture(pointer.current)
          pointer.current = null
          moveHover(null)
        }
        if (active?.kind === "object") {
          latest.current.onObjectMove(
            active.index,
            active.originX,
            active.originY,
            "cancel"
          )
          state.current.drag = null
          if (
            pointer.current !== null &&
            canvas.current?.hasPointerCapture(pointer.current)
          )
            canvas.current.releasePointerCapture(pointer.current)
          pointer.current = null
          moveHover(null)
          updateCursor()
        }
        return
      }
      if (
        e.code !== "Space" ||
        e.defaultPrevented ||
        e.isComposing ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        inControl(e.target) ||
        document.querySelector(
          '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
        )
      )
        return
      e.preventDefault()
      setSpace(true)
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpace(false)
    }
    const onBlur = () => {
      setSpace(false)
      const active = state.current.drag
      if (active?.kind === "paint")
        latest.current.onCell(active.x, active.y, "up")
      if (active?.kind === "object") {
        latest.current.onObjectMove(
          active.index,
          active.originX,
          active.originY,
          "cancel"
        )
        state.current.drag = null
        if (
          pointer.current !== null &&
          canvas.current?.hasPointerCapture(pointer.current)
        )
          canvas.current.releasePointerCapture(pointer.current)
        pointer.current = null
        moveHover(null)
        updateCursor()
      }
      if (active?.kind === "paint") {
        state.current.drag = null
        pointer.current = null
        moveHover(null)
      }
      if (active?.kind === "pan" || active?.kind === "minimap") {
        state.current.drag = null
        pointer.current = null
        updateCursor()
      }
      pinch.current = null
      touchPoints.current.clear()
      penActive.current = false
    }
    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("keyup", onKeyUp)
    window.addEventListener("blur", onBlur)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("keyup", onKeyUp)
      window.removeEventListener("blur", onBlur)
    }
  }, [updateCursor, moveHover])

  /** Клетка под указателем; может лежать за пределами сетки. */
  const cellUnder = (e: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const { left, top } = e.currentTarget.getBoundingClientRect()
    const { view: v, draft, options } = state.current
    return cellUnderPoint(
      draft.room.tiles,
      (e.clientX - left - v.x) / v.scale,
      (e.clientY - top - v.y) / v.scale,
      options.art
    )
  }

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (latest.current.active === false) return
    const st = state.current
    if (e.pointerType === "pen") {
      penSeen.current = true
      if (pointer.current !== null || pinch.current) return
      penActive.current = true
    }
    if (e.pointerType === "touch") {
      touchPoints.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      e.currentTarget.setPointerCapture(e.pointerId)
      if (touchPoints.current.size > 1) {
        if (st.drag?.kind === "paint")
          latest.current.onCell(st.drag.x, st.drag.y, "cancel")
        if (st.drag?.kind === "object")
          latest.current.onObjectMove(
            st.drag.index,
            st.drag.originX,
            st.drag.originY,
            "cancel"
          )
        st.drag = null
        pointer.current = null
        const pts = [...touchPoints.current.values()]
        pinch.current = {
          distance: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
          scale: st.view.scale,
          x: (pts[0].x + pts[1].x) / 2,
          y: (pts[0].y + pts[1].y) / 2,
        }
        return
      }
      if (
        penActive.current ||
        (Date.now() < penActiveUntil.current && !penSeen.current)
      )
        return
      if (penSeen.current || props.touchMode !== "draw") {
        pointer.current = e.pointerId
        st.drag = { kind: "pan", clientX: e.clientX, clientY: e.clientY }
        return
      }
    }
    if (pointer.current !== null || ![0, 1, 2].includes(e.button)) return
    pointer.current = e.pointerId
    e.currentTarget.setPointerCapture(e.pointerId)
    const { editing, tool, onCell, onObjectPick } = latest.current
    if (e.button === 0 && !st.space) {
      const map = minimapOf(st.width, st.height)
      if (map) {
        const { left, top } = e.currentTarget.getBoundingClientRect()
        const mx = e.clientX - left
        const my = e.clientY - top
        // Клик по миникарте двигает вид, а не рисует на карте.
        if (inMinimap(map, mx, my)) {
          const [wx, wy] = minimapWorld(map, mx, my)
          centerView(st.view, st.width, st.height, wx, wy)
          moveHover(null)
          st.drag = { kind: "minimap", clientX: e.clientX, clientY: e.clientY }
          updateCursor()
          redraw()
          return
        }
      }
    }
    if (
      e.button === 1 ||
      e.button === 2 ||
      (e.button === 0 && (st.space || !editing))
    ) {
      st.drag = { kind: "pan", clientX: e.clientX, clientY: e.clientY }
      updateCursor()
      return
    }
    const [x, y] = cellUnder(e)
    if (e.button !== 0) return
    if (tool.layer === "objects") {
      const { left, top } = e.currentTarget.getBoundingClientRect()
      const worldX = (e.clientX - left - st.view.x) / st.view.scale
      const worldY = (e.clientY - top - st.view.y) / st.view.scale
      const index = e.shiftKey
        ? null
        : st.options.art
          ? objectAtPoint(
              st.draft.objects,
              st.draft.room,
              st.options,
              worldX,
              worldY,
              st.view.scale,
              redraw
            )
          : objectAt(st.draft.objects, st.options.hiddenClasses, x, y)
      onObjectPick(index)
      if (index === null) {
        if (!inGrid(x, y)) return
        onCell(x, y, "down")
        st.drag = {
          kind: "paint",
          x,
          y,
          seen: new Set([cellIndex(x, y)]),
          paused: false,
        }
      } else {
        const object = st.draft.objects[index]
        const coords = object.attributes.coords as
          { x?: number; y?: number } | undefined
        const ox = Number(coords?.x ?? x),
          oy = Number(coords?.y ?? y)
        st.drag = {
          kind: "object",
          index,
          x: ox,
          y: oy,
          originX: ox,
          originY: oy,
          offsetX: x - ox,
          offsetY: y - oy,
        }
        updateCursor()
      }
      return
    }
    if (!inGrid(x, y)) return
    onCell(x, y, "down")
    st.drag = {
      kind: "paint",
      x,
      y,
      seen: new Set([cellIndex(x, y)]),
      paused: false,
    }
  }

  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "touch") {
      const old = touchPoints.current.get(e.pointerId)
      if (old)
        touchPoints.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pinch.current && touchPoints.current.size > 1) {
        const pts = [...touchPoints.current.values()]
        const cx = (pts[0].x + pts[1].x) / 2,
          cy = (pts[0].y + pts[1].y) / 2
        const rect = e.currentTarget.getBoundingClientRect()
        const distance = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
        const st = state.current
        const scale = Math.min(
          8,
          Math.max(
            0.05,
            (pinch.current.scale * distance) /
              Math.max(1, pinch.current.distance)
          )
        )
        st.view.x += cx - rect.left - pinch.current.x + rect.left
        st.view.y += cy - rect.top - pinch.current.y + rect.top
        zoomView(st.view, cx - rect.left, cy - rect.top, scale / st.view.scale)
        pinch.current.x = cx
        pinch.current.y = cy
        notifyScale()
        redraw()
        return
      }
    }
    if (pointer.current !== null && pointer.current !== e.pointerId) return
    const st = state.current
    const d = st.drag
    if (d?.kind === "pan") {
      st.view.x += e.clientX - d.clientX
      st.view.y += e.clientY - d.clientY
      d.clientX = e.clientX
      d.clientY = e.clientY
      redraw()
      return
    }
    if (d?.kind === "minimap") {
      // Рамка едет за мышью, комната под ней — в обратную сторону.
      const map = minimapOf(st.width, st.height)
      if (map) {
        const k = st.view.scale / map.scale
        st.view.x -= (e.clientX - d.clientX) * k
        st.view.y -= (e.clientY - d.clientY) * k
      }
      d.clientX = e.clientX
      d.clientY = e.clientY
      redraw()
      return
    }
    // Под миникартой клетки комнаты нет: подсветка и мазок туда не заходят.
    const map = minimapOf(st.width, st.height)
    if (map) {
      const { left, top } = e.currentTarget.getBoundingClientRect()
      if (inMinimap(map, e.clientX - left, e.clientY - top)) {
        if (d?.kind === "paint") d.paused = true
        moveHover(null)
        return
      }
    }
    const [x, y] = cellUnder(e)
    const rect = e.currentTarget.getBoundingClientRect()
    const outside =
      e.clientX < rect.left ||
      e.clientY < rect.top ||
      e.clientX >= rect.right ||
      e.clientY >= rect.bottom
    const { view } = st
    const worldX = (e.clientX - rect.left - view.x) / view.scale
    const worldY = (e.clientY - rect.top - view.y) / view.scale
    st.objectHover =
      !outside &&
      latest.current.tool.layer === "objects" &&
      objectAtPoint(
        st.draft.objects,
        st.draft.room,
        st.options,
        worldX,
        worldY,
        view.scale,
        redraw
      ) !== null
    updateCursor()
    if (d?.kind !== "object")
      moveHover(!outside && inGrid(x, y) ? { x, y } : null)
    if (outside) {
      if (d?.kind === "paint") d.paused = true
      return
    }
    if (!d || (d.kind !== "object" && !inGrid(x, y))) {
      if (d?.kind === "paint") d.paused = true
      return
    }
    if (d.kind === "object") {
      const tx = x - d.offsetX,
        ty = y - d.offsetY
      moveHover(inGrid(tx, ty) ? { x: tx, y: ty } : null)
      if (tx === d.x && ty === d.y) return
      d.x = tx
      d.y = ty
      latest.current.onObjectMove(d.index, d.x, d.y, "move")
      return
    }
    if (x === d.x && y === d.y && !(d.kind === "paint" && d.paused)) return
    const { tool, onCell } = latest.current
    if (tool.action === "fill" || tool.action === "pick") return
    const cells: [number, number][] = d.paused
      ? [[x, y]]
      : cellLine(d.x, d.y, x, y)
    d.paused = false
    for (const [cx, cy] of cells) {
      const k = cellIndex(cx, cy)
      if (d.seen.has(k)) continue
      d.seen.add(k)
      onCell(cx, cy, "move")
    }
    d.x = x
    d.y = y
  }

  const endDrag = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "pen") {
      penActive.current = false
      penActiveUntil.current = Date.now() + 250
    }
    if (e.pointerType === "touch") {
      touchPoints.current.delete(e.pointerId)
      if (pinch.current && touchPoints.current.size < 2) {
        pinch.current = null
        const remaining = touchPoints.current.entries().next().value
        pointer.current = remaining?.[0] ?? null
        state.current.drag = remaining
          ? { kind: "pan", clientX: remaining[1].x, clientY: remaining[1].y }
          : null
      }
      if (pointer.current !== e.pointerId) {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.releasePointerCapture(e.pointerId)
        return
      }
    }
    if (pointer.current !== e.pointerId) return
    pointer.current = null
    const st = state.current
    const d = st.drag
    st.drag = null
    if (d?.kind === "paint")
      latest.current.onCell(
        d.x,
        d.y,
        e.type === "pointercancel" ? "cancel" : "up"
      )
    if (d?.kind === "object") {
      const [x, y] = cellUnder(e)
      const { left, top } = e.currentTarget.getBoundingClientRect()
      const mx = e.clientX - left
      const my = e.clientY - top
      const map = minimapOf(st.width, st.height)
      const outside = mx < 0 || my < 0 || mx >= st.width || my >= st.height
      const cancelled =
        e.type !== "pointerup" ||
        outside ||
        (map !== null && inMinimap(map, mx, my))
      latest.current.onObjectMove(
        d.index,
        x - d.offsetX,
        y - d.offsetY,
        cancelled ||
          (x - d.offsetX === d.originX && y - d.offsetY === d.originY)
          ? "cancel"
          : "end"
      )
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId)
    moveHover(null)
    updateCursor()
  }

  const onPointerLeave = () => {
    if (!state.current.drag) {
      state.current.objectHover = false
      moveHover(null)
      updateCursor()
    }
  }

  /** Двойной клик по миникарте ставит выбранную точку комнаты в центр холста. */
  const onDoubleClick = (e: MouseEvent<HTMLCanvasElement>) => {
    const st = state.current
    const map = minimapOf(st.width, st.height)
    if (!map) return
    const { left, top } = e.currentTarget.getBoundingClientRect()
    const mx = e.clientX - left
    const my = e.clientY - top
    if (!inMinimap(map, mx, my)) return
    const [wx, wy] = minimapWorld(map, mx, my)
    centerView(st.view, st.width, st.height, wx, wy)
    redraw()
  }

  return (
    <div ref={wrap} className="size-full">
      <canvas
        ref={canvas}
        className="block size-full touch-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onPointerLeave={onPointerLeave}
        onDoubleClick={onDoubleClick}
        // Средняя кнопка сдвигает вид, а не включает автопрокрутку страницы.
        onMouseDown={(e) => {
          if (e.button === 1) e.preventDefault()
        }}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  )
}
