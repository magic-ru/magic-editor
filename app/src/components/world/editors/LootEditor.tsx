import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from "react"
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Info,
  Package,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
} from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
import { graficUrl } from "@/lib/assets"
import {
  catalogRecord,
  catalogRows,
  type CatalogLink,
  type CatalogRecord,
  type CatalogRow,
} from "@/lib/catalog-api"
import type {
  EntityAttributes,
  EntityEditorProps,
} from "../entity-editor-types"
import {
  lootAppendRow,
  lootDisplay,
  lootEditedNumber,
  lootGroupFields,
  lootHas,
  lootIconFile,
  lootIdField,
  lootMoveRow,
  lootNewRow,
  lootNumber,
  lootNumberDraftText,
  lootNumberStorage,
  lootObject,
  lootPatchRow,
  lootPickerIsCurrent,
  lootPickerSnapshot,
  lootReferenceId,
  lootRemoveRow,
  lootRowFields,
  lootSelectedId,
  lootSet,
  lootText,
  lootTrackRows,
  lootUnsetRowField,
  lootValidate,
  lootValue,
  lootWeights,
  type LootCollection,
  type LootIssue,
  type LootNumberDraft,
  type LootPickerSnapshot,
} from "./loot-editor-model"

type ReferenceState =
  | { status: "loading" }
  | { status: "ready"; record: CatalogRecord }
  | { status: "missing" | "error"; message: string }
type ReferenceMap = Record<string, ReferenceState>
const referenceKey = (table: string, id: string) => `${table}/${id}`
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error)
const missingError = (message: string) =>
  /не найдено|not found|notfound|404/i.test(message)
const catalogValue = (record: CatalogRow, field: string) =>
  lootValue(record.attributes ?? {}, record.effective, field)
const catalogName = (record: CatalogRow) =>
  lootText(catalogValue(record, "name")) || record.name || record.id
const rowCount = (value: unknown) => (Array.isArray(value) ? value.length : 0)

function useLootReferences(requestKey: string) {
  const cache = useRef(new Map<string, ReferenceState>())
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; refs: ReferenceMap }>({
    key: "",
    refs: {},
  })
  useEffect(() => {
    let live = true
    const requests = JSON.parse(requestKey) as CatalogLink[]
    const refs: ReferenceMap = {}
    const pending = requests.filter(({ table, id }) => {
      const key = referenceKey(table, id)
      refs[key] = cache.current.get(key) ?? { status: "loading" }
      return !cache.current.has(key)
    })
    const timer = setTimeout(async () => {
      if (!live) return
      setResult({ key: requestKey, refs: { ...refs } })
      let cursor = 0
      await Promise.all(
        Array.from({ length: Math.min(6, pending.length) }, async () => {
          while (live && cursor < pending.length) {
            const { table, id } = pending[cursor++]
            const key = referenceKey(table, id)
            let state: ReferenceState
            try {
              const record = await catalogRecord(table, id)
              state = { status: "ready", record }
            } catch (error) {
              const message = errorText(error)
              state = {
                status: missingError(message) ? "missing" : "error",
                message,
              }
            }
            if (!live) return
            cache.current.set(key, state)
            refs[key] = state
            setResult({ key: requestKey, refs: { ...refs } })
          }
        })
      )
    }, 180)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [requestKey, attempt])
  return {
    refs: result.key === requestKey ? result.refs : {},
    retry: () => {
      cache.current.clear()
      setResult({ key: "", refs: {} })
      setAttempt((value) => value + 1)
    },
  }
}

function LootImage({ file }: { file: string | null }) {
  const [failed, setFailed] = useState(false)
  return file && !failed ? (
    <img
      src={graficUrl(file)}
      alt=""
      loading="lazy"
      className="size-11 shrink-0 object-contain [image-rendering:pixelated]"
      onError={() => setFailed(true)}
    />
  ) : (
    <span
      className="flex size-11 shrink-0 items-center justify-center rounded-md border bg-muted text-muted-foreground"
      title={
        failed
          ? "Файл иконки недоступен"
          : "Поддерживаемая PNG-иконка не задана или ещё не загружена"
      }
      aria-hidden="true"
    >
      <Package />
    </span>
  )
}

function LootItemIcon({ icon }: { icon: unknown }) {
  const file = lootIconFile(icon)
  return <LootImage key={file ?? "missing"} file={file} />
}

function LootReference({
  table,
  value,
  refs,
  onNavigate,
  icon = false,
}: {
  table: string
  value: unknown
  refs: ReferenceMap
  onNavigate: (link: CatalogLink) => void
  icon?: boolean
}) {
  const id = lootReferenceId(value)
  const state = id ? refs[referenceKey(table, id)] : undefined
  const record = state?.status === "ready" ? state.record : null
  return (
    <div className="flex max-w-full min-w-0 flex-1 items-start gap-3">
      {icon && (
        <LootItemIcon icon={record ? catalogValue(record, "icon") : null} />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {id ? (
          <Button
            type="button"
            variant="link"
            className="h-auto max-w-full justify-start px-0"
            disabled={state?.status === "missing"}
            onClick={() => onNavigate({ table, id })}
          >
            <span className="truncate">
              {record
                ? catalogName(record)
                : `${table === "items" ? "Предмет" : "Группа"} #${id}`}
            </span>
            <ArrowUpRight data-icon="inline-end" />
          </Button>
        ) : (
          <span className="text-sm text-muted-foreground">
            {value == null ? "Ссылка не задана" : "Некорректный ID"}
          </span>
        )}
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {id && <span>#{id}</span>}
          {record && (
            <Badge variant={record.draft ? "secondary" : "outline"}>
              {record.draft ? "черновик каталога" : "источник"}
            </Badge>
          )}
          {id && (!state || state.status === "loading") && (
            <span role="status">Проверяем ссылку…</span>
          )}
          {state?.status === "missing" && (
            <Badge variant="outline">нет в каталоге</Badge>
          )}
          {state?.status === "error" && (
            <span className="min-w-0 break-words">
              Ссылка не проверена: {state.message}
            </span>
          )}
          {record?.jsonError && (
            <span>JSON записи не разобран; показаны доступные колонки.</span>
          )}
        </div>
        {state?.status === "missing" && (
          <span className="text-xs break-words text-muted-foreground">
            {state.message}. ID сохранён, ссылка не удаляется автоматически.
          </span>
        )}
      </div>
    </div>
  )
}

type PickerResult = {
  key: string
  rows: CatalogRow[]
  total: number
  error: string
}
function LootCatalogPicker({
  table,
  open,
  disabled,
  onClose,
  onSelect,
  title,
}: {
  table: "items" | "loot_groups"
  open: boolean
  disabled: boolean
  onClose: () => void
  onSelect: (row: CatalogRow) => void
  title: string
}) {
  const inputId = useId()
  const [query, setQuery] = useState("")
  const [offset, setOffset] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<PickerResult | null>(null)
  const key = JSON.stringify([table, query, offset, attempt, open && !disabled])
  useEffect(() => {
    if (!open || disabled) return
    let live = true
    const timer = setTimeout(async () => {
      const exactId = offset === 0 ? lootReferenceId(query) : null
      const [list, exact] = await Promise.allSettled([
        catalogRows(table, query, offset, 12),
        exactId ? catalogRecord(table, exactId) : Promise.resolve(null),
      ])
      if (!live) return
      const rows = list.status === "fulfilled" ? list.value.rows.slice() : []
      if (
        exact.status === "fulfilled" &&
        exact.value &&
        !rows.some((row) => row.id === exact.value?.id)
      )
        rows.unshift(exact.value)
      setResult({
        key,
        rows,
        total: list.status === "fulfilled" ? list.value.total : rows.length,
        error: list.status === "rejected" ? errorText(list.reason) : "",
      })
    }, 200)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [table, query, offset, key, open, disabled])
  const current = result?.key === key ? result : null
  return (
    <Dialog
      open={open && !disabled}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent className="w-[calc(100%-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Поиск по названию или ID. Выбор меняет только ссылку в текущем
            attributes, не саму запись каталога.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={inputId}>Название или ID</FieldLabel>
            <Input
              id={inputId}
              value={query}
              autoComplete="off"
              placeholder={
                table === "items"
                  ? "Чешуйчатый жилет, 251…"
                  : "ny_hc_chest, 378…"
              }
              onChange={(event) => {
                setQuery(event.target.value)
                setOffset(0)
              }}
            />
          </Field>
        </FieldGroup>
        {!current ? (
          <p role="status" className="text-sm text-muted-foreground">
            Поиск в каталоге…
          </p>
        ) : (
          <>
            {current.error && (
              <Alert>
                <AlertTitle>Поиск недоступен</AlertTitle>
                <AlertDescription>
                  {current.error}
                  {current.rows.length
                    ? " Точная ссылка по ID найдена отдельно."
                    : ""}
                </AlertDescription>
              </Alert>
            )}
            {current.rows.length ? (
              <ul
                className="flex max-h-80 min-h-0 flex-col gap-1 overflow-y-auto"
                aria-label="Результаты поиска"
              >
                {current.rows.map((row) => (
                  <li key={row.id}>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-auto w-full justify-start gap-3 px-2 py-2"
                      disabled={disabled || !open}
                      onClick={() => {
                        if (open && !disabled && current.key === key)
                          onSelect(row)
                      }}
                    >
                      {table === "items" && (
                        <LootItemIcon icon={catalogValue(row, "icon")} />
                      )}
                      <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                        <span className="max-w-full truncate">
                          {catalogName(row)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          #{row.id}
                          {row.jsonError ? " · JSON не разобран" : ""}
                        </span>
                      </span>
                      <Badge variant={row.draft ? "secondary" : "outline"}>
                        {row.draft ? "черновик" : "источник"}
                      </Badge>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              !current.error && (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>Ничего не найдено</EmptyTitle>
                    <EmptyDescription>
                      Измените запрос или введите точный ID. Новые сущности
                      здесь не создаются.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                Найдено в списке: {current.total}
              </span>
              <div className="flex gap-2">
                {current.error && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAttempt((value) => value + 1)}
                  >
                    Повторить
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - 12))}
                >
                  Назад
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={offset + 12 >= current.total || !!current.error}
                  onClick={() => setOffset(offset + 12)}
                >
                  Дальше
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function LootUnknownProperties({
  value,
  known,
  label = "Дополнительные свойства",
}: {
  value: EntityAttributes
  known: Set<string>
  label?: string
}) {
  const entries = Object.entries(value).filter(([key]) => !known.has(key))
  if (!entries.length) return null
  return (
    <details className="min-w-0 text-sm">
      <summary className="cursor-pointer text-muted-foreground">
        {label} ({entries.length}) · сохраняются без изменений
      </summary>
      <dl className="mt-3 flex flex-col gap-3">
        {entries.map(([key, item]) => (
          <div key={key} className="min-w-0">
            <dt className="font-mono text-xs break-all">{key}</dt>
            <dd className="mt-1">
              <pre className="max-h-48 overflow-auto rounded-md border p-2 text-xs break-all whitespace-pre-wrap">
                {lootDisplay(item)}
              </pre>
            </dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

function useLootNumberInput(
  value: unknown,
  disabled: boolean,
  onChange: (value: unknown) => void
) {
  const storage = useRef(lootNumberStorage(value))
  const [draft, setDraft] = useState<LootNumberDraft | null>(null)
  if (draft && (disabled || !Object.is(value, draft.value))) setDraft(null)
  return {
    value: disabled ? lootText(value) : lootNumberDraftText(value, draft),
    onFocus: () => {
      if (lootNumber(value) !== null) storage.current = lootNumberStorage(value)
    },
    onBlur: () => setDraft(null),
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      if (disabled) return
      const text = event.target.value
      const next = lootEditedNumber(text, storage.current)
      setDraft({ text, value: next })
      onChange(next)
    },
  }
}

function LootNumberField({
  id,
  label,
  value,
  disabled,
  optional = false,
  error,
  description,
  onChange,
  onUnset,
}: {
  id: string
  label: string
  value: unknown
  disabled: boolean
  optional?: boolean
  error?: string
  description?: ReactNode
  onChange: (value: unknown) => void
  onUnset?: () => void
}) {
  const supported =
    value == null || typeof value === "string" || typeof value === "number"
  const input = useLootNumberInput(value, disabled || !supported, onChange)
  return (
    <Field
      className="min-w-0"
      data-invalid={!!error}
      data-disabled={disabled || (!supported && !onUnset)}
    >
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        {...input}
        aria-invalid={!!error}
        disabled={disabled || !supported}
        placeholder={
          value === null
            ? "null · не задано"
            : value === undefined
              ? "поле отсутствует"
              : "число"
        }
      />
      {!supported && (
        <pre className="max-h-24 overflow-auto text-xs break-all whitespace-pre-wrap">
          {lootDisplay(value)}
        </pre>
      )}
      {optional && (supported || onUnset) && (
        <div className="flex flex-wrap gap-1">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={disabled || value === null}
            aria-label={`${label}: записать null`}
            onClick={() => {
              if (!disabled) onChange(null)
            }}
          >
            null
          </Button>
          {onUnset && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={disabled}
              aria-label={`${label}: убрать поле`}
              onClick={() => {
                if (!disabled) onUnset()
              }}
            >
              Убрать поле
            </Button>
          )}
        </div>
      )}
      {description && <FieldDescription>{description}</FieldDescription>}
      {error && <FieldError>{error}</FieldError>}
    </Field>
  )
}

function LootIdField({
  id,
  label,
  value,
  disabled,
  error,
  optional,
  description,
  onChange,
  onPick,
}: {
  id: string
  label: string
  value: unknown
  disabled: boolean
  error?: string
  optional?: boolean
  description?: ReactNode
  onChange: (value: unknown) => void
  onPick: () => void
}) {
  const supported =
    value == null || typeof value === "number" || typeof value === "string"
  const input = useLootNumberInput(value, disabled || !supported, onChange)
  return (
    <Field
      className="min-w-0"
      data-invalid={!!error}
      data-disabled={disabled || !supported}
    >
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          inputMode="numeric"
          {...input}
          disabled={disabled || !supported}
          aria-invalid={!!error}
          autoComplete="off"
          placeholder={value === null ? "null" : "ID"}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={disabled || !supported}
          aria-label={`Найти: ${label}`}
          title="Выбрать из каталога"
          onClick={() => {
            if (!disabled && supported) onPick()
          }}
        >
          <Search data-icon="inline-start" />
        </Button>
      </div>
      {!supported && (
        <pre className="max-h-24 overflow-auto text-xs break-all whitespace-pre-wrap">
          {lootDisplay(value)}
        </pre>
      )}
      {optional && supported && (
        <div className="flex flex-wrap gap-1">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={disabled || value === null}
            onClick={() => {
              if (!disabled) onChange(null)
            }}
          >
            Записать null в JSON
          </Button>
        </div>
      )}
      {description && <FieldDescription>{description}</FieldDescription>}
      {error && <FieldError>{error}</FieldError>}
    </Field>
  )
}

function LootReadOnly({
  id,
  label,
  value,
  description,
}: {
  id: string
  label: string
  value: unknown
  description?: ReactNode
}) {
  const simple =
    value == null || typeof value === "string" || typeof value === "number"
  return (
    <Field className="min-w-0">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {simple ? (
        <Input
          id={id}
          readOnly
          value={lootText(value)}
          placeholder={value === null ? "null" : "поле отсутствует"}
        />
      ) : (
        <pre
          id={id}
          className="max-h-32 overflow-auto text-xs break-all whitespace-pre-wrap"
        >
          {lootDisplay(value)}
        </pre>
      )}
      {description && <FieldDescription>{description}</FieldDescription>}
    </Field>
  )
}

function LootCollectionEditor({
  field,
  attributes,
  effective,
  disabled,
  onChange,
  onNavigate,
  refs,
  errors,
}: {
  field: LootCollection
  attributes: EntityAttributes
  effective: EntityAttributes
  disabled: boolean
  onChange: (value: EntityAttributes) => void
  onNavigate: (link: CatalogLink) => void
  refs: ReferenceMap
  errors: LootIssue[]
}) {
  const prefix = useId()
  const value = lootValue(attributes, effective, field)
  const [tracked, setTracked] = useState(() => lootTrackRows(undefined, value))
  const current =
    tracked.source === value ? tracked : lootTrackRows(tracked, value)
  if (current !== tracked) setTracked(current)
  const [page, setPage] = useState(0)
  const [picker, setPicker] = useState<
    (LootPickerSnapshot & { key: number | "add" }) | null
  >(null)
  const pickerCurrent = lootPickerIsCurrent(picker, value, disabled)
  if (picker && !pickerCurrent) setPicker(null)
  const [filter, setFilter] = useState("")
  const idField = lootIdField(field)
  const table = field === "subitems" ? "items" : "loot_groups"
  const weights = lootWeights(value)
  const supported = value == null || Array.isArray(value)
  const openPicker = (key: number | "add") => {
    if (!disabled && supported) setPicker({ ...lootPickerSnapshot(value), key })
  }
  const query = filter.trim().toLocaleLowerCase()
  const matching = current.rows
    .map((entry, index) => ({ ...entry, index }))
    .filter(({ value: raw }) => {
      if (!query) return true
      const row = lootObject(raw)
      const id = row ? lootReferenceId(row[idField]) : null
      const state = id ? refs[referenceKey(table, id)] : null
      return `${row ? lootText(row[idField]) : lootDisplay(raw)} ${state?.status === "ready" ? catalogName(state.record) : ""}`
        .toLocaleLowerCase()
        .includes(query)
    })
  const pages = Math.max(1, Math.ceil(matching.length / 12))
  const safePage = Math.min(page, pages - 1)
  const visible = matching.slice(safePage * 12, (safePage + 1) * 12)
  const issueAt = (path: string) =>
    errors.find((issue) => issue.path === path)?.message
  const change = (next: EntityAttributes) => {
    if (!disabled && next !== attributes) onChange(next)
  }
  return (
    <FieldSet className="min-w-0">
      <FieldLegend>
        {field === "subitems" ? "Предметы группы" : "Вложенные лут-группы"}
      </FieldLegend>
      <FieldDescription>
        {field === "subitems"
          ? "Поля строк: item_id, weight, min_count, max_count."
          : "Поля строк: group_id, weight, min_count, max_count. Ссылка открывает отдельную группу; её состав здесь не переписывается."}{" "}
        Counts в JSON не дополняются: сервер при inflate подставляет 1 вместо
        null/отсутствующих границ. Семантика weight зависит от класса группы;
        здесь показано сохранённое значение, без расчёта шансов.
      </FieldDescription>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{current.rows.length} строк</Badge>
          <Badge variant="secondary">
            {weights.complete ? "Сумма весов" : "Читаемая сумма весов"}:{" "}
            {weights.total}
          </Badge>
          {!weights.complete && (
            <span className="text-xs text-muted-foreground">
              Не учтено: {weights.unreadable}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || !supported}
            onClick={() => openPicker("add")}
          >
            <Search data-icon="inline-start" />
            Добавить из каталога
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || !supported}
            onClick={() => {
              change(
                lootAppendRow(attributes, effective, field, lootNewRow(field))
              )
              setFilter("")
              setPage(Math.floor(current.rows.length / 12))
            }}
          >
            <Plus data-icon="inline-start" />
            Пустая строка
          </Button>
        </div>
      </div>
      {!lootHas(attributes, field) && (
        <Alert>
          <Info />
          <AlertDescription>
            Поле {field} отсутствует в attributes. Показан только fallback
            effective; правка состава добавит только это поле.
          </AlertDescription>
        </Alert>
      )}
      {!supported ? (
        <Alert>
          <TriangleAlert />
          <AlertTitle>Неизвестный формат состава</AlertTitle>
          <AlertDescription>
            Исходное значение не заменяется массивом автоматически. Остальные
            поля можно редактировать без потери этого значения.
            <pre className="mt-2 max-h-48 overflow-auto text-xs break-all whitespace-pre-wrap">
              {lootDisplay(value)}
            </pre>
          </AlertDescription>
        </Alert>
      ) : (
        <>
          {current.rows.length > 8 && (
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor={`${prefix}-filter`}>
                  Поиск в составе
                </FieldLabel>
                <Input
                  id={`${prefix}-filter`}
                  value={filter}
                  placeholder="ID или загруженное название…"
                  onChange={(event) => {
                    setFilter(event.target.value)
                    setPage(0)
                  }}
                />
                <FieldDescription>
                  Это фильтр текущего массива. Кнопки порядка перемещают строку
                  в полном массиве, включая скрытые строки.
                </FieldDescription>
              </Field>
            </FieldGroup>
          )}
          {visible.length ? (
            <div className="flex flex-col gap-4">
              {visible.map(({ key, value: raw, index }) => {
                const row = lootObject(raw)
                const path = `${field}[${index}]`
                const setRow = (patch: EntityAttributes) =>
                  change(
                    lootPatchRow(attributes, effective, field, index, patch)
                  )
                const unsetRow = (name: string) =>
                  change(
                    lootUnsetRowField(attributes, effective, field, index, name)
                  )
                return (
                  <FieldSet key={key} className="min-w-0 rounded-lg border p-3">
                    <FieldLegend variant="label">
                      Строка {index + 1}
                    </FieldLegend>
                    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                      {row ? (
                        <LootReference
                          table={table}
                          value={row[idField]}
                          refs={refs}
                          onNavigate={onNavigate}
                          icon={field === "subitems"}
                        />
                      ) : (
                        <Badge variant="outline">Неизвестная форма JSON</Badge>
                      )}
                      <div className="ml-auto flex shrink-0 gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={disabled || index === 0}
                          aria-label={`Строка ${index + 1}: выше`}
                          title="Переместить выше"
                          onClick={() =>
                            change(
                              lootMoveRow(
                                attributes,
                                effective,
                                field,
                                index,
                                -1
                              )
                            )
                          }
                        >
                          <ArrowUp data-icon="inline-start" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={
                            disabled || index === current.rows.length - 1
                          }
                          aria-label={`Строка ${index + 1}: ниже`}
                          title="Переместить ниже"
                          onClick={() =>
                            change(
                              lootMoveRow(
                                attributes,
                                effective,
                                field,
                                index,
                                1
                              )
                            )
                          }
                        >
                          <ArrowDown data-icon="inline-start" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={disabled}
                          aria-label={`Удалить строку ${index + 1}`}
                          title="Удалить строку"
                          onClick={() =>
                            change(
                              lootRemoveRow(attributes, effective, field, index)
                            )
                          }
                        >
                          <Trash2 data-icon="inline-start" />
                        </Button>
                      </div>
                    </div>
                    {row ? (
                      <>
                        <FieldGroup className="grid min-w-0 grid-cols-2 gap-3 xl:grid-cols-4">
                          <LootIdField
                            id={`${prefix}-${key}-id`}
                            label={idField}
                            value={row[idField]}
                            disabled={disabled}
                            error={issueAt(`${path}.${idField}`)}
                            onChange={(next) => setRow({ [idField]: next })}
                            onPick={() => openPicker(key)}
                          />
                          <LootNumberField
                            id={`${prefix}-${key}-weight`}
                            label="Вес · weight"
                            value={row.weight}
                            disabled={disabled}
                            error={issueAt(`${path}.weight`)}
                            onChange={(next) => setRow({ weight: next })}
                          />
                          <LootNumberField
                            id={`${prefix}-${key}-min`}
                            label="min_count"
                            value={row.min_count}
                            disabled={disabled}
                            optional
                            error={issueAt(`${path}.min_count`)}
                            onChange={(next) => setRow({ min_count: next })}
                            onUnset={
                              lootHas(row, "min_count")
                                ? () => unsetRow("min_count")
                                : undefined
                            }
                          />
                          <LootNumberField
                            id={`${prefix}-${key}-max`}
                            label="max_count"
                            value={row.max_count}
                            disabled={disabled}
                            optional
                            error={issueAt(`${path}.max_count`)}
                            onChange={(next) => setRow({ max_count: next })}
                            onUnset={
                              lootHas(row, "max_count")
                                ? () => unsetRow("max_count")
                                : undefined
                            }
                          />
                        </FieldGroup>
                        {!lootHas(row, idField) || !lootHas(row, "weight") ? (
                          <FieldDescription>
                            В исходной строке отсутствуют известные поля. Они не
                            добавляются до явной правки.
                          </FieldDescription>
                        ) : null}
                        {lootHas(row, "req") && (
                          <FieldDescription>
                            Есть условия req. Они сохранены; применимость строки
                            к персонажу здесь не вычисляется.
                          </FieldDescription>
                        )}
                        <LootUnknownProperties
                          value={row}
                          known={lootRowFields(field)}
                        />
                      </>
                    ) : (
                      <>
                        <FieldDescription>
                          Строка сохранена целиком. Доступны только явное
                          удаление и смена порядка.
                        </FieldDescription>
                        <pre className="max-h-32 overflow-auto text-xs break-all whitespace-pre-wrap">
                          {lootDisplay(raw)}
                        </pre>
                      </>
                    )}
                  </FieldSet>
                )
              })}
            </div>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>
                  {query ? "Нет совпадений в составе" : "Состав пуст"}
                </EmptyTitle>
                <EmptyDescription>
                  {query
                    ? "Очистите фильтр; имена появляются после проверки ссылок."
                    : `${field} = ${value === null ? "null" : value === undefined ? "поле отсутствует" : "[]"}. Добавление создаёт только вложенную строку, а не сущность каталога.`}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          {pages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">
                Страница {safePage + 1} из {pages} · показано {visible.length}{" "}
                из {matching.length}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={safePage === 0}
                  onClick={() => setPage(safePage - 1)}
                >
                  Назад
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={safePage + 1 >= pages}
                  onClick={() => setPage(safePage + 1)}
                >
                  Дальше
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      <LootCatalogPicker
        key={pickerCurrent && picker ? `pick-${picker.key}` : "closed"}
        table={table}
        open={pickerCurrent}
        disabled={disabled}
        title={field === "subitems" ? "Выбрать предмет" : "Выбрать подгруппу"}
        onClose={() => setPicker(null)}
        onSelect={(selected) => {
          if (!picker || !lootPickerIsCurrent(picker, value, disabled)) return
          if (picker.key === "add") {
            change(
              lootAppendRow(
                attributes,
                effective,
                field,
                lootNewRow(field, selected.id)
              )
            )
            setFilter("")
            setPage(Math.floor(current.rows.length / 12))
          } else {
            const index = current.rows.findIndex(
              (row) => row.key === picker.key
            )
            const row = lootObject(current.rows[index]?.value)
            if (row)
              change(
                lootPatchRow(attributes, effective, field, index, {
                  [idField]: lootSelectedId(row[idField], selected.id),
                })
              )
          }
          setPicker(null)
        }}
      />
    </FieldSet>
  )
}

function LootPreview({
  attributes,
  effective,
  refs,
  onNavigate,
  onTab,
}: {
  attributes: EntityAttributes
  effective: EntityAttributes
  refs: ReferenceMap
  onNavigate: (link: CatalogLink) => void
  onTab: (tab: string) => void
}) {
  const items = lootValue(attributes, effective, "subitems")
  const groups = lootValue(attributes, effective, "subgroups")
  const itemWeights = lootWeights(items)
  const groupWeights = lootWeights(groups)
  const combined = itemWeights.total + groupWeights.total
  const stats = [
    ["Строк предметов", rowCount(items)],
    ["Строк подгрупп", rowCount(groups)],
    [
      itemWeights.complete
        ? "Сумма weight предметов"
        : "Читаемая сумма weight предметов",
      itemWeights.total,
    ],
    [
      groupWeights.complete
        ? "Сумма weight подгрупп"
        : "Читаемая сумма weight подгрупп",
      groupWeights.total,
    ],
    [
      "Сумма явно заданных весов двух массивов",
      Number.isFinite(combined) ? combined : "не вычислена",
    ],
    [
      "Неучтённых строк / значений",
      itemWeights.unreadable + groupWeights.unreadable,
    ],
  ]
  return (
    <FieldGroup>
      <FieldSet className="min-w-0">
        <FieldLegend>Предпросмотр текущего attributes</FieldLegend>
        <FieldDescription>
          Это состав и арифметика черновика, не обещание результата выпадения.
        </FieldDescription>
        <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {stats.map(([label, value]) => (
            <div key={String(label)}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-lg font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </FieldSet>
      <Alert>
        <Info />
        <AlertTitle>Вероятности и симуляция не подменяют сервер</AlertTitle>
        <AlertDescription>
          В эталоне найдены FG::LootGroup и FG::LootGroup::Multi; у них разная
          семантика weight. Результат зависит от inflate, stackable, req,
          items_sum и вызывающего обработчика. Предпросмотр не исполняет
          серверный код и не вычисляет итоговые шансы. Defaults не записываются
          в JSON автоматически, сумма весов не является общей вероятностью.
        </AlertDescription>
      </Alert>
      {(["subitems", "subgroups"] as const).map((field) => {
        const raw = lootValue(attributes, effective, field)
        const rows: unknown[] = Array.isArray(raw) ? raw : []
        const idField = lootIdField(field)
        return (
          <FieldSet key={field} className="min-w-0">
            <FieldLegend variant="label">
              {field === "subitems"
                ? "Предметы — первые 8 строк"
                : "Подгруппы — первые 8 строк"}
            </FieldLegend>
            {rows.length ? (
              <ul className="flex flex-col gap-3">
                {rows.slice(0, 8).map((entry, index) => {
                  const row = lootObject(entry)
                  return (
                    <li
                      key={index}
                      className="flex flex-wrap items-start justify-between gap-3 rounded-md border p-2"
                    >
                      {row ? (
                        <>
                          <LootReference
                            table={
                              field === "subitems" ? "items" : "loot_groups"
                            }
                            value={row[idField]}
                            refs={refs}
                            onNavigate={onNavigate}
                            icon={field === "subitems"}
                          />
                          <div className="flex max-w-full min-w-0 flex-wrap gap-2">
                            <Badge variant="outline" className="max-w-full">
                              weight:{" "}
                              {lootHas(row, "weight")
                                ? lootDisplay(row.weight)
                                : "нет поля"}
                            </Badge>
                            {lootHas(row, "min_count") && (
                              <Badge variant="outline" className="max-w-full">
                                min_count: {lootDisplay(row.min_count)}
                              </Badge>
                            )}
                            {lootHas(row, "max_count") && (
                              <Badge variant="outline" className="max-w-full">
                                max_count: {lootDisplay(row.max_count)}
                              </Badge>
                            )}
                            {lootHas(row, "req") && (
                              <Badge variant="secondary">есть req</Badge>
                            )}
                          </div>
                        </>
                      ) : (
                        <span className="min-w-0 text-xs break-all text-muted-foreground">
                          Строка {index + 1}: {lootDisplay(entry)}
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
            ) : (
              <FieldDescription>
                {field}:{" "}
                {raw == null
                  ? lootDisplay(raw)
                  : Array.isArray(raw)
                    ? "[]"
                    : "неизвестная форма"}
              </FieldDescription>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => onTab(field === "subitems" ? "items" : "groups")}
            >
              Открыть полный состав ({rows.length})
            </Button>
          </FieldSet>
        )
      })}
    </FieldGroup>
  )
}

function LootEditorBody({
  table,
  record,
  attributes,
  effective,
  disabled,
  onChange,
  onNavigate,
  onValidationChange,
}: EntityEditorProps) {
  const prefix = useId()
  const items = lootValue(attributes, effective, "subitems")
  const groups = lootValue(attributes, effective, "subgroups")
  const parent = lootValue(attributes, effective, "parent_id")
  const columnParent = record.columns.parent_id
  const [tab, setTab] = useState(
    rowCount(items) ? "items" : rowCount(groups) ? "groups" : "main"
  )
  const [parentPicker, setParentPicker] = useState<LootPickerSnapshot | null>(
    null
  )
  const parentPickerCurrent = lootPickerIsCurrent(
    parentPicker,
    parent,
    disabled
  )
  if (parentPicker && !parentPickerCurrent) setParentPicker(null)
  const validation = useMemo(
    () => lootValidate(attributes, effective, record.id),
    [attributes, effective, record.id]
  )
  const validationKey = JSON.stringify(
    validation.errors.map((issue) => `${issue.path}: ${issue.message}`)
  )
  const lastValidation = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!onValidationChange || lastValidation.current === validationKey) return
    lastValidation.current = validationKey
    onValidationChange(JSON.parse(validationKey) as string[])
  }, [validationKey, onValidationChange])
  const requests: CatalogLink[] = []
  const unique = new Set<string>()
  const addReference = (target: string, value: unknown) => {
    const id = lootReferenceId(value)
    if (!id) return
    const key = referenceKey(target, id)
    if (!unique.has(key)) {
      unique.add(key)
      requests.push({ table: target, id })
    }
  }
  addReference("loot_groups", parent)
  addReference("loot_groups", columnParent)
  for (const [value, target, idField] of [
    [items, "items", "item_id"],
    [groups, "loot_groups", "group_id"],
  ] as const) {
    if (Array.isArray(value))
      for (const entry of value) {
        const row = lootObject(entry)
        if (row) addReference(target, row[idField])
      }
  }
  const requestKey = JSON.stringify(
    requests.sort((a, b) =>
      referenceKey(a.table, a.id).localeCompare(referenceKey(b.table, b.id))
    )
  )
  const { refs, retry } = useLootReferences(requestKey)
  const failedRefs = Object.values(refs).filter(
    (state) => state.status === "error" || state.status === "missing"
  )
  const pendingRefs = requests.filter(
    ({ table: target, id }) =>
      !refs[referenceKey(target, id)] ||
      refs[referenceKey(target, id)].status === "loading"
  ).length
  const field = (key: string) => lootValue(attributes, effective, key)
  const set = (key: string, value: unknown) => {
    if (!disabled) onChange(lootSet(attributes, key, value))
  }
  const errorAt = (path: string) =>
    validation.errors.find((issue) => issue.path === path)?.message
  const origin = (key: string) =>
    lootHas(attributes, key)
      ? "Значение attributes."
      : "Поля нет в attributes: показан fallback effective, без копирования колонки."
  const name = field("name")
  const nameSupported =
    name == null || typeof name === "string" || typeof name === "number"
  const type = field("type")
  const typeDisabled =
    disabled ||
    (type != null && typeof type !== "string" && typeof type !== "number")
  const typeChoices: { key: string; label: string; value: unknown }[] = [
    { key: "direct", label: "direct", value: "direct" },
    { key: "null", label: "null · не задано", value: null },
    { key: "empty", label: "Пустая строка", value: "" },
  ]
  if (!typeChoices.some((choice) => choice.value === type))
    typeChoices.push({
      key: "original",
      label:
        type === undefined
          ? "Поле отсутствует"
          : `Исходное: ${lootDisplay(type)}`,
      value: type,
    })
  const typeKey =
    typeChoices.find((choice) => choice.value === type)?.key ?? "original"
  const changed =
    JSON.stringify(attributes) !== JSON.stringify(record.attributes ?? {})
  return (
    <div data-testid="loot-editor" className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">
          {table} #{record.id}
        </Badge>
        <Badge variant={record.draft ? "secondary" : "outline"}>
          {record.draft ? "серверный черновик" : "источник world.db"}
        </Badge>
        {changed && <Badge variant="secondary">локальные правки</Badge>}
        {disabled && <Badge variant="outline">только просмотр</Badge>}
      </div>
      {validation.errors.length > 0 && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>
            Нужно исправить {validation.errors.length} полей
          </AlertTitle>
          <AlertDescription>
            <ul className="flex list-inside list-disc flex-col gap-1">
              {validation.errors.slice(0, 5).map((issue) => (
                <li key={issue.path}>
                  {issue.path}: {issue.message}
                </li>
              ))}
            </ul>
            {validation.errors.length > 5 && (
              <span>Остальные ошибки отмечены в полях состава.</span>
            )}
          </AlertDescription>
        </Alert>
      )}
      {validation.warnings.length > 0 && (
        <Alert>
          <TriangleAlert />
          <AlertTitle>Особенности исходных данных</AlertTitle>
          <AlertDescription>
            <ul className="flex list-inside list-disc flex-col gap-1">
              {validation.warnings.map((issue) => (
                <li key={`${issue.path}/${issue.message}`}>
                  {issue.path}: {issue.message}
                </li>
              ))}
            </ul>
            Проверены только прямые самоссылки. Отсутствие предупреждения не
            гарантирует отсутствие косвенного цикла.
          </AlertDescription>
        </Alert>
      )}
      {(failedRefs.length > 0 || pendingRefs > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span role="status">
            {pendingRefs > 0 ? `Проверяем ссылок: ${pendingRefs}. ` : ""}
            {failedRefs.length > 0
              ? `Отсутствуют или не проверены: ${failedRefs.length}. Подробности в строках; ID сохраняются.`
              : ""}
          </span>
          {failedRefs.length > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={retry}>
              Повторить проверку
            </Button>
          )}
        </div>
      )}
      <Tabs value={tab} onValueChange={setTab} className="min-w-0">
        <TabsList className="max-w-full min-w-0 shrink-0 justify-start overflow-x-auto">
          <TabsTrigger value="main">Группа</TabsTrigger>
          <TabsTrigger value="items">Предметы ({rowCount(items)})</TabsTrigger>
          <TabsTrigger value="groups">
            Подгруппы ({rowCount(groups)})
          </TabsTrigger>
          <TabsTrigger value="preview">Сводка</TabsTrigger>
        </TabsList>
        <TabsContent value="main" className="pt-3">
          <FieldGroup>
            <FieldSet className="min-w-0">
              <FieldLegend>Основная группа</FieldLegend>
              <FieldDescription>
                Существующие поля верхнего уровня нельзя удалять при сохранении.
                null — явное значение, не удаление поля. Неизвестные ключи
                сохраняются.
              </FieldDescription>
              <FieldGroup className="grid gap-4 md:grid-cols-3">
                <LootReadOnly
                  id={`${prefix}-id`}
                  label="group_id · только чтение"
                  value={record.id}
                  description={
                    lootHas(attributes, "group_id")
                      ? `attributes.group_id: ${lootDisplay(attributes.group_id)}`
                      : "Первичный ключ из колонки; в attributes не добавляется."
                  }
                />
                <LootReadOnly
                  id={`${prefix}-schema`}
                  label="schema · только чтение"
                  value={field("schema")}
                  description={origin("schema")}
                />
                <LootReadOnly
                  id={`${prefix}-class`}
                  label="class · только чтение"
                  value={field("class")}
                  description="Поведение класса не меняется этим редактором."
                />
                <Field
                  className="min-w-0 md:col-span-2"
                  data-invalid={!!errorAt("name")}
                  data-disabled={disabled || !nameSupported}
                >
                  <FieldLabel htmlFor={`${prefix}-name`}>
                    Название · name
                  </FieldLabel>
                  <Input
                    id={`${prefix}-name`}
                    value={lootText(name)}
                    disabled={disabled || !nameSupported}
                    aria-invalid={!!errorAt("name")}
                    onChange={(event) => set("name", event.target.value)}
                  />
                  {!nameSupported && (
                    <pre className="max-h-24 overflow-auto text-xs break-all whitespace-pre-wrap">
                      {lootDisplay(name)}
                    </pre>
                  )}
                  <FieldDescription>{origin("name")}</FieldDescription>
                  {errorAt("name") && (
                    <FieldError>{errorAt("name")}</FieldError>
                  )}
                </Field>
                <Field className="min-w-0" data-disabled={typeDisabled}>
                  <FieldLabel htmlFor={`${prefix}-type`}>
                    Метка редактора · type
                  </FieldLabel>
                  <Select
                    value={typeKey}
                    disabled={typeDisabled}
                    onValueChange={(key) => {
                      const selected = typeChoices.find(
                        (choice) => choice.key === key
                      )
                      if (selected && selected.value !== undefined)
                        set("type", selected.value)
                    }}
                  >
                    <SelectTrigger
                      id={`${prefix}-type`}
                      className="w-full min-w-0 *:data-[slot=select-value]:min-w-0"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {typeChoices.map((choice) => (
                          <SelectItem key={choice.key} value={choice.key}>
                            {choice.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    По схеме type нужен только редактору, не определяет алгоритм
                    лута.
                  </FieldDescription>
                </Field>
                <LootNumberField
                  id={`${prefix}-empty`}
                  label="empty"
                  value={field("empty")}
                  disabled={disabled}
                  optional
                  error={errorAt("empty")}
                  description={
                    <>
                      Default схемы: 0. null и отсутствие не подменяются.{" "}
                      {origin("empty")}
                    </>
                  }
                  onChange={(value) => set("empty", value)}
                />
                <LootNumberField
                  id={`${prefix}-cost`}
                  label="Цена группы · cost"
                  value={field("cost")}
                  disabled={disabled}
                  optional
                  error={errorAt("cost")}
                  description="По схеме — цена лут-группы; не пересчитывается из состава автоматически."
                  onChange={(value) => set("cost", value)}
                />
                <LootNumberField
                  id={`${prefix}-kill`}
                  label="kill_count"
                  value={field("kill_count")}
                  disabled={disabled}
                  optional
                  error={errorAt("kill_count")}
                  description="Default схемы: 5. Исходные null/строки остаются нетронутыми до правки."
                  onChange={(value) => set("kill_count", value)}
                />
              </FieldGroup>
            </FieldSet>
            <FieldSet className="min-w-0">
              <FieldLegend>Родитель и наследование</FieldLegend>
              <FieldDescription>
                Каталог не вычисляет Perl-наследование. Ссылка на родителя —
                реальное поле parent_id, не обещание объединённого состава.
                SQL-колонки не синхронизируются с JSON по догадке.
              </FieldDescription>
              <FieldGroup className="grid gap-4 md:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-3">
                  <LootIdField
                    id={`${prefix}-parent`}
                    label="parent_id в attributes / fallback"
                    value={parent}
                    disabled={disabled}
                    optional
                    error={errorAt("parent_id")}
                    description={origin("parent_id")}
                    onChange={(value) => set("parent_id", value)}
                    onPick={() => setParentPicker(lootPickerSnapshot(parent))}
                  />
                  <LootReference
                    table="loot_groups"
                    value={parent}
                    refs={refs}
                    onNavigate={onNavigate}
                  />
                </div>
                <div className="flex min-w-0 flex-col gap-3">
                  <LootReadOnly
                    id={`${prefix}-column-parent`}
                    label="parent_id в SQL · только чтение"
                    value={columnParent}
                    description="Показана сохранённая колонка. Правка JSON выше не заявляет изменение SQL-колонки."
                  />
                  {lootReferenceId(columnParent) && (
                    <LootReference
                      table="loot_groups"
                      value={columnParent}
                      refs={refs}
                      onNavigate={onNavigate}
                    />
                  )}
                </div>
              </FieldGroup>
              {lootHas(attributes, "parent_id") &&
                lootDisplay(parent) !== lootDisplay(columnParent) && (
                  <Alert>
                    <Info />
                    <AlertDescription>
                      JSON parent_id = {lootDisplay(parent)}; SQL parent_id ={" "}
                      {lootDisplay(columnParent)}. Представления отличаются и
                      сохраняются раздельно.
                    </AlertDescription>
                  </Alert>
                )}
            </FieldSet>
            <FieldSet className="min-w-0">
              <FieldLegend variant="label">Служебные параметры</FieldLegend>
              <FieldGroup className="grid gap-4 md:grid-cols-2">
                <LootReadOnly
                  id={`${prefix}-test-column`}
                  label="test в SQL · только чтение"
                  value={record.columns.test}
                  description="Приватная колонка схемы, не наследуется. Редактор её не синхронизирует и не создаёт."
                />
                {lootHas(attributes, "test") && (
                  <LootReadOnly
                    id={`${prefix}-test-json`}
                    label="test в attributes · только чтение"
                    value={attributes.test}
                    description="Сохранён как есть; не подменяет SQL-колонку."
                  />
                )}
              </FieldGroup>
              <LootUnknownProperties
                value={attributes}
                known={lootGroupFields}
                label="Остальные параметры группы (req, items_sum и другие)"
              />
            </FieldSet>
          </FieldGroup>
        </TabsContent>
        <TabsContent value="items" className="pt-3">
          <LootCollectionEditor
            field="subitems"
            attributes={attributes}
            effective={effective}
            disabled={disabled}
            onChange={onChange}
            onNavigate={onNavigate}
            refs={refs}
            errors={validation.errors}
          />
        </TabsContent>
        <TabsContent value="groups" className="pt-3">
          <LootCollectionEditor
            field="subgroups"
            attributes={attributes}
            effective={effective}
            disabled={disabled}
            onChange={onChange}
            onNavigate={onNavigate}
            refs={refs}
            errors={validation.errors}
          />
        </TabsContent>
        <TabsContent value="preview" className="pt-3">
          <LootPreview
            attributes={attributes}
            effective={effective}
            refs={refs}
            onNavigate={onNavigate}
            onTab={setTab}
          />
        </TabsContent>
      </Tabs>
      <LootCatalogPicker
        key={parentPickerCurrent ? "parent-open" : "parent-closed"}
        table="loot_groups"
        title="Выбрать родительскую группу"
        open={parentPickerCurrent}
        disabled={disabled}
        onClose={() => setParentPicker(null)}
        onSelect={(selected) => {
          if (!lootPickerIsCurrent(parentPicker, parent, disabled)) return
          set("parent_id", lootSelectedId(parent, selected.id))
          setParentPicker(null)
        }}
      />
    </div>
  )
}

export function LootEditor(props: EntityEditorProps) {
  return (
    <LootEditorBody
      key={`${props.table}/${props.record.id}/${props.record.revision}`}
      {...props}
    />
  )
}
