import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// Минимальный цикл хуков: состояние сохраняется между явными рендерами без DOM.
const hooks = vi.hoisted(() => ({
  cursor: 0,
  slots: [] as {
    value: unknown
    deps?: readonly unknown[]
    cleanup?: () => void
  }[],
  effects: [] as (() => void)[],
}))

vi.mock("react", () => {
  const useEffect = (
    effect: () => void | (() => void),
    deps: readonly unknown[]
  ) => {
    const index = hooks.cursor++
    const previous = hooks.slots[index]
    if (
      previous?.deps &&
      deps.every((dep, i) => Object.is(dep, previous.deps![i]))
    )
      return
    previous?.cleanup?.()
    const slot = {
      value: undefined,
      deps,
      cleanup: undefined as (() => void) | undefined,
    }
    hooks.slots[index] = slot
    hooks.effects.push(() => {
      slot.cleanup = effect() || undefined
    })
  }
  return {
    useCallback: <T>(fn: T) => fn,
    useRef: <T>(value: T) => {
      const index = hooks.cursor++
      hooks.slots[index] ??= { value: { current: value } }
      return hooks.slots[index].value
    },
    useState: <T>(initial: T | (() => T)) => {
      const index = hooks.cursor++
      hooks.slots[index] ??= {
        value: typeof initial === "function" ? (initial as () => T)() : initial,
      }
      return [
        hooks.slots[index].value,
        (next: T | ((old: T) => T)) => {
          const slot = hooks.slots[index]
          slot.value =
            typeof next === "function"
              ? (next as (old: T) => T)(slot.value as T)
              : next
        },
      ]
    },
    useEffect,
    useLayoutEffect: useEffect,
  }
})

vi.mock("sonner", () => {
  const toast = Object.assign(vi.fn(), {
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
  })
  return { toast }
})
vi.mock("@/lib/assets", () => ({ loadManifest: vi.fn().mockResolvedValue({}) }))
vi.mock("@/lib/settings", () => ({
  loadOptions: () => ({
    art: true,
    zones: true,
    hiddenKinds: new Set(),
    hiddenClasses: new Set(),
    grid: false,
    coords: true,
  }),
  saveOptions: vi.fn(),
}))
vi.mock("@/lib/api", () => ({
  isBrowserEditor: () => false,
  getWebRole: () => "editor",
  subscribeWorldEvents: () => () => {},
  peekRoom: vi.fn(),
  acceptRoomData: vi.fn(),
  roomBaseData: vi.fn(),
  listRooms: vi.fn(),
  loadRoom: vi.fn(),
  newRoomId: vi.fn(),
  saveRoom: vi.fn(),
  validateRoom: vi.fn(),
  deleteRoom: vi.fn(),
  worldInfo: vi.fn(),
}))

import * as api from "@/lib/api"
import { blankRoom } from "@/lib/draft"
import { newObject } from "@/lib/objects"
import { DEFAULT_TOOL } from "@/lib/tools"
import type { Issue, RoomData, SaveResult } from "@/lib/types"
import { useEditor } from "@/lib/useEditor"
import { toast } from "sonner"

function RenderEditor() {
  return useEditor()
}

function render() {
  hooks.cursor = 0
  const editor = RenderEditor()
  hooks.effects.splice(0).forEach((effect) => effect())
  return editor
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const data = (id: number): RoomData => ({
  room: blankRoom(id, `Комната ${id}`, "plot"),
  objects: [],
})
const issue: Issue = {
  severity: "Warning",
  code: "test",
  message: "замечание",
  object: null,
  cell: null,
}
const saved: SaveResult = {
  report: {
    room_created: false,
    objects_created: [],
    objects_updated: 0,
    objects_deleted: 0,
  },
  backup: null,
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  hooks.cursor = 0
  hooks.slots = []
  hooks.effects = []
  vi.stubGlobal("window", { setTimeout, clearTimeout })
  vi.mocked(api.listRooms).mockResolvedValue([])
  vi.mocked(api.worldInfo).mockResolvedValue({ data_dir: "world", rooms: 0 })
  vi.mocked(api.loadRoom).mockImplementation(async (id) => data(id))
  vi.mocked(api.validateRoom).mockResolvedValue([])
  vi.mocked(api.newRoomId).mockResolvedValue(2)
  vi.mocked(api.saveRoom).mockResolvedValue(saved)
})

afterEach(() => {
  hooks.slots.forEach((slot) => slot.cleanup?.())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("жизненный цикл редактора", () => {
  it("отмена жеста двумя пальцами откатывает только незавершённую группу", async () => {
    let editor = render()
    await editor.open(1)
    editor = render()
    editor.setTool({ ...DEFAULT_TOOL, cellKind: 3 })
    editor = render()
    editor.onCell(3, 3, "down")
    editor.onCell(3, 3, "up")
    editor = render()
    editor.onCell(5, 5, "down")
    editor.onCell(6, 5, "move")
    editor.onCell(6, 5, "cancel")
    editor = render()
    expect(editor.draft?.room.cells[3 * 37 + 3]).toBe(3)
    expect(editor.draft?.room.cells[5 * 37 + 5]).toBe(0)
    expect(editor.draft?.room.cells[5 * 37 + 6]).toBe(0)
    editor.undo()
    expect(render().draft?.room.cells[3 * 37 + 3]).toBe(0)
  })
  it("отпускание из палитры ставит один объект независимо от размера кисти", async () => {
    let editor = render()
    await editor.open(1)
    editor = render()
    const choice = {
      ...DEFAULT_TOOL,
      layer: "objects" as const,
      model: "tree",
      size: 9,
    }
    editor.onPaletteDrop(choice, 5, 5)
    editor = render()
    expect(editor.draft?.objects).toHaveLength(1)
    expect(editor.draft?.objects[0].attributes.coords).toEqual({ x: 5, y: 5 })
    editor.undo()
    expect(render().draft?.objects).toHaveLength(0)
  })

  it("объектный мазок и следующий клик отменяются отдельно даже без рендера между движениями", async () => {
    let editor = render()
    await editor.open(1)
    editor = render()
    editor.setTool({ ...DEFAULT_TOOL, layer: "objects", model: "tree" })
    editor = render()
    editor.onCell(5, 5, "down")
    editor.onCell(6, 5, "move")
    editor.onCell(5, 5, "move")
    editor.onCell(6, 5, "up")
    expect(render().draft?.objects).toHaveLength(2)
    editor = render()
    editor.onCell(8, 5, "down")
    editor.onCell(8, 5, "up")
    editor = render()
    expect(editor.draft?.objects).toHaveLength(3)
    editor.undo()
    editor = render()
    expect(editor.draft?.objects).toHaveLength(2)
    editor.undo()
    expect(render().draft?.objects).toHaveLength(0)
  })

  it("отмена переноса возвращает исходник без истории, завершение создаёт один шаг", async () => {
    const room = data(1)
    room.objects.push(newObject(1, { ...DEFAULT_TOOL, model: "tree" }, 5, 5))
    vi.mocked(api.loadRoom).mockResolvedValueOnce(room)
    let editor = render()
    await editor.open(1)
    editor = render()
    editor.onObjectMove(0, 6, 5, "move")
    expect(render().draft?.objects[0].attributes.coords).toEqual({ x: 6, y: 5 })
    expect(render().canUndo).toBe(false)
    render().onObjectMove(0, 6, 5, "cancel")
    expect(render().draft?.objects[0].attributes.coords).toEqual({ x: 5, y: 5 })
    editor = render()
    editor.onObjectMove(0, 7, 5, "move")
    render().onObjectMove(0, 8, 5, "move")
    render().onObjectMove(0, 8, 5, "end")
    editor = render()
    expect(editor.draft?.objects[0].attributes.coords).toEqual({ x: 8, y: 5 })
    editor.undo()
    expect(render().draft?.objects[0].attributes.coords).toEqual({ x: 5, y: 5 })
  })
  it("вставка NPC использует проходимость и игнорирует ландшафт, но не другого NPC", async () => {
    const source = data(1)
    source.objects.push({
      id: 99,
      room_id: 1,
      dest_id: null,
      class: "Room::NPC",
      name: "NPC",
      hidden: false,
      schema: "RoomObject::NPC",
      test: null,
      attributes: { coords: { x: 3, y: 4 }, dialog: 1 },
    })
    const target = data(2)
    target.room.cells[8 * 37 + 8] = 2
    target.objects.push({
      ...source.objects[0],
      room_id: 2,
      class: "Room::Landscape",
      attributes: { coords: { x: 8, y: 8 } },
    })
    vi.mocked(api.loadRoom)
      .mockResolvedValueOnce(source)
      .mockResolvedValueOnce(target)
    let editor = render()
    await editor.open(1)
    editor = render()
    editor.onObjectPick(0)
    editor = render()
    editor.copyObject()
    await editor.open(2)
    editor = render()
    expect(editor.pasteObject({ x: 8, y: 9 })).toBe(1)
    editor = render()
    expect(editor.draft?.objects[1].attributes.coords).toEqual({ x: 8, y: 8 })
    expect(editor.pasteObject({ x: 8, y: 9 })).toBeNull()
    expect(render().draft?.objects).toHaveLength(2)
  })

  it("буфер переживает смену комнаты, сохраняет атрибуты и не вставляет дважды в одну клетку", async () => {
    const source = data(1)
    source.objects.push({
      id: 99,
      room_id: 1,
      dest_id: 8,
      class: "Room::ActiveObject",
      name: "Объект",
      hidden: false,
      schema: "RoomObject",
      test: null,
      attributes: { coords: { x: 3, y: 4, z: 5 }, nested: { value: 42 } },
    })
    vi.mocked(api.loadRoom).mockResolvedValueOnce(source)
    let editor = render()
    await editor.open(1)
    editor = render()
    editor.onObjectPick(0)
    editor = render()
    editor.copyObject()
    editor.patchObject(0, { attributes: { changed: true } })
    editor = render()
    await editor.open(2)
    editor = render()
    expect(editor.pasteObject({ x: 8, y: 9 })).toBe(0)
    expect(editor.pasteObject({ x: 8, y: 9 })).toBeNull()
    editor = render()
    expect(editor.draft?.objects[0]).toEqual({
      ...source.objects[0],
      id: null,
      room_id: 2,
      attributes: { coords: { x: 8, y: 9, z: 5 }, nested: { value: 42 } },
    })
    expect(editor.pasteObject({ x: 8, y: 9 })).toBe(1)
    editor = render()
    expect(editor.draft?.objects[1].attributes.coords).not.toEqual({
      x: 8,
      y: 9,
      z: 5,
    })
    expect(source.objects[0].id).toBe(99)
  })

  it("новая пустая комната уже требует сохранения и предупреждения при выходе", async () => {
    const editor = render()
    await editor.createRoom()
    expect(render().dirty).toBe(true)
  })

  it("остановленный при смене комнаты мазок не меняет новую комнату", async () => {
    let editor = render()
    await editor.open(1)
    editor = render()
    editor.setTool((tool) => ({ ...tool, cellKind: 4 }))
    editor = render()
    editor.onCell(2, 2, "down")
    await editor.open(2)
    editor = render()
    editor.onCell(3, 3, "move")
    expect(render().draft?.room.cells[3 * 37 + 3]).toBe(0)
    expect(render().canUndo).toBe(false)
  })

  it("перекрытие кисти высоты не поднимает клетку повторно за мазок", async () => {
    let editor = render()
    await editor.open(1)
    editor = render()
    editor.setTool((tool) => ({ ...tool, layer: "height", size: 3, height: 4 }))
    editor = render()
    editor.onCell(5, 5, "down")
    editor.onCell(6, 5, "move")
    const tiles = render().draft!.room.tiles
    expect(tiles[5 * 37 + 5]).toBe("blank__-4")
    expect(tiles[5 * 37 + 6]).toBe("blank__-4")
  })

  it("toggle объектов скрывает их классы и восстанавливает прежние фильтры", async () => {
    const room = data(1)
    room.objects.push(
      {
        id: 1,
        room_id: 1,
        dest_id: null,
        class: "Room::NPC",
        name: null,
        hidden: false,
        schema: "RoomObject::NPC",
        test: null,
        attributes: {},
      },
      {
        id: 2,
        room_id: 1,
        dest_id: null,
        class: "Room::Exit",
        name: null,
        hidden: false,
        schema: "RoomObject::Exit",
        test: null,
        attributes: {},
      }
    )
    vi.mocked(api.loadRoom).mockResolvedValueOnce(room)
    let editor = render()
    await editor.open(1)
    editor = render()
    const previous = new Set(["Room::Landscape"])
    editor.setOptions({ ...editor.options, hiddenClasses: previous })
    editor = render()
    editor.toggleObjects()
    editor = render()
    expect(editor.objectsHidden).toBe(true)
    expect(editor.options.hiddenClasses).toEqual(
      new Set(["Room::Landscape", "Room::NPC", "Room::Exit"])
    )
    editor.toggleObjects()
    expect(render().options.hiddenClasses).toEqual(previous)
  })

  it("undo и redo подтверждают результат и сообщают об отсутствии истории", async () => {
    let editor = render()
    await editor.open(1)
    editor = render()
    editor.undo()
    expect(toast.info).toHaveBeenCalledWith("Нечего отменять", {
      id: "history",
    })

    editor.patchRoom({ name: "Новое имя" })
    editor = render()
    editor.undo()
    expect(toast).toHaveBeenCalledWith("Изменение отменено", { id: "history" })
    expect(render().draft?.room.name).toBe("Комната 1")

    editor = render()
    editor.redo()
    expect(toast).toHaveBeenCalledWith("Изменение повторено", { id: "history" })
    expect(render().draft?.room.name).toBe("Новое имя")
  })

  it("локальные действия сообщают об успешном результате и пустом буфере", async () => {
    const room = data(1)
    room.objects.push({
      id: 99,
      room_id: 1,
      dest_id: null,
      class: "Room::ActiveObject",
      name: "Объект",
      hidden: false,
      schema: "RoomObject",
      test: null,
      attributes: { coords: { x: 3, y: 4 } },
    })
    vi.mocked(api.loadRoom).mockResolvedValueOnce(room)
    let editor = render()
    await editor.open(1)
    editor = render()

    expect(editor.pasteObject({ x: 1, y: 1 })).toBeNull()
    expect(toast.info).toHaveBeenCalledWith("Буфер объектов пуст", {
      id: "object-clipboard",
    })

    editor.onObjectPick(0)
    editor = render()
    editor.copyObject()
    expect(toast.success).toHaveBeenCalledWith("Объект скопирован", {
      id: "object-clipboard",
    })
    expect(editor.pasteObject({ x: 8, y: 9 })).toBe(1)
    expect(toast.success).toHaveBeenCalledWith(
      "Объект вставлен в клетку 8, 9",
      { id: "object-clipboard" }
    )

    editor = render()
    editor.deleteObject(1)
    expect(toast.success).toHaveBeenCalledWith("Объект удалён", {
      id: "delete-object",
    })
  })

  it("сброс высот отличает пустое действие от изменения", async () => {
    let editor = render()
    await editor.open(1)
    editor = render()
    editor.resetAllHeights()
    expect(toast.info).toHaveBeenCalledWith("Высоты уже равны нулю", {
      id: "reset-heights",
    })

    editor.patchRoom({
      tiles: editor.draft!.room.tiles.map((tile, index) =>
        index === 0 ? "blank__-32" : tile
      ),
    })
    editor = render()
    editor.resetAllHeights()
    expect(render().draft?.room.tiles[0]).toBe("blank__0")
    expect(toast.success).toHaveBeenCalledWith("Высоты всех тайлов сброшены", {
      id: "reset-heights",
    })
  })

  it.each(["check", "dryRun"] as const)(
    "%s отменяет устаревшую автопроверку и не оставляет отложенный запрос",
    async (action) => {
      let editor = render()
      await editor.open(1)
      editor = render()
      const pending = deferred<Issue[]>()
      vi.mocked(api.validateRoom).mockReturnValueOnce(pending.promise)
      await vi.advanceTimersByTimeAsync(500)
      const fresh = { ...issue, message: "Свежие замечания" }
      vi.mocked(api.validateRoom).mockResolvedValueOnce([fresh])
      if (action === "check") await editor.check()
      else await editor.save(true)
      expect(render().issues).toEqual([fresh])
      pending.resolve([issue])
      await vi.advanceTimersByTimeAsync(500)
      expect(render().issues).toEqual([fresh])
      expect(api.validateRoom).toHaveBeenCalledTimes(2)
      if (action === "check") expect(api.saveRoom).not.toHaveBeenCalled()
      else
        expect(api.saveRoom).toHaveBeenCalledWith(editor.draft!.room, [], true)
    }
  )

  it("ручная проверка до debounce заменяет отложенную автопроверку", async () => {
    let editor = render()
    await editor.open(1)
    editor = render()
    vi.mocked(api.validateRoom).mockResolvedValueOnce([issue])
    await editor.check()
    await vi.advanceTimersByTimeAsync(500)
    expect(api.validateRoom).toHaveBeenCalledTimes(1)
    expect(render().issues).toEqual([issue])
  })

  it("ручная проверка блокирует повторный запрос, запись и смену комнаты", async () => {
    let editor = render()
    await editor.open(1)
    editor = render()
    const pending = deferred<Issue[]>()
    vi.mocked(api.validateRoom).mockReturnValueOnce(pending.promise)
    const checking = editor.check()
    await editor.check()
    await editor.save(false)
    await editor.open(2)
    editor.patchRoom({ name: "Правка во время запроса" })
    expect(render().draft?.room.name).toBe("Комната 1")
    expect(api.validateRoom).toHaveBeenCalledTimes(1)
    expect(api.saveRoom).not.toHaveBeenCalled()
    pending.resolve([issue])
    await checking
    expect(render().busy).toBe(false)
    expect(render().issues).toEqual([issue])
  })

  it("поздняя загрузка не возвращает предыдущую комнату", async () => {
    const first = deferred<RoomData>()
    vi.mocked(api.loadRoom).mockReturnValueOnce(first.promise)
    const editor = render()
    const opening = editor.open(1)
    await editor.open(2)
    first.resolve(data(1))
    await opening
    expect(render().selectedId).toBe(2)
  })

  it("debounce объединяет правки и не принимает ответ предыдущего черновика", async () => {
    let editor = render()
    await editor.open(1)
    editor = render()
    const first = deferred<Issue[]>()
    vi.mocked(api.validateRoom).mockReturnValueOnce(first.promise)
    await vi.advanceTimersByTimeAsync(500)
    editor.patchRoom({ name: "Правка 1" })
    editor = render()
    editor.patchRoom({ name: "Правка 2" })
    render()
    await vi.advanceTimersByTimeAsync(499)
    expect(api.validateRoom).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    first.resolve([issue])
    await Promise.resolve()
    expect(render().issues).toEqual([])
    expect(api.validateRoom).toHaveBeenCalledTimes(2)
  })

  it("закрытие несохранённой комнаты отменяет её фоновую проверку без удаления из базы", async () => {
    let editor = render()
    await editor.createRoom()
    editor = render()
    const pending = deferred<Issue[]>()
    vi.mocked(api.validateRoom).mockReturnValueOnce(pending.promise)
    await vi.advanceTimersByTimeAsync(500)
    await editor.removeRoom()
    render()
    pending.resolve([issue])
    await Promise.resolve()
    editor = render()
    expect(editor.draft).toBeNull()
    expect(editor.issues).toEqual([])
    expect(api.deleteRoom).not.toHaveBeenCalled()
  })

  it("не допускает повторную запись, переход и правки во время сохранения", async () => {
    let editor = render()
    await editor.open(1)
    editor = render()
    const pending = deferred<SaveResult>()
    vi.mocked(api.saveRoom).mockReturnValueOnce(pending.promise)
    const saving = editor.save(false)
    await Promise.resolve()
    await editor.save(false)
    await editor.open(2)
    editor.patchRoom({ name: "Потерянная правка" })
    expect(render().draft?.room.name).toBe("Комната 1")
    expect(api.saveRoom).toHaveBeenCalledTimes(1)
    expect(api.loadRoom).toHaveBeenCalledTimes(1)
    pending.resolve(saved)
    await saving
    editor = render()
    expect(editor.busy).toBe(false)
    expect(api.loadRoom).toHaveBeenCalledTimes(2)
    expect(editor.world).toEqual({ data_dir: "world", rooms: 0 })
  })

  it("копирование сохраняет все объекты с новыми собственными номерами", async () => {
    const source = data(1)
    source.objects.push({
      id: 99,
      room_id: 1,
      dest_id: 8,
      class: "Room::Landscape",
      name: "Объект",
      hidden: true,
      schema: "RoomObject",
      test: null,
      attributes: {
        model: "tree",
        coords: { x: 3, y: 4, z: 5 },
        extra: { value: 42 },
      },
    })
    vi.mocked(api.loadRoom).mockResolvedValueOnce(source)
    let editor = render()
    await editor.open(1)
    editor = render()
    await editor.copyRoom()
    expect(api.saveRoom).toHaveBeenCalledWith(
      { ...source.room, id: 2, name: "Комната 1 (копия)" },
      [{ ...source.objects[0], id: null, room_id: 2 }],
      false
    )
    expect(source.objects[0].id).toBe(99)
    expect(render().selectedId).toBe(2)
  })
})
