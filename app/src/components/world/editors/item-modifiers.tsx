import { useId, useState } from "react"
import { PlusIcon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldError,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { EntityAttributes } from "../entity-editor-types"
import {
  ItemJsonField,
  ItemNumberField,
  type ItemFieldScope,
} from "./item-editor-fields"
import {
  ITEM_MODIFIER_GROUPS,
  ITEM_STAT_LABELS,
  itemKeyError,
  itemNumber,
  itemNumericLeaves,
  itemObject,
  itemScalar,
  withItemPath,
  withoutItemPath,
} from "./item-editor-model"

type ModifierScope = ItemFieldScope & { errors: Record<string, string> }

function ModifierFields({
  root,
  value,
  path,
  depth = 0,
  scope,
}: {
  root: EntityAttributes | null
  value: EntityAttributes
  path: string[]
  depth?: number
  scope: ModifierScope
}) {
  return (
    <FieldGroup>
      {Object.entries(value).map(([key, child]) => {
        const childPath = [...path, key]
        const fullPath = [...scope.path, ...childPath]
        const label = Object.hasOwn(ITEM_STAT_LABELS, key)
          ? ITEM_STAT_LABELS[key]
          : key
        const object = itemObject(child)
        if (object && depth < 5) {
          return (
            <FieldSet key={key} className="min-w-0 border-l pl-4">
              <FieldLegend variant="label">{label}</FieldLegend>
              <FieldDescription>{key} · вложенные значения</FieldDescription>
              <ModifierFields
                root={root}
                value={object}
                path={childPath}
                depth={depth + 1}
                scope={scope}
              />
            </FieldSet>
          )
        }
        const fieldScope: ItemFieldScope = {
          ...scope,
          path: fullPath,
          value: child,
          error: scope.errors[fullPath.join(".")],
          onValueChange: (next) =>
            scope.onValueChange(withItemPath(root, childPath, next)),
        }
        if (!itemScalar(child)) {
          return (
            <details key={key}>
              <summary className="cursor-pointer text-sm text-muted-foreground">
                {label}: сложное значение
              </summary>
              <FieldGroup className="pt-3">
                <ItemJsonField
                  {...fieldScope}
                  label={label}
                  description={`${fullPath.join(".")} · тип не преобразуется автоматически.`}
                />
              </FieldGroup>
            </details>
          )
        }
        return (
          <ItemNumberField
            key={key}
            {...fieldScope}
            label={label}
            description={fullPath.slice(1).join(".")}
            nullable={false}
            action={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={scope.disabled}
                title="Удалить только эту строку"
                aria-label={`Удалить модификатор ${fullPath.join(".")}`}
                onClick={() =>
                  scope.onValueChange(withoutItemPath(root, childPath))
                }
              >
                <Trash2Icon data-icon="inline-start" />
              </Button>
            }
          />
        )
      })}
    </FieldGroup>
  )
}

function AddModifier({
  group,
  root,
  scope,
}: {
  group: string
  root: EntityAttributes | null
  scope: ModifierScope
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [stat, setStat] = useState("power")
  const [custom, setCustom] = useState("")
  const [source, setSource] = useState("")
  const [value, setValue] = useState("")
  const [attempted, setAttempted] = useState(false)
  const code = stat === "custom" ? custom : stat
  const values = root?.[group]
  const codeError = itemKeyError(code, group === "maximum" ? null : values)
  const sourceError =
    group === "maximum"
      ? itemKeyError(source, itemObject(values)?.[code])
      : null
  const existing = group === "maximum" ? itemObject(values)?.[code] : null
  const structureError =
    group === "maximum" && existing != null && !itemObject(existing)
      ? "У этой характеристики уже сохранено невложенное значение. Оно не будет заменено автоматически."
      : null
  const valueError =
    itemNumber(value) === null ? "Укажите числовое значение." : null
  const canAdd = !codeError && !sourceError && !structureError && !valueError
  return (
    <FieldGroup>
      <Field orientation="horizontal">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={scope.disabled}
          aria-expanded={open}
          aria-controls={`${id}-form`}
          onClick={() => setOpen((previous) => !previous)}
        >
          <PlusIcon data-icon="inline-start" />
          {open ? "Закрыть добавление" : "Добавить характеристику"}
        </Button>
      </Field>
      {open && (
        <FieldSet id={`${id}-form`}>
          <FieldLegend variant="label">Новая строка в {group}</FieldLegend>
          <FieldGroup className="grid grid-cols-1 gap-3 @xl/item-editor:grid-cols-2">
            <Field
              data-disabled={scope.disabled}
              data-invalid={attempted && Boolean(codeError)}
            >
              <FieldLabel htmlFor={`${id}-stat`}>Характеристика</FieldLabel>
              <Select
                value={stat}
                disabled={scope.disabled}
                onValueChange={setStat}
              >
                <SelectTrigger
                  id={`${id}-stat`}
                  className="w-full"
                  aria-invalid={attempted && Boolean(codeError)}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {Object.entries(ITEM_STAT_LABELS).map(([key, title]) => (
                      <SelectItem key={key} value={key}>
                        {title} ({key})
                      </SelectItem>
                    ))}
                    <SelectItem value="custom">Другой код…</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
              <FieldError>{attempted ? codeError : null}</FieldError>
            </Field>
            {stat === "custom" && (
              <Field
                data-disabled={scope.disabled}
                data-invalid={attempted && Boolean(codeError)}
              >
                <FieldLabel htmlFor={`${id}-code`}>
                  Код характеристики
                </FieldLabel>
                <Input
                  id={`${id}-code`}
                  value={custom}
                  disabled={scope.disabled}
                  autoComplete="off"
                  onChange={(event) => setCustom(event.target.value)}
                />
              </Field>
            )}
            {group === "maximum" && (
              <Field
                data-disabled={scope.disabled}
                data-invalid={
                  attempted && Boolean(sourceError || structureError)
                }
              >
                <FieldLabel htmlFor={`${id}-source`}>Код источника</FieldLabel>
                <Input
                  id={`${id}-source`}
                  value={source}
                  disabled={scope.disabled}
                  aria-invalid={
                    attempted && Boolean(sourceError || structureError)
                  }
                  autoComplete="off"
                  placeholder="Ключ вложенного источника"
                  onChange={(event) => setSource(event.target.value)}
                />
                <FieldError>
                  {attempted ? sourceError || structureError : null}
                </FieldError>
              </Field>
            )}
            <Field
              data-disabled={scope.disabled}
              data-invalid={attempted && Boolean(valueError)}
            >
              <FieldLabel htmlFor={`${id}-value`}>
                {group === "percent" ? "Значение, %" : "Значение"}
              </FieldLabel>
              <Input
                id={`${id}-value`}
                type="text"
                inputMode="decimal"
                value={value}
                disabled={scope.disabled}
                aria-invalid={attempted && Boolean(valueError)}
                autoComplete="off"
                placeholder="Например, 15"
                onChange={(event) => setValue(event.target.value)}
              />
              <FieldError>{attempted ? valueError : null}</FieldError>
            </Field>
          </FieldGroup>
          <Field>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-fit"
              disabled={scope.disabled}
              onClick={() => {
                setAttempted(true)
                if (!canAdd || scope.disabled) return
                scope.onValueChange(
                  withItemPath(
                    root,
                    group === "maximum" ? [group, code, source] : [group, code],
                    value
                  )
                )
                setValue("")
                setAttempted(false)
                setOpen(false)
              }}
            >
              Добавить строку
            </Button>
          </Field>
        </FieldSet>
      )}
    </FieldGroup>
  )
}

export function ItemModifiers(scope: ModifierScope) {
  const root = itemObject(scope.value)
  if (!root && scope.value != null) {
    return (
      <ItemJsonField
        {...scope}
        label="Модификаторы"
        description="Сохранена нестандартная структура. Она не заменяется автоматически."
      />
    )
  }
  const extraGroups = Object.entries(root ?? {}).filter(
    ([key]) => !ITEM_MODIFIER_GROUPS.some((group) => group.key === key)
  )
  return (
    <FieldGroup>
      <Tabs defaultValue="absolute">
        <div className="max-w-full overflow-x-auto pb-1">
          <TabsList className="w-max min-w-full">
            {ITEM_MODIFIER_GROUPS.map((group) => (
              <TabsTrigger key={group.key} value={group.key}>
                {group.label} ({itemNumericLeaves(root?.[group.key]).length})
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {ITEM_MODIFIER_GROUPS.map((group) => {
          const value = root?.[group.key]
          const object = itemObject(value)
          return (
            <TabsContent
              key={group.key}
              value={group.key}
              forceMount
              className="pt-3 data-[state=inactive]:hidden"
            >
              <FieldSet>
                <FieldLegend variant="label">
                  {group.label} · {group.key}
                </FieldLegend>
                <FieldDescription>{group.description}</FieldDescription>
                {value != null && !object ? (
                  <ItemJsonField
                    {...scope}
                    path={[...scope.path, group.key]}
                    value={value}
                    label={`Группа ${group.key}`}
                    onValueChange={(next) =>
                      scope.onValueChange(withItemPath(root, [group.key], next))
                    }
                  />
                ) : (
                  <FieldGroup>
                    {object && Object.keys(object).length ? (
                      <ModifierFields
                        root={root}
                        value={object}
                        path={[group.key]}
                        scope={scope}
                      />
                    ) : (
                      <Empty className="py-4">
                        <EmptyHeader>
                          <EmptyTitle>
                            В этой группе нет характеристик
                          </EmptyTitle>
                          <EmptyDescription>
                            Добавление создаст только выбранную строку,
                            остальные группы останутся прежними.
                          </EmptyDescription>
                        </EmptyHeader>
                      </Empty>
                    )}
                    <AddModifier group={group.key} root={root} scope={scope} />
                  </FieldGroup>
                )}
              </FieldSet>
            </TabsContent>
          )
        })}
      </Tabs>
      {extraGroups.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-muted-foreground">
            Дополнительные группы ({extraGroups.length})
          </summary>
          <FieldGroup className="pt-4">
            {extraGroups.map(([key, value]) => (
              <ItemJsonField
                key={key}
                {...scope}
                path={[...scope.path, key]}
                label={key}
                value={value}
                description={`modifiers.${key} · сохраняется отдельно от числовых характеристик.`}
                onValueChange={(next) =>
                  scope.onValueChange(withItemPath(root, [key], next))
                }
              />
            ))}
          </FieldGroup>
        </details>
      )}
    </FieldGroup>
  )
}
