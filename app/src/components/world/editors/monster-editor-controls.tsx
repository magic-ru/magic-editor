import {
  createContext,
  useContext,
  useId,
  useState,
  type ReactNode,
} from "react"
import { ArrowUpRight, ImageOff, Info, Plus, Search } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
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
import type { EntityEditorProps } from "@/components/world/entity-editor-types"
import { boundsOf, graficUrl, modelFile } from "@/lib/assets"
import type { CatalogLink, CatalogRecord } from "@/lib/catalog-api"
import { cn } from "@/lib/utils"
import { monsterLinkKey, useMonsterSearch } from "./monster-editor-lookups"
import {
  monsterColumn,
  monsterEditedFlag,
  monsterEditedNumber,
  monsterHas,
  monsterNumber,
  monsterObject,
  monsterText,
  monsterValue,
  type MonsterPath,
} from "./monster-editor-model"

export type MonsterEditorState = Pick<
  EntityEditorProps,
  "attributes" | "effective" | "disabled" | "onNavigate"
> & {
  change: (path: MonsterPath, value: unknown) => void
  remove: (path: MonsterPath) => void
  records: Record<string, CatalogRecord>
  lookupErrors: Record<string, string>
  lookupBusy: boolean
}

export const MonsterEditorContext = createContext<MonsterEditorState | null>(
  null
)

export function useMonsterEditor() {
  const editor = useContext(MonsterEditorContext)
  if (!editor) throw new Error("MonsterEditorContext отсутствует")
  return editor
}

export function MonsterSection({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <FieldSet className="min-w-0">
      <FieldLegend>{title}</FieldLegend>
      {description && <FieldDescription>{description}</FieldDescription>}
      {children}
    </FieldSet>
  )
}

const valueType = (value: unknown) =>
  value === null
    ? "null"
    : Array.isArray(value)
      ? "массив"
      : typeof value === "object"
        ? "объект"
        : typeof value === "string"
          ? "строка"
          : typeof value === "number"
            ? "число"
            : typeof value === "boolean"
              ? "boolean"
              : "не задано"
const originalValue = (value: unknown) =>
  value === undefined ? "не задано" : JSON.stringify(value, null, 2)

export function MonsterOriginal({
  value,
  title = "Исходное значение",
}: {
  value: unknown
  title?: string
}) {
  return (
    <details className="max-w-full min-w-0 text-sm">
      <summary className="cursor-pointer break-all text-muted-foreground">
        {title} · {valueType(value)}
      </summary>
      <code className="mt-2 block max-h-48 overflow-auto rounded-md border p-2 text-xs break-all whitespace-pre-wrap">
        {originalValue(value)}
      </code>
    </details>
  )
}

export function MonsterUnsupported({
  value,
  title,
  description,
}: {
  value: unknown
  title: string
  description?: string
}) {
  return (
    <Alert>
      <Info />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="min-w-0">
        <p>
          {description ??
            "Этот формат не поддерживается игровыми полями. Значение и его JSON-тип сохраняются без преобразования."}
        </p>
        <MonsterOriginal value={value} />
      </AlertDescription>
    </Alert>
  )
}

export function MonsterExtraFields({
  object,
  known,
  title = "Дополнительные параметры",
}: {
  object: unknown
  known: string[]
  title?: string
}) {
  const entries = Object.entries(monsterObject(object) ?? {}).filter(
    ([key]) => !known.includes(key)
  )
  if (!entries.length) return null
  return (
    <details className="max-w-full min-w-0 text-sm">
      <summary className="cursor-pointer break-all text-muted-foreground">
        {title} ({entries.length}) · сохраняются без изменений
      </summary>
      <dl className="mt-3 flex flex-col gap-3">
        {entries.map(([key, value]) => (
          <div key={key} className="min-w-0">
            <dt className="mb-1 font-mono text-xs break-all">{key}</dt>
            <dd>
              <MonsterOriginal value={value} />
            </dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

export function MonsterField({
  path,
  label,
  help,
  placeholder,
  numeric = false,
  column = false,
  readOnly = false,
  min,
  max,
  integer = false,
}: {
  path: MonsterPath
  label: string
  help?: string
  placeholder?: string
  numeric?: boolean
  column?: boolean
  readOnly?: boolean
  min?: number
  max?: number
  integer?: boolean
}) {
  const editor = useMonsterEditor()
  const id = useId()
  const value =
    column && path.length === 1
      ? monsterColumn(editor.attributes, editor.effective, String(path[0]))
      : monsterValue(editor.attributes, path)
  const [numberEdit, setNumberEdit] = useState<{
    value: unknown
    text: string
    stringValue: boolean
    path: string
  } | null>(null)
  const pathKey = JSON.stringify(path)
  const currentEdit =
    numeric &&
    numberEdit?.path === pathKey &&
    Object.is(numberEdit.value, value)
      ? numberEdit
      : null
  const scalar =
    value === undefined ||
    value === null ||
    typeof value === "string" ||
    typeof value === "number"
  const number = monsterNumber(value)
  const invalid =
    numeric &&
    scalar &&
    value !== undefined &&
    value !== null &&
    (number === null ||
      (min !== undefined && number < min) ||
      (max !== undefined && number > max) ||
      (integer && !Number.isInteger(number)))
  const present = monsterValue(editor.attributes, path) !== undefined
  return (
    <Field
      data-invalid={invalid || undefined}
      data-disabled={editor.disabled || readOnly || !scalar || undefined}
    >
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {scalar ? (
        <Input
          id={id}
          value={currentEdit?.text ?? monsterText(value)}
          inputMode={numeric ? "decimal" : undefined}
          readOnly={readOnly}
          disabled={editor.disabled || readOnly}
          aria-invalid={invalid || undefined}
          placeholder={
            value === null ? "null — не задано" : (placeholder ?? "Не задано")
          }
          onChange={(event) => {
            if (readOnly || editor.disabled) return
            const text = event.target.value
            if (!numeric) {
              editor.change(path, text)
              return
            }
            const stringValue =
              currentEdit?.stringValue ?? typeof value === "string"
            const next = monsterEditedNumber(text, stringValue ? "" : 0)
            setNumberEdit({ value: next, text, stringValue, path: pathKey })
            editor.change(path, next)
          }}
          onBlur={
            numeric
              ? () => {
                  if (monsterNumber(value) !== null) setNumberEdit(null)
                }
              : undefined
          }
        />
      ) : (
        <MonsterUnsupported
          title={`Нестандартный формат: ${path.join(".")}`}
          value={value}
        />
      )}
      {help && <FieldDescription>{help}</FieldDescription>}
      {value === null && !readOnly && (
        <FieldDescription>
          null сохранён; изменение поля задаст явное значение.
        </FieldDescription>
      )}
      {invalid && (
        <FieldError>
          {number === null
            ? "Введите число. Пустое значение не равно 0."
            : `Требуется ${integer ? "целое " : ""}число${min !== undefined ? ` от ${min}` : ""}${max !== undefined ? ` до ${max}` : ""}.`}
        </FieldError>
      )}
      {!readOnly && path.length > 1 && scalar && present && (
        <div className="flex">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={editor.disabled}
            onClick={() => editor.remove(path)}
          >
            Убрать переопределение
          </Button>
        </div>
      )}
    </Field>
  )
}

export function MonsterSelectField({
  path,
  label,
  options,
  help,
  placeholder,
}: {
  path: MonsterPath
  label: string
  options: { value: string; label: string }[]
  help?: string
  placeholder?: string
}) {
  const editor = useMonsterEditor()
  const id = useId()
  const value = monsterValue(editor.attributes, path)
  const scalar =
    value === undefined || value === null || typeof value === "string"
  const text = monsterText(value)
  const choices =
    text && !options.some((option) => option.value === text)
      ? [{ value: text, label: `${text} · сохранённое значение` }, ...options]
      : options
  return (
    <Field data-disabled={editor.disabled || !scalar || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {scalar ? (
        <Select
          value={text}
          disabled={editor.disabled}
          onValueChange={(next) => {
            if (!editor.disabled) editor.change(path, next)
          }}
        >
          <SelectTrigger id={id} className="w-full min-w-0">
            <SelectValue
              className="min-w-0 flex-1"
              placeholder={
                value === null
                  ? "null — сохранён"
                  : (placeholder ?? "Не задано")
              }
            />
          </SelectTrigger>
          <SelectContent
            className="w-(--radix-select-trigger-width) max-w-[calc(100vw-2rem)]"
            position="popper"
          >
            <SelectGroup>
              {choices.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  <span className="min-w-0 truncate">{option.label}</span>
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      ) : (
        <MonsterUnsupported
          title={`Нестандартный формат: ${path.join(".")}`}
          value={value}
        />
      )}
      {help && <FieldDescription>{help}</FieldDescription>}
      {path.length > 1 && value !== undefined && scalar && (
        <div className="flex">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={editor.disabled}
            onClick={() => editor.remove(path)}
          >
            Убрать переопределение
          </Button>
        </div>
      )}
    </Field>
  )
}

export function MonsterFlag({
  field,
  label,
  description,
  readOnly = false,
}: {
  field: string
  label: string
  description: string
  readOnly?: boolean
}) {
  const editor = useMonsterEditor()
  const id = useId()
  const value = editor.attributes[field]
  const supported =
    value === undefined ||
    value === null ||
    value === 0 ||
    value === 1 ||
    value === "0" ||
    value === "1" ||
    typeof value === "boolean"
  return (
    <Field
      orientation="horizontal"
      data-disabled={editor.disabled || readOnly || !supported || undefined}
    >
      {supported && (
        <Switch
          id={id}
          disabled={editor.disabled || readOnly}
          checked={value === 1 || value === "1" || value === true}
          onCheckedChange={(enabled) => {
            if (!readOnly && !editor.disabled)
              editor.change([field], monsterEditedFlag(enabled, value))
          }}
        />
      )}
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <FieldDescription>{description}</FieldDescription>
        {supported ? (
          <div className="flex items-center gap-2">
            <Badge variant="outline">
              {field}:{" "}
              {value === undefined
                ? "схема: 0"
                : value === null
                  ? "null"
                  : String(value)}
            </Badge>
          </div>
        ) : (
          <MonsterUnsupported
            title={`Нестандартный флаг ${field}`}
            value={value}
          />
        )}
      </FieldContent>
    </Field>
  )
}

export const MONSTER_TABLE_LABELS: Record<string, string> = {
  abilities: "Способность",
  perks: "Перк",
  loot_groups: "Группа добычи",
  traits: "Склонность",
  effects: "Эффект",
  ability_modifiers: "Модификатор способности",
  quests: "Квест",
  items: "Предмет",
}

export function MonsterLinkButton({
  link,
  label,
}: {
  link: CatalogLink
  label?: string
}) {
  const editor = useMonsterEditor()
  const record = editor.records[monsterLinkKey(link)]
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      className="max-w-full min-w-0 shrink"
      disabled={!link.id.trim()}
      onClick={() => {
        if (link.id.trim())
          editor.onNavigate({ table: link.table, id: link.id })
      }}
      title={`${label ?? record?.name ?? ""} · ${monsterHas(MONSTER_TABLE_LABELS, link.table) ? MONSTER_TABLE_LABELS[link.table] : link.table} #${link.id}`}
    >
      <span className="max-w-64 min-w-0 truncate">
        {label ?? record?.name ?? `#${link.id}`}
      </span>
      <ArrowUpRight data-icon="inline-end" />
    </Button>
  )
}

export function MonsterLookupStatus({ link }: { link: CatalogLink }) {
  const editor = useMonsterEditor()
  const key = monsterLinkKey(link)
  if (editor.lookupErrors[key])
    return (
      <FieldDescription>
        Название не загружено: {editor.lookupErrors[key]}
      </FieldDescription>
    )
  if (!editor.records[key] && editor.lookupBusy)
    return <FieldDescription>Загрузка связанной записи…</FieldDescription>
  return null
}

export function MonsterCatalogPicker({
  table,
  title,
  occupied = [],
  onPick,
  onClose,
}: {
  table: string
  title: string
  occupied?: string[]
  onPick: (id: string) => void
  onClose: () => void
}) {
  const { disabled } = useMonsterEditor()
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState("")
  const search = useMonsterSearch(table, query, !disabled)
  const queryId = useId()
  const selectId = useId()
  const text = query.trim()
  const manualId =
    table === "traits"
      ? /^[a-z][a-z\d_]*$/i.test(text)
        ? text
        : ""
      : /^\d+$/.test(text) &&
          Number.isSafeInteger(Number(text)) &&
          Number(text) > 0
        ? text
        : ""
  const candidate = selected || manualId
  const isOccupied = (id: string) =>
    occupied.some(
      (entry) =>
        entry === id || (table !== "traits" && Number(entry) === Number(id))
    )
  const duplicate = !!candidate && isOccupied(candidate)
  const invalid = !!text && !candidate && !search.busy && !search.rows.length
  return (
    <FieldSet className="rounded-lg border p-3">
      <FieldLegend variant="label">{title}</FieldLegend>
      <FieldDescription>
        Связь с существующей записью каталога; создание сущности здесь
        недоступно.
      </FieldDescription>
      <FieldGroup className="grid grid-cols-1 gap-3 @sm/monster-editor:grid-cols-2">
        <Field
          data-disabled={disabled || undefined}
          data-invalid={invalid || undefined}
        >
          <FieldLabel htmlFor={queryId}>Название или ID</FieldLabel>
          <Input
            id={queryId}
            value={query}
            disabled={disabled}
            aria-invalid={invalid || undefined}
            onChange={(event) => {
              setQuery(event.target.value)
              setSelected("")
            }}
            placeholder="Поиск в каталоге…"
          />
          {invalid && (
            <FieldError>Выберите запись или укажите корректный ID.</FieldError>
          )}
        </Field>
        <Field
          data-disabled={
            disabled || search.busy || !search.rows.length || undefined
          }
        >
          <FieldLabel htmlFor={selectId}>Запись каталога</FieldLabel>
          <Select
            value={selected}
            disabled={disabled || search.busy || !search.rows.length}
            onValueChange={setSelected}
          >
            <SelectTrigger id={selectId} className="w-full min-w-0">
              <SelectValue
                className="min-w-0 flex-1"
                placeholder={search.busy ? "Поиск…" : "Выберите запись"}
              />
            </SelectTrigger>
            <SelectContent
              className="w-(--radix-select-trigger-width) max-w-[calc(100vw-2rem)]"
              position="popper"
            >
              <SelectGroup>
                {search.rows.map((row) => (
                  <SelectItem
                    key={row.id}
                    value={row.id}
                    disabled={isOccupied(row.id)}
                  >
                    <span className="min-w-0 truncate">
                      #{row.id} · {row.name || row.id}
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {search.total > search.rows.length && (
            <FieldDescription>
              Показаны первые {search.rows.length} из {search.total}; уточните
              поиск.
            </FieldDescription>
          )}
        </Field>
      </FieldGroup>
      {search.error && (
        <Alert>
          <Search />
          <AlertTitle>Поиск недоступен</AlertTitle>
          <AlertDescription>
            {search.error}. Можно указать известный ID вручную.
          </AlertDescription>
        </Alert>
      )}
      {duplicate && <FieldError>Такая запись уже есть в списке.</FieldError>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-w-full min-w-0"
          title={candidate ? `Применить #${candidate}` : undefined}
          disabled={disabled || !candidate || duplicate}
          onClick={() => {
            if (!disabled && candidate && !duplicate) {
              onPick(candidate)
              onClose()
            }
          }}
        >
          <Plus data-icon="inline-start" />
          <span className="min-w-0 truncate">
            {candidate ? `Применить #${candidate}` : "Применить"}
          </span>
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Закрыть подбор
        </Button>
      </div>
    </FieldSet>
  )
}

export function resolveMonsterSprite(model: string, icon = false) {
  const iconFile =
    icon && model && !model.includes(".")
      ? [`.png`, `.svg`, `_enabled.png`, `_enabled.svg`]
          .map((extension) => `abilities/bitmaps/${model}${extension}`)
          .find((candidate) => boundsOf(candidate))
      : null
  const resolved = iconFile ?? modelFile(model)
  return resolved &&
    (icon ||
      !/^(?:items|avatarsitems|itemicons|abilities|avatars)\//.test(resolved))
    ? resolved
    : null
}

export function MonsterSprite({
  model,
  name,
  icon = false,
}: {
  model: string
  name: string
  icon?: boolean
}) {
  const file = resolveMonsterSprite(model, icon)
  const [failedFile, setFailedFile] = useState<string | null>(null)
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      {file && failedFile !== file ? (
        <div
          className={cn(
            "flex items-center justify-center border",
            icon ? "size-12 rounded-md" : "h-44 rounded-lg bg-muted/30 p-3"
          )}
        >
          <img
            key={file}
            src={graficUrl(file)}
            alt={`${name} · ${model}`}
            className="max-h-full max-w-full object-contain"
            onError={() => setFailedFile(file)}
          />
        </div>
      ) : icon ? (
        <span
          className="flex size-12 items-center justify-center rounded-md border text-muted-foreground"
          title={`${name}: спрайт «${model || "не задан"}» недоступен`}
        >
          <ImageOff className="size-5" aria-hidden="true" />
        </span>
      ) : (
        <Empty className="min-h-44 border p-3">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ImageOff />
            </EmptyMedia>
            <EmptyTitle>Спрайт недоступен</EmptyTitle>
            <EmptyDescription className="break-all">
              {model || "Модель не задана"}
              <br />
              {file
                ? "Не удалось загрузить файл."
                : "В manifest нет подходящего спрайта модели."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {!icon && (
        <figcaption className="font-mono text-xs break-all text-muted-foreground">
          {file ?? (model || "Модель не задана")}
        </figcaption>
      )}
    </figure>
  )
}
