import { useEffect, useId, useState, type ReactNode } from "react"
import { XIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldContent,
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
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  itemFlag,
  itemFlagEdit,
  itemFlagSupported,
  itemJsonInput,
  itemMembership,
  itemNumberEdit,
  itemNumberInput,
  itemScalar,
  itemText,
  sameItemValue,
} from "./item-editor-model"

export type ItemIssueReporter = (
  path: readonly string[],
  source: unknown,
  message: string | null,
  editorId: string
) => void

export type ItemFieldScope = {
  path: readonly string[]
  value: unknown
  disabled: boolean
  error?: string
  onValueChange: (value: unknown) => void
  onIssueChange: ItemIssueReporter
}

type ScalarFieldProps = ItemFieldScope & {
  label: string
  description?: ReactNode
  placeholder?: string
  nullable?: boolean
  action?: ReactNode
}

type ItemFieldDraft = {
  source: unknown
  text: string
  error: string | null
  asNumber?: boolean
}

function useItemFieldDraft(scope: ItemFieldScope, id: string) {
  const [draft, setDraft] = useState<ItemFieldDraft | null>(null)
  const current =
    draft && sameItemValue(draft.source, scope.value) ? draft : null
  if (draft && !current) setDraft(null)
  const pathKey = JSON.stringify(scope.path)
  const error = current?.error
  const report = scope.onIssueChange
  useEffect(() => {
    if (!error) report(JSON.parse(pathKey) as string[], undefined, null, id)
  }, [error, id, pathKey, report])
  useEffect(
    () => () => report(JSON.parse(pathKey) as string[], undefined, null, id),
    [id, pathKey, report]
  )
  return [current, setDraft] as const
}

function ItemScalarField({
  label,
  description,
  placeholder,
  nullable = true,
  action,
  numeric,
  ...scope
}: ScalarFieldProps & { numeric: boolean }) {
  const id = useId()
  const [current, setDraft] = useItemFieldDraft(scope, id)
  const error = current?.error ?? scope.error
  if (!itemScalar(scope.value)) {
    return <ItemJsonField {...scope} label={label} description={description} />
  }
  return (
    <Field data-disabled={scope.disabled} data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Field orientation="horizontal">
        <Input
          id={id}
          type="text"
          inputMode={numeric ? "decimal" : undefined}
          className="min-w-0 flex-1"
          value={current?.text ?? itemText(scope.value)}
          disabled={scope.disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={description || error ? `${id}-help` : undefined}
          autoComplete="off"
          placeholder={
            placeholder ?? (scope.value == null ? "Не задано" : undefined)
          }
          onChange={(event) => {
            if (scope.disabled) return
            const text = event.target.value
            const asNumber =
              current?.asNumber ?? typeof scope.value === "number"
            const result = numeric
              ? itemNumberInput(text, asNumber)
              : { value: itemNumberEdit(text, asNumber), error: null }
            if (result.error !== null) {
              setDraft({
                source: scope.value,
                text,
                asNumber,
                error: result.error,
              })
              scope.onIssueChange(scope.path, scope.value, result.error, id)
              return
            }
            setDraft({ source: result.value, text, asNumber, error: null })
            scope.onIssueChange(scope.path, scope.value, null, id)
            scope.onValueChange(result.value)
          }}
        />
        {action}
        {nullable && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={scope.disabled || scope.value == null}
            aria-label={`Снять значение «${label}» (null)`}
            title="Снять значение (null)"
            onClick={() => scope.onValueChange(null)}
          >
            <XIcon data-icon="inline-start" />
          </Button>
        )}
      </Field>
      {(description || error) && (
        <FieldContent id={`${id}-help`} className="min-w-0">
          {description && (
            <FieldDescription className="[overflow-wrap:anywhere]">
              {description}
            </FieldDescription>
          )}
          <FieldError>{error}</FieldError>
        </FieldContent>
      )}
      {current?.error && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-fit"
          disabled={scope.disabled}
          onClick={() => {
            setDraft(null)
            scope.onIssueChange(scope.path, scope.value, null, id)
          }}
        >
          Отменить ввод
        </Button>
      )}
    </Field>
  )
}

export function ItemTextField(props: ScalarFieldProps) {
  return <ItemScalarField {...props} numeric={false} />
}

export function ItemNumberField(props: ScalarFieldProps) {
  return <ItemScalarField {...props} numeric />
}

export function ItemDescriptionField({
  label,
  ...scope
}: ItemFieldScope & { label: string }) {
  const id = useId()
  if (scope.value != null && typeof scope.value !== "string") {
    return <ItemJsonField {...scope} label={label} />
  }
  return (
    <Field data-disabled={scope.disabled} data-invalid={Boolean(scope.error)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        id={id}
        rows={4}
        className="min-h-28 resize-y"
        value={itemText(scope.value)}
        disabled={scope.disabled}
        aria-invalid={Boolean(scope.error)}
        placeholder="Текст, который видит игрок"
        onChange={(event) => scope.onValueChange(event.target.value)}
      />
      <FieldError>{scope.error}</FieldError>
    </Field>
  )
}

export function ItemSelectField({
  label,
  description,
  options,
  ...scope
}: ItemFieldScope & {
  label: string
  description?: ReactNode
  options: readonly (readonly [string, string])[]
}) {
  const id = useId()
  if (scope.value != null && typeof scope.value !== "string") {
    return <ItemJsonField {...scope} label={label} description={description} />
  }
  const current = typeof scope.value === "string" ? scope.value : null
  const custom =
    current !== null && !options.some(([value]) => value === current)
  return (
    <Field data-disabled={scope.disabled} data-invalid={Boolean(scope.error)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        value={current === null ? "unset" : `value:${current}`}
        disabled={scope.disabled}
        onValueChange={(value) =>
          scope.onValueChange(
            value === "unset" ? null : value.slice("value:".length)
          )
        }
      >
        <SelectTrigger
          id={id}
          className="w-full"
          aria-invalid={Boolean(scope.error)}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value="unset">Не задано</SelectItem>
            {options.map(([value, title]) => (
              <SelectItem key={value} value={`value:${value}`}>
                {title}
              </SelectItem>
            ))}
            {custom && (
              <SelectItem value={`value:${current}`}>
                {current} (сохранённый код)
              </SelectItem>
            )}
          </SelectGroup>
        </SelectContent>
      </Select>
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{scope.error}</FieldError>
    </Field>
  )
}

export function ItemSwitchField({
  label,
  description,
  ...scope
}: ItemFieldScope & {
  label: string
  description?: ReactNode
}) {
  const id = useId()
  if (!itemFlagSupported(scope.value)) {
    return <ItemJsonField {...scope} label={label} description={description} />
  }
  return (
    <Field
      orientation="horizontal"
      data-disabled={scope.disabled}
      data-invalid={Boolean(scope.error)}
    >
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {description && <FieldDescription>{description}</FieldDescription>}
        <FieldError>{scope.error}</FieldError>
      </FieldContent>
      <Switch
        id={id}
        checked={itemFlag(scope.value)}
        disabled={scope.disabled}
        aria-invalid={Boolean(scope.error)}
        onCheckedChange={(checked) =>
          scope.onValueChange(itemFlagEdit(scope.value, checked))
        }
      />
    </Field>
  )
}

const jsonText = (value: unknown) => JSON.stringify(value, null, 2) ?? ""
const jsonType = (value: unknown) =>
  value === undefined
    ? "нет поля"
    : value === null
      ? "null"
      : Array.isArray(value)
        ? "массив"
        : typeof value === "object"
          ? "объект"
          : typeof value === "string"
            ? "строка"
            : typeof value === "number"
              ? "число"
              : "boolean"

export function ItemJsonField({
  label,
  description,
  validate,
  ...scope
}: ItemFieldScope & {
  label: string
  description?: ReactNode
  validate?: (value: unknown) => string | null
}) {
  const id = useId()
  const [current, setDraft] = useItemFieldDraft(scope, id)
  const error = current?.error ?? scope.error
  return (
    <Field data-disabled={scope.disabled} data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>
        {label}
        <Badge variant="outline">{jsonType(scope.value)}</Badge>
      </FieldLabel>
      <Textarea
        id={id}
        rows={5}
        className="min-h-24 resize-y font-mono"
        value={current?.text ?? jsonText(scope.value)}
        placeholder={
          scope.value === undefined
            ? "Поле отсутствует в attributes"
            : undefined
        }
        disabled={scope.disabled}
        spellCheck={false}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-help`}
        onChange={(event) => {
          if (scope.disabled) return
          const text = event.target.value
          const result = itemJsonInput(text)
          const message = result.error ?? validate?.(result.value) ?? null
          if (message) {
            setDraft({ source: scope.value, text, error: message })
            scope.onIssueChange(scope.path, scope.value, message, id)
          } else {
            setDraft({ source: result.value, text, error: null })
            scope.onIssueChange(scope.path, scope.value, null, id)
            scope.onValueChange(result.value)
          }
        }}
      />
      <FieldContent id={`${id}-help`}>
        <FieldDescription className="[overflow-wrap:anywhere]">
          {description ??
            "Редактируется только это поле; остальные JSON-значения сохраняются."}
        </FieldDescription>
        <FieldError>{error}</FieldError>
      </FieldContent>
      {current?.error && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-fit"
          disabled={scope.disabled}
          onClick={() => {
            setDraft(null)
            scope.onIssueChange(scope.path, scope.value, null, id)
          }}
        >
          Отменить ввод
        </Button>
      )}
    </Field>
  )
}

export function ItemChoiceList({
  label,
  choices,
  description,
  ...scope
}: ItemFieldScope & {
  label: string
  choices: readonly (readonly [string, string])[]
  description?: ReactNode
}) {
  const id = useId()
  if (scope.value != null && !Array.isArray(scope.value)) {
    return <ItemJsonField {...scope} label={label} description={description} />
  }
  const values: unknown[] = Array.isArray(scope.value) ? scope.value : []
  const extra = values.filter(
    (value) => !choices.some(([code]) => code === value)
  )
  return (
    <FieldSet>
      <FieldLegend variant="label">{label}</FieldLegend>
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldGroup className="grid grid-cols-2 gap-3" data-slot="checkbox-group">
        {choices.map(([value, title]) => (
          <Field
            key={value}
            orientation="horizontal"
            data-disabled={scope.disabled}
          >
            <Checkbox
              id={`${id}-${value}`}
              disabled={scope.disabled}
              checked={values.includes(value)}
              onCheckedChange={(checked) =>
                scope.onValueChange(
                  itemMembership(scope.value, value, checked === true)
                )
              }
            />
            <FieldLabel htmlFor={`${id}-${value}`}>{title}</FieldLabel>
          </Field>
        ))}
      </FieldGroup>
      {extra.length > 0 && (
        <FieldDescription>
          Ещё {extra.length} неизвестных элементов: они сохраняются при выборе
          классов и слотов.
        </FieldDescription>
      )}
      <FieldError>{scope.error}</FieldError>
    </FieldSet>
  )
}
