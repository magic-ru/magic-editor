import { Badge } from "@/components/ui/badge"
import { entityText } from "@/components/world/entity-editor-types"

const ITEM_FIELDS: [string, string][] = [
  ["req_level", "Требуемый уровень"],
  ["default_level", "Начальный уровень"],
  ["max_level", "Максимальный уровень"],
  ["req_class", "Класс персонажа"],
  ["quality", "Качество"],
  ["quality_tier", "Ступень качества"],
  ["equipment_type", "Тип экипировки"],
  ["armor_type", "Тип брони"],
  ["allowed_slots", "Слоты"],
  ["weight", "Вес"],
  ["price", "Цена"],
  ["override_price", "Цена вручную"],
  ["stackable", "Можно складывать"],
  ["stack_max", "Размер стопки"],
  ["bind_type", "Привязка"],
  ["expire_time", "Срок действия"],
]

export function EntitySummary({
  table,
  data,
}: {
  table: string
  data: Record<string, unknown>
}) {
  if (table !== "items") return null
  const fields = ITEM_FIELDS.filter(
    ([key]) => data[key] !== null && data[key] !== undefined && data[key] !== ""
  )
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {[data.class, data.item_group].map(
          (value, index) =>
            entityText(value) && (
              <Badge key={index} variant="outline">
                {entityText(value)}
              </Badge>
            )
        )}
      </div>
      {typeof data.description === "string" && data.description && (
        <p className="text-sm whitespace-pre-wrap">{data.description}</p>
      )}
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {fields.map(([key, label]) => (
          <div key={key} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-sm break-words">
              {typeof data[key] === "object"
                ? JSON.stringify(data[key])
                : entityText(data[key])}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
