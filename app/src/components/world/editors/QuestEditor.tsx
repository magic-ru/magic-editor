import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"
import { ArrowDown, ArrowUp, ArrowUpRight, CircleAlert, Info, ListChecks, Package, Plus, Trash2 } from "lucide-react"
import type { EntityAttributes, EntityEditorProps } from "@/components/world/entity-editor-types"
import type { CatalogLink } from "@/lib/catalog-api"
import { graficUrl } from "@/lib/assets"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import {
  Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import {
  deleteQuestTask, moveQuestTask, newQuestTask, QUEST_TASK_SPECS,
  questDisplayValue, questFieldLabel, questFlag, questFlagInput, questItemIconPath, questItemRewardDraft, questListTouched, questNumberDraft, questNumberError,
  questObject, questParentIndex, questPathKey, questRankCondition,
  questTaskSpec, questTaskStructureWarning, questTestMarker, questText,
  remapQuestDrafts, removeQuestPath, setQuestPath, splitQuestItemReward, validateQuestEdits,
  type QuestIssue, type QuestItemRewardDraft, type QuestNumberDraft, type QuestPath,
} from "./quest-model"
import { useQuestRecord, useQuestReferenceValidation } from "./quest-records"
import { QuestTiming } from "./quest-timing"
import { Picker } from "../studio/Picker"
import { loadChoices, type Choices, type Option } from "../studio/model"

type Editor = {
  attributes: EntityAttributes
  disabled: boolean
  uid: string
  issues: QuestIssue[]
  value: (path: QuestPath) => unknown
  change: (path: QuestPath, value: unknown) => void
  remove: (path: QuestPath) => void
  list: (path: QuestPath, value: unknown[], order: readonly number[], added?: readonly number[]) => void
  navigate: (link: CatalogLink) => void
  drafts: ReadonlyMap<string, FieldDraft>
  remember: (path: QuestPath, draft: FieldDraft) => void
  choices?: Choices
}

type FieldDraft = { kind: "number"; draft: QuestNumberDraft } | { kind: "item"; draft: QuestItemRewardDraft }

const primitive = (value: unknown) => value === undefined || value === null || typeof value === "string" || typeof value === "number"
const fieldId = (editor: Editor, path: QuestPath) => `${editor.uid}-${path.map(String).join("-")}`
const errorAt = (editor: Editor, path: QuestPath) => editor.issues.find(issue => questPathKey(issue.path) === questPathKey(path))?.message
const indices = (values: readonly unknown[]) => values.map((_, index) => index)
const statusLabels: Record<string, string> = { ready: "Готов к выдаче", taken: "Взят", complete: "Завершён" }

function TechnicalData({ value, label = "Технические данные", open = false }: { value: unknown; label?: string; open?: boolean }) {
  return (
    <details className="min-w-0 rounded-lg border p-3" open={open || undefined}>
      <summary className="cursor-pointer text-sm font-medium">{label}</summary>
      <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs text-muted-foreground">
        {JSON.stringify(value, null, 2) ?? "Поле отсутствует"}
      </pre>
    </details>
  )
}

function PreservedShape({ value, label }: { value: unknown; label: string }) {
  return (
    <FieldSet className="min-w-0">
      <FieldLegend variant="label">{label}</FieldLegend>
      <Alert>
        <Info />
        <AlertTitle>Нестандартная структура сохранена</AlertTitle>
        <AlertDescription>Это значение доступно только для просмотра. Его можно изменить в общих технических данных записи.</AlertDescription>
      </Alert>
      <TechnicalData value={value} />
    </FieldSet>
  )
}

function TextField({ editor, path, label, description, multiline = false }: {
  editor: Editor; path: QuestPath; label: string; description?: string; multiline?: boolean
}) {
  const value = editor.value(path)
  if (!primitive(value)) return <PreservedShape label={label} value={value} />
  const id = fieldId(editor, path)
  const error = errorAt(editor, path)
  return (
    <Field data-disabled={editor.disabled} data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {multiline ? (
        <Textarea id={id} value={questText(value)} disabled={editor.disabled} rows={5} aria-invalid={!!error}
          onChange={event => editor.change(path, event.target.value)} />
      ) : (
        <Input id={id} value={questText(value)} disabled={editor.disabled} aria-invalid={!!error}
          onChange={event => editor.change(path, event.target.value)} />
      )}
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{error}</FieldError>
    </Field>
  )
}

function NumberField({ editor, path, label, description, placeholder }: {
  editor: Editor; path: QuestPath; label: string; description?: string; placeholder?: string
}) {
  const value = editor.value(path)
  if (!primitive(value)) return <PreservedShape label={label} value={value} />
  const id = fieldId(editor, path)
  const error = errorAt(editor, path)
  return (
    <Field data-disabled={editor.disabled} data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NumericInput editor={editor} path={path} id={id} inputMode="decimal" value={value} disabled={editor.disabled} invalid={!!error}
        placeholder={placeholder} onChange={next => editor.change(path, next)} />
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{error}</FieldError>
    </Field>
  )
}

function NumericInput({ editor, path, value, onChange, invalid, ...props }: {
  editor: Editor; path: QuestPath;
  value: unknown; onChange: (value: unknown) => void; invalid: boolean; id: string;
  inputMode: "numeric" | "decimal"; disabled: boolean; placeholder?: string
}) {
  const stored = editor.drafts.get(questPathKey(path))
  const draft = stored?.kind === "number" ? stored.draft : null
  const current = draft && Object.is(draft.value, value) ? draft : null
  return <Input {...props} value={current ? current.text : questText(value)} aria-invalid={invalid}
    onChange={event => {
      if (editor.disabled) return
      const next = questNumberDraft(value, current, event.target.value)
      editor.remember(path, { kind: "number", draft: next })
      onChange(next.value)
    }} />
}

function ItemIcon({ path }: { path: string | null }) {
  const [failed, setFailed] = useState<string | null>(null)
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-muted/30">
      {path && failed !== path ? (
        <img src={graficUrl(path)} alt="" loading="lazy" className="size-8 object-contain" onError={() => setFailed(path)} />
      ) : <Package className="size-4 text-muted-foreground" aria-label="Иконка недоступна" />}
    </span>
  )
}

function RecordLink({ table, value, navigate, item = false, zero = false }: {
  table: string; value: unknown; navigate: (link: CatalogLink) => void; item?: boolean; zero?: boolean
}) {
  const valid = !questNumberError(value, { integer: true, min: zero ? 0 : 1 })
  const numericId = valid ? String(Number(value)) : ""
  const id = numericId === "0" ? "" : numericId
  const result = useQuestRecord(table, id)
  const icon = result.status === "loaded" && item
    ? questItemIconPath(result.record.attributes?.icon ?? result.record.effective.icon)
    : null
  if (!valid || value === undefined || value === null || value === "") return null
  const name = numericId === "0" ? "0 · без ограничения, не ссылка"
    : result.status === "loaded" ? result.record.name || `${table} #${id}`
      : result.status === "missing" ? `Запись #${id} не найдена`
        : result.status === "unavailable" ? `#${id} · каталог недоступен`
          : `#${id} · загрузка названия…`
  return (
    <div className="flex min-w-0 items-center gap-2">
      {item && <ItemIcon path={icon} />}
      <span className="min-w-0 flex-1 break-words text-sm text-muted-foreground">{name}</span>
      {id && (
        <Button type="button" variant="ghost" size="icon-sm" title={`Открыть ${table} #${id}`} aria-label={`Открыть ${table} #${id}`}
          disabled={result.status === "missing"} onClick={() => navigate({ table, id })}>
          <ArrowUpRight />
        </Button>
      )}
    </div>
  )
}

function RankLink({ id, navigate }: { id: string; navigate: (link: CatalogLink) => void }) {
  const result = useQuestRecord("ranks", id)
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="min-w-0 flex-1 break-words text-sm text-muted-foreground">
        {result.status === "loaded" ? result.record.name : result.status === "missing" ? `Ранг ${id} не найден`
          : result.status === "unavailable" ? `${id} · каталог недоступен` : `${id} · загрузка названия…`}
      </span>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Открыть ранг ${id}`} disabled={!id || result.status === "missing"}
        onClick={() => navigate({ table: "ranks", id })}>
        <ArrowUpRight />
      </Button>
    </div>
  )
}

function ReferenceField({ editor, path, label, table, zero = false, description, remove, options }: {
  editor: Editor; path: QuestPath; label: string; table: string; zero?: boolean; description?: string; remove?: () => void; options?: Option[]
}) {
  const value = editor.value(path)
  if (!primitive(value)) return <PreservedShape label={label} value={value} />
  const id = fieldId(editor, path)
  const pickId = (next: string) => editor.change(path, typeof value === "number" && next !== "" && Number.isFinite(Number(next)) ? Number(next) : next)
  const error = errorAt(editor, path)
  return (
    <Field data-disabled={editor.disabled} data-invalid={!!error}>
      <div className="flex items-center gap-2">
        {options && !editor.disabled ? <div className="min-w-0 flex-1"><Picker label={label} options={options} value={questText(value)} placeholder={`Найти: ${label.toLocaleLowerCase()}`}
          onPick={pickId} /></div> : <><FieldLabel htmlFor={id}>{label}</FieldLabel><NumericInput editor={editor} path={path} id={id} inputMode="numeric" value={value} disabled={editor.disabled} invalid={!!error} placeholder="Номер"
          onChange={next => editor.change(path, next)} /> </>}
        {remove && <Button type="button" variant="outline" size="icon" disabled={editor.disabled} aria-label={`Убрать ${label.toLocaleLowerCase()}`}
          onClick={remove}><Trash2 /></Button>}
      </div>
      {options && !editor.disabled && <details className="text-sm"><summary className="cursor-pointer text-muted-foreground">По номеру</summary><NumericInput editor={editor} path={path} id={`${id}-number`} inputMode="numeric" value={value} disabled={editor.disabled} invalid={!!error} placeholder="ID" onChange={next => editor.change(path, next)} /></details>}
      <RecordLink table={table} value={value} navigate={editor.navigate} item={table === "items"} zero={zero} />
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{error}</FieldError>
    </Field>
  )
}

function ReferenceList({ editor, path, label, table, many = false, zero = false, description, options }: {
  editor: Editor; path: QuestPath; label: string; table: string; many?: boolean; zero?: boolean; description?: string; options?: Option[]
}) {
  const value = editor.value(path)
  if ((many && value !== undefined && value !== null && !Array.isArray(value)) || (!many && Array.isArray(value))) {
    return <PreservedShape label={`${label} · сервер ожидает ${many ? "массив ID" : "одиночный ID"}`} value={value} />
  }
  if (!many) {
    return <ReferenceField editor={editor} path={path} label={label} table={table} zero={zero} description={description} options={options} />
  }
  const list = Array.isArray(value) ? value : []
  return (
    <FieldSet className="min-w-0">
      <FieldLegend variant="label">{label}</FieldLegend>
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldGroup>
        {list.map((entry, index) => primitive(entry) ? (
          <ReferenceField key={index} editor={editor} path={[...path, index]} label={`${label} · ${index + 1}`} table={table} zero={zero}
          options={options} remove={() => editor.list(path, list.filter((_, child) => child !== index), indices(list).filter(child => child !== index))} />
        ) : <TechnicalData key={index} value={entry} label={`Нестандартная цель ${index + 1} · только просмотр`} />)}
      </FieldGroup>
      {!list.length && <FieldDescription>Список пуст; одиночные ссылки и массивы не преобразуются автоматически.</FieldDescription>}
      <FieldError>{errorAt(editor, path)}</FieldError>
      <Button type="button" variant="outline" size="sm" className="self-start" disabled={editor.disabled}
        onClick={() => editor.list(path, [...list, null], indices(list), [list.length])}>
        <Plus data-icon="inline-start" /> Добавить цель
      </Button>
    </FieldSet>
  )
}

function ConfirmDelete({ title, description, disabled, onConfirm, children }: {
  title: string; description: string; disabled: boolean; onConfirm: () => void; children?: ReactNode
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" size={children ? "sm" : "icon-sm"} disabled={disabled} aria-label={title}>
          <Trash2 data-icon={children ? "inline-start" : undefined} />{children}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Отмена</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={disabled} onClick={onConfirm}>Удалить</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function TaskParents({ editor, index, tasks }: { editor: Editor; index: number; tasks: unknown[] }) {
  const path = ["tasks", index, "parents"] as const
  const value = editor.value(path)
  if (value !== undefined && !Array.isArray(value)) return <PreservedShape label="Зависимости (parents)" value={value} />
  const parents = Array.isArray(value) ? value : []
  const error = errorAt(editor, path)
  return (
    <FieldSet className="min-w-0">
      <FieldLegend variant="label">Зависимости (parents)</FieldLegend>
      <FieldDescription>Укажите шаги, которые должны быть выполнены перед этим.</FieldDescription>
      <FieldGroup>
        {parents.map((parent, child) => {
          const selected = primitive(parent) && parent !== null && parent !== "" ? String(parent) : "unset"
          const parentIndex = questParentIndex(parent)
          const known = parentIndex !== null && parentIndex < tasks.length && parentIndex !== index && selected === String(parentIndex)
          const id = fieldId(editor, [...path, child])
          return (
            <Field key={child} data-invalid={!!error} data-disabled={editor.disabled}>
              <FieldLabel htmlFor={id}>Зависимость {child + 1}</FieldLabel>
              <div className="flex min-w-0 items-center gap-2">
                <Select value={selected} disabled={editor.disabled} onValueChange={next => editor.change([...path, child], typeof parent === "string" ? next : Number(next))}>
                  <SelectTrigger id={id} className="min-w-0 flex-1" aria-invalid={!!error}><SelectValue className="min-w-0 flex-1 truncate" /></SelectTrigger>
                  <SelectContent position="popper" className="max-w-(--radix-select-content-available-width)">
                    <SelectGroup>
                      {!known && <SelectItem value={selected} disabled>{selected === "unset" ? "Выберите шаг" : `Исходный индекс: ${selected}`}</SelectItem>}
                      {tasks.map((task, taskIndex) => taskIndex !== index && (
                        <SelectItem key={taskIndex} value={String(taskIndex)} disabled={parents.some((entry, other) => other !== child && questParentIndex(entry) === taskIndex)}>
                          {taskIndex + 1}. {questText(questObject(task)?.name) || "Без подписи"}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <Button type="button" variant="outline" size="icon" disabled={editor.disabled} aria-label={`Убрать зависимость ${child + 1}`}
                  onClick={() => editor.list(path, parents.filter((_, i) => i !== child), indices(parents).filter(i => i !== child))}><Trash2 /></Button>
              </div>
            </Field>
          )
        })}
      </FieldGroup>
      {!parents.length && <FieldDescription>{value === undefined ? "parents отсутствует; порядок выполнения не предполагается автоматически." : "Явных зависимостей нет (parents = [])."}</FieldDescription>}
      <FieldError>{error}</FieldError>
      <Button type="button" variant="outline" size="sm" className="self-start" disabled={editor.disabled || parents.length >= tasks.length - 1}
        onClick={() => editor.list(path, [...parents, null], indices(parents), [parents.length])}>
        <Plus data-icon="inline-start" /> Добавить зависимость
      </Button>
    </FieldSet>
  )
}

function TaskStates({ task }: { task: EntityAttributes }) {
  const states = ["done", "count", "generated"].filter(key => Object.hasOwn(task, key))
  return states.length ? (
    <div className="flex flex-wrap items-center gap-2" aria-label="Состояния из записи">
      {states.map(key => <Badge key={key} variant="secondary">{key} = {JSON.stringify(task[key])}</Badge>)}
    </div>
  ) : null
}

function TaskFields({ editor, index, tasks }: { editor: Editor; index: number; tasks: unknown[] }) {
  const task = questObject(tasks[index])
  const spec = questTaskSpec(task)
  if (!task || !spec) return (
    <FieldSet className="min-w-0">
      <FieldLegend>Шаг {index + 1} · неподдерживаемый класс</FieldLegend>
      <Alert>
        <Info />
        <AlertTitle>{questText(task?.class) || questText(task?.type) || "Класс не указан"} · только просмотр</AlertTitle>
        <AlertDescription>Специализированная форма для этого класса отсутствует. Шаг не преобразуется, все поля остаются нетронутыми.</AlertDescription>
      </Alert>
      {task?.name !== undefined && <p className="break-words text-sm">{questText(task.name)}</p>}
      <TechnicalData value={tasks[index]} label="Технические данные этого шага" open />
    </FieldSet>
  )
  const path = ["tasks", index] as const
  const displayed = new Set(["class", "name", "parents", "done", "count", "generated"])
  if (Object.hasOwn(task, "description")) displayed.add("description")
  if (spec.limit) displayed.add("limit")
  if (spec.item) displayed.add("item_id")
  if (spec.target) displayed.add("object_id")
  if (spec.compass) { displayed.add("compass_room"); displayed.add("compass_npc") }
  if (spec.effect) displayed.add("effect_id")
  if (spec.targetEffect) displayed.add("target_effect_id")
  if (spec.levelDiff) displayed.add("level_diff")
  if (spec.itemGroup) displayed.add("group")
  if (spec.probability) displayed.add("prob")
  const additional = Object.fromEntries(Object.entries(task).filter(([key]) => !displayed.has(key)))
  return (
    <div className="flex min-w-0 flex-col gap-5 rounded-lg border p-3 @md/quest:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-medium">Шаг {index + 1} · {spec.label}</h3>
      </div>
      <FieldGroup>
        <TextField editor={editor} path={[...path, "name"]} label="Подпись шага" />
        {Object.hasOwn(task, "description") && <TextField editor={editor} path={[...path, "description"]} label="Описание шага" multiline />}
        <FieldGroup className="grid grid-cols-1 @md/quest:grid-cols-2">
          {spec.limit && <NumberField editor={editor} path={[...path, "limit"]} label="Требуемое количество (limit)" />}
          {spec.probability && <NumberField editor={editor} path={[...path, "prob"]} label="Вероятность выпадения, % (prob)" description="Проверяется обработчиком генерации добычи: от 0 до 100." />}
          {spec.levelDiff && <NumberField editor={editor} path={[...path, "level_diff"]} label="Разница уровней (level_diff)" description="Параметр сохранён в исходном виде; диапазон уровней не рассчитывается." />}
          {spec.item && <ReferenceField editor={editor} path={[...path, "item_id"]} table="items" label="Предмет" options={task.class === "CollectQuest" || task.class === "CollectHiddenQuest" ? editor.choices?.questItems : editor.choices?.items} zero={spec.itemZero}
            description={spec.itemZero ? "При отсутствующем item_id или 0 сервер принимает любой предмет." : undefined} />}
          {spec.itemGroup && <TextField editor={editor} path={[...path, "group"]} label="Группа предметов (group)" description="Текстовый идентификатор из записи, не ID предмета." />}
        </FieldGroup>
        {spec.target && <ReferenceList editor={editor} path={[...path, "object_id"]} label={`${spec.target.label} (object_id)`}
          table={spec.target.table} many={spec.target.many} zero={spec.target.zero} options={spec.target.table === "monsters" ? editor.choices?.monsters : undefined}
          description={spec.className === "KillMob" ? "0 означает любого монстра. Отсутствующее поле не ограничивает цель; пустой массив не выполняет условие." : undefined} />}
        {(spec.effect || spec.targetEffect) && <FieldSet className="min-w-0">
          <FieldLegend variant="label">Эффекты в условиях</FieldLegend>
          <FieldGroup className="grid grid-cols-1 @md/quest:grid-cols-2">
            {spec.effect && <ReferenceList editor={editor} path={[...path, "effect_id"]} label="Эффект (effect_id)" table="effects" many zero />}
            {spec.targetEffect && <ReferenceList editor={editor} path={[...path, "target_effect_id"]} label="Эффект цели (target_effect_id)" table="effects" many zero />}
          </FieldGroup>
        </FieldSet>}
        {spec.compass && <FieldSet className="min-w-0">
          <FieldLegend variant="label">Указатели компаса</FieldLegend>
          <FieldDescription>Ссылки для указателей хранятся отдельно от целей шага и не подменяют их.</FieldDescription>
          <FieldGroup className="grid grid-cols-1 @md/quest:grid-cols-2">
            <ReferenceField editor={editor} path={[...path, "compass_room"]} label="Локация" table="rooms" options={editor.choices?.rooms} />
            <ReferenceField editor={editor} path={[...path, "compass_npc"]} label="Персонаж" table="room_objects" options={editor.choices?.npcs} />
          </FieldGroup>
        </FieldSet>}
        <TaskParents editor={editor} index={index} tasks={tasks} />
      </FieldGroup>
      <TaskStates task={task} />
      {(Object.keys(additional).length > 0) && <TechnicalData value={additional} label={`Дополнительные параметры · ${Object.keys(additional).join(", ")}`} />}
    </div>
  )
}

function QuestTasks({ editor, selected, select }: { editor: Editor; selected: number; select: (index: number) => void }) {
  const value = editor.attributes.tasks
  const [addClass, setAddClass] = useState("CollectQuest")
  if (value !== undefined && !Array.isArray(value)) return <PreservedShape value={value} label="Шаги квеста" />
  const tasks = Array.isArray(value) ? value : []
  const index = Math.max(0, Math.min(selected, tasks.length - 1))
  const structureWarning = questTaskStructureWarning(tasks)
  const move = (to: number) => {
    const result = moveQuestTask(tasks, index, to)
    editor.list(["tasks"], result.tasks, result.order)
    select(to)
  }
  const remove = () => {
    const result = deleteQuestTask(tasks, index)
    editor.list(["tasks"], result.tasks, result.order)
    select(Math.max(0, Math.min(index, result.tasks.length - 1)))
  }
  return (
    <FieldSet className="min-w-0">
      <FieldLegend>Шаги квеста</FieldLegend>
      <FieldDescription>Редактируется исходный массив tasks. Класс существующего шага не меняется; неизвестные поля и состояния сохраняются.</FieldDescription>
      {structureWarning && <Alert><Info /><AlertTitle>Порядок защищён</AlertTitle><AlertDescription>{structureWarning}</AlertDescription></Alert>}
      {tasks.length ? <>
        <FieldGroup className="flex-col gap-3 @md/quest:flex-row @md/quest:items-end">
          <Field className="min-w-0 flex-1">
            <FieldLabel htmlFor={`${editor.uid}-selected-task`}>Выбранный шаг · {index + 1} из {tasks.length}</FieldLabel>
            <Select value={String(index)} onValueChange={next => select(Number(next))}>
              <SelectTrigger id={`${editor.uid}-selected-task`} className="w-full min-w-0"><SelectValue className="min-w-0 flex-1 truncate" /></SelectTrigger>
              <SelectContent position="popper" className="max-w-(--radix-select-content-available-width)">
                <SelectGroup>{tasks.map((task, i) => <SelectItem key={i} value={String(i)}>
                  {i + 1}. {questText(questObject(task)?.name) || questTaskSpec(task)?.label || "Неподдерживаемый шаг"}
                </SelectItem>)}</SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" variant="outline" size="icon" title="Выше" aria-label="Переместить шаг выше"
              disabled={editor.disabled || !!structureWarning || index === 0} onClick={() => move(index - 1)}><ArrowUp /></Button>
            <Button type="button" variant="outline" size="icon" title="Ниже" aria-label="Переместить шаг ниже"
              disabled={editor.disabled || !!structureWarning || index === tasks.length - 1} onClick={() => move(index + 1)}><ArrowDown /></Button>
            <ConfirmDelete title={`Удалить шаг ${index + 1}?`} disabled={editor.disabled || !!structureWarning} onConfirm={remove}
              description="Шаг со всеми вложенными данными будет удалён из черновика. Ссылки parents на него уберутся, остальные индексы скорректируются. Изменения применяются общим сохранением записи.">Удалить шаг</ConfirmDelete>
          </div>
        </FieldGroup>
        <TaskFields key={index} editor={editor} index={index} tasks={tasks} />
      </> : <Empty className="border">
        <EmptyHeader><EmptyMedia variant="icon"><ListChecks /></EmptyMedia><EmptyTitle>В квесте пока нет шагов</EmptyTitle>
          <EmptyDescription>Выберите класс ниже и добавьте первый шаг.</EmptyDescription></EmptyHeader>
      </Empty>}
      <FieldGroup className="flex-col gap-3 @md/quest:flex-row @md/quest:items-end">
        <Field className="min-w-0 flex-1">
          <FieldLabel htmlFor={`${editor.uid}-new-task`}>Класс нового шага</FieldLabel>
          <Select value={addClass} disabled={editor.disabled} onValueChange={setAddClass}>
            <SelectTrigger id={`${editor.uid}-new-task`} className="w-full min-w-0"><SelectValue className="min-w-0 flex-1 truncate" /></SelectTrigger>
            <SelectContent position="popper" className="max-w-(--radix-select-content-available-width)">
              {[...new Set(QUEST_TASK_SPECS.map(spec => spec.group))].map(group => <SelectGroup key={group}>
                <SelectLabel>{group}</SelectLabel>
                {QUEST_TASK_SPECS.filter(spec => spec.group === group).map(spec => <SelectItem key={spec.className} value={spec.className}>{spec.label} · {spec.className}</SelectItem>)}
              </SelectGroup>)}
            </SelectContent>
          </Select>
        </Field>
        <Button type="button" variant="outline" disabled={editor.disabled} onClick={() => {
          const task = newQuestTask(addClass)
          if (!task) return
          editor.list(["tasks"], [...tasks, task], indices(tasks), [tasks.length])
          select(tasks.length)
        }}><Plus data-icon="inline-start" /> Добавить шаг</Button>
      </FieldGroup>
    </FieldSet>
  )
}

function RewardItemRow({ editor, path, value, remove }: { editor: Editor; path: QuestPath; value: unknown; remove: () => void }) {
  const stored = editor.drafts.get(questPathKey(path))
  const draft = stored?.kind === "item" ? stored.draft : null
  const current = draft && Object.is(draft.value, value) ? draft : null
  const item = current ?? splitQuestItemReward(value)
  const error = errorAt(editor, path)
  if (!item) return <div className="flex min-w-0 flex-col gap-2 rounded-lg border p-3">
    <TechnicalData value={value} label="Нестандартная награда · только просмотр" />
    <ConfirmDelete title="Удалить нестандартную награду?" description="Исходная запись предмета будет полностью удалена из черновика."
      disabled={editor.disabled} onConfirm={remove}>Удалить запись</ConfirmDelete>
  </div>
  const id = fieldId(editor, path)
  const change = (itemId: string, count: string) => {
    if (editor.disabled) return
    const next = questItemRewardDraft(value, current, itemId, count)
    editor.remember(path, { kind: "item", draft: next })
    editor.change(path, next.value)
  }
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-lg border p-3">
      <FieldGroup className="grid grid-cols-1 @md/quest:grid-cols-[minmax(0,1fr)_7rem_auto]">
        <Field data-disabled={editor.disabled} data-invalid={!!error}>
          {editor.choices?.items && !editor.disabled ? <Picker label="Предмет" options={editor.choices.items} value={item.id} placeholder="Найти предмет"
            onPick={next => change(next, item.count)} /> : <><FieldLabel htmlFor={`${id}-item`}>Предмет</FieldLabel>
            <Input id={`${id}-item`} inputMode="numeric" value={item.id} disabled={editor.disabled} aria-invalid={!!error} placeholder="Выберите предмет"
              onChange={event => change(event.target.value, item.count)} /></>}
        </Field>
        <Field data-disabled={editor.disabled} data-invalid={!!error}>
          <FieldLabel htmlFor={`${id}-count`}>Количество</FieldLabel>
          <Input id={`${id}-count`} inputMode="numeric" value={item.count} disabled={editor.disabled} aria-invalid={!!error}
            onChange={event => change(item.id, event.target.value)} />
        </Field>
        <div className="flex items-end">
          <ConfirmDelete title="Удалить предмет из награды?" description="Эта запись и её количество будут удалены из черновика. Остальные награды не изменятся."
            disabled={editor.disabled} onConfirm={remove} />
        </div>
      </FieldGroup>
      {editor.choices?.items && !editor.disabled && <details className="text-sm"><summary className="cursor-pointer text-muted-foreground">По номеру</summary>
        <Input aria-label="Номер предмета" inputMode="numeric" value={item.id} onChange={event => change(event.target.value, item.count)} /></details>}
      <RecordLink table="items" value={item.id} navigate={editor.navigate} item />
      <FieldError>{error}</FieldError>
    </div>
  )
}

function RewardItems({ editor, path, label }: { editor: Editor; path: QuestPath; label: string }) {
  const value = editor.value(path)
  if (value !== undefined && !Array.isArray(value)) return <PreservedShape value={value} label={label} />
  const items = Array.isArray(value) ? value : []
  return (
    <FieldSet className="min-w-0">
      <FieldLegend variant="label">{label}</FieldLegend>
      <FieldGroup>
        {items.map((item, index) => <RewardItemRow key={index} editor={editor} path={[...path, index]} value={item}
          remove={() => editor.list(path, items.filter((_, child) => child !== index), indices(items).filter(child => child !== index))} />)}
      </FieldGroup>
      {!items.length && <FieldDescription>Предметов пока нет.</FieldDescription>}
      <FieldError>{errorAt(editor, path)}</FieldError>
      <Button type="button" variant="outline" size="sm" className="self-start" disabled={editor.disabled}
        onClick={() => editor.list(path, [...items, ""], indices(items), [items.length])}><Plus data-icon="inline-start" /> Добавить предмет</Button>
    </FieldSet>
  )
}

function RewardAlternatives({ editor }: { editor: Editor }) {
  const path = ["reward", "alter"] as const
  const value = editor.value(path)
  if (value !== undefined && !Array.isArray(value)) return <PreservedShape value={value} label="Группы выбора (alter)" />
  const groups = Array.isArray(value) ? value : []
  return (
    <FieldSet className="min-w-0">
      <FieldLegend>Группы выбора (alter)</FieldLegend>
      <FieldDescription>Каждый вложенный массив — группа вариантов. Текущий сервер выдаёт выбор только из первой группы; остальные сохраняются как конфигурация. Числовые ID и строки IDxколичество не преобразуются автоматически.</FieldDescription>
      {groups.map((group, index) => <div key={index} className="flex min-w-0 flex-col gap-4 rounded-lg border p-3 @md/quest:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium">Группа {index + 1}</h3>
          <ConfirmDelete title={`Удалить группу выбора ${index + 1}?`} description="Все варианты этой группы будут удалены из черновика. Остальные группы останутся нетронутыми."
            disabled={editor.disabled} onConfirm={() => editor.list(path, groups.filter((_, child) => child !== index), indices(groups).filter(child => child !== index))} />
        </div>
        {Array.isArray(group) ? <RewardItems editor={editor} path={[...path, index]} label="Варианты предметов" />
          : <PreservedShape value={group} label="Нестандартная группа" />}
      </div>)}
      {!groups.length && <FieldDescription>Групп выбора нет.</FieldDescription>}
      <Button type="button" variant="outline" size="sm" className="self-start" disabled={editor.disabled}
        onClick={() => editor.list(path, [...groups, []], indices(groups), [groups.length])}><Plus data-icon="inline-start" /> Добавить группу выбора</Button>
    </FieldSet>
  )
}

function RewardRanks({ editor }: { editor: Editor }) {
  const value = editor.value(["reward", "rank"])
  const ranks = questObject(value)
  const [newId, setNewId] = useState("")
  const normalized = newId.trim()
  const lookup = useQuestRecord("ranks", normalized)
  if (value !== undefined && !ranks) return <PreservedShape value={value} label="Ранги (reward.rank)" />
  return (
    <FieldSet className="min-w-0">
      <FieldLegend>Ранги и условия наград</FieldLegend>
      <FieldDescription>Редактируются опыт ранга и подтверждённый формат условия exp_lt. Остальные вложенные параметры остаются без изменений.</FieldDescription>
      {Object.entries(ranks ?? {}).map(([id, value]) => {
        const rank = questObject(value)
        const path = ["reward", "rank", id] as const
        const condition = questRankCondition(rank?.reqs)
        const extra = rank ? Object.fromEntries(Object.entries(rank).filter(([key]) => key !== "exp" && !(key === "reqs" && condition))) : null
        return <div key={id} className="flex min-w-0 flex-col gap-4 rounded-lg border p-3 @md/quest:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="outline">{id}</Badge>
            <ConfirmDelete title={`Удалить награду ранга ${id}?`} description="Опыт и все вложенные условия этого ранга будут удалены из черновика."
              disabled={editor.disabled} onConfirm={() => editor.remove(path)} />
          </div>
          <RankLink id={id} navigate={editor.navigate} />
          {rank ? <FieldGroup>
            <NumberField editor={editor} path={[...path, "exp"]} label="Опыт ранга (exp)" />
            {condition && <FieldSet className="min-w-0">
              <FieldLegend variant="label">Условие из записи: exp_lt</FieldLegend>
              <RankLink id={condition.rank} navigate={editor.navigate} />
              <NumberField editor={editor} path={[...path, "reqs", 1, 1]} label="Порог exp_lt" description="Идентификатор ранга и оператор условия не заменяются." />
            </FieldSet>}
            {!!extra && Object.keys(extra).length > 0 && <TechnicalData value={extra} label="Дополнительные условия и параметры ранга" />}
          </FieldGroup> : <PreservedShape value={value} label="Нестандартная награда ранга" />}
          <FieldError>{errorAt(editor, path)}</FieldError>
        </div>
      })}
      {!Object.keys(ranks ?? {}).length && <FieldDescription>Награды рангов не заданы.</FieldDescription>}
      <FieldGroup className="flex-col gap-3 @md/quest:flex-row @md/quest:items-start">
        <Field className="min-w-0 flex-1" data-disabled={editor.disabled}>
          <FieldLabel htmlFor={`${editor.uid}-new-rank`}>ID существующего ранга</FieldLabel>
          <Input id={`${editor.uid}-new-rank`} value={newId} disabled={editor.disabled} placeholder="Например, transport_fashar" onChange={event => setNewId(event.target.value)} />
          <FieldDescription>{normalized ? lookup.status === "loaded" ? lookup.record.name
            : lookup.status === "missing" ? "Ранг не найден — добавить его нельзя."
              : lookup.status === "unavailable" ? "Каталог недоступен; добавление возможно после проверки ID." : "Проверяем ID ранга…"
            : "Новая награда добавляется только для ранга, найденного в каталоге."}</FieldDescription>
          {ranks && Object.hasOwn(ranks, normalized) && <FieldDescription>Этот ранг уже есть в награде.</FieldDescription>}
        </Field>
        <Button type="button" variant="outline" className="@md/quest:mt-6" disabled={editor.disabled || !normalized || lookup.status !== "loaded" || !!ranks && Object.hasOwn(ranks, normalized)}
          onClick={() => { editor.change(["reward", "rank", normalized], { exp: 0 }); setNewId("") }}>
          <Plus data-icon="inline-start" /> Добавить ранг
        </Button>
      </FieldGroup>
    </FieldSet>
  )
}

function QuestRewards({ editor }: { editor: Editor }) {
  const reward = questObject(editor.attributes.reward)
  if (editor.attributes.reward !== undefined && !reward) return <PreservedShape label="Награды" value={editor.attributes.reward} />
  const additional = Object.fromEntries(Object.entries(reward ?? {}).filter(([key]) => !["money", "exp", "honour", "items", "alter", "rank"].includes(key)))
  return (
    <FieldGroup>
      <FieldSet className="min-w-0">
        <FieldLegend>Основная награда</FieldLegend>
        <FieldGroup className="grid grid-cols-1 @md/quest:grid-cols-3">
          <NumberField editor={editor} path={["reward", "money"]} label="Деньги (money)" />
          <NumberField editor={editor} path={["reward", "exp"]} label="Опыт (exp)" />
          <NumberField editor={editor} path={["reward", "honour"]} label="Честь (honour)" />
        </FieldGroup>
        <FieldDescription>Пустое поле не превращается в ноль. Значения колонок используются только для отображения отсутствующего money / exp.</FieldDescription>
      </FieldSet>
      <RewardItems editor={editor} path={["reward", "items"]} label="Гарантированные предметы" />
      <RewardAlternatives editor={editor} />
      <RewardRanks editor={editor} />
      {Object.keys(additional).length > 0 && <TechnicalData value={additional} label="Дополнительные параметры награды · только просмотр" />}
    </FieldGroup>
  )
}

function QuestBasics({ editor, record }: { editor: Editor; record: EntityEditorProps["record"] }) {
  const start = editor.value(["start_status"])
  const startText = questText(start)
  const knownStatus = start === undefined || start === null || Object.hasOwn(statusLabels, startText)
  const selectedStatus = start === undefined || start === null ? "unset" : `status:${startText}`
  const difficulty = editor.value(["dif_level"])
  const hidden = editor.value(["hidden"])
  const flagSupported = hidden === undefined || hidden === null || typeof hidden === "boolean" || hidden === 0 || hidden === 1 || hidden === "0" || hidden === "1"
  return (
    <FieldGroup>
      <FieldSet className="min-w-0">
        <FieldLegend>Название и описание</FieldLegend>
        <FieldGroup>
          <TextField editor={editor} path={["name"]} label="Название квеста" />
          <TextField editor={editor} path={["description"]} label="Описание для игрока" multiline description="Переносы строк и исходный текст сохраняются; читаемый обзор — на вкладке «Обзор»." />
        </FieldGroup>
      </FieldSet>
      <FieldSet className="min-w-0">
        <FieldLegend>Начальные параметры</FieldLegend>
        <FieldGroup className="grid grid-cols-1 @md/quest:grid-cols-2">
          {primitive(start) ? <Field data-disabled={editor.disabled}>
            <FieldLabel htmlFor={`${editor.uid}-start-status`}>Начальный статус (start_status)</FieldLabel>
            <Select value={selectedStatus} disabled={editor.disabled} onValueChange={value => {
              if (value !== selectedStatus) editor.change(["start_status"], value === "unset" ? null : value.slice("status:".length))
            }}>
              <SelectTrigger id={`${editor.uid}-start-status`} className="w-full min-w-0"><SelectValue className="min-w-0 flex-1 truncate" /></SelectTrigger>
              <SelectContent position="popper" className="max-w-(--radix-select-content-available-width)"><SelectGroup>
                <SelectItem value="unset">Не задан (null)</SelectItem>
                {Object.entries(statusLabels).map(([value, label]) => <SelectItem key={value} value={`status:${value}`}>{label} · {value}</SelectItem>)}
                {!knownStatus && <SelectItem value={selectedStatus} disabled>Исходное значение: {startText || "пустая строка"}</SelectItem>}
              </SelectGroup></SelectContent>
            </Select>
          </Field> : <PreservedShape label="Начальный статус" value={start} />}
          {difficulty === "undef" || difficulty === null || difficulty === undefined ? <Field>
            <FieldLabel htmlFor={`${editor.uid}-difficulty`}>Сложность (dif_level)</FieldLabel>
            <Input id={`${editor.uid}-difficulty`} readOnly value={difficulty === "undef" ? "Не задана · undef" : "Не задана"} />
            <FieldDescription>В исходных квестах используется undef. Неизвестные уровни сложности не назначаются автоматически.</FieldDescription>
          </Field> : <NumberField editor={editor} path={["dif_level"]} label="Сложность (dif_level)" />}
          <NumberField editor={editor} path={["version"]} label="Версия" placeholder="Не задана" description="Меняется вручную, не увеличивается при каждом вводе." />
          <QuestTiming attributes={editor.attributes} value={editor.value(["expire_minutes"])} disabled={editor.disabled}
            id={`${editor.uid}-expire-minutes`} onChange={value => editor.change(["expire_minutes"], value)} />
        </FieldGroup>
      </FieldSet>
      <FieldSet className="min-w-0">
        <FieldLegend>Видимость и тестовая метка</FieldLegend>
        <FieldGroup>
          {flagSupported ? <Field orientation="horizontal" data-disabled={editor.disabled}>
            <Checkbox id={`${editor.uid}-hidden`} checked={questFlag(hidden)} disabled={editor.disabled}
              onCheckedChange={checked => editor.change(["hidden"], questFlagInput(hidden, checked === true))} />
            <FieldContent><FieldLabel htmlFor={`${editor.uid}-hidden`}>Скрытый квест (hidden)</FieldLabel>
              <FieldDescription>Флаг из записи, без изменения связанных NPC или диалогов.</FieldDescription></FieldContent>
          </Field> : <PreservedShape label="Скрытый квест (hidden)" value={hidden} />}
          <TextField editor={editor} path={["test"]} label="Метка test" description="По исходной схеме любое значение, кроме пустой строки и одного пробела, отмечает запись как тестовую. Поле отсутствует — метка не задана." />
        </FieldGroup>
      </FieldSet>
      <details className="min-w-0 rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-medium">Идентификаторы · только просмотр</summary>
        <FieldGroup className="mt-4 grid grid-cols-1 @md/quest:grid-cols-3">
          {["quest_id", "class", "schema"].map(key => <Field key={key}>
            <FieldLabel htmlFor={`${editor.uid}-identity-${key}`}>{key}</FieldLabel>
            <Input id={`${editor.uid}-identity-${key}`} readOnly value={questText(editor.value([key])) || (key === "quest_id" ? record.id : "Не задан")} />
          </Field>)}
        </FieldGroup>
      </details>
    </FieldGroup>
  )
}

function readableDescription(value: unknown): string {
  return questText(value).replace(/\r\n?|<br\s*\/?\s*>|<\/p>/gi, "\n")
    .replace(/<\/?(?:b|i|u|p|font)(?:\s[^>]*)?>/gi, "")
    .replace(/&(?:nbsp|amp|lt|gt|quot);/g, entity => ({ "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"' })[entity] ?? entity)
}

function QuestPreview({ editor, openTask }: { editor: Editor; openTask: (index: number) => void }) {
  const tasks = Array.isArray(editor.attributes.tasks) ? editor.attributes.tasks : []
  const start = editor.value(["start_status"])
  const reward = questObject(editor.attributes.reward)
  return (
    <FieldGroup>
      <FieldSet className="min-w-0">
        <FieldLegend>{questText(editor.value(["name"])) || "Без названия"}</FieldLegend>
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{readableDescription(editor.value(["description"])) || "Описание не задано."}</p>
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline">Старт: {Object.hasOwn(statusLabels, questText(start)) ? statusLabels[questText(start)] : start === null || start === undefined ? "не задан" : questText(start) || "пустая строка"}</Badge>
          <Badge variant="outline">Шагов: {tasks.length}</Badge>
          {questFlag(editor.value(["hidden"])) && <Badge variant="secondary">Скрытый</Badge>}
          {questTestMarker(editor.value(["test"])) && <Badge variant="secondary">Тестовый</Badge>}
          {editor.value(["expire_minutes"]) !== null && questText(editor.value(["expire_minutes"])) !== "" && <Badge variant="outline">Срок: {questText(editor.value(["expire_minutes"]))} мин.</Badge>}
        </div>
      </FieldSet>
      <FieldSet className="min-w-0">
        <FieldLegend>Цепочка и состояния из записи</FieldLegend>
        <FieldDescription>Это обзор конфигурации, не симуляция прохождения. Порядок списка не заменяет явные зависимости parents.</FieldDescription>
        <ol className="flex flex-col gap-2">
          {tasks.map((value, index) => {
            const task = questObject(value)
            const spec = questTaskSpec(task)
            return <li key={index} className="flex min-w-0 flex-col gap-2 rounded-lg border p-3">
              <div className="flex items-start gap-2">
                <Badge variant="outline">{index + 1}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium">{questText(task?.name) || "Без подписи"}</p>
                  <p className="break-words text-xs text-muted-foreground">{spec?.label ?? "Только просмотр"} · {questText(task?.class) || questText(task?.type) || "класс отсутствует"}
                    {task?.limit !== undefined && ` · limit = ${questText(task.limit)}`}</p>
                </div>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Перейти к шагу ${index + 1}`} onClick={() => openTask(index)}><ArrowUpRight /></Button>
              </div>
              {task && <TaskStates task={task} />}
              {Array.isArray(task?.parents) && <p className="break-words text-xs text-muted-foreground">parents: {task.parents.length ? task.parents.map(parent => /^\d+$/.test(String(parent)) ? `шаг ${Number(parent) + 1}` : JSON.stringify(parent)).join(", ") : "[]"}</p>}
            </li>
          })}
        </ol>
        {!tasks.length && <FieldDescription>Цепочка пуста.</FieldDescription>}
      </FieldSet>
      <FieldSet className="min-w-0">
        <FieldLegend>Награда</FieldLegend>
        <div className="flex flex-wrap gap-2">
          {["money", "exp", "honour"].map(key => <Badge key={key} variant="secondary">{({ money: "Деньги", exp: "Опыт", honour: "Честь" })[key]}: {questText(editor.value(["reward", key])) || "не задано"}</Badge>)}
          <Badge variant="outline">Предметов: {Array.isArray(reward?.items) ? reward.items.length : 0}</Badge>
          <Badge variant="outline">Групп выбора: {Array.isArray(reward?.alter) ? reward.alter.length : 0}</Badge>
          <Badge variant="outline">Рангов: {Object.keys(questObject(reward?.rank) ?? {}).length}</Badge>
        </div>
      </FieldSet>
    </FieldGroup>
  )
}

export function QuestEditor(props: EntityEditorProps) {
  if (!questObject(props.attributes)) return <Alert><Info /><AlertTitle>Форма временно недоступна</AlertTitle>
    <AlertDescription>Ожидается JSON-объект. Исправьте общие технические данные; редактор не заменяет исходный текст.</AlertDescription></Alert>
  return <QuestEditorForm key={`${props.table}/${props.record.id}/${props.record.revision}`} {...props} />
}

function QuestEditorForm({ table, record, attributes, effective, disabled, onChange, onNavigate, onValidationChange }: EntityEditorProps) {
  const uid = useId()
  const [choices, setChoices] = useState<Choices>()
  useEffect(() => { let active = true; void loadChoices().then(value => { if (active) setChoices(value) }).catch(() => undefined); return () => { active = false } }, [])
  const [touched, setTouched] = useState<Set<string>>(() => new Set())
  const [drafts, setDrafts] = useState<Map<string, FieldDraft>>(() => new Map())
  const [tab, setTab] = useState("basics")
  const [selectedTask, setSelectedTask] = useState(0)
  const syntaxIssues = useMemo(() => validateQuestEdits(attributes, touched), [attributes, touched])
  const references = useQuestReferenceValidation(attributes, touched)
  const issues = [...syntaxIssues, ...references.issues]
  const errorsKey = JSON.stringify([...new Set([
    ...issues.map(issue => `${questFieldLabel(issue.path)}: ${issue.message}`),
    ...(references.pending ? ["Проверка изменённых ссылок ещё не завершена."] : []),
  ])])
  const emitted = useRef<string | null>(null)
  useEffect(() => {
    if (!onValidationChange || emitted.current === errorsKey) return
    emitted.current = errorsKey
    onValidationChange(JSON.parse(errorsKey) as string[])
  }, [errorsKey, onValidationChange])
  const editor: Editor = {
    attributes, disabled, uid, issues, drafts, choices,
    remember: (path, draft) => {
      if (!disabled) setDrafts(previous => new Map(previous).set(questPathKey(path), draft))
    },
    value: path => questDisplayValue(attributes, effective, path),
    change: (path, value) => {
      if (disabled) return
      const next = setQuestPath(attributes, path, value)
      if (next === attributes) return
      setTouched(previous => new Set([...previous, questPathKey(path)]))
      onChange(next)
    },
    remove: path => {
      if (disabled) return
      const next = removeQuestPath(attributes, path)
      if (next === attributes) return
      setTouched(previous => new Set([...previous].filter(key => {
        const parts = JSON.parse(key) as QuestPath
        return !path.every((part, index) => parts[index] === part)
      })))
      setDrafts(previous => new Map([...previous].filter(([key]) => {
        const parts = JSON.parse(key) as QuestPath
        return !path.every((part, index) => parts[index] === part)
      })))
      onChange(next)
    },
    list: (path, value, order, added = []) => {
      if (disabled) return
      const next = setQuestPath(attributes, path, value)
      if (next === attributes) return
      setTouched(previous => questListTouched(previous, path, order, added))
      setDrafts(previous => remapQuestDrafts(previous, path, order))
      onChange(next)
    },
    navigate: onNavigate,
  }
  const unknown = Object.keys(attributes).filter(key => !["quest_id", "class", "schema", "name", "description", "start_status", "dif_level", "reward", "tasks", "version", "expire_minutes", "hidden", "test"].includes(key))
  return (
    <div className="@container/quest flex min-w-0 flex-col gap-4" aria-label={`Редактор квеста ${record.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{table} · {record.id}</Badge>
        <Badge variant="secondary">{Array.isArray(attributes.tasks) ? attributes.tasks.length : 0} шагов</Badge>
        {disabled && <Badge variant="secondary">Только просмотр</Badge>}
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full @md/quest:w-fit" aria-label="Разделы квеста">
          <TabsTrigger value="basics">Основное</TabsTrigger>
          <TabsTrigger value="tasks">Шаги</TabsTrigger>
          <TabsTrigger value="rewards">Награды</TabsTrigger>
          <TabsTrigger value="preview">Обзор</TabsTrigger>
        </TabsList>
        <TabsContent value="basics" className="min-w-0 pt-3"><QuestBasics editor={editor} record={record} /></TabsContent>
        <TabsContent value="tasks" className="min-w-0 pt-3"><QuestTasks editor={editor} selected={selectedTask} select={setSelectedTask} /></TabsContent>
        <TabsContent value="rewards" className="min-w-0 pt-3"><QuestRewards editor={editor} /></TabsContent>
        <TabsContent value="preview" className="min-w-0 pt-3"><QuestPreview editor={editor} openTask={index => { setSelectedTask(index); setTab("tasks") }} /></TabsContent>
      </Tabs>
      {issues.length > 0 && <Alert variant="destructive">
        <CircleAlert /><AlertTitle>Проверьте изменённые поля</AlertTitle>
        <AlertDescription><ul className="flex list-disc flex-col gap-1 pl-4">
          {[...new Set(issues.map(issue => `${questFieldLabel(issue.path)}: ${issue.message}`))].map(message => <li key={message}>{message}</li>)}
        </ul></AlertDescription>
      </Alert>}
      {references.pending && <Alert><Info /><AlertDescription>Проверяем изменённые ссылки в каталоге…</AlertDescription></Alert>}
      {references.unavailable && <Alert><Info /><AlertTitle>Ссылки не удалось проверить</AlertTitle>
        <AlertDescription>Каталог временно недоступен. Формат проверен, но существование изменённых целей и предметов сейчас не подтверждено.</AlertDescription></Alert>}
      {unknown.length > 0 && <p className="break-words text-xs text-muted-foreground">Дополнительные поля сохранены без изменений: {unknown.join(", ")}. Полный JSON доступен в общих технических данных.</p>}
    </div>
  )
}
