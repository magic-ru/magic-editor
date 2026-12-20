import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { CatalogFacet, CatalogFilters as Filters } from "@/lib/catalog-api"

export const FACET_FIELDS: Record<string, string[]> = {
  items: ["item_group", "equipment_type", "quality"],
  ranks: ["tier", "type", "is_active"],
  monsters: ["class"],
  dialog_answers: ["class"],
  abilities: ["class"],
  loot_groups: ["parent_id"],
}
const LABELS: Record<string, string> = {
  item_group: "Группа",
  equipment_type: "Экипировка",
  quality: "Качество",
  tier: "Категория",
  type: "Тип прогресса",
  is_active: "Активность",
  class: "Класс",
  parent_id: "Родительская группа",
}

export function CatalogFilters({
  facets,
  values,
  onChange,
}: {
  facets: CatalogFacet[]
  values: Filters
  onChange: (filters: Filters) => void
}) {
  const visible = facets.filter((facet) =>
    facet.values.some((value) => value.value !== "")
  )
  if (!visible.length) return null
  return (
    <div className="flex flex-col gap-2">
      <FieldGroup className="grid grid-cols-2 gap-2">
        {visible.map((facet) => (
          <Field key={facet.field}>
            <FieldLabel htmlFor={`filter-${facet.field}`}>
              {LABELS[facet.field] ?? facet.field}
            </FieldLabel>
            <Select
              value={
                Object.hasOwn(values, facet.field)
                  ? `value:${values[facet.field]}`
                  : "all"
              }
              onValueChange={(value) => {
                const next = { ...values }
                if (value === "all") delete next[facet.field]
                else next[facet.field] = value.slice(6)
                onChange(next)
              }}
            >
              <SelectTrigger
                id={`filter-${facet.field}`}
                size="sm"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectGroup>
                  <SelectItem value="all">Все</SelectItem>
                  {facet.values.map(({ value, count }) => (
                    <SelectItem key={value} value={`value:${value}`}>
                      {value || "Не задано"} · {count}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        ))}
      </FieldGroup>
      {!!Object.keys(values).length && (
        <Button
          variant="ghost"
          size="xs"
          className="self-start"
          onClick={() => onChange({})}
        >
          Сбросить фильтры
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        Поиск и фильтры — по исходной базе.
      </p>
    </div>
  )
}
