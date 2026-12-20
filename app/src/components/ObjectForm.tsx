import { Trash2Icon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import {
  CLASS_NAMES,
  OBJECT_SCHEMAS,
  classInfo,
  schemaDefaults,
} from "@/lib/classes"
import {
  changeDestination,
  changeObjectClass,
  destinationAttributes,
  destinationKind,
} from "@/lib/objects"
import type { RoomObject, RoomSummary } from "@/lib/types"

interface Props {
  object: RoomObject
  rooms: RoomSummary[]
  onChange: (patch: Partial<RoomObject>) => void
  onDelete: () => void
}

interface Cell {
  x: number
  y: number
}

const CELL_MAX = 36

// Пустой пункт списка локаций: Radix Select не принимает пустую строку.
const NO_DEST = "none"

// Служебные атрибуты: либо есть отдельными полями выше, либо не редактируются.
const SERVICE_ATTRIBUTES = new Set([
  "coords",
  "model",
  "dest",
  "instance",
  "object_id",
  "room_id",
  "class",
  "schema",
  "hidden",
  "name",
  "last_updated",
  "created",
])

// Координаты в attributes бывают числом или строкой-числом.
const readCell = (value: unknown): Cell => {
  const { x, y } = (value ?? {}) as { x?: unknown; y?: unknown }
  return {
    x: x == null || x === "" ? NaN : Number(x),
    y: y == null || y === "" ? NaN : Number(y),
  }
}

const display = (n: number) => (Number.isNaN(n) ? "" : n)

const parseCell = (text: string) => {
  const n = Number(text)
  return text !== "" && Number.isInteger(n) && n >= 0 && n <= CELL_MAX
    ? n
    : null
}

function CellFields({
  id,
  legend,
  cell,
  onChange,
  disabled = false,
}: {
  id: string
  legend: string
  cell: Cell
  onChange: (cell: Cell) => void
  disabled?: boolean
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">{legend}</FieldLegend>
      <FieldGroup className="flex-row gap-3">
        <Field>
          <FieldLabel htmlFor={`${id}-x`}>X</FieldLabel>
          <Input
            id={`${id}-x`}
            type="number"
            min={0}
            max={CELL_MAX}
            step={1}
            disabled={disabled}
            value={display(cell.x)}
            onChange={(e) => {
              const x = parseCell(e.target.value)
              if (x !== null)
                onChange({ x, y: Number.isFinite(cell.y) ? cell.y : 0 })
            }}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-y`}>Y</FieldLabel>
          <Input
            id={`${id}-y`}
            type="number"
            min={0}
            max={CELL_MAX}
            step={1}
            disabled={disabled}
            value={display(cell.y)}
            onChange={(e) => {
              const y = parseCell(e.target.value)
              if (y !== null)
                onChange({ x: Number.isFinite(cell.x) ? cell.x : 0, y })
            }}
          />
        </Field>
      </FieldGroup>
    </FieldSet>
  )
}

function AttributeField({
  name,
  value,
  onChange,
}: {
  name: string
  value: unknown
  onChange: (value: unknown) => void
}) {
  const id = `attr-${name}`

  if (typeof value === "boolean") {
    return (
      <Field orientation="horizontal">
        <FieldLabel htmlFor={id}>{name}</FieldLabel>
        <Switch id={id} checked={value} onCheckedChange={onChange} />
      </Field>
    )
  }
  if (typeof value === "number") {
    return (
      <Field>
        <FieldLabel htmlFor={id}>{name}</FieldLabel>
        <Input
          id={id}
          type="number"
          step="any"
          value={value}
          onChange={(e) => {
            if (e.target.value !== "") onChange(Number(e.target.value))
          }}
        />
      </Field>
    )
  }
  if (typeof value === "string") {
    return (
      <Field>
        <FieldLabel htmlFor={id}>{name}</FieldLabel>
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </Field>
    )
  }
  return (
    <Field>
      <FieldLabel>{name}</FieldLabel>
      <FieldDescription>
        {value === null ? "пусто" : "сложное значение"}
      </FieldDescription>
    </Field>
  )
}

export function ObjectForm({ object, rooms, onChange, onDelete }: Props) {
  const { attributes } = object
  const coords = readCell(attributes.coords)
  const targetKind = destinationKind(object)
  const dest = destinationAttributes(object)
  const targetRoom =
    targetKind === "dest" ? (object.dest_id ?? dest.room_id) : dest.room_id
  const targetValue =
    targetRoom == null || targetRoom === "" ? NO_DEST : String(targetRoom)
  const sortedRooms = [...rooms].sort((a, b) => a.id - b.id)
  const extra = Object.entries(attributes).filter(
    ([key]) => !SERVICE_ATTRIBUTES.has(key)
  )
  const classNames =
    object.class && !CLASS_NAMES.includes(object.class)
      ? [object.class, ...CLASS_NAMES]
      : CLASS_NAMES
  const schemas =
    object.schema && !OBJECT_SCHEMAS.includes(object.schema)
      ? [object.schema, ...OBJECT_SCHEMAS]
      : OBJECT_SCHEMAS

  // Класс и схема меняются вместе, настроенные атрибуты остаются.
  const pickClass = (cls: string) => {
    if (cls !== object.class) onChange(changeObjectClass(object, cls))
  }

  const pickSchema = (schema: string) =>
    onChange({
      schema,
      attributes: { ...schemaDefaults(schema), ...attributes, schema },
    })

  const pickRoom = (roomId: string) => {
    const id = roomId === NO_DEST ? null : Number(roomId)
    onChange(
      changeDestination(
        object,
        id,
        rooms.find((room) => room.id === id)?.world_id ?? undefined
      )
    )
  }

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <header className="flex flex-col gap-1">
        <h2 className="truncate text-base font-semibold">
          {classInfo(object.class).title}
        </h2>
        <span className="truncate text-xs text-muted-foreground">
          {object.class}
        </span>
      </header>

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="object-name">Название</FieldLabel>
          <Input
            id="object-name"
            value={object.name ?? ""}
            onChange={(e) => onChange({ name: e.target.value || null })}
          />
        </Field>

        <CellFields
          id="object-coords"
          legend="Позиция"
          cell={coords}
          onChange={(cell) =>
            onChange({ attributes: { ...attributes, coords: cell } })
          }
        />

        <Field>
          <FieldLabel htmlFor="object-class">Класс</FieldLabel>
          <Select value={object.class} onValueChange={pickClass}>
            <SelectTrigger id="object-class" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {classNames.map((cls) => (
                  <SelectItem key={cls} value={cls}>
                    {classInfo(cls).title}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel htmlFor="object-schema">Схема</FieldLabel>
          <Select value={object.schema} onValueChange={pickSchema}>
            <SelectTrigger id="object-schema" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {schemas.map((schema) => (
                  <SelectItem key={schema} value={schema}>
                    {schema}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>

        <Field orientation="horizontal">
          <FieldLabel htmlFor="object-hidden">Скрыт</FieldLabel>
          <Switch
            id="object-hidden"
            checked={object.hidden}
            onCheckedChange={(hidden) => onChange({ hidden })}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="object-model">Модель</FieldLabel>
          <Input
            id="object-model"
            className="font-mono"
            placeholder="grafic.landscape.…"
            value={String(attributes.model ?? "")}
            onChange={(e) =>
              onChange({
                attributes: { ...attributes, model: e.target.value },
              })
            }
          />
        </Field>
      </FieldGroup>

      {targetKind && (
        <>
          <Separator />
          <FieldSet>
            <FieldLegend variant="label">Куда ведёт</FieldLegend>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="object-dest-room">
                  Локация назначения
                </FieldLabel>
                <Select value={targetValue} onValueChange={pickRoom}>
                  <SelectTrigger id="object-dest-room" className="w-full">
                    <SelectValue placeholder="Не выбрана" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value={NO_DEST}>Нет</SelectItem>
                      {targetValue !== NO_DEST &&
                        !sortedRooms.some(
                          (room) => String(room.id) === targetValue
                        ) && (
                          <SelectItem value={targetValue}>
                            {targetValue} (нет в списке)
                          </SelectItem>
                        )}
                      {sortedRooms.map((room) => (
                        <SelectItem key={room.id} value={String(room.id)}>
                          {room.id} {room.name || "(без названия)"}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              {targetKind === "instance" && (
                <Field>
                  <FieldLabel htmlFor="object-instance-world">
                    Мир инстанса
                  </FieldLabel>
                  <Input
                    id="object-instance-world"
                    value={String(dest.world_id ?? "")}
                    disabled={targetValue === NO_DEST}
                    onChange={(event) =>
                      onChange({
                        attributes: {
                          ...attributes,
                          instance: { ...dest, world_id: event.target.value },
                        },
                      })
                    }
                  />
                </Field>
              )}

              <CellFields
                id="object-dest"
                legend="Клетка назначения"
                cell={readCell(dest.coords)}
                disabled={targetValue === NO_DEST}
                onChange={(cell) =>
                  onChange({
                    attributes: {
                      ...attributes,
                      [targetKind]: { ...dest, coords: cell },
                    },
                  })
                }
              />
            </FieldGroup>
          </FieldSet>
        </>
      )}

      {extra.length > 0 && (
        <>
          <Separator />
          <FieldSet>
            <FieldLegend variant="label">Прочие свойства</FieldLegend>
            <FieldGroup>
              {extra.map(([key, value]) => (
                <AttributeField
                  key={key}
                  name={key}
                  value={value}
                  onChange={(next) =>
                    onChange({ attributes: { ...attributes, [key]: next } })
                  }
                />
              ))}
            </FieldGroup>
          </FieldSet>
        </>
      )}

      <Separator />
      <Button variant="destructive" onClick={onDelete}>
        <Trash2Icon data-icon="inline-start" />
        Удалить объект
      </Button>
    </div>
  )
}
