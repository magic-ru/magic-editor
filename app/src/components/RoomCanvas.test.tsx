import type { ComponentProps, PointerEvent, ReactElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { RoomCanvas, type RoomCanvasHandle } from "@/components/RoomCanvas"
import { minimapOf } from "@/components/roomCanvasDraw"
import { blankRoom } from "@/lib/draft"
import { cellCenter } from "@/lib/iso"
import { newObject } from "@/lib/objects"
import { DEFAULT_TOOL } from "@/lib/tools"

const { refs, effects } = vi.hoisted(() => ({
  refs: [] as { current: unknown }[],
  effects: [] as (() => void | (() => void))[],
}))

// Обработчики проверяются без DOM; эффекты запускаются отдельно для клавиатуры.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useEffect: (effect: () => void | (() => void)) => effects.push(effect),
  useCallback: (callback: unknown) => callback,
  useImperativeHandle: (
    ref: { current: unknown } | undefined,
    create: () => unknown
  ) => {
    if (ref) ref.current = create()
  },
  useRef: (current: unknown) => {
    const ref = { current }
    refs.push(ref)
    return ref
  },
}))

function setup(overrides: Partial<ComponentProps<typeof RoomCanvas>> = {}) {
  const onCell = vi.fn()
  const onObjectMove = vi.fn()
  const handle = { current: null as RoomCanvasHandle | null }
  const onScaleChange = vi.fn()
  const node = RoomCanvas({
    ref: handle,
    draft: { room: blankRoom(1, "тест", "plot"), objects: [] },
    options: {
      art: false,
      zones: true,
      grid: true,
      coords: true,
      hiddenKinds: new Set(),
      hiddenClasses: new Set(),
    },
    tool: DEFAULT_TOOL,
    editing: true,
    selectedObject: null,
    focus: null,
    onHover: vi.fn(),
    onCell,
    onPaletteDrop: vi.fn(),
    onObjectPick: vi.fn(),
    onObjectMove,
    onScaleChange,
    ...overrides,
  })
  const handlers = (
    node.props.children as ReactElement<ComponentProps<"canvas">>
  ).props
  const state = refs.find(
    (ref) =>
      ref.current && typeof ref.current === "object" && "view" in ref.current
  )!.current as {
    width: number
    height: number
    view: { x: number; y: number; scale: number }
    space: boolean
  }
  state.width = 800
  state.height = 600
  const target = {
    style: {},
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    setPointerCapture: vi.fn(),
    hasPointerCapture: vi.fn(() => true),
    releasePointerCapture: vi.fn(),
    getBoundingClientRect: () => ({
      left: 100,
      top: 50,
      right: 900,
      bottom: 650,
    }),
  }
  refs[1].current = target
  const event = (x: number, y: number, pointerId = 1) =>
    ({
      clientX: x + 100,
      clientY: y + 50,
      pointerId,
      button: 0,
      currentTarget: target,
    }) as unknown as PointerEvent<HTMLCanvasElement>
  return {
    handlers,
    state,
    target,
    event,
    onCell,
    handle,
    onScaleChange,
    onObjectMove,
  }
}

beforeEach(() => {
  refs.length = 0
  effects.length = 0
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn(() => 1)
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function keyboard(overrides: Partial<KeyboardEvent> = {}, modal = false) {
  const listeners = new Map<string, (event: KeyboardEvent) => void>()
  vi.stubGlobal("window", {
    addEventListener: (
      type: string,
      listener: (event: KeyboardEvent) => void
    ) => listeners.set(type, listener),
    removeEventListener: (type: string) => listeners.delete(type),
  })
  vi.stubGlobal("document", { querySelector: () => (modal ? {} : null) })
  vi.stubGlobal("devicePixelRatio", 1)
  vi.stubGlobal("matchMedia", () => ({
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  vi.stubGlobal("cancelAnimationFrame", vi.fn())
  const result = setup()
  const cleanups = effects
    .map((effect) => effect())
    .filter((cleanup): cleanup is () => void => typeof cleanup === "function")
  const event = {
    code: "Space",
    target: null,
    preventDefault: vi.fn(),
    ...overrides,
  } as unknown as KeyboardEvent
  return {
    ...result,
    listeners,
    event,
    cleanup: () => cleanups.forEach((fn) => fn()),
  }
}

class Control {
  private readonly selector: string
  constructor(selector: string) {
    this.selector = selector
  }
  closest(selectors: string) {
    return selectors.split(", ").includes(this.selector) ? this : null
  }
}

describe("пробел и панорама карты", () => {
  beforeEach(() => {
    vi.stubGlobal("Element", Control)
  })

  it.each([
    "input",
    "textarea",
    "select",
    "button",
    "a[href]",
    "[contenteditable]",
    '[role="button"]',
  ])(
    "пробел в %s не перехватывается, включая вложенный элемент",
    (selector) => {
      const { listeners, state, target, event, cleanup } = keyboard({
        target: new Control(selector) as unknown as EventTarget,
      })
      listeners.get("keydown")!(event)
      expect(event.preventDefault).not.toHaveBeenCalled()
      expect(state.space).toBe(false)
      expect(target.style).toEqual({ cursor: "crosshair" })
      cleanup()
    }
  )

  it.each([
    { defaultPrevented: true },
    { isComposing: true },
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { code: "KeyA" },
  ])(
    "не включает панораму для обработанного или специального нажатия: %j",
    (overrides) => {
      const { listeners, state, event, cleanup } = keyboard(overrides)
      listeners.get("keydown")!(event)
      expect(event.preventDefault).not.toHaveBeenCalled()
      expect(state.space).toBe(false)
      cleanup()
    }
  )

  it("модальное окно защищает карту даже при фокусе вне элементов управления", () => {
    const { listeners, state, event, cleanup } = keyboard({}, true)
    listeners.get("keydown")!(event)
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(state.space).toBe(false)
    cleanup()
  })

  it("пробел включает панораму, отпускание и потеря фокуса сбрасывают её", () => {
    const { listeners, state, target, event, cleanup } = keyboard()
    listeners.get("keydown")!(event)
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(state.space).toBe(true)
    expect(target.style).toEqual({ cursor: "grab" })
    listeners.get("keyup")!({
      ...event,
      target: new Control("input"),
    } as unknown as KeyboardEvent)
    expect(state.space).toBe(false)
    expect(target.style).toEqual({ cursor: "crosshair" })
    listeners.get("keydown")!(event)
    listeners.get("blur")!(event)
    expect(state.space).toBe(false)
    cleanup()
    expect(listeners.size).toBe(0)
  })
})

describe("жесты холста", () => {
  it("два пальца отменяют незавершённый мазок и только двигают/масштабируют карту", () => {
    const { handlers, event, onCell, state } = setup({ touchMode: "draw" })
    const first = event(...cellCenter(5, 5), 1)
    Object.assign(first, { pointerType: "touch" })
    handlers.onPointerDown!(first)
    const second = event(...cellCenter(6, 5), 2)
    Object.assign(second, { pointerType: "touch" })
    handlers.onPointerDown!(second)
    expect(onCell.mock.calls).toEqual([[5, 5, "down"], [5, 5, "cancel"]])
    const move = event(...cellCenter(8, 5), 2)
    Object.assign(move, { pointerType: "touch" })
    const scale = state.view.scale
    handlers.onPointerMove!(move)
    expect(state.view.scale).not.toBe(scale)
    expect(onCell).toHaveBeenCalledTimes(2)
  })
  it("Pencil рисует, ладонь не забирает мазок, палец после пера перемещает", () => {
    const { handlers, event, onCell, state } = setup({ touchMode: "draw" })
    const pen = event(...cellCenter(5, 5), 1)
    Object.assign(pen, { pointerType: "pen" })
    handlers.onPointerDown!(pen)
    const palm = event(...cellCenter(6, 5), 2)
    Object.assign(palm, { pointerType: "touch" })
    handlers.onPointerDown!(palm)
    handlers.onPointerMove!(palm)
    const penMove = event(...cellCenter(7, 5), 1)
    Object.assign(penMove, { pointerType: "pen", type: "pointerup" })
    handlers.onPointerMove!(penMove)
    handlers.onPointerUp!(penMove)
    handlers.onPointerUp!(palm)
    expect(onCell.mock.calls.at(-1)).toEqual([7, 5, "up"])
    const finger = event(...cellCenter(10, 5), 3)
    Object.assign(finger, { pointerType: "touch" })
    handlers.onPointerDown!(finger)
    const x = state.view.x
    const fingerMove = event(...cellCenter(11, 5), 3)
    Object.assign(fingerMove, { pointerType: "touch" })
    handlers.onPointerMove!(fingerMove)
    expect(state.view.x).not.toBe(x)
    expect(onCell.mock.calls.some((call) => call[0] === 10)).toBe(false)
  })
  it("pointercancel отменяет мазок и скрытая карта не начинает жест", () => {
    const { handlers, event, onCell } = setup()
    handlers.onPointerDown!(event(...cellCenter(5, 5)))
    const cancel = event(...cellCenter(5, 5))
    Object.assign(cancel, { type: "pointercancel" })
    handlers.onPointerCancel!(cancel)
    expect(onCell.mock.calls.at(-1)).toEqual([5, 5, "cancel"])
    const hidden = setup({ active: false })
    hidden.handlers.onPointerDown!(hidden.event(...cellCenter(5, 5)))
    expect(hidden.onCell).not.toHaveBeenCalled()
  })
  it("объектный мазок проходит через объекты и не превращается в перенос", () => {
    const tool = { ...DEFAULT_TOOL, layer: "objects" as const, model: "tree" }
    const { handlers, event, onCell, onObjectMove } = setup({
      tool,
      draft: {
        room: blankRoom(1, "тест", "plot"),
        objects: [newObject(1, tool, 6, 5)],
      },
    })
    handlers.onPointerDown!(event(...cellCenter(5, 5)))
    handlers.onPointerMove!(event(...cellCenter(7, 5)))
    handlers.onPointerUp!(event(...cellCenter(7, 5)))
    expect(onCell.mock.calls).toEqual([
      [5, 5, "down"],
      [6, 5, "move"],
      [7, 5, "move"],
      [7, 5, "up"],
    ])
    expect(onObjectMove).not.toHaveBeenCalled()
  })

  it("скрытый класс не перехватывает постановку кистью", () => {
    const tool = { ...DEFAULT_TOOL, layer: "objects" as const, model: "tree" }
    const { handlers, event, onCell, onObjectMove } = setup({
      tool,
      options: {
        art: false,
        zones: true,
        grid: false,
        coords: true,
        hiddenKinds: new Set(),
        hiddenClasses: new Set([tool.objectClass]),
      },
      draft: {
        room: blankRoom(1, "тест", "plot"),
        objects: [newObject(1, tool, 5, 5)],
      },
    })
    handlers.onPointerDown!(event(...cellCenter(5, 5)))
    expect(onCell).toHaveBeenCalledWith(5, 5, "down")
    expect(onObjectMove).not.toHaveBeenCalled()
  })

  it("Shift начинает постановку, а не захватывает существующий объект", () => {
    const tool = { ...DEFAULT_TOOL, layer: "objects" as const, model: "tree" }
    const { handlers, event, onCell } = setup({
      tool,
      draft: {
        room: blankRoom(1, "тест", "plot"),
        objects: [newObject(1, tool, 5, 5)],
      },
    })
    const down = event(...cellCenter(5, 5))
    Object.assign(down, { shiftKey: true })
    handlers.onPointerDown!(down)
    expect(onCell).toHaveBeenCalledWith(5, 5, "down")
  })
  it.each(["minimap", "outside", "cancel", "lostcapture", "valid"])(
    "перенос объекта корректно завершается: %s",
    (destination) => {
      const tool = { ...DEFAULT_TOOL, layer: "objects" as const }
      const { handlers, event, onObjectMove } = setup({
        tool,
        draft: {
          room: blankRoom(1, "тест", "plot"),
          objects: [newObject(1, tool, 5, 5)],
        },
      })
      handlers.onPointerDown!(event(...cellCenter(5, 5)))
      handlers.onPointerMove!(event(...cellCenter(6, 5)))
      const map = minimapOf(800, 600)!
      const point: [number, number] =
        destination === "minimap"
          ? [map.x + 20, map.y + 20]
          : destination === "outside"
            ? [-1, 200]
            : cellCenter(6, 5)
      const end = event(...point)
      Object.assign(end, {
        type:
          destination === "cancel"
            ? "pointercancel"
            : destination === "lostcapture"
              ? "lostpointercapture"
              : "pointerup",
      })
      handlers.onPointerUp!(end)
      expect(onObjectMove.mock.calls.at(-1)?.[3]).toBe(
        destination === "valid" ? "end" : "cancel"
      )
    }
  )
  it.each([NaN, Infinity, -Infinity, 0, -1, 100, 0.001])(
    "команда масштаба %s сохраняет конечный вид и сообщает панели результат",
    (scale) => {
      const { state, handle, onScaleChange } = setup()
      handle.current!.zoom(scale)
      expect(Number.isFinite(state.view.x)).toBe(true)
      expect(Number.isFinite(state.view.y)).toBe(true)
      expect(state.view.scale).toBeGreaterThanOrEqual(0.05)
      expect(state.view.scale).toBeLessThanOrEqual(8)
      expect(onScaleChange).toHaveBeenLastCalledWith(state.view.scale)
    }
  )

  it.each(["onPointerUp", "onPointerCancel", "onLostPointerCapture"] as const)(
    "%s завершает миникарту, не оставляя сдвиг и не рисуя клетки",
    (end) => {
      const { handlers, state, target, event, onCell } = setup()
      const map = minimapOf(800, 600)!
      const x = map.x + map.width / 2
      const y = map.y + map.height / 2
      handlers.onPointerDown!(event(x, y))
      const previous = state.view.x
      handlers.onPointerMove!(event(x + 10, y))
      expect(state.view.x).toBeLessThan(previous)
      handlers[end]!(event(x + 10, y))
      const view = { ...state.view }
      handlers.onPointerMove!(event(x + 40, y))
      expect(state.view).toEqual(view)
      expect(onCell).not.toHaveBeenCalled()
      expect(target.releasePointerCapture).toHaveBeenCalledOnce()
    }
  )

  it("чужой указатель не двигает и не завершает активную миникарту", () => {
    const { handlers, state, event } = setup()
    const map = minimapOf(800, 600)!
    const x = map.x + 20
    const y = map.y + 20
    handlers.onPointerDown!(event(x, y))
    const view = { ...state.view }
    handlers.onPointerMove!(event(x + 20, y, 2))
    handlers.onPointerUp!(event(x + 20, y, 2))
    expect(state.view).toEqual(view)
    handlers.onPointerMove!(event(x + 20, y))
    expect(state.view.x).not.toBe(view.x)
  })

  it("за пределами canvas мазок не продолжает писать клетки под pointer capture", () => {
    const { handlers, event, onCell } = setup()
    const start = event(...cellCenter(5, 5))
    handlers.onPointerDown!(start)
    handlers.onPointerMove!(event(-1, 200))
    expect(onCell.mock.calls).toEqual([[5, 5, "down"]])
  })

  it("pointercancel переносимого объекта завершает транзакцию cancel", () => {
    const tool = { ...DEFAULT_TOOL, layer: "objects" as const }
    const { handlers, event, onObjectMove } = setup({
      tool,
      draft: {
        room: blankRoom(1, "тест", "plot"),
        objects: [newObject(1, tool, 5, 5)],
      },
    })
    handlers.onPointerDown!(event(...cellCenter(5, 5)))
    handlers.onPointerMove!(event(...cellCenter(6, 5)))
    const cancel = event(...cellCenter(6, 5))
    Object.assign(cancel, { type: "pointercancel" })
    handlers.onPointerCancel!(cancel)
    expect(onObjectMove.mock.calls.at(-1)?.[3]).toBe("cancel")
  })

  it("после пересечения миникарты кисть не соединяет клетки скрытым мазком", () => {
    const { handlers, event, onCell } = setup()
    handlers.onPointerDown!(event(...cellCenter(5, 5)))
    const map = minimapOf(800, 600)!
    handlers.onPointerMove!(event(map.x + 20, map.y + 20))
    handlers.onPointerMove!(event(...cellCenter(10, 10)))
    handlers.onPointerUp!(event(...cellCenter(10, 10)))
    expect(onCell.mock.calls).toEqual([
      [5, 5, "down"],
      [10, 10, "move"],
      [10, 10, "up"],
    ])
  })
})
