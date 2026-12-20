import { useEffect, useEffectEvent, useId, useMemo, useState } from "react"
import {
  AlertTriangleIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  ExternalLinkIcon,
  ImageOffIcon,
  PlusIcon,
  RotateCwIcon,
  Trash2Icon,
  TrophyIcon,
} from "lucide-react"
import type { EntityEditorProps } from "@/components/world/entity-editor-types"
import { entityText } from "@/components/world/entity-editor-types"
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
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { graficUrl } from "@/lib/assets"
import { catalogRecord, type CatalogLink } from "@/lib/catalog-api"
import {
  ACHIEVEMENT_CLASS,
  ACHIEVEMENT_TIERS,
  ACHIEVEMENT_TYPES,
  REPUTATION_CLASS,
  RANK_STAT_LABELS,
  achievementIconFile,
  appendRankArrayEntry,
  moveRankArrayEntry,
  moveRankModifier,
  patchRankLevelTuple,
  rankChannelTarget,
  rankFieldValue,
  rankFlagChecked,
  rankFlagEdit,
  rankFlagSupported,
  rankIdEdit,
  rankJsonEdit,
  rankListLink,
  rankModifierEntries,
  rankNumber,
  rankNumericEdit,
  rankObject,
  readRankLevelTuple,
  removeRankArrayEntry,
  replaceRankArrayEntry,
  validateRankLevels,
  withRankAttribute,
  withRankLevelOption,
  withRankModifier,
} from "./achievement-ranks"

type RankPath = (string | number)[]
type ReportIssue = (
  path: RankPath,
  source: unknown,
  message?: string,
  owner?: string
) => void
type InputIssue = { path: RankPath; source: string; message: string }
type FieldProps = {
  label: string
  value: unknown
  disabled: boolean
  path: RankPath
  onChange: (value: unknown) => void
  reportIssue: ReportIssue
  description?: string
}

const valueToken = (value: unknown): string =>
  JSON.stringify(value) ?? "undefined"
const jsonText = (value: unknown): string =>
  JSON.stringify(value, null, 2) ?? ""
const textSupported = (value: unknown): boolean =>
  value === undefined || value === null || typeof value === "string"

function RankNumberField({
  label,
  value,
  disabled,
  path,
  onChange,
  reportIssue,
  description,
  optional = false,
  missingType = "number",
  integer = false,
  error,
}: FieldProps & {
  optional?: boolean
  missingType?: "number" | "string"
  integer?: boolean
  error?: string
}) {
  const id = useId()
  const source = valueToken(value)
  const [buffer, setBuffer] = useState<{
    source: string
    text: string
    error?: string
  } | null>(null)
  const current = buffer?.source === source ? buffer : null
  const inputMessage = current?.error ? `${label}: ${current.error}` : undefined
  const notifyIssue = useEffectEvent((message?: string) =>
    reportIssue(path, value, message, id)
  )
  useEffect(() => {
    notifyIssue(inputMessage)
    return () => notifyIssue()
  }, [inputMessage, source])
  const unsupported =
    value !== undefined &&
    value !== null &&
    typeof value !== "number" &&
    typeof value !== "string"
  const message = current?.error ?? error
  return (
    <Field
      data-disabled={disabled || unsupported}
      data-invalid={Boolean(message)}
    >
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="text"
        inputMode={integer ? "numeric" : "decimal"}
        value={current?.text ?? entityText(value)}
        disabled={disabled || unsupported}
        aria-invalid={Boolean(message)}
        aria-describedby={
          message
            ? `${id}-error`
            : description
              ? `${id}-description`
              : undefined
        }
        placeholder={optional ? "Не задано" : "Число"}
        onChange={(event) => {
          const text = event.target.value
          if (optional && text === "") {
            setBuffer(null)
            onChange(undefined)
            return
          }
          const result = integer
            ? rankIdEdit(value, text)
            : rankNumericEdit(value, text, missingType)
          if (!result.ok) {
            setBuffer({ source, text, error: result.message })
            return
          }
          setBuffer({ source: valueToken(result.value), text })
          onChange(result.value)
        }}
        onBlur={() => {
          if (!current?.error) setBuffer(null)
        }}
      />
      {description && (
        <FieldDescription id={`${id}-description`}>
          {description}
        </FieldDescription>
      )}
      {unsupported && (
        <FieldDescription>
          Необычный JSON-тип сохранён в дополнительных данных.
        </FieldDescription>
      )}
      {message && <FieldError id={`${id}-error`}>{message}</FieldError>}
    </Field>
  )
}

function RankTextField({
  label,
  value,
  disabled,
  onChange,
  description,
  multiline = false,
  readOnly = false,
}: Omit<FieldProps, "path" | "reportIssue"> & {
  multiline?: boolean
  readOnly?: boolean
}) {
  const id = useId()
  const unsupported = !textSupported(value)
  const props = {
    id,
    value: unsupported ? jsonText(value) : entityText(value),
    disabled,
    readOnly: readOnly || unsupported,
    "aria-describedby": description ? `${id}-description` : undefined,
    onChange: (
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => {
      if (
        !disabled &&
        !readOnly &&
        !unsupported &&
        event.target.value !== entityText(value)
      ) {
        onChange(event.target.value)
      }
    },
  }
  return (
    <Field data-disabled={disabled}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {multiline ? <Textarea {...props} rows={3} /> : <Input {...props} />}
      {description && (
        <FieldDescription id={`${id}-description`}>
          {description}
        </FieldDescription>
      )}
      {unsupported && !readOnly && (
        <FieldDescription>
          Исходный JSON-тип не преобразуется в текст. Редактирование — в данных.
        </FieldDescription>
      )}
    </Field>
  )
}

function RankJsonField({
  label,
  value,
  disabled,
  path,
  onChange,
  reportIssue,
  description,
}: FieldProps) {
  const id = useId()
  const source = valueToken(value)
  const [buffer, setBuffer] = useState<{
    source: string
    text: string
    error?: string
  } | null>(null)
  const current = buffer?.source === source ? buffer : null
  const inputMessage = current?.error ? `${label}: ${current.error}` : undefined
  const notifyIssue = useEffectEvent((message?: string) =>
    reportIssue(path, value, message, id)
  )
  useEffect(() => {
    notifyIssue(inputMessage)
    return () => notifyIssue()
  }, [inputMessage, source])
  return (
    <Field data-disabled={disabled} data-invalid={Boolean(current?.error)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        id={id}
        value={current?.text ?? jsonText(value)}
        rows={3}
        disabled={disabled}
        aria-invalid={Boolean(current?.error)}
        aria-describedby={current?.error ? `${id}-error` : `${id}-description`}
        spellCheck={false}
        onChange={(event) => {
          const text = event.target.value
          const result = rankJsonEdit(text)
          if (result.ok) {
            setBuffer({ source: valueToken(result.value), text })
            if (valueToken(result.value) !== source) onChange(result.value)
          } else {
            setBuffer({ source, text, error: result.message })
          }
        }}
        onBlur={() => {
          if (!current?.error) setBuffer(null)
        }}
      />
      <FieldDescription id={`${id}-description`}>
        {description ??
          "Дополнительное значение в исходном JSON-формате; остальные поля не меняются."}
      </FieldDescription>
      {current?.error && (
        <FieldError id={`${id}-error`}>{current.error}</FieldError>
      )}
    </Field>
  )
}

function RankSelectField({
  label,
  value,
  disabled,
  options,
  onChange,
  description,
  emptyLabel = "Не задано",
  emptyValue,
}: {
  label: string
  value: unknown
  disabled: boolean
  options: readonly { value: string; label: string }[]
  onChange: (value: unknown) => void
  description?: string
  emptyLabel?: string
  emptyValue?: null | ""
}) {
  const id = useId()
  const text = entityText(value)
  const known = options.find((option) => option.value === value)
  const choice = known ? `known:${text}` : text ? "unknown" : "empty"
  const selectedLabel = known?.label ?? (text ? `Другое: ${text}` : emptyLabel)
  const unsupported = !textSupported(value)
  return (
    <Field data-disabled={disabled || unsupported}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        value={choice}
        disabled={disabled || unsupported}
        onValueChange={(next) => {
          if (next.startsWith("known:")) onChange(next.slice(6))
          else if (next === "empty" && emptyValue !== undefined)
            onChange(emptyValue)
        }}
      >
        <SelectTrigger
          id={id}
          className="w-full min-w-0 [&>[data-slot=select-value]]:min-w-0 [&>[data-slot=select-value]]:flex-1"
          aria-describedby={description ? `${id}-description` : undefined}
        >
          <SelectValue>
            <span className="truncate" title={selectedLabel}>
              {selectedLabel}
            </span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent className="max-w-[calc(100vw-2rem)] wrap-anywhere">
          <SelectGroup>
            <SelectItem value="empty" disabled={emptyValue === undefined}>
              {emptyLabel}
            </SelectItem>
            {options.map((option) => (
              <SelectItem key={option.value} value={`known:${option.value}`}>
                {option.label}
              </SelectItem>
            ))}
            {text && !known && (
              <SelectItem value="unknown">Другое: {text}</SelectItem>
            )}
          </SelectGroup>
        </SelectContent>
      </Select>
      {description && (
        <FieldDescription id={`${id}-description`}>
          {description}
        </FieldDescription>
      )}
      {unsupported && (
        <FieldDescription>
          Необычный JSON-тип не изменяется. Исходное значение доступно в данных.
        </FieldDescription>
      )}
    </Field>
  )
}

function RankIconPreview({
  icon,
  rankId,
  name,
}: {
  icon: unknown
  rankId: unknown
  name: string
}) {
  const file = achievementIconFile(icon, rankId)
  const url = file ? graficUrl(file) : null
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const missing = !url || failedUrl === url
  return (
    <figure className="flex min-w-0 items-center gap-3">
      <div className="flex size-20 shrink-0 items-center justify-center rounded-lg border bg-muted">
        {missing ? (
          <ImageOffIcon
            className="size-6 text-muted-foreground"
            aria-hidden="true"
          />
        ) : (
          <img
            src={url}
            alt={`Иконка: ${name || "ранг"}`}
            className="size-16 object-contain"
            onError={() => setFailedUrl(url)}
          />
        )}
      </div>
      <figcaption className="flex min-w-0 flex-col gap-1 text-sm">
        <span>
          {missing
            ? file
              ? "Иконка не найдена"
              : "Нет доступной иконки"
            : "Иконка игры"}
        </span>
        <code className="text-xs break-all text-muted-foreground">
          {file ?? "utils/bitmaps/<icon>.png"}
        </code>
        {(icon === undefined || icon === null || icon === "") && file && (
          <span className="text-xs text-muted-foreground">
            По rank_id, без изменения icon
          </span>
        )}
        {file && missing && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="self-start"
            onClick={() => setFailedUrl(null)}
          >
            <RotateCwIcon data-icon="inline-start" /> Повторить загрузку
          </Button>
        )}
      </figcaption>
    </figure>
  )
}

function RankArrayActions({
  index,
  count,
  disabled,
  onMove,
  onRemove,
  label,
}: {
  index: number
  count: number
  disabled: boolean
  onMove: (from: number, to: number) => void
  onRemove: (index: number) => void
  label: string
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        disabled={disabled || index === 0}
        aria-label={`${label}: выше`}
        title="Переместить выше"
        onClick={() => onMove(index, index - 1)}
      >
        <ArrowUpIcon data-icon="inline-start" />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        disabled={disabled || index === count - 1}
        aria-label={`${label}: ниже`}
        title="Переместить ниже"
        onClick={() => onMove(index, index + 1)}
      >
        <ArrowDownIcon data-icon="inline-start" />
      </Button>
      <Button
        type="button"
        variant="destructive"
        size="icon-sm"
        disabled={disabled}
        aria-label={`${label}: удалить`}
        title="Удалить строку"
        onClick={() => onRemove(index)}
      >
        <Trash2Icon data-icon="inline-start" />
      </Button>
    </div>
  )
}

function RankModifiers({
  tuple,
  index,
  disabled,
  invalidInput,
  onChange,
  reportIssue,
}: {
  tuple: unknown
  index: number
  disabled: boolean
  invalidInput: boolean
  onChange: (value: unknown) => void
  reportIssue: ReportIssue
}) {
  const view = readRankLevelTuple(tuple)
  const modifiers = rankObject(view?.modifiers)
  const entries = rankModifierEntries(tuple)
  const canEdit =
    Boolean(view) &&
    (view!.tuple.length === 3 || Boolean(view!.options)) &&
    (view!.modifiers === undefined || Boolean(modifiers))
  const [group, setGroup] = useState("absolute")
  const [stat, setStat] = useState("vitality")
  const [amount, setAmount] = useState("1")
  const [actionError, setActionError] = useState("")
  const statId = useId()
  const amountId = useId()
  const statListId = useId()
  const groups = [
    { value: "absolute", label: "Прибавка · absolute" },
    { value: "percent", label: "Проценты · percent" },
    ...Object.keys(modifiers ?? {})
      .filter(
        (key) =>
          key !== "absolute" &&
          key !== "percent" &&
          rankObject(modifiers?.[key])
      )
      .map((key) => ({ value: key, label: key })),
  ]
  const stats = Object.entries(RANK_STAT_LABELS).map(([value, label]) => ({
    value,
    label: `${label} · ${value}`,
  }))
  const unknownGroups = Object.entries(modifiers ?? {}).filter(
    ([, values]) => !rankObject(values)
  )
  const rename = (
    from: { group: string; stat: string },
    to: { group: string; stat: string }
  ) => {
    const next = moveRankModifier(tuple, from, to)
    if (next === tuple && (from.group !== to.group || from.stat !== to.stat)) {
      setActionError(
        "Такой бонус уже существует или группа имеет другой формат. Значения не перезаписаны."
      )
    } else {
      setActionError("")
      reportIssue(
        ["levels", index, 3, "modifiers", from.group, from.stat],
        undefined
      )
      onChange(next)
    }
  }
  const summary = entries
    .map((entry) => {
      const value = entityText(entry.value)
      const unit =
        entry.group === "percent"
          ? "%"
          : entry.group === "absolute"
            ? ""
            : ` (${entry.group})`
      return `${RANK_STAT_LABELS[entry.stat] ?? entry.stat}: ${value || "данные"}${unit}`
    })
    .join("; ")
  return (
    <details className="min-w-0">
      <summary className="cursor-pointer text-sm text-muted-foreground">
        Бонусы уровня{entries.length ? ` · ${summary}` : " · не заданы"}
      </summary>
      <FieldSet className="mt-3">
        <FieldLegend variant="label">Модификаторы</FieldLegend>
        <FieldDescription>
          Прибавка — absolute, проценты — percent. Другие группы сохраняются под
          исходным именем.
        </FieldDescription>
        {entries.map((entry) => {
          const path: RankPath = [
            "levels",
            index,
            3,
            "modifiers",
            entry.group,
            entry.stat,
          ]
          return (
            <FieldGroup
              key={JSON.stringify([entry.group, entry.stat])}
              className="grid grid-cols-1 items-start gap-3 @2xl/achievement-editor:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem_auto]"
            >
              <RankSelectField
                label="Действие"
                value={entry.group}
                disabled={disabled || !canEdit || invalidInput}
                options={groups}
                onChange={(next) =>
                  rename(entry, { group: String(next), stat: entry.stat })
                }
              />
              <RankSelectField
                label="Характеристика"
                value={entry.stat}
                disabled={disabled || !canEdit || invalidInput}
                options={stats}
                onChange={(next) =>
                  rename(entry, { group: entry.group, stat: String(next) })
                }
              />
              {rankNumber(entry.value) !== null ? (
                <RankNumberField
                  label={entry.group === "percent" ? "Значение, %" : "Значение"}
                  value={entry.value}
                  disabled={disabled || !canEdit}
                  path={path}
                  reportIssue={reportIssue}
                  onChange={(next) =>
                    onChange(
                      withRankModifier(tuple, entry.group, entry.stat, next)
                    )
                  }
                />
              ) : (
                <RankJsonField
                  label="Значение (JSON)"
                  value={entry.value}
                  disabled={disabled || !canEdit}
                  path={path}
                  reportIssue={reportIssue}
                  onChange={(next) =>
                    onChange(
                      withRankModifier(tuple, entry.group, entry.stat, next)
                    )
                  }
                />
              )}
              <Button
                type="button"
                variant="destructive"
                size="icon-sm"
                className="@2xl/achievement-editor:mt-6"
                disabled={disabled || !canEdit || invalidInput}
                title="Удалить бонус"
                aria-label={`Удалить бонус ${RANK_STAT_LABELS[entry.stat] ?? entry.stat}`}
                onClick={() => {
                  reportIssue(path, entry.value)
                  onChange(
                    withRankModifier(tuple, entry.group, entry.stat, undefined)
                  )
                }}
              >
                <Trash2Icon data-icon="inline-start" />
              </Button>
            </FieldGroup>
          )
        })}
        {unknownGroups.map(([key, value]) => (
          <RankJsonField
            key={key}
            label={`Группа ${key} (исходный формат)`}
            value={value}
            disabled={disabled}
            path={["levels", index, 3, "modifiers", key]}
            reportIssue={reportIssue}
            onChange={(next) =>
              onChange(
                withRankLevelOption(tuple, "modifiers", {
                  ...modifiers,
                  [key]: next,
                })
              )
            }
          />
        ))}
        {!canEdit ? (
          <Alert>
            <AlertTriangleIcon />
            <AlertTitle>Параметры имеют другой формат</AlertTitle>
            <AlertDescription>
              Автоматическое преобразование отключено. Исходное значение
              доступно в дополнительных данных уровня.
            </AlertDescription>
          </Alert>
        ) : (
          <FieldGroup className="grid grid-cols-1 items-start gap-3 @2xl/achievement-editor:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem_auto]">
            <RankSelectField
              label="Новый бонус"
              value={group}
              disabled={disabled}
              options={groups}
              onChange={(next) => {
                setGroup(String(next))
                setActionError("")
              }}
            />
            <Field data-disabled={disabled}>
              <FieldLabel htmlFor={statId}>Характеристика</FieldLabel>
              <Input
                id={statId}
                value={stat}
                list={statListId}
                disabled={disabled}
                onChange={(event) => {
                  setStat(event.target.value)
                  setActionError("")
                }}
              />
              <datalist id={statListId}>
                {stats.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </datalist>
            </Field>
            <Field
              data-disabled={disabled}
              data-invalid={amount !== "" && rankNumber(amount) === null}
            >
              <FieldLabel htmlFor={amountId}>Значение</FieldLabel>
              <Input
                id={amountId}
                value={amount}
                inputMode="decimal"
                disabled={disabled}
                aria-invalid={amount !== "" && rankNumber(amount) === null}
                onChange={(event) => {
                  setAmount(event.target.value)
                  setActionError("")
                }}
              />
            </Field>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="@2xl/achievement-editor:mt-6"
              disabled={
                disabled || invalidInput || !stat || rankNumber(amount) === null
              }
              aria-label="Добавить модификатор"
              title="Добавить модификатор"
              onClick={() => {
                if (
                  rankObject(modifiers?.[group]) &&
                  Object.hasOwn(modifiers![group] as object, stat)
                ) {
                  setActionError(
                    "Бонус с такой характеристикой уже существует. Его значение не перезаписано."
                  )
                  return
                }
                const next = withRankModifier(
                  tuple,
                  group,
                  stat,
                  rankNumber(amount)
                )
                if (next === tuple)
                  setActionError(
                    "Нельзя заменить группу другого JSON-типа. Исходное значение сохранено."
                  )
                else {
                  setActionError("")
                  onChange(next)
                }
              }}
            >
              <PlusIcon data-icon="inline-start" />
            </Button>
          </FieldGroup>
        )}
        {actionError && (
          <Alert variant="destructive">
            <AlertDescription>{actionError}</AlertDescription>
          </Alert>
        )}
      </FieldSet>
    </details>
  )
}

function NewRankLevel({
  levels,
  disabled,
  onAdd,
}: {
  levels: unknown
  disabled: boolean
  onAdd: (tuple: unknown) => void
}) {
  const [open, setOpen] = useState(false)
  const [level, setLevel] = useState("")
  const [exp, setExp] = useState("")
  const [name, setName] = useState("")
  const id = useId()
  const valid = rankNumber(level) !== null && rankNumber(exp) !== null
  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="outline"
        className="self-start"
        disabled={disabled}
        onClick={() => {
          if (!open) {
            const numbers = (Array.isArray(levels) ? levels : []).flatMap(
              (entry) => {
                const number = rankNumber(readRankLevelTuple(entry)?.level)
                return number === null ? [] : [number]
              }
            )
            setLevel(String(numbers.length ? Math.max(...numbers) + 1 : 0))
            setExp("")
            setName("")
          }
          setOpen(!open)
        }}
      >
        <PlusIcon data-icon="inline-start" /> Добавить уровень
      </Button>
      {open && (
        <FieldSet className="rounded-lg border p-3">
          <FieldLegend variant="label">Новый уровень</FieldLegend>
          <FieldDescription>
            Порог задаётся вручную. Существующие номера и уровни не меняются.
          </FieldDescription>
          <FieldGroup className="grid grid-cols-1 gap-3 @sm/achievement-editor:grid-cols-2">
            <Field
              data-disabled={disabled}
              data-invalid={level !== "" && rankNumber(level) === null}
            >
              <FieldLabel htmlFor={`${id}-level`}>Номер уровня</FieldLabel>
              <Input
                id={`${id}-level`}
                value={level}
                inputMode="decimal"
                disabled={disabled}
                aria-invalid={level !== "" && rankNumber(level) === null}
                onChange={(event) => setLevel(event.target.value)}
              />
            </Field>
            <Field
              data-disabled={disabled}
              data-invalid={exp !== "" && rankNumber(exp) === null}
            >
              <FieldLabel htmlFor={`${id}-exp`}>
                Порог прогресса · exp
              </FieldLabel>
              <Input
                id={`${id}-exp`}
                value={exp}
                inputMode="decimal"
                disabled={disabled}
                placeholder="Укажите порог"
                aria-invalid={exp !== "" && rankNumber(exp) === null}
                onChange={(event) => setExp(event.target.value)}
              />
            </Field>
            <Field
              className="@sm/achievement-editor:col-span-2"
              data-disabled={disabled}
            >
              <FieldLabel htmlFor={`${id}-name`}>Название уровня</FieldLabel>
              <Input
                id={`${id}-name`}
                value={name}
                disabled={disabled}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
          </FieldGroup>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={disabled || !valid}
              onClick={() => {
                if (valid) {
                  onAdd([rankNumber(level), rankNumber(exp), name])
                  setOpen(false)
                }
              }}
            >
              Добавить в уровни
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
            >
              Отмена
            </Button>
          </div>
        </FieldSet>
      )}
    </div>
  )
}

function RankLevels({
  value,
  disabled,
  hasInputIssue,
  onChange,
  reportIssue,
}: {
  value: unknown
  disabled: boolean
  hasInputIssue: (path: RankPath) => boolean
  onChange: (value: unknown) => void
  reportIssue: ReportIssue
}) {
  const [structureVersion, setStructureVersion] = useState(0)
  const invalidInput = hasInputIssue(["levels"])
  const validation = validateRankLevels(value)
  const replace = (index: number, tuple: unknown) =>
    onChange(replaceRankArrayEntry(value, index, tuple))
  const changeStructure = (next: unknown) => {
    reportIssue(["levels"], value)
    setStructureVersion((version) => version + 1)
    onChange(next)
  }
  if (value !== undefined && !Array.isArray(value)) {
    return (
      <RankJsonField
        label="Уровни (исходный формат)"
        value={value}
        disabled={disabled}
        path={["levels"]}
        reportIssue={reportIssue}
        onChange={onChange}
        description="Это не массив [level, exp, name, options]. Формат не преобразуется автоматически."
      />
    )
  }
  const levels = Array.isArray(value) ? value : []
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <FieldDescription>
        Номер, порог exp, название и параметры каждого уровня. Перемещение
        переносит весь tuple, включая скрытые данные; номера не
        перенумеровываются.
      </FieldDescription>
      {invalidInput && (
        <FieldDescription>
          Исправьте некорректный ввод перед добавлением, удалением или
          перемещением уровней и бонусов.
        </FieldDescription>
      )}
      {validation.warnings.length > 0 && (
        <Alert>
          <AlertTriangleIcon />
          <AlertTitle>Проверьте уровни</AlertTitle>
          <AlertDescription>
            <ul className="ml-4 flex list-disc flex-col gap-1">
              {validation.warnings.map((warning) => (
                <li key={`${warning.path}:${warning.message}`}>
                  {warning.message}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      {levels.length === 0 && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TrophyIcon />
            </EmptyMedia>
            <EmptyTitle>Уровни не заданы</EmptyTitle>
            <EmptyDescription>
              Добавьте уровень с явным порогом прогресса.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {levels.map((tuple, index) => {
        const view = readRankLevelTuple(tuple)
        const optionsEditable =
          Boolean(view) && (view!.tuple.length === 3 || Boolean(view!.options))
        const extraOptions = Object.entries(view?.options ?? {}).filter(
          ([key]) => key !== "req_level" && key !== "modifiers"
        )
        const extraCount =
          extraOptions.length +
          (view?.tail.length ?? 0) +
          (view && view.tuple.length > 3 && !view.options ? 1 : 0)
        const rowLabel = view
          ? `Уровень ${entityText(view.level) || "—"}`
          : `Строка ${index + 1}`
        return (
          <FieldSet
            key={`${structureVersion}:${index}`}
            className="min-w-0 rounded-lg border p-3 sm:p-4"
          >
            <FieldLegend variant="label">{rowLabel}</FieldLegend>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  Строка {index + 1}
                </span>
                {view && rankNumber(view.level) === 0 && (
                  <Badge variant="outline">Базовый уровень</Badge>
                )}
                {extraCount > 0 && (
                  <Badge variant="secondary">Доп. данные: {extraCount}</Badge>
                )}
              </div>
              <RankArrayActions
                index={index}
                count={levels.length}
                disabled={disabled || invalidInput}
                label={rowLabel}
                onMove={(from, to) =>
                  changeStructure(moveRankArrayEntry(value, from, to))
                }
                onRemove={(at) =>
                  changeStructure(removeRankArrayEntry(value, at))
                }
              />
            </div>
            {!view ? (
              <RankJsonField
                label="Исходный элемент уровня"
                value={tuple}
                disabled={disabled}
                path={["levels", index]}
                reportIssue={reportIssue}
                onChange={(next) => replace(index, next)}
                description="Неизвестный формат сохранён без преобразования в tuple."
              />
            ) : (
              <>
                <FieldGroup className="grid grid-cols-1 gap-3 @sm/achievement-editor:grid-cols-2 @3xl/achievement-editor:grid-cols-4">
                  <RankNumberField
                    label="Номер · level"
                    value={view.level}
                    path={["levels", index, 0]}
                    disabled={disabled}
                    reportIssue={reportIssue}
                    error={
                      validation.errors.find(
                        (issue) => issue.path === `levels[${index}][0]`
                      )?.message
                    }
                    onChange={(next) =>
                      replace(index, patchRankLevelTuple(tuple, 0, next))
                    }
                  />
                  <RankNumberField
                    label="Порог прогресса · exp"
                    value={view.exp}
                    path={["levels", index, 1]}
                    disabled={disabled}
                    reportIssue={reportIssue}
                    error={
                      validation.errors.find(
                        (issue) => issue.path === `levels[${index}][1]`
                      )?.message
                    }
                    onChange={(next) =>
                      replace(index, patchRankLevelTuple(tuple, 1, next))
                    }
                  />
                  <RankTextField
                    label="Название уровня"
                    value={view.name}
                    disabled={disabled}
                    onChange={(next) =>
                      replace(index, patchRankLevelTuple(tuple, 2, next))
                    }
                  />
                  <RankNumberField
                    label="Мин. уровень персонажа"
                    value={view.reqLevel}
                    path={["levels", index, 3, "req_level"]}
                    disabled={disabled || !optionsEditable}
                    optional
                    missingType="string"
                    reportIssue={reportIssue}
                    description="req_level · необязательно"
                    onChange={(next) =>
                      replace(
                        index,
                        withRankLevelOption(tuple, "req_level", next)
                      )
                    }
                  />
                </FieldGroup>
                <RankModifiers
                  tuple={tuple}
                  index={index}
                  disabled={disabled}
                  invalidInput={hasInputIssue(["levels", index])}
                  reportIssue={reportIssue}
                  onChange={(next) => replace(index, next)}
                />
                {(extraCount > 0 ||
                  rankNumber(view.level) === null ||
                  rankNumber(view.exp) === null ||
                  !textSupported(view.name) ||
                  (view.reqLevel !== undefined &&
                    rankNumber(view.reqLevel) === null) ||
                  (view.modifiers !== undefined &&
                    !rankObject(view.modifiers))) && (
                  <details className="min-w-0">
                    <summary className="cursor-pointer text-sm text-muted-foreground">
                      Дополнительные данные уровня
                    </summary>
                    <FieldGroup className="mt-3">
                      {rankNumber(view.level) === null && (
                        <RankJsonField
                          label="Номер уровня (исходный JSON-тип)"
                          value={view.level}
                          path={["levels", index, 0]}
                          disabled={disabled}
                          reportIssue={reportIssue}
                          onChange={(next) =>
                            replace(index, patchRankLevelTuple(tuple, 0, next))
                          }
                        />
                      )}
                      {rankNumber(view.exp) === null && (
                        <RankJsonField
                          label="Порог exp (исходный JSON-тип)"
                          value={view.exp}
                          path={["levels", index, 1]}
                          disabled={disabled}
                          reportIssue={reportIssue}
                          onChange={(next) =>
                            replace(index, patchRankLevelTuple(tuple, 1, next))
                          }
                        />
                      )}
                      {!textSupported(view.name) && (
                        <RankJsonField
                          label="Название (исходный JSON-тип)"
                          value={view.name}
                          path={["levels", index, 2]}
                          disabled={disabled}
                          reportIssue={reportIssue}
                          onChange={(next) =>
                            replace(index, patchRankLevelTuple(tuple, 2, next))
                          }
                        />
                      )}
                      {view.tuple.length > 3 && !view.options && (
                        <RankJsonField
                          label="Параметры tuple[3]"
                          value={view.tuple[3]}
                          path={["levels", index, 3]}
                          disabled={disabled}
                          reportIssue={reportIssue}
                          onChange={(next) =>
                            replace(index, patchRankLevelTuple(tuple, 3, next))
                          }
                        />
                      )}
                      {view.modifiers !== undefined &&
                        !rankObject(view.modifiers) && (
                          <RankJsonField
                            label="Модификаторы (исходный формат)"
                            value={view.modifiers}
                            path={["levels", index, 3, "modifiers"]}
                            disabled={disabled}
                            reportIssue={reportIssue}
                            onChange={(next) =>
                              replace(
                                index,
                                withRankLevelOption(tuple, "modifiers", next)
                              )
                            }
                          />
                        )}
                      {view.reqLevel !== undefined &&
                        rankNumber(view.reqLevel) === null && (
                          <RankJsonField
                            label="req_level (исходный формат)"
                            value={view.reqLevel}
                            path={["levels", index, 3, "req_level"]}
                            disabled={disabled}
                            reportIssue={reportIssue}
                            onChange={(next) =>
                              replace(
                                index,
                                withRankLevelOption(tuple, "req_level", next)
                              )
                            }
                          />
                        )}
                      {extraOptions.map(([key, option]) => (
                        <RankJsonField
                          key={key}
                          label={key}
                          value={option}
                          path={["levels", index, 3, key]}
                          disabled={disabled}
                          reportIssue={reportIssue}
                          onChange={(next) =>
                            replace(
                              index,
                              withRankLevelOption(tuple, key, next)
                            )
                          }
                        />
                      ))}
                      {view.tail.map((tail, tailIndex) => (
                        <RankJsonField
                          key={tailIndex}
                          label={`Дополнительный элемент tuple[${tailIndex + 4}]`}
                          value={tail}
                          path={["levels", index, tailIndex + 4]}
                          disabled={disabled}
                          reportIssue={reportIssue}
                          onChange={(next) =>
                            replace(
                              index,
                              patchRankLevelTuple(tuple, tailIndex + 4, next)
                            )
                          }
                        />
                      ))}
                    </FieldGroup>
                  </details>
                )}
              </>
            )}
          </FieldSet>
        )
      })}
      <NewRankLevel
        levels={value}
        disabled={disabled || invalidInput}
        onAdd={(tuple) => changeStructure(appendRankArrayEntry(value, tuple))}
      />
    </div>
  )
}

type RelatedLabel = { name?: string; error?: string }

function useRankListLabels(links: CatalogLink[]): Record<string, RelatedLabel> {
  const key = JSON.stringify([
    ...new Map(links.map((link) => [JSON.stringify(link), link])).values(),
  ])
  const [resolved, setResolved] = useState<{
    key: string
    labels: Record<string, RelatedLabel>
  }>({ key: "", labels: {} })
  useEffect(() => {
    let live = true
    const requested: CatalogLink[] = JSON.parse(key)
    if (!requested.length) return
    Promise.all(
      requested.map(async (link): Promise<[string, RelatedLabel]> => {
        try {
          const record = await catalogRecord(link.table, link.id)
          return [
            JSON.stringify(link),
            {
              name: entityText(record.effective.name) || record.name || link.id,
            },
          ]
        } catch (error) {
          return [
            JSON.stringify(link),
            { error: error instanceof Error ? error.message : String(error) },
          ]
        }
      })
    ).then((entries) => {
      if (live) setResolved({ key, labels: Object.fromEntries(entries) })
    })
    return () => {
      live = false
    }
  }, [key])
  return resolved.key === key ? resolved.labels : {}
}

function RankRelatedList({
  value,
  channel,
  disabled,
  invalidInput,
  onChange,
  onNavigate,
  reportIssue,
}: {
  value: unknown
  channel: unknown
  disabled: boolean
  invalidInput: boolean
  onChange: (value: unknown) => void
  onNavigate: (link: CatalogLink) => void
  reportIssue: ReportIssue
}) {
  const target = rankChannelTarget(channel)
  const entries = Array.isArray(value) ? value : []
  const links = entries.flatMap((entry) => {
    const link = rankListLink(channel, entry)
    return link ? [link] : []
  })
  const labels = useRankListLabels(links)
  const [newId, setNewId] = useState("")
  const [structureVersion, setStructureVersion] = useState(0)
  const id = useId()
  const newIdResult = rankIdEdit(undefined, newId)
  const canAdd = newIdResult.ok
  const duplicateIds = links
    .filter(
      (link, index) =>
        links.findIndex((other) => other.id === link.id) !== index
    )
    .map((link) => link.id)
  const changeStructure = (next: unknown) => {
    reportIssue(["list"], value)
    setStructureVersion((version) => version + 1)
    onChange(next)
  }
  if (!target) {
    return (
      <FieldGroup>
        <Alert>
          <AlertTriangleIcon />
          <AlertTitle>
            {channel === null || channel === undefined || channel === ""
              ? "Без канала"
              : "Другой канал"}
          </AlertTitle>
          <AlertDescription>
            Ссылки распознаются только для have_item и monster_kill. Текущий
            chanel и формат list сохраняются без преобразования.
          </AlertDescription>
        </Alert>
        {value !== undefined && (
          <RankJsonField
            label="list (исходный формат)"
            value={value}
            path={["list"]}
            disabled={disabled}
            reportIssue={reportIssue}
            onChange={onChange}
          />
        )}
      </FieldGroup>
    )
  }
  if (value !== undefined && !Array.isArray(value)) {
    return (
      <FieldGroup>
        <RankJsonField
          label="list (исходный формат)"
          value={value}
          path={["list"]}
          disabled={disabled}
          reportIssue={reportIssue}
          onChange={onChange}
          description="Это не массив IDs. Формат не заменяется автоматически."
        />
        {value === null && (
          <Button
            type="button"
            variant="outline"
            className="max-w-full self-start"
            disabled={disabled || invalidInput}
            onClick={() => onChange([])}
          >
            <span className="truncate">
              Задать пустой список IDs вместо null
            </span>
          </Button>
        )}
      </FieldGroup>
    )
  }
  const noun = target === "items" ? "Предмет" : "Монстр"
  return (
    <FieldGroup>
      <FieldDescription>
        {target === "items"
          ? "Засчитываемые предметы из items (item_id)."
          : "Засчитываемые монстры из monsters (monster_id)."}{" "}
        Изменение канала не меняет IDs.
      </FieldDescription>
      {invalidInput && (
        <FieldDescription>
          Исправьте некорректный ввод перед добавлением, удалением, перемещением
          IDs или сменой канала.
        </FieldDescription>
      )}
      {duplicateIds.length > 0 && (
        <Alert>
          <AlertTriangleIcon />
          <AlertDescription>
            Повторяющиеся IDs: {[...new Set(duplicateIds)].join(", ")}. Список
            не исправляется автоматически.
          </AlertDescription>
        </Alert>
      )}
      {entries.length === 0 && (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Связанный список пуст</EmptyTitle>
            <EmptyDescription>
              Добавьте ID {target === "items" ? "предмета" : "монстра"}, который
              должен учитываться.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {entries.map((entry, index) => {
        const link = rankListLink(channel, entry)
        const resolved = link ? labels[JSON.stringify(link)] : undefined
        return (
          <FieldSet
            key={`${structureVersion}:${index}`}
            className="min-w-0 rounded-lg border p-3"
          >
            <FieldLegend variant="label">
              {noun} · строка {index + 1}
            </FieldLegend>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {link ? (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="max-w-full min-w-0"
                  title={resolved?.error ?? `${link.table} · ${link.id}`}
                  onClick={() => onNavigate(link)}
                >
                  <span className="truncate">
                    {resolved?.name ?? `${noun} #${link.id}`}
                  </span>
                  <ExternalLinkIcon data-icon="inline-end" />
                </Button>
              ) : (
                <span className="text-xs text-muted-foreground">
                  ID не распознан: элемент сохранён в исходном формате
                </span>
              )}
              <RankArrayActions
                index={index}
                count={entries.length}
                label={`${noun}, строка ${index + 1}`}
                disabled={disabled || invalidInput}
                onMove={(from, to) =>
                  changeStructure(moveRankArrayEntry(value, from, to))
                }
                onRemove={(at) =>
                  changeStructure(removeRankArrayEntry(value, at))
                }
              />
            </div>
            {resolved?.error && (
              <FieldDescription>
                Название не удалось загрузить. Ссылка на {target} · {link?.id}{" "}
                остаётся доступна.
              </FieldDescription>
            )}
            {typeof entry === "number" || typeof entry === "string" ? (
              <RankNumberField
                label={target === "items" ? "ID предмета" : "ID монстра"}
                value={entry}
                path={["list", index]}
                disabled={disabled}
                integer
                reportIssue={reportIssue}
                onChange={(next) =>
                  onChange(replaceRankArrayEntry(value, index, next))
                }
              />
            ) : (
              <RankJsonField
                label="Элемент list (JSON)"
                value={entry}
                path={["list", index]}
                disabled={disabled}
                reportIssue={reportIssue}
                onChange={(next) =>
                  onChange(replaceRankArrayEntry(value, index, next))
                }
              />
            )}
          </FieldSet>
        )
      })}
      <FieldGroup className="flex-col gap-3 @sm/achievement-editor:flex-row @sm/achievement-editor:items-end">
        <Field
          className="@sm/achievement-editor:max-w-48"
          data-disabled={disabled}
          data-invalid={newId !== "" && !canAdd}
        >
          <FieldLabel htmlFor={id}>
            Новый ID {target === "items" ? "предмета" : "монстра"}
          </FieldLabel>
          <Input
            id={id}
            value={newId}
            inputMode="numeric"
            disabled={disabled}
            aria-invalid={newId !== "" && !canAdd}
            placeholder="Целочисленный ID"
            onChange={(event) => setNewId(event.target.value)}
          />
        </Field>
        <Button
          type="button"
          variant="outline"
          disabled={disabled || invalidInput || !canAdd}
          onClick={() => {
            if (newIdResult.ok) {
              changeStructure(appendRankArrayEntry(value, newIdResult.value))
              setNewId("")
            }
          }}
        >
          <PlusIcon data-icon="inline-start" /> Добавить ID
        </Button>
      </FieldGroup>
    </FieldGroup>
  )
}

const PRIMARY_FIELDS = new Set([
  "name",
  "description",
  "tier",
  "type",
  "icon",
  "is_active",
  "is_default",
  "start_exp",
  "start_level",
  "sortby",
  "levels",
  "chanel",
  "list",
  "param",
  "rank_id",
  "class",
  "schema",
])

function AchievementEditorBody({
  table,
  record,
  attributes,
  effective,
  disabled,
  onChange,
  onNavigate,
  onValidationChange,
}: EntityEditorProps) {
  const [tab, setTab] = useState("general")
  const [inputIssues, setInputIssues] = useState<Record<string, InputIssue>>({})
  const field = (name: string) => rankFieldValue(attributes, effective, name)
  const classValue = field("class")
  const achievement = classValue === ACHIEVEMENT_CLASS
  const reputation = classValue === REPUTATION_CLASS
  const supported = table === "ranks" && (achievement || reputation)
  const readOnly = disabled || !supported
  const levelValidation = useMemo(
    () => validateRankLevels(rankFieldValue(attributes, effective, "levels")),
    [attributes, effective]
  )
  const currentPathValue = (path: RankPath): unknown => {
    let value = rankFieldValue(attributes, effective, String(path[0]))
    for (const key of path.slice(1)) {
      if (Array.isArray(value) && typeof key === "number") value = value[key]
      else value = rankObject(value)?.[String(key)]
    }
    return value
  }
  const activeInputIssues = Object.values(inputIssues).filter(
    (issue) => issue.source === valueToken(currentPathValue(issue.path))
  )
  const hasInputIssue = (path: RankPath) =>
    activeInputIssues.some((issue) =>
      path.every((part, index) => issue.path[index] === part)
    )
  const localErrors = activeInputIssues.map((issue) => issue.message)
  const numericErrors = ["start_level", "start_exp", "sortby"].flatMap(
    (key) => {
      const value = field(key)
      return value !== undefined &&
        value !== null &&
        (typeof value === "number" || typeof value === "string") &&
        rankNumber(value) === null
        ? [`${key}: значение должно быть конечным числом.`]
        : []
    }
  )
  const validationKey = JSON.stringify(
    readOnly
      ? []
      : [
          ...new Set([
            ...levelValidation.errors.map((issue) => issue.message),
            ...numericErrors,
            ...localErrors,
          ]),
        ]
  )
  const notifyValidation = useEffectEvent((errors: string[]) =>
    onValidationChange?.(errors)
  )
  useEffect(() => {
    notifyValidation(JSON.parse(validationKey))
  }, [validationKey])
  useEffect(
    () => () => {
      notifyValidation([])
    },
    []
  )
  const reportIssue: ReportIssue = (path, source, message, owner) => {
    const key = owner ?? JSON.stringify(path)
    setInputIssues((previous) => {
      if (!message) {
        const matchingKeys = owner
          ? Object.hasOwn(previous, key)
            ? [key]
            : []
          : Object.keys(previous).filter((key) =>
              path.every((part, index) => previous[key].path[index] === part)
            )
        if (!matchingKeys.length) return previous
        const next = { ...previous }
        for (const key of matchingKeys) delete next[key]
        return next
      }
      const issue: InputIssue = { path, source: valueToken(source), message }
      if (
        previous[key]?.source === issue.source &&
        previous[key]?.message === message
      )
        return previous
      return { ...previous, [key]: issue }
    })
  }
  const setField = (name: string, value: unknown) => {
    if (readOnly) return
    const next = withRankAttribute(attributes, name, value)
    if (next !== attributes) onChange(next)
  }
  const name = entityText(field("name")) || record.name
  const title = achievement
    ? "Достижение"
    : reputation
      ? "Репутация"
      : classValue === "Rank::PvP"
        ? "PvP-ранг"
        : "Ранг другого класса"
  const tier = field("tier")
  const tierSupported = textSupported(tier)
  const tierKnown = ACHIEVEMENT_TIERS.some((choice) => choice.value === tier)
  const category = tierKnown
    ? `known:${String(tier)}`
    : tier === undefined || tier === null || tier === ""
      ? "empty"
      : "unknown"
  const extraFields = Object.entries(attributes).filter(
    ([key]) => !PRIMARY_FIELDS.has(key)
  )
  const nonstandardFields = [
    "name",
    "description",
    "tier",
    "type",
    "icon",
    "chanel",
    "is_active",
    "is_default",
    "start_exp",
    "start_level",
    "sortby",
  ].filter((key) => {
    const value = field(key)
    if (value === undefined || value === null) return false
    if (key === "is_active" || key === "is_default")
      return !rankFlagSupported(value)
    if (key === "start_exp" || key === "start_level" || key === "sortby")
      return rankNumber(value) === null
    return !textSupported(value)
  })
  const id = useId()
  return (
    <section
      className="@container/achievement-editor flex min-w-0 flex-col gap-5 rounded-xl border bg-card p-4 wrap-anywhere sm:p-5"
      aria-label={`Редактор: ${title}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-medium">{title}</h2>
            {achievement && (
              <Badge variant="outline" className="max-w-full">
                <span className="truncate" title={entityText(tier)}>
                  {ACHIEVEMENT_TIERS.find((choice) => choice.value === tier)
                    ?.label ??
                    (entityText(tier) || "Без категории")}
                </span>
              </Badge>
            )}
            {readOnly && <Badge variant="secondary">Только просмотр</Badge>}
          </div>
          <p className="text-xs break-all text-muted-foreground">
            {table} · {record.id} · {entityText(classValue)}
          </p>
        </div>
        <Badge variant="secondary">
          Уровней:{" "}
          {Array.isArray(field("levels"))
            ? (field("levels") as unknown[]).length
            : "—"}
        </Badge>
      </header>
      {!supported && (
        <Alert>
          <AlertTriangleIcon />
          <AlertTitle>Это не достижение и не репутация</AlertTitle>
          <AlertDescription>
            Класс не меняется. Данные показаны для просмотра; уровни другого
            формата не преобразуются.
          </AlertDescription>
        </Alert>
      )}
      {reputation && (
        <Alert>
          <AlertDescription>
            Репутация — отдельный вид ранга, не достижение. Tuple-уровни
            редактируются без изменения class.
          </AlertDescription>
        </Alert>
      )}
      {JSON.parse(validationKey).length > 0 && (
        <Alert variant="destructive">
          <AlertTriangleIcon />
          <AlertTitle>Проверьте значения</AlertTitle>
          <AlertDescription>
            <ul className="ml-4 flex list-disc flex-col gap-1">
              {(JSON.parse(validationKey) as string[]).map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      <Tabs value={tab} onValueChange={setTab} className="min-w-0 gap-4">
        <div className="max-w-full overflow-x-auto">
          <TabsList aria-label="Разделы редактора ранга">
            <TabsTrigger value="general">Параметры</TabsTrigger>
            <TabsTrigger value="levels">Уровни</TabsTrigger>
            <TabsTrigger value="related">Связи</TabsTrigger>
            <TabsTrigger value="technical">Данные</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="general" forceMount hidden={tab !== "general"}>
          <FieldGroup>
            <FieldSet>
              <FieldLegend variant="label">Название и оформление</FieldLegend>
              <RankIconPreview
                icon={field("icon")}
                rankId={field("rank_id") ?? record.id}
                name={name}
              />
              <FieldGroup>
                <RankTextField
                  label="Название"
                  value={field("name")}
                  disabled={readOnly}
                  onChange={(value) => setField("name", value)}
                />
                <RankTextField
                  label="Описание"
                  value={field("description")}
                  multiline
                  disabled={readOnly}
                  onChange={(value) => setField("description", value)}
                />
                <RankTextField
                  label="Иконка"
                  value={field("icon")}
                  disabled={readOnly}
                  description="Имя PNG из utils/bitmaps, например pve_moneybox. Пустое значение использует rank_id только для просмотра."
                  onChange={(value) => setField("icon", value)}
                />
              </FieldGroup>
            </FieldSet>
            <Separator />
            <FieldSet>
              <FieldLegend variant="label">
                Категория и учёт прогресса
              </FieldLegend>
              <FieldGroup>
                <Field data-disabled={readOnly || !tierSupported}>
                  <FieldLabel id={`${id}-tier`}>Категория · tier</FieldLabel>
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    size="sm"
                    className="max-w-full flex-wrap"
                    value={category}
                    disabled={readOnly || !tierSupported}
                    aria-labelledby={`${id}-tier`}
                    onValueChange={(value) => {
                      if (value.startsWith("known:"))
                        setField("tier", value.slice(6))
                      else if (value === "empty") setField("tier", "")
                    }}
                  >
                    {ACHIEVEMENT_TIERS.map((choice) => (
                      <ToggleGroupItem
                        key={choice.value}
                        value={`known:${choice.value}`}
                      >
                        {choice.label}
                      </ToggleGroupItem>
                    ))}
                    <ToggleGroupItem value="empty">
                      Без категории
                    </ToggleGroupItem>
                    {category === "unknown" && (
                      <ToggleGroupItem value="unknown" className="max-w-full">
                        <span className="truncate" title={entityText(tier)}>
                          Другое: {entityText(tier) || "JSON"}
                        </span>
                      </ToggleGroupItem>
                    )}
                  </ToggleGroup>
                  <FieldDescription>
                    {reputation
                      ? "tier не превращает репутацию в достижение."
                      : "Категории оригинального клиента: pve, hunter, pvp. Определяющий признак достижения — class."}
                  </FieldDescription>
                </Field>
                <RankSelectField
                  label="Тип счётчика · type"
                  value={field("type")}
                  disabled={readOnly}
                  options={ACHIEVEMENT_TYPES}
                  emptyLabel="Не задано · схема: grow"
                  description="Имена подтверждены схемой и реальными данными. Пользовательский тип сохраняется; обработчик здесь не переопределяется."
                  onChange={(value) => setField("type", value)}
                />
              </FieldGroup>
            </FieldSet>
            <Separator />
            <FieldSet>
              <FieldLegend variant="label">Доступность</FieldLegend>
              <FieldGroup className="grid grid-cols-1 gap-4 @xl/achievement-editor:grid-cols-2">
                {[
                  {
                    key: "is_active",
                    label: "Активен",
                    description: "Ранг используется в игре.",
                  },
                  {
                    key: "is_default",
                    label: "Выдаётся по умолчанию",
                    description: "Исходный флаг is_default.",
                  },
                ].map((flag) => (
                  <Field
                    key={flag.key}
                    orientation="horizontal"
                    data-disabled={
                      readOnly || !rankFlagSupported(field(flag.key))
                    }
                  >
                    <FieldContent>
                      <FieldLabel htmlFor={`${id}-${flag.key}`}>
                        {flag.label}
                      </FieldLabel>
                      <FieldDescription>{flag.description}</FieldDescription>
                    </FieldContent>
                    <Switch
                      id={`${id}-${flag.key}`}
                      checked={rankFlagChecked(field(flag.key))}
                      disabled={readOnly || !rankFlagSupported(field(flag.key))}
                      onCheckedChange={(checked) =>
                        setField(
                          flag.key,
                          rankFlagEdit(field(flag.key), checked)
                        )
                      }
                    />
                  </Field>
                ))}
              </FieldGroup>
            </FieldSet>
            <FieldSet>
              <FieldLegend variant="label">
                Начальный прогресс и порядок
              </FieldLegend>
              <FieldGroup className="grid grid-cols-1 gap-3 @xl/achievement-editor:grid-cols-3">
                {[
                  { key: "start_level", label: "Начальный уровень" },
                  { key: "start_exp", label: "Начальный прогресс" },
                  { key: "sortby", label: "Порядок отображения" },
                ].map((entry) => (
                  <RankNumberField
                    key={entry.key}
                    label={entry.label}
                    description={entry.key}
                    value={field(entry.key)}
                    path={[entry.key]}
                    disabled={readOnly}
                    reportIssue={reportIssue}
                    error={
                      field(entry.key) !== undefined &&
                      field(entry.key) !== null &&
                      rankNumber(field(entry.key)) === null
                        ? "Значение должно быть конечным числом."
                        : undefined
                    }
                    onChange={(value) => setField(entry.key, value)}
                  />
                ))}
              </FieldGroup>
              <FieldDescription>
                Начальные значения не пересчитывают пороги уровней.
              </FieldDescription>
            </FieldSet>
          </FieldGroup>
        </TabsContent>
        <TabsContent value="levels" forceMount hidden={tab !== "levels"}>
          <RankLevels
            value={field("levels")}
            disabled={readOnly}
            hasInputIssue={hasInputIssue}
            reportIssue={reportIssue}
            onChange={(value) => setField("levels", value)}
          />
        </TabsContent>
        <TabsContent value="related" forceMount hidden={tab !== "related"}>
          <FieldGroup>
            <RankSelectField
              label="Канал событий · chanel"
              value={field("chanel")}
              disabled={readOnly || hasInputIssue(["list"])}
              options={[
                { value: "have_item", label: "Предметы · have_item" },
                {
                  value: "monster_kill",
                  label: "Убийства монстров · monster_kill",
                },
              ]}
              emptyLabel="Без канала"
              emptyValue={null}
              description="chanel — исходное имя поля. list не очищается и не преобразуется. Перед сменой канала исправьте некорректный ввод в list."
              onChange={(value) => setField("chanel", value)}
            />
            <RankRelatedList
              value={field("list")}
              channel={field("chanel")}
              disabled={readOnly}
              invalidInput={hasInputIssue(["list"])}
              reportIssue={reportIssue}
              onNavigate={onNavigate}
              onChange={(value) => setField("list", value)}
            />
          </FieldGroup>
        </TabsContent>
        <TabsContent value="technical" forceMount hidden={tab !== "technical"}>
          <FieldGroup>
            <FieldSet>
              <FieldLegend variant="label">
                Идентификаторы · только чтение
              </FieldLegend>
              <FieldGroup className="grid grid-cols-1 gap-3 @sm/achievement-editor:grid-cols-2">
                {[
                  { label: "Ключ каталога", value: record.id },
                  { label: "rank_id", value: field("rank_id") },
                  { label: "class", value: classValue },
                  { label: "schema", value: field("schema") },
                ].map((entry) => (
                  <RankTextField
                    key={entry.label}
                    label={entry.label}
                    value={entry.value}
                    readOnly
                    disabled={false}
                    onChange={() => {}}
                  />
                ))}
              </FieldGroup>
            </FieldSet>
            <Separator />
            <RankJsonField
              label="Параметры обработчика · param"
              value={field("param")}
              path={["param"]}
              disabled={readOnly}
              reportIssue={reportIssue}
              description="Произвольные параметры в исходном JSON-типе. Отсутствие, null и пустой объект различаются."
              onChange={(value) => setField("param", value)}
            />
            {nonstandardFields.map((key) => (
              <RankJsonField
                key={key}
                label={`${key} (исходный JSON-тип)`}
                value={field(key)}
                path={[key]}
                disabled={readOnly}
                reportIssue={reportIssue}
                onChange={(value) => setField(key, value)}
              />
            ))}
            <FieldSet>
              <FieldLegend variant="label">Другие атрибуты</FieldLegend>
              <FieldDescription>
                Неизвестные атрибуты верхнего уровня — только просмотр: их
                нельзя заменить, удалить или обнулить. Вложенные параметры
                известных полей редактируются в своих разделах.
              </FieldDescription>
              {extraFields.length ? (
                <FieldGroup>
                  {extraFields.map(([key, value]) => (
                    <RankJsonField
                      key={key}
                      label={key}
                      value={value}
                      path={[key]}
                      disabled
                      reportIssue={reportIssue}
                      onChange={(next) => setField(key, next)}
                    />
                  ))}
                </FieldGroup>
              ) : (
                <FieldDescription>Дополнительных полей нет.</FieldDescription>
              )}
            </FieldSet>
          </FieldGroup>
        </TabsContent>
      </Tabs>
    </section>
  )
}

export function AchievementEditor(props: EntityEditorProps) {
  return (
    <AchievementEditorBody
      key={`${props.table}:${props.record.id}:${props.record.revision}`}
      {...props}
    />
  )
}
