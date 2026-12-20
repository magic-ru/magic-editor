// Состояние редактора: список комнат, черновик с историей, инструменты, проверка и сохранение.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { toast } from "sonner"

import {
  deleteRoom,
  listRooms,
  loadRoom,
  newRoomId,
  saveRoom,
  validateRoom,
  worldInfo,
  isBrowserEditor,
  getWebRole,
  subscribeWorldEvents,
  peekRoom,
  acceptRoomData,
  roomBaseData,
} from "@/lib/api"
import { loadManifest } from "@/lib/assets"
import { mergeLocalDraft, rebaseDraft } from "@/lib/collaboration"
import {
  clearRoomRecovery,
  readRoomRecovery,
  writeRoomRecovery,
} from "@/lib/room-recovery"
import {
  addObject,
  blankRoom,
  duplicateObject,
  duplicateRoom,
  removeObject,
  updateObject,
} from "@/lib/draft"
import { SIZE } from "@/lib/grid"
import { LatestRequest } from "@/lib/latestRequest"
import {
  nearestFreeCell,
  newObject,
  objectMovePreview,
  objectPatchError,
  paintObjects,
  placementError,
} from "@/lib/objects"
import {
  DEFAULT_TOOL,
  type ToolState,
  applyTool,
  brushCells,
  pickFrom,
  resetHeights,
} from "@/lib/tools"
import type {
  Issue,
  Room,
  RoomObject,
  RoomSummary,
  WorldInfo,
} from "@/lib/types"
import { useHistory } from "@/lib/useHistory"
import type { Draft, Hover, ViewOptions } from "@/lib/view"
import { loadOptions, saveOptions } from "@/lib/settings"

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

/** Пауза перед фоновой проверкой: при протяжке правки идут пачками. */
const VALIDATE_DELAY = 500
const EMPTY_HIDDEN_CLASSES: ReadonlySet<string> = new Set()

/** Число или строка-число: так координаты лежат в attributes. */
const coord = (value: unknown) =>
  typeof value === "number" || typeof value === "string" ? Number(value) : NaN

/** Клетка объекта; центр карты, если координаты не заданы или испорчены. */
function cellOfObject(object: RoomObject): [number, number] {
  const coords = object.attributes.coords as Record<string, unknown> | undefined
  const x = coord(coords?.x)
  const y = coord(coords?.y)
  return Number.isInteger(x) && Number.isInteger(y)
    ? [x, y]
    : [Math.floor(SIZE / 2), Math.floor(SIZE / 2)]
}

export function useEditor() {
  const history = useHistory<Draft>()
  const stroke = useRef<{
    tool: ToolState
    group: object
    seen: Set<number>
  } | null>(null)
  const {
    present,
    reset,
    clear,
    push: pushHistory,
    undo: undoHistory,
    redo: redoHistory,
    markSaved,
    rebase,
    cancelGroup,
  } = history
  // Блокировка синхронная: повторный hotkey до рендера тоже не начнёт вторую запись.
  const operation = useRef(false)
  const loading = useRef(false)
  const roomRequest = useRef(new LatestRequest())
  const push = useCallback(
    (edit: (draft: Draft) => Draft, group?: object) => {
      if (isBrowserEditor() && getWebRole() === "viewer") return
      if (!operation.current && !loading.current) pushHistory(edit, group)
    },
    [pushHistory]
  )
  const undo = useCallback(() => {
    if (isBrowserEditor() && getWebRole() === "viewer") return
    if (operation.current || loading.current) return
    stroke.current = null
    if (!history.canUndo) {
      toast.info("Нечего отменять", { id: "history" })
      return
    }
    undoHistory()
    toast("Изменение отменено", { id: "history" })
  }, [undoHistory, history.canUndo])
  const redo = useCallback(() => {
    if (isBrowserEditor() && getWebRole() === "viewer") return
    if (operation.current || loading.current) return
    stroke.current = null
    if (!history.canRedo) {
      toast.info("Нечего повторять", { id: "history" })
      return
    }
    redoHistory()
    toast("Изменение повторено", { id: "history" })
  }, [redoHistory, history.canRedo])
  const [rooms, setRooms] = useState<RoomSummary[]>([])
  // Сведения о базе: каталог данных и число локаций в ней.
  const [world, setWorld] = useState<WorldInfo | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [tool, setTool] = useState<ToolState>(DEFAULT_TOOL)
  const [options, setOptionsState] = useState<ViewOptions>(loadOptions)
  const hiddenBeforeToggle = useRef<ReadonlySet<string> | null>(null)
  // Настройки отображения запоминаем между запусками: их меняют и панель «Инфо», и окно настроек.
  const setOptions = useCallback((next: ViewOptions) => {
    hiddenBeforeToggle.current = null
    setOptionsState(next)
    saveOptions(next)
  }, [])
  const [selectedObject, setSelectedObject] = useState<number | null>(null)
  const [issues, setIssues] = useState<Issue[]>([])
  const [busy, setBusy] = useState(false)
  const [loadingRooms, setLoadingRooms] = useState(true)
  const [loadingRoom, setLoadingRoom] = useState(false)
  const web = isBrowserEditor()
  const readOnly = web && getWebRole() === "viewer"
  const [syncState, setSyncState] = useState<
    "local" | "saving" | "saved" | "error"
  >("local")
  const [syncError, setSyncError] = useState<string | null>(null)
  const [peerChanges, setPeerChanges] = useState(false)
  const [recoveryBlocked, setRecoveryBlocked] = useState(false)
  const current = useRef({ present, dirty: history.dirty, readOnly })
  const confirmations = useRef<
    {
      source: Draft
      matches: (draft: Draft) => boolean
      message: string
      id: string
    }[]
  >([])
  const autoSaving = useRef(false)
  useLayoutEffect(() => {
    current.current = { present, dirty: history.dirty, readOnly }
    const queued = confirmations.current.splice(0)
    if (!present) return
    for (const item of queued)
      if (
        present !== item.source &&
        present.room.id === item.source.room.id &&
        item.matches(present)
      )
        toast.success(item.message, { id: item.id })
  }, [present, history.dirty, readOnly])
  // Пока кнопка удерживается, перенос — только превью, без записей в истории.
  const dragging = useRef<Draft | null>(null)
  const [objectPreview, setObjectPreview] = useState<{
    source: Draft
    draft: Draft
  } | null>(null)
  // Буфер обмена объектов: системный буфер не трогаем, чтобы не мешать другим приложениям.
  const clipboard = useRef<RoomObject | null>(null)
  const pasting = useRef(false)
  useLayoutEffect(() => {
    pasting.current = false
  }, [present])

  const visibleHiddenClasses = options.hiddenClasses ?? EMPTY_HIDDEN_CLASSES
  const objectsHidden =
    !!present?.objects.length &&
    present.objects.every((object) => visibleHiddenClasses.has(object.class))
  const toggleObjects = useCallback(() => {
    if (!present?.objects.length) return
    const classes = new Set(present.objects.map((object) => object.class))
    let hiddenClasses: Set<string>
    if (objectsHidden) {
      hiddenClasses = new Set(
        hiddenBeforeToggle.current ?? visibleHiddenClasses
      )
      if (!hiddenBeforeToggle.current)
        for (const cls of classes) hiddenClasses.delete(cls)
      hiddenBeforeToggle.current = null
    } else {
      hiddenBeforeToggle.current = new Set(visibleHiddenClasses)
      hiddenClasses = new Set([...visibleHiddenClasses, ...classes])
    }
    const next = { ...options, hiddenClasses }
    setOptionsState(next)
    saveOptions(next)
  }, [present, options, objectsHidden, visibleHiddenClasses])

  // Список локаций и число в базе меняются вместе, поэтому читаются одним заходом.
  const refreshRooms = useCallback(async () => {
    const [list, info] = await Promise.all([listRooms(), worldInfo()])
    setRooms(list)
    setWorld(info)
  }, [])

  useEffect(() => {
    if (!web || readOnly || !present) return
    if (history.dirty) writeRoomRecovery(roomBaseData(present.room.id), present)
    else clearRoomRecovery(present.room.id)
  }, [web, readOnly, present, history.dirty])

  useEffect(() => {
    if (!web || readOnly || !present || !history.dirty || recoveryBlocked)
      return
    const snapshot = present
    let disposed = false
    let timer: ReturnType<typeof setTimeout>
    const persist = async () => {
      if (disposed || current.current.present?.room.id !== snapshot.room.id)
        return
      if (
        autoSaving.current ||
        operation.current ||
        loading.current ||
        stroke.current ||
        dragging.current
      ) {
        timer = setTimeout(() => void persist(), 300)
        return
      }
      autoSaving.current = true
      setSyncState("saving")
      setSyncError(null)
      try {
        const result = await saveRoom(snapshot.room, snapshot.objects, false)
        if (current.current.present?.room.id === snapshot.room.id) {
          const accepted = result.snapshot
          if (accepted)
            rebase((local) => rebaseDraft(snapshot, local, accepted), accepted)
          else markSaved(snapshot)
          setSyncState("saved")
          setPeerChanges(false)
        }
        void refreshRooms().catch(() => {})
      } catch (error) {
        if (current.current.present?.room.id === snapshot.room.id) {
          setSyncState("error")
          setSyncError(message(error))
        }
      } finally {
        autoSaving.current = false
      }
    }
    timer = setTimeout(() => void persist(), 1000)
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [
    web,
    readOnly,
    present,
    history.dirty,
    markSaved,
    rebase,
    refreshRooms,
    recoveryBlocked,
  ])

  useEffect(() => {
    if (!web) return
    return subscribeWorldEvents(({ roomId, revision }) => {
      void refreshRooms().catch(() => {})
      const latest = current.current
      if (roomBaseData(roomId)?.revision === revision) return
      if (
        latest.present?.room.id !== roomId ||
        autoSaving.current ||
        operation.current
      )
        return
      if (latest.dirty || stroke.current || dragging.current) {
        setPeerChanges(true)
        return
      }
      const expected = latest.present
      void peekRoom(roomId)
        .then((loaded) => {
          if (current.current.present === expected && !current.current.dirty) {
            acceptRoomData(loaded)
            rebase((local) => rebaseDraft(expected, local, loaded), loaded)
            setPeerChanges(false)
          }
        })
        .catch((error) => setSyncError(message(error)))
    })
  }, [web, refreshRooms, rebase])

  useEffect(() => {
    Promise.all([Promise.resolve().then(refreshRooms), loadManifest()])
      .catch((e) => toast.error(message(e)))
      .finally(() => setLoadingRooms(false))
  }, [refreshRooms])

  const load = useCallback(
    async (id: number) => {
      setPeerChanges(false)
      setSyncError(null)
      stroke.current = null
      dragging.current = null
      setObjectPreview(null)
      const current = roomRequest.current.start()
      loading.current = true
      setLoadingRoom(true)
      try {
        const loaded = await loadRoom(id)
        const { room, objects } = loaded
        if (!current()) return
        const recovery = web && !readOnly ? readRoomRecovery(id) : null
        if (recovery) {
          if (recovery.base?.revision === loaded.revision) {
            reset({ room, objects })
            pushHistory(() => recovery.local)
            setRecoveryBlocked(false)
            toast.info(
              "Локальные правки карты восстановлены; автосохранение продолжится."
            )
          } else {
            reset(recovery.local, false)
            if (recovery.base) acceptRoomData(recovery.base)
            setRecoveryBlocked(true)
            setPeerChanges(true)
            setSyncError(
              "Восстановленная локальная карта основана на старой версии. Сначала загрузите изменения участников; конфликт не перезаписывается."
            )
          }
        } else {
          reset({ room, objects })
          setRecoveryBlocked(false)
        }
        setSelectedId(id)
        setSelectedObject(null)
        setIssues([])
      } catch (e) {
        if (current()) toast.error(message(e))
      } finally {
        if (current()) {
          loading.current = false
          setLoadingRoom(false)
        }
      }
    },
    [reset, web, readOnly, pushHistory]
  )

  const open = useCallback(
    async (id: number) => {
      if (autoSaving.current) {
        toast.info("Дождитесь завершения сохранения черновика.")
        return
      }
      if (!operation.current) await load(id)
    },
    [load]
  )

  useEffect(() => {
    const request = roomRequest.current
    return () => request.cancel()
  }, [])

  // Проверяем черновик после остановки правок, а не на каждое движение мыши.
  // Список замечаний при этом не сбрасывается: старый остаётся до ответа проверки.
  const validation = useRef(new LatestRequest())
  useLayoutEffect(() => {
    // Номер запроса растёт и при закрытии комнаты: ответ для неё уже не нужен.
    const gate = validation.current
    const current = gate.start()
    if (!present) return
    const timer = window.setTimeout(() => {
      if (!current()) return
      validateRoom(present.room, present.objects)
        .then((found) => {
          if (current()) setIssues(found)
        })
        .catch(() => {
          // О недоступной базе сообщит сохранение; фоновую проверку тостами не шумим.
        })
    }, VALIDATE_DELAY)
    return () => {
      window.clearTimeout(timer)
      gate.cancel()
    }
  }, [present])

  const createRoom = useCallback(async () => {
    if (isBrowserEditor() && getWebRole() === "viewer") return
    if (operation.current || loading.current) return
    stroke.current = null
    dragging.current = null
    setObjectPreview(null)
    operation.current = true
    setBusy(true)
    try {
      const id = await newRoomId()
      reset(
        { room: blankRoom(id, "Новая локация", "plot"), objects: [] },
        false
      )
      setSelectedId(id)
      setSelectedObject(null)
      setIssues([])
    } catch (e) {
      toast.error(message(e))
    } finally {
      operation.current = false
      setBusy(false)
    }
  }, [reset])

  // Мазок кисти, заливка, пипетка и постановка нового объекта.
  const onCell = useCallback(
    (x: number, y: number, phase: "down" | "move" | "up" | "cancel") => {
      if (phase === "cancel") {
        if (stroke.current) cancelGroup(stroke.current.group)
        stroke.current = null
        return
      }
      if (phase === "up" || operation.current || loading.current) {
        stroke.current = null
        return
      }
      if (phase === "down")
        stroke.current = { tool: { ...tool }, group: {}, seen: new Set() }
      const active = stroke.current
      if (!active) return
      const selected = active.tool
      if (selected.action === "pick") {
        if (phase !== "down") return
        if (present)
          setTool((t) => ({ ...t, ...pickFrom(present!, t.layer, x, y) }))
        return
      }
      if (selected.action === "fill") {
        if (phase === "down")
          push((d) => applyTool(d, selected, x, y), active.group)
        return
      }
      const cells = brushCells(x, y, selected.size).filter(
        (k) => !active.seen.has(k)
      )
      for (const k of cells) active.seen.add(k)
      if (cells.length === 0) return
      if (selected.layer === "objects") {
        if (
          phase === "down" &&
          present &&
          selected.model &&
          selected.size === 1
        ) {
          const error = placementError(present, selected.objectClass, x, y)
          if (error) toast.error(error, { id: "object-placement" })
        }
        push((d) => paintObjects(d, selected, cells), active.group)
      } else {
        push((d) => applyTool(d, selected, x, y, cells), active.group)
      }
    },
    [tool, push, present, cancelGroup]
  )

  const onPaletteDrop = useCallback(
    (selected: ToolState, x: number, y: number) => {
      if (isBrowserEditor() && getWebRole() === "viewer") return
      if (!present || operation.current || loading.current) return
      const single = { ...selected, action: "paint" as const, size: 1 }
      if (single.layer === "objects") {
        if (!single.model) return
        const error = placementError(present, single.objectClass, x, y)
        if (error) {
          toast.error(error, { id: "object-placement" })
          return
        }
        const object = newObject(present.room.id, single, x, y)
        confirmations.current.push({
          source: present,
          matches: (d) => d.objects.includes(object),
          message: `Объект поставлен в клетку ${x}, ${y}`,
          id: "object-placement",
        })
        push((d) =>
          placementError(d, single.objectClass, x, y) ? d : addObject(d, object)
        )
      } else if (single.layer === "tiles" || single.layer === "subtiles") {
        const next = applyTool(present, single, x, y)
        if (next === present) return
        const layer = single.layer
        const k = y * SIZE + x
        confirmations.current.push({
          source: present,
          matches: (d) => d.room[layer][k] === next.room[layer][k],
          message: `Тайл поставлен в клетку ${x}, ${y}`,
          id: "palette-placement",
        })
        push((d) => applyTool(d, single, x, y))
      }
    },
    [present, push]
  )

  const onObjectPick = useCallback((index: number | null) => {
    setSelectedObject(index)
    dragging.current = null
    setObjectPreview(null)
  }, [])

  const onObjectMove = useCallback(
    (index: number, x: number, y: number, phase: "move" | "end" | "cancel") => {
      if (phase === "cancel") {
        dragging.current = null
        setObjectPreview(null)
        return
      }
      if (operation.current || loading.current) {
        dragging.current = null
        setObjectPreview(null)
        return
      }
      const source = dragging.current ?? present
      const object = source?.objects[index]
      if (!source || !object) return
      if (phase === "end" && !dragging.current) return
      const error = placementError(source, object.class, x, y, index)
      const preview = error ? null : objectMovePreview(source, index, x, y)
      if (phase === "end") {
        // При смене черновика во время жеста не затираем более свежие правки.
        if (preview && source === present)
          push((d) => (d === source ? preview : d))
        dragging.current = null
        setObjectPreview(null)
        if (error) toast.error(error, { id: "object-placement" })
        return
      }
      dragging.current = source
      setObjectPreview({ source, draft: preview ?? source })
    },
    [push, present]
  )

  /** Запоминает выбранный объект для вставки. */
  const copyObject = useCallback(() => {
    if (selectedObject === null || !present) return
    const object = present.objects[selectedObject]
    if (object) {
      clipboard.current = structuredClone(object)
      toast.success("Объект скопирован", { id: "object-clipboard" })
    }
  }, [present, selectedObject])

  /**
   * Вставляет скопированный объект в клетку под курсором или в ближайшую свободную.
   * Возвращает индекс нового объекта в черновике.
   */
  const pasteObject = useCallback(
    (cell: Hover | null): number | null => {
      const source = clipboard.current
      if (!source) {
        toast.info("Буфер объектов пуст", { id: "object-clipboard" })
        return null
      }
      if (!present || operation.current || loading.current || pasting.current)
        return null
      const [fromX, fromY] = cell ? [cell.x, cell.y] : cellOfObject(source)
      const target = nearestFreeCell(present, source.class, fromX, fromY)
      if (!target) {
        toast.error("Нет свободной клетки для вставки")
        return null
      }
      const object = duplicateObject(source, present.room.id, ...target)
      // До следующего рендера present ещё старый: повторная вставка выбрала бы ту же клетку.
      pasting.current = true
      push((d) => addObject(d, object))
      toast.success(`Объект вставлен в клетку ${target[0]}, ${target[1]}`, {
        id: "object-clipboard",
      })
      return present.objects.length
    },
    [present, push]
  )

  const resetAllHeights = useCallback(() => {
    if (!present || operation.current || loading.current) return
    if (resetHeights(present) === present) {
      toast.info("Высоты уже равны нулю", { id: "reset-heights" })
      return
    }
    push(resetHeights)
    toast.success("Высоты всех тайлов сброшены", { id: "reset-heights" })
  }, [present, push])

  const patchRoom = useCallback(
    (patch: Partial<Room>) =>
      push((d) => ({ ...d, room: { ...d.room, ...patch } })),
    [push]
  )

  const patchObject = useCallback(
    (index: number, patch: Partial<RoomObject>) => {
      if (!present) return
      const error = objectPatchError(present, index, patch)
      if (error) {
        toast.error(error)
        return
      }
      push((d) =>
        objectPatchError(d, index, patch) ? d : updateObject(d, index, patch)
      )
    },
    [push, present]
  )

  const deleteObject = useCallback(
    (index: number) => {
      if (!present?.objects[index] || operation.current || loading.current)
        return
      push((d) => removeObject(d, index))
      setSelectedObject(null)
      toast.success("Объект удалён", { id: "delete-object" })
    },
    [present, push]
  )

  /** Прогоняет правила комнаты и показывает замечания; в базу ничего не пишет. */
  const checkDraft = useCallback(async (draft: Draft) => {
    const current = validation.current.start()
    const found = await validateRoom(draft.room, draft.objects)
    if (current()) setIssues(found)
    return found
  }, [])

  /**
   * Кнопка «Проверить»: только замечания, без записи и без транзакции.
   * От «Пробы» отличается тем, что та выполняет сохранение и откатывает его.
   */
  const check = useCallback(async () => {
    const draft = present
    if (!draft || operation.current || loading.current) return
    operation.current = true
    setBusy(true)
    try {
      const found = await checkDraft(draft)
      if (found.length === 0) {
        toast.success("Замечаний нет")
        return
      }
      const errors = found.filter((issue) => issue.severity === "Error").length
      toast.warning(
        `Замечаний: ${found.length}, из них ошибок ${errors}. В базу ничего не записано`
      )
    } catch (e) {
      toast.error(message(e))
    } finally {
      operation.current = false
      setBusy(false)
    }
  }, [present, checkDraft])

  /** Проверяет комнату и сохраняет её; dryRun выполняет всё и откатывает. */
  const save = useCallback(
    async (dryRun: boolean) => {
      if (readOnly || autoSaving.current) return
      if (dragging.current || stroke.current) {
        toast.info("Завершите жест перед сохранением.")
        return
      }
      const draft = present
      if (!draft || operation.current || loading.current) return
      stroke.current = null
      operation.current = true
      setBusy(true)
      try {
        const found = await checkDraft(draft)
        const errors = found.filter((issue) => issue.severity === "Error")
        if (errors.length && !web) {
          toast.error(
            `Сохранение отменено: ошибок ${errors.length}. ${errors[0].message}`
          )
          return
        }
        const {
          report,
          backup,
          snapshot: accepted,
        } = await saveRoom(draft.room, draft.objects, dryRun)
        const summary = `объектов: создано ${report.objects_created.length}, обновлено ${report.objects_updated}, удалено ${report.objects_deleted}`
        if (dryRun) {
          toast.success(
            `Пробное сохранение прошло, база не изменена (${summary})`
          )
          return
        }
        toast.success(
          web
            ? `Черновик ${draft.room.id} сохранён. Исходная база не изменена`
            : `Локация ${draft.room.id} сохранена (${summary})${backup ? `. Копия базы: ${backup}` : ""}`
        )
        await refreshRooms()
        if (web) {
          if (accepted)
            rebase((local) => rebaseDraft(draft, local, accepted), accepted)
          else markSaved(draft)
          setSyncState("saved")
          setSyncError(null)
          setPeerChanges(false)
          setRecoveryBlocked(false)
        } else await load(draft.room.id)
      } catch (e) {
        toast.error(message(e))
      } finally {
        operation.current = false
        setBusy(false)
      }
    },
    [present, load, refreshRooms, checkDraft, web, readOnly, markSaved, rebase]
  )

  const syncRemote = useCallback(async () => {
    const local = current.current.present
    if (
      !web ||
      !local ||
      operation.current ||
      autoSaving.current ||
      stroke.current ||
      dragging.current
    )
      return
    const ancestor = roomBaseData(local.room.id)
    if (!ancestor) return
    operation.current = true
    setBusy(true)
    try {
      const remote = await peekRoom(local.room.id)
      if (current.current.present !== local) return
      const merged = mergeLocalDraft(ancestor, local, remote)
      if (merged.conflicts.length) {
        setSyncError(
          `Совпавшие изменения: ${merged.conflicts.join(", ")}. Локальная карта не заменена. Сохраните или разрешите конфликт вручную.`
        )
        return
      }
      rebase((value) => rebaseDraft(ancestor, value, remote), remote)
      acceptRoomData(remote)
      setRecoveryBlocked(false)
      setPeerChanges(false)
      setSyncError(null)
      if (merged.draft !== remote)
        toast.info(
          "Независимые локальные правки перенесены на серверную версию. Сохранение продолжится автоматически."
        )
    } catch (error) {
      setSyncError(message(error))
    } finally {
      operation.current = false
      setBusy(false)
    }
  }, [web, rebase])

  /** Копия локации: новое имя и новые номера комнаты и объектов. */
  const copyRoom = useCallback(async () => {
    if (isBrowserEditor() && getWebRole() === "viewer") return
    const draft = present
    if (!draft || operation.current || loading.current) return
    stroke.current = null
    operation.current = true
    setBusy(true)
    try {
      const id = await newRoomId()
      // У новой несохранённой локации номер ещё не занят в базе: копия получила бы тот же.
      if (id === draft.room.id) {
        toast.error(
          "Сначала сохраните новую локацию: иначе у копии будет тот же номер"
        )
        return
      }
      const { room, objects } = duplicateRoom(draft, id)
      const found = await validateRoom(room, objects)
      // Замечания копии относятся к новым объектам: список исходной локации не подменяем.
      const errors = found.filter((issue) => issue.severity === "Error")
      if (errors.length) {
        toast.error(
          `Копия не создана: ошибок ${errors.length}. ${errors[0].message}`
        )
        return
      }
      const { report } = await saveRoom(room, objects, false)
      toast.success(
        `Создана копия локации ${id}: объектов ${report.objects_created.length}${
          history.dirty ? " (с несохранёнными правками)" : ""
        }`
      )
      await refreshRooms()
      await load(id)
    } catch (e) {
      toast.error(message(e))
    } finally {
      operation.current = false
      setBusy(false)
    }
  }, [present, refreshRooms, load, history.dirty])

  const removeRoom = useCallback(async () => {
    if (isBrowserEditor() && getWebRole() === "viewer") return
    if (selectedId === null || operation.current || loading.current) return
    stroke.current = null
    dragging.current = null
    setObjectPreview(null)
    // Новая локация ещё не в базе: удалять нечего, закрываем только черновик.
    if (!rooms.some((room) => room.id === selectedId)) {
      clear()
      setSelectedId(null)
      setSelectedObject(null)
      setIssues([])
      toast.success("Черновик новой локации закрыт")
      return
    }
    operation.current = true
    setBusy(true)
    try {
      await deleteRoom(selectedId)
      toast.success(`Локация ${selectedId} удалена`)
      clear()
      setSelectedId(null)
      setSelectedObject(null)
      setIssues([])
      await refreshRooms()
    } catch (e) {
      toast.error(message(e))
    } finally {
      operation.current = false
      setBusy(false)
    }
  }, [selectedId, rooms, refreshRooms, clear])

  return {
    rooms,
    world,
    selectedId,
    draft: objectPreview?.source === present ? objectPreview.draft : present,
    dirty: history.dirty,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    undo,
    redo,
    tool,
    setTool,
    options,
    setOptions,
    objectsHidden,
    toggleObjects,
    selectedObject,
    issues,
    busy,
    readOnly,
    syncState,
    syncError,
    peerChanges,
    syncRemote,
    loadingRooms,
    loadingRoom,
    open,
    createRoom,
    onCell,
    onPaletteDrop,
    onObjectPick,
    onObjectMove,
    patchRoom,
    patchObject,
    copyObject,
    pasteObject,
    resetAllHeights,
    deleteObject,
    check,
    save,
    copyRoom,
    removeRoom,
  }
}
