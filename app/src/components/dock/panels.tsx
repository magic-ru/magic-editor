import { Loader2Icon } from "lucide-react"
import { cn } from "cn"
import { useRef, useState } from "react"

import { Inspector } from "@/components/Inspector"
import { IssueList } from "@/components/IssueList"
import { ObjectForm } from "@/components/ObjectForm"
import { ObjectPalette } from "@/components/ObjectPalette"
import { RoomCanvas, type RoomCanvasHandle } from "@/components/RoomCanvas"
import { RoomForm } from "@/components/RoomForm"
import { RoomList } from "@/components/RoomList"
import { TilePalette } from "@/components/TilePalette"
import { Toolbar } from "@/components/Toolbar"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

import { useDock } from "./dockContext"

const Hint = ({ children }: { children: string }) => (
  <p className="p-4 text-sm text-muted-foreground">{children}</p>
)

export function RoomsPanel() {
  const { editor, go } = useDock()
  return (
    <RoomList
      rooms={editor.rooms}
      selectedId={editor.selectedId}
      loading={editor.loadingRooms}
      onSelect={go}
    />
  )
}

export function MapPanel() {
  const {
    editor,
    hover,
    setHover,
    focus,
    changeTool,
    pickObject,
    mobile,
    touchMode,
    setTouchMode,
    peers,
    active,
  } = useDock()
  const { draft, tool, selectedObject } = editor
  const map = useRef<RoomCanvasHandle>(null)
  // Масштаб показываем в подписи; хранится он в самом холсте и переживает ресайз панелей.
  const [scale, setScale] = useState(1)
  return (
    <div className="flex h-full min-w-0 flex-col">
      <Toolbar
        tool={tool}
        onToolChange={changeTool}
        onResetHeights={editor.resetAllHeights}
      />
      <div
        className={cn(
          "relative min-h-0 flex-1",
          draft ? "bg-black" : "bg-background"
        )}
      >
        {draft && (
          <div
            key={draft.room.id}
            className="size-full animate-in duration-300 fade-in"
          >
            <RoomCanvas
              ref={map}
              draft={draft}
              options={editor.options}
              tool={tool}
              active={active}
              editing={
                active !== false &&
                !editor.readOnly &&
                !editor.busy &&
                !editor.loadingRoom
              }
              selectedObject={selectedObject}
              focus={focus}
              onScaleChange={setScale}
              onHover={setHover}
              onCell={editor.onCell}
              onObjectPick={pickObject}
              onObjectMove={editor.onObjectMove}
              onPaletteDrop={editor.onPaletteDrop}
              touchMode={touchMode}
              peers={peers}
            />
          </div>
        )}
        {draft && (
          <div className="absolute top-2 left-2 flex flex-wrap items-center gap-1 rounded-md bg-background/80 p-1 shadow-sm backdrop-blur-[1px]">
            {mobile && (
              <ToggleGroup
                type="single"
                value={touchMode ?? "pan"}
                aria-label="Режим пальца"
                onValueChange={(value) => {
                  if (value === "draw" || value === "pan") setTouchMode?.(value)
                }}
              >
                <ToggleGroupItem className="min-h-11" value="draw">
                  Рисовать
                </ToggleGroupItem>
                <ToggleGroupItem className="min-h-11" value="pan">
                  Рука
                </ToggleGroupItem>
              </ToggleGroup>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => map.current?.fit()}
            >
              По размеру
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-pressed={editor.objectsHidden}
              onClick={editor.toggleObjects}
            >
              {editor.objectsHidden ? "Показать объекты" : "Скрыть объекты"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => map.current?.zoom(1)}
            >
              100 %
            </Button>
            <span className="px-1 text-xs text-muted-foreground tabular-nums">
              {Math.round(scale * 100)} %
            </span>
          </div>
        )}
        {!draft && !editor.loadingRoom && (
          <Hint>Выберите локацию в списке или создайте новую.</Hint>
        )}
        {editor.loadingRoom && (
          <div className="absolute inset-0 grid animate-in place-items-center bg-background/50 backdrop-blur-[1px] fill-mode-backwards [animation-delay:150ms] fade-in">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2Icon className="size-4 animate-spin" />
              Загрузка локации
            </div>
          </div>
        )}
        {hover && editor.options.coords && (
          <p className="pointer-events-none absolute right-3 bottom-2 rounded-md bg-background/70 px-2 py-1 text-xs text-muted-foreground tabular-nums">
            {hover.x}, {hover.y}
          </p>
        )}
      </div>
    </div>
  )
}

export function PalettePanel() {
  const { editor, changeTool } = useDock()
  const { tool } = editor
  if (tool.layer === "tiles" || tool.layer === "subtiles") {
    return (
      <TilePalette
        layer={tool.layer}
        value={tool.tile}
        onSelect={(tile) => changeTool({ ...tool, tile, action: "paint" })}
      />
    )
  }
  if (tool.layer === "objects") {
    return (
      <ObjectPalette
        model={tool.model}
        objectClass={tool.objectClass}
        onSelect={(choice) =>
          changeTool({ ...tool, ...choice, action: "paint" })
        }
      />
    )
  }
  return (
    <Hint>
      Для этого слоя палитра не нужна: значение выбирается на панели
      инструментов над картой.
    </Hint>
  )
}

export function RoomPanel() {
  const { editor } = useDock()
  return editor.draft ? (
    <fieldset className="h-full" disabled={editor.readOnly || editor.busy}>
      <RoomForm room={editor.draft.room} onChange={editor.patchRoom} />
    </fieldset>
  ) : (
    <Hint>Локация не выбрана.</Hint>
  )
}

export function ObjectPanel() {
  const { editor } = useDock()
  const { draft, selectedObject } = editor
  const object =
    draft && selectedObject !== null ? draft.objects[selectedObject] : null
  if (!object || selectedObject === null)
    return <Hint>Выберите слой «Объекты» и щёлкните по объекту на карте.</Hint>
  return (
    <fieldset className="h-full" disabled={editor.readOnly || editor.busy}>
      <ObjectForm
        object={object}
        rooms={editor.rooms}
        onChange={(patch) => editor.patchObject(selectedObject, patch)}
        onDelete={() => editor.deleteObject(selectedObject)}
      />
    </fieldset>
  )
}

/** Сведения о базе общие для всего редактора, поэтому живут в панели «Инфо». */
function DatabaseInfo() {
  const { editor } = useDock()
  const { world } = editor
  return (
    <section className="mt-auto flex flex-col gap-1.5 border-t p-4 text-sm">
      <h3 className="font-medium">База данных</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
        <dt className="text-muted-foreground">Каталог данных</dt>
        <dd className="min-w-0 break-all">{world?.data_dir ?? "—"}</dd>
        <dt className="text-muted-foreground">Локаций в базе</dt>
        <dd>{world?.rooms ?? "—"}</dd>
      </dl>
    </section>
  )
}

export function InfoPanel() {
  const { editor, hover } = useDock()
  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto">
      {editor.draft ? (
        <Inspector
          draft={editor.draft}
          hover={hover}
          options={editor.options}
          onOptionsChange={editor.setOptions}
        />
      ) : (
        <Hint>Локация не выбрана.</Hint>
      )}
      <DatabaseInfo />
    </div>
  )
}

export function IssuesPanel() {
  const { editor, showIssue } = useDock()
  return <IssueList issues={editor.issues} onSelect={showIssue} />
}
