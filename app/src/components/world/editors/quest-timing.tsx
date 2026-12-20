import type { EntityAttributes } from "@/components/world/entity-editor-types"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useState } from "react"
import { questText, questTimingMode, questTimingPreview } from "./quest-model"

export function QuestTiming({
  attributes,
  value,
  disabled,
  id,
  onChange,
}: {
  attributes: EntityAttributes
  value: unknown
  disabled: boolean
  id: string
  onChange: (value: unknown) => void
}) {
  const [custom, setCustom] = useState(
    () => questTimingMode(value) === "custom"
  )
  const inferred = questTimingMode(value)
  const mode = custom ? "custom" : inferred
  const changeMode = (next: string) => {
    if (next === "once") {
      setCustom(false)
      if (Object.hasOwn(attributes, "expire_minutes")) onChange(null)
    } else if (next === "daily") {
      setCustom(false)
      onChange(1440)
    } else if (next === "20-hours") {
      setCustom(false)
      onChange(1200)
    } else if (next === "custom") {
      setCustom(true)
    }
  }
  return (
    <Field data-disabled={disabled}>
      <FieldLabel htmlFor={id}>Повторяемость</FieldLabel>
      <Select value={mode} disabled={disabled} onValueChange={changeMode}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="once">Разовый</SelectItem>
          <SelectItem value="daily">Раз в сутки · 1440 минут</SelectItem>
          <SelectItem value="20-hours">Через 20 часов · 1200 минут</SelectItem>
          <SelectItem value="custom">Свой интервал</SelectItem>
        </SelectContent>
      </Select>
      {mode === "custom" && (
        <Input
          aria-label="Свой интервал в минутах"
          inputMode="decimal"
          placeholder="Минуты после сдачи"
          value={questText(value)}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value.replace(",", "."))}
        />
      )}
      <FieldDescription>{questTimingPreview(value)}</FieldDescription>
    </Field>
  )
}
