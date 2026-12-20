import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { classInfo } from "@/lib/classes"
import { CELL_KINDS, CELLS, cellIndex, cellKind, isWalkable } from "@/lib/grid"
import { parseLegend } from "@/lib/tools"
import type { RoomObject } from "@/lib/types"
import type { Draft, Hover, ViewOptions } from "@/lib/view"

interface Props {
  draft: Draft
  hover: Hover | null
  options: ViewOptions
  onOptionsChange: (options: ViewOptions) => void
}

// Координаты в attributes бывают числом или строкой-числом.
const coords = (object: RoomObject) => {
  const { x, y } = (object.attributes.coords ?? {}) as {
    x?: unknown
    y?: unknown
  }
  return { x: Number(x), y: Number(y) }
}

/** Предел стартовых клеток одного цвета: тот же, что в проверке перед сохранением. */
const MAX_START_CELLS = 10

export function Inspector({ draft, hover, options, onOptionsChange }: Props) {
  const { room, objects } = draft
  const walkable = room.cells.filter(isWalkable).length
  // Стартовых клеток не может быть больше десяти каждого цвета — проверка при сохранении.
  const blue = room.cells.filter((kind) => kind === 3).length
  const red = room.cells.filter((kind) => kind === 4).length
  const tooManyStarts = blue > MAX_START_CELLS || red > MAX_START_CELLS
  const cell = hover && { ...hover, index: cellIndex(hover.x, hover.y) }
  const cellObjects = cell
    ? objects.filter((object) => {
        const c = coords(object)
        return c.x === cell.x && c.y === cell.y
      })
    : []

  const classCounts = new Map<string, number>()
  for (const object of objects)
    classCounts.set(object.class, (classCounts.get(object.class) ?? 0) + 1)

  const toggleClass = (cls: string, shown: boolean) => {
    const hiddenClasses = new Set(options.hiddenClasses)
    if (shown) hiddenClasses.delete(cls)
    else hiddenClasses.add(cls)
    onOptionsChange({ ...options, hiddenClasses })
  }

  // Скрытые типы не подсвечиваются: можно оставить только зоны старта или только непроходимость.
  const toggleKind = (kind: number, shown: boolean) => {
    const hiddenKinds = new Set(options.hiddenKinds)
    if (shown) hiddenKinds.delete(kind)
    else hiddenKinds.add(kind)
    onOptionsChange({ ...options, hiddenKinds })
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      <header className="flex flex-col gap-1">
        <h2 className="truncate text-base font-semibold">
          {room.name || "(без названия)"}
        </h2>
        <p className="text-sm text-muted-foreground">Локация №{room.id}</p>
      </header>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">Мир</dt>
        <dd className="min-w-0 truncate">{room.world_id}</dd>
        <dt className="text-muted-foreground">Зона</dt>
        <dd className="min-w-0 truncate">{room.zone_id ?? "—"}</dd>
        <dt className="text-muted-foreground">Позиция на карте мира</dt>
        <dd>
          {room.world_x === null || room.world_y === null
            ? "—"
            : `${room.world_x}, ${room.world_y}`}
        </dd>
        <dt className="text-muted-foreground">Кладбище</dt>
        <dd>{room.cemetery}</dd>
        <dt className="text-muted-foreground">Проходимых клеток</dt>
        <dd>
          {walkable} из {CELLS}
        </dd>
        <dt className="text-muted-foreground">Объектов</dt>
        <dd>{objects.length}</dd>
        <dt className="text-muted-foreground">Тестовая</dt>
        <dd>{room.test ? "Да" : "Нет"}</dd>
      </dl>

      <Separator />

      <section className="flex flex-col gap-2 text-sm">
        <h3 className="font-medium">Клетка</h3>
        {cell ? (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
              <dt className="text-muted-foreground">Координаты</dt>
              <dd>
                {cell.x}, {cell.y}
              </dd>
              <dt className="text-muted-foreground">Тип</dt>
              <dd>
                {room.cells[cell.index]}.{" "}
                {cellKind(room.cells[cell.index]).title}
              </dd>
              <dt className="text-muted-foreground">Тайл</dt>
              <dd className="min-w-0 truncate">
                {room.tiles[cell.index] || "—"}
              </dd>
              <dt className="text-muted-foreground">Высота</dt>
              <dd>{-parseLegend(room.tiles[cell.index]).z || 0} px</dd>
              <dt className="text-muted-foreground">Подтайл</dt>
              <dd className="min-w-0 truncate">
                {room.subtiles[cell.index] || "—"}
              </dd>
            </dl>
            {cellObjects.length === 0 ? (
              <p className="text-muted-foreground">Объектов нет</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {cellObjects.map((object, i) => (
                  <li key={i} className="flex flex-col gap-0.5">
                    <span className="font-medium">
                      {object.name || classInfo(object.class).title}
                    </span>
                    <span className="text-muted-foreground">
                      № {object.id ?? "новый"} | {object.class}
                    </span>
                    <span className="text-muted-foreground">
                      модель: {String(object.attributes.model ?? "—")} | ведёт
                      в: {object.dest_id ?? "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="text-muted-foreground">Наведите курсор на клетку</p>
        )}
      </section>

      <Separator />

      <FieldSet>
        <FieldLegend variant="label">Слои</FieldLegend>
        <FieldGroup className="gap-3">
          <Field orientation="horizontal">
            <FieldLabel htmlFor="layer-art">Графика игры</FieldLabel>
            <Switch
              id="layer-art"
              checked={options.art}
              onCheckedChange={(art) => onOptionsChange({ ...options, art })}
            />
          </Field>
          <Field orientation="horizontal">
            <FieldLabel htmlFor="layer-zones">
              Проходимость поверх графики
            </FieldLabel>
            <Switch
              id="layer-zones"
              checked={options.zones}
              onCheckedChange={(zones) =>
                onOptionsChange({ ...options, zones })
              }
            />
          </Field>
        </FieldGroup>
      </FieldSet>

      <Separator />

      <section className="flex flex-col gap-2 text-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-medium">Типы клеток</h3>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              disabled={!options.zones}
              onClick={() =>
                onOptionsChange({ ...options, hiddenKinds: new Set() })
              }
            >
              Все
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!options.zones}
              onClick={() =>
                onOptionsChange({
                  ...options,
                  hiddenKinds: new Set(CELL_KINDS.map((_, i) => i)),
                })
              }
            >
              Ничего
            </Button>
          </div>
        </div>
        <ul className="flex flex-col gap-1.5">
          {CELL_KINDS.map((kind, i) => (
            <li key={i} className="flex items-center gap-2">
              <Checkbox
                id={`kind-${i}`}
                disabled={!options.zones}
                checked={!options.hiddenKinds.has(i)}
                onCheckedChange={(checked) => toggleKind(i, checked === true)}
              />
              <label
                htmlFor={`kind-${i}`}
                className="flex min-w-0 cursor-pointer items-center gap-2"
              >
                <span
                  className="size-3 shrink-0 rounded-sm"
                  style={{ backgroundColor: kind.color }}
                />
                <span className="text-muted-foreground tabular-nums">{i}</span>
                <span>{kind.title}</span>
              </label>
            </li>
          ))}
        </ul>
        <p
          className={
            tooManyStarts ? "text-destructive" : "text-muted-foreground"
          }
        >
          Старт: синих {blue} · красных {red}
          {tooManyStarts && ` — допустимо не больше ${MAX_START_CELLS}`}
        </p>
        {!options.zones && (
          <p className="text-muted-foreground">
            Включите «Проходимость поверх графики», чтобы менять видимость
            типов.
          </p>
        )}
      </section>

      <Separator />

      <FieldSet>
        <FieldLegend variant="label">Объекты</FieldLegend>
        <FieldGroup className="gap-3">
          {[...classCounts].map(([cls, count]) => {
            const info = classInfo(cls)
            const id = `class-${cls}`
            return (
              <Field key={cls} orientation="horizontal">
                <Checkbox
                  id={id}
                  checked={!options.hiddenClasses.has(cls)}
                  onCheckedChange={(checked) =>
                    toggleClass(cls, checked === true)
                  }
                />
                <FieldLabel htmlFor={id}>
                  <span
                    className="size-3 shrink-0 rounded-sm"
                    style={{ backgroundColor: info.color }}
                  />
                  <span className="truncate">{info.title}</span>
                  <Badge variant="secondary" className="ml-auto">
                    {count}
                  </Badge>
                </FieldLabel>
              </Field>
            )
          })}
        </FieldGroup>
      </FieldSet>
    </div>
  )
}
