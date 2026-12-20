import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import type { Room } from "@/lib/types"

interface Props {
  room: Room
  onChange: (patch: Partial<Room>) => void
}

const isInteger = (text: string) =>
  text.trim() !== "" && Number.isInteger(Number(text))

// Пустое поле отдаёт null. У type=number пустая строка бывает и при незавершённом вводе вроде «-».
const toNullable = (text: string) => (text === "" ? null : Number(text))

export function RoomForm({ room, onChange }: Props) {
  const nameInvalid = room.name.trim() === ""
  const worldInvalid = room.world_id.trim() === ""

  return (
    <FieldGroup className="h-full overflow-y-auto p-4">
      <Field data-invalid={nameInvalid}>
        <FieldLabel htmlFor="room-name">Название</FieldLabel>
        <Input
          id="room-name"
          value={room.name}
          aria-invalid={nameInvalid}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </Field>

      <Field data-invalid={worldInvalid}>
        <FieldLabel htmlFor="room-world">Мир</FieldLabel>
        <Input
          id="room-world"
          value={room.world_id}
          aria-invalid={worldInvalid}
          onChange={(e) => onChange({ world_id: e.target.value })}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="room-zone">Зона</FieldLabel>
        <Input
          id="room-zone"
          value={room.zone_id ?? ""}
          onChange={(e) => onChange({ zone_id: e.target.value || null })}
        />
      </Field>

      <FieldSet>
        <FieldLegend variant="label">Позиция на карте мира</FieldLegend>
        <FieldDescription>
          Положение локации на карте мира, не точка появления
        </FieldDescription>
        <FieldGroup className="flex-row gap-3">
          <Field>
            <FieldLabel htmlFor="room-world-x">X</FieldLabel>
            <Input
              id="room-world-x"
              type="number"
              step={1}
              value={room.world_x ?? ""}
              onChange={(e) => {
                if (e.target.value === "" || isInteger(e.target.value))
                  onChange({ world_x: toNullable(e.target.value) })
              }}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="room-world-y">Y</FieldLabel>
            <Input
              id="room-world-y"
              type="number"
              step={1}
              value={room.world_y ?? ""}
              onChange={(e) => {
                if (e.target.value === "" || isInteger(e.target.value))
                  onChange({ world_y: toNullable(e.target.value) })
              }}
            />
          </Field>
        </FieldGroup>
      </FieldSet>

      <Field>
        <FieldLabel htmlFor="room-cemetery">Кладбище</FieldLabel>
        <Input
          id="room-cemetery"
          type="number"
          step={1}
          value={room.cemetery}
          onChange={(e) => {
            if (isInteger(e.target.value))
              onChange({ cemetery: Number(e.target.value) })
          }}
        />
      </Field>

      <Field orientation="horizontal">
        <FieldLabel htmlFor="room-test">Тестовая</FieldLabel>
        <Switch
          id="room-test"
          checked={Boolean(room.test)}
          onCheckedChange={(test) => onChange({ test: test ? "1" : null })}
        />
      </Field>
    </FieldGroup>
  )
}
