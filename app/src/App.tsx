import { exit } from "@tauri-apps/api/app"
import { isTauri } from "@tauri-apps/api/core"
import { getCurrentWindow } from "@tauri-apps/api/window"
import type { DockviewApi } from "dockview-react"
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { toast } from "sonner"

import { DockContext, type DockState } from "@/components/dock/dockContext"
import { DockHost } from "@/components/dock/DockHost"
import { ResponsiveShell } from "@/components/ResponsiveShell"
import { PANELS, buildDefault, restorePanel } from "@/components/dock/layout"
import { HotkeysDialog } from "@/components/HotkeysDialog"
import { SettingsDialog } from "@/components/SettingsDialog"
import { TopBar } from "@/components/TopBar"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useWorldNavigation } from "@/components/world/world-navigation"
import { editorShortcut } from "@/lib/hotkeys"
import {
  BRUSH_MAX,
  BRUSH_MIN,
  normalizeTool,
  type ToolState,
} from "@/lib/tools"
import type { Issue } from "@/lib/types"
import { useEditor } from "@/lib/useEditor"
import { usePresence } from "@/lib/usePresence"
import type { Hover } from "@/lib/view"

/** Фокус в поле ввода: горячие клавиши редактора там не должны перехватывать нажатия. */
const inField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest("input, textarea, select, [contenteditable]") !== null

/** Показывает панель: закрытую открывает, открытую делает активной вкладкой. */
function revealPanel(api: DockviewApi | null, id: string) {
  if (!api) return
  const panel = api.getPanel(id)
  if (panel) panel.api.setActive()
  else restorePanel(api, id)
}

function togglePanel(api: DockviewApi | null, id: string) {
  const panel = api?.getPanel(id)
  if (panel) panel.api.close()
  else if (api) restorePanel(api, id)
}

export function App() {
  const navigation = useWorldNavigation()
  const active = !navigation || navigation.section === "Карты"
  const editor = useEditor()
  const {
    undo,
    redo,
    save,
    deleteObject,
    copyObject,
    pasteObject,
    selectedObject,
    setTool,
    onObjectPick,
    tool,
  } = editor
  const [hover, setHover] = useState<Hover | null>(null)
  const presence = usePresence(active ? editor.selectedId : null, hover)
  const peers = presence.cursors
  const [focus, setFocus] = useState<Hover | null>(null)
  const [dock, setDock] = useState<DockviewApi | null>(null)
  const [openPanels, setOpenPanels] = useState<string[]>([])
  const [settings, setSettings] = useState(false)
  const [hotkeys, setHotkeys] = useState(false)
  const [compact, setCompact] = useState(false)
  const [touchMode, setTouchMode] = useState<"draw" | "pan">("pan")
  const [mobilePanel, setMobilePanel] = useState<string | null>(null)
  useEffect(() => {
    const media = matchMedia("(max-width: 1100px), (pointer: coarse)")
    const sync = () => setCompact(media.matches)
    sync()
    media.addEventListener("change", sync)
    return () => media.removeEventListener("change", sync)
  }, [])
  // Куда перейти после подтверждения, если в текущей комнате есть несохранённые правки.
  const [pending, setPending] = useState<"new" | number | null>(null)
  // Запрос на закрытие окна ждёт подтверждения.
  const [closeRequest, setCloseRequest] = useState(false)
  const lastMapRequest = useRef(0)
  const lastFocusedMapRequest = useRef(0)
  // Обработчики закрытия читают свежее значение, не переподписываясь на каждую правку.
  const dirtyRef = useRef(editor.dirty)
  // После подтверждения закрытия beforeunload не должен спрашивать ещё раз.
  const closing = useRef(false)

  const handleDock = (api: DockviewApi) => {
    setDock(api)
    const sync = () => setOpenPanels(api.panels.map((panel) => panel.id))
    sync()
    api.onDidAddPanel(sync)
    api.onDidRemovePanel(sync)
  }

  const go = (target: "new" | number) => {
    if (editor.dirty) setPending(target)
    else {
      setFocus(null)
      if (target === "new") void editor.createRoom()
      else void editor.open(target)
    }
  }

  const openMapRequest = useEffectEvent(
    (request: { roomId: number; sequence: number }) => {
      if (request.sequence === lastMapRequest.current) return
      lastMapRequest.current = request.sequence
      if (editor.selectedId === request.roomId) return
      if (editor.dirty) setPending(request.roomId)
      else {
        setFocus(null)
        void editor.open(request.roomId)
      }
    }
  )
  useEffect(() => {
    const request = navigation?.mapRequest
    if (!request) return
    const timer = setTimeout(() => {
      openMapRequest(request)
    }, 0)
    return () => clearTimeout(timer)
  }, [navigation?.mapRequest])

  // Смена слоя открывает палитру, выбор объекта открывает его свойства.
  const changeTool = useCallback(
    (next: ToolState) => {
      if (
        next.layer !== tool.layer &&
        ["tiles", "subtiles", "objects"].includes(next.layer)
      )
        if (compact) setMobilePanel("palette")
        else revealPanel(dock, "palette")
      setTool(normalizeTool(next))
    },
    [dock, tool.layer, setTool, compact]
  )
  const pickObject = useCallback(
    (index: number | null) => {
      if (index !== null) {
        if (compact) setMobilePanel("object")
        else revealPanel(dock, "object")
      }
      onObjectPick(index)
    },
    [dock, onObjectPick, compact]
  )
  const focusMapRequest = useEffectEvent(() => {
    const request = navigation?.mapRequest
    if (
      !request ||
      request.objectId === undefined ||
      request.sequence === lastFocusedMapRequest.current ||
      editor.selectedId !== request.roomId ||
      !editor.draft
    )
      return
    const index = editor.draft.objects.findIndex(
      (object) => object.id === request.objectId
    )
    lastFocusedMapRequest.current = request.sequence
    if (index < 0) {
      toast.info("Объект не найден в рабочей версии локации.")
      return
    }
    pickObject(index)
    const coords = editor.draft.objects[index].attributes.coords as
      { x?: unknown; y?: unknown } | undefined
    const x = Number(coords?.x),
      y = Number(coords?.y)
    if (Number.isInteger(x) && Number.isInteger(y)) setFocus({ x, y })
  })
  useEffect(() => {
    const timer = setTimeout(() => focusMapRequest(), 0)
    return () => clearTimeout(timer)
  }, [navigation?.mapRequest, editor.selectedId, editor.draft])
  const showIssue = (issue: Issue) => {
    const index =
      editor.draft?.objects.findIndex((object) => object.id === issue.object) ??
      -1
    if (issue.object !== null && index >= 0) pickObject(index)
    // Замечание без объекта относится к клетке: её подсвечиваем и центрируем.
    else if (issue.object === null) pickObject(null)
    if (issue.cell) {
      if (compact) setMobilePanel(null)
      else revealPanel(dock, "map")
      setFocus({ x: issue.cell[0], y: issue.cell[1] })
    } else setFocus(null)
  }

  useLayoutEffect(() => {
    dirtyRef.current = editor.dirty
  }, [editor.dirty])

  // Перезагрузка страницы и закрытие окна в браузере: стандартный вопрос браузера.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current || closing.current) return
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [])

  // В окне Tauri перехватываем закрытие и спрашиваем своим диалогом.
  useEffect(() => {
    if (!isTauri()) return
    let unlisten: (() => void) | undefined
    let disposed = false
    void getCurrentWindow()
      .onCloseRequested((event) => {
        if (!dirtyRef.current || closing.current) return
        event.preventDefault()
        setCloseRequest(true)
      })
      .then((fn) => {
        if (disposed) fn()
        else unlisten = fn
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : String(error))
      })
    return () => {
      disposed = true
      unlisten?.()
    }
  }, [])

  const closeWindow = async () => {
    closing.current = true
    setCloseRequest(false)
    try {
      await exit(0)
    } catch (error) {
      closing.current = false
      toast.error(error instanceof Error ? error.message : String(error))
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!active) return
      // Поля и модальные окна не должны менять карту за собой; IME допечатывает текст сам.
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        document.querySelector(
          '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
        )
      )
        return
      const typing = inField(e.target)
      const shortcut = editorShortcut(e)
      if (!shortcut) return
      if (shortcut === "hotkeys" && (e.code === "F1" || !typing)) {
        e.preventDefault()
        setHotkeys((open) => !open)
      } else if (shortcut === "settings") {
        e.preventDefault()
        setSettings(true)
      } else if (!typing && shortcut === "undo") {
        e.preventDefault()
        undo()
      } else if (!typing && shortcut === "redo") {
        e.preventDefault()
        redo()
      } else if (!typing && shortcut === "save") {
        e.preventDefault()
        void save(false)
      } else if (
        !typing &&
        shortcut === "copy-object" &&
        selectedObject !== null
      ) {
        e.preventDefault()
        copyObject()
      } else if (!typing && shortcut === "paste-object" && editor.draft) {
        e.preventDefault()
        const index = pasteObject(hover)
        if (index !== null) pickObject(index)
      } else if (
        !typing &&
        (shortcut === "toggle-rooms" || shortcut === "toggle-palette")
      ) {
        e.preventDefault()
        togglePanel(dock, shortcut === "toggle-rooms" ? "rooms" : "palette")
      } else if (shortcut === "escape") {
        // Окна закрывает Radix сам; здесь только снятие выделения на карте.
        if (!settings && !hotkeys) pickObject(null)
      } else if (
        shortcut === "delete-object" &&
        selectedObject !== null &&
        !typing
      ) {
        e.preventDefault()
        deleteObject(selectedObject)
      } else if (
        !typing &&
        (shortcut === "decrease-brush" || shortcut === "increase-brush")
      ) {
        const step = shortcut === "increase-brush" ? 1 : -1
        setTool((t) => ({
          ...t,
          size: Math.min(BRUSH_MAX, Math.max(BRUSH_MIN, t.size + step)),
        }))
      } else if (!typing && typeof shortcut === "object") {
        if (shortcut.type === "layer")
          changeTool({ ...tool, layer: shortcut.layer })
        else changeTool({ ...tool, action: shortcut.action })
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [
    active,
    undo,
    redo,
    save,
    deleteObject,
    copyObject,
    pasteObject,
    selectedObject,
    setTool,
    dock,
    tool,
    changeTool,
    pickObject,
    settings,
    hotkeys,
    hover,
    editor.draft,
  ])

  // Панели лежат в разных местах окна и берут всё нужное из контекста.
  const state: DockState = {
    active,
    peers,
    editor,
    hover,
    setHover,
    focus,
    go,
    changeTool,
    pickObject,
    showIssue,
    mobile: compact,
    mobilePanel: mobilePanel,
    revealPanel: setMobilePanel,
    touchMode,
    setTouchMode,
  }

  const { draft } = editor
  // Число объектов берём из списка локаций: это ровно те строки, которые удалит команда.
  const deleteObjects =
    editor.rooms.find((room) => room.id === editor.selectedId)?.objects ?? null
  return (
    <TooltipProvider>
      <div className="flex h-full min-h-0 flex-col bg-background text-foreground">
        <TopBar
          title={
            draft
              ? `${draft.room.name || "(без названия)"}, №${draft.room.id}`
              : null
          }
          dirty={editor.dirty}
          busy={editor.busy}
          canUndo={editor.canUndo}
          canRedo={editor.canRedo}
          onUndo={undo}
          onRedo={redo}
          onNew={() => go("new")}
          onCheck={() => {
            if (compact) setMobilePanel("issues")
            else revealPanel(dock, "issues")
            void editor.check()
          }}
          onCopyRoom={() => {
            setFocus(null)
            void editor.copyRoom()
          }}
          onDryRun={() => void save(true)}
          onSave={() => void save(false)}
          deleteObjects={deleteObjects}
          onDelete={() => void editor.removeRoom()}
          panels={PANELS.map(({ id, title }) => ({
            id,
            title,
            open: openPanels.includes(id),
          }))}
          onTogglePanel={(id) => togglePanel(dock, id)}
          onResetLayout={() => {
            if (!dock) return
            dock.clear()
            buildDefault(dock)
            toast.success("Раскладка панелей сброшена", {
              id: "panel-layout",
            })
          }}
          onSettings={() => setSettings(true)}
          onHotkeys={() => setHotkeys(true)}
          browser={!isTauri()}
          readOnly={editor.readOnly}
          syncState={editor.syncState}
        />
        {(editor.syncError || editor.peerChanges) && (
          <Alert variant={editor.syncError ? "destructive" : "default"}>
            <AlertDescription>
              {editor.syncError ??
                "Другой участник изменил эту карту. Независимые правки объединятся при сохранении; совпавшие поля не будут перезаписаны."}
            </AlertDescription>
            <Button
              variant="outline"
              size="sm"
              disabled={editor.busy}
              onClick={() => void editor.syncRemote()}
            >
              Загрузить изменения участников
            </Button>
          </Alert>
        )}
        <div className="min-h-0 flex-1">
          {compact ? (
            <ResponsiveShell state={state} />
          ) : (
            <DockContext.Provider value={state}>
              <DockHost onApi={handleDock} />
            </DockContext.Provider>
          )}
        </div>
        {presence.participants.length > 0 && (
          <div
            aria-label="Участники локации"
            className="flex shrink-0 flex-wrap items-center gap-3 border-t px-3 py-1 text-xs text-muted-foreground"
          >
            {presence.participants.map((peer) => (
              <span key={peer.id}>
                {peer.name} ·{" "}
                {peer.role === "viewer" ? "наблюдает" : "редактирует"}
              </span>
            ))}
          </div>
        )}
      </div>

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Есть несохранённые правки</AlertDialogTitle>
            <AlertDialogDescription>
              Если перейти сейчас, изменения в текущей локации пропадут.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Остаться</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = pending
                setPending(null)
                setFocus(null)
                if (target === "new") void editor.createRoom()
                else if (target !== null) void editor.open(target)
              }}
            >
              Перейти без сохранения
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={closeRequest}
        onOpenChange={(open) => !open && setCloseRequest(false)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Закрыть окно с несохранёнными правками?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Изменения в текущей локации пропадут. Можно остаться и сохранить
              их кнопкой «Сохранить».
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Остаться</AlertDialogCancel>
            <AlertDialogAction onClick={() => void closeWindow()}>
              Закрыть без сохранения
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Toaster position="bottom-right" />
      <SettingsDialog
        open={settings}
        onOpenChange={setSettings}
        options={editor.options}
        onOptionsChange={editor.setOptions}
      />
      <HotkeysDialog open={hotkeys} onOpenChange={setHotkeys} />
    </TooltipProvider>
  )
}

export default App
