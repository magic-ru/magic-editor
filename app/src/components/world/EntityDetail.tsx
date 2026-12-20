import {
  lazy,
  Suspense,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
} from "react"
import {
  ArrowLeft,
  GitBranch,
  LoaderCircle,
  RotateCcw,
  Save,
} from "lucide-react"
import { toast } from "sonner"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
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
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import { QuestRoute } from "./QuestRoute"
import { QuestExport } from "./QuestExport"
import { EntityImage } from "@/components/world/EntityImage"
import { EntitySummary } from "@/components/world/EntitySummary"
import {
  entityObject,
  type EntityEditorProps,
} from "@/components/world/entity-editor-types"
import { TABLE_LABELS } from "@/components/world/world-navigation"
import {
  catalogDiscard,
  catalogLinks,
  catalogRecord,
  catalogSave,
  type CatalogGraph,
  type CatalogLink,
  type CatalogRecord,
} from "@/lib/catalog-api"
import { BrowserRequestError } from "@/lib/api-web"
import {
  clearEntityRecovery,
  mergeEntityAttributes,
  missingEntityFields,
  parseEntityAttributes,
  readEntityRecovery,
  sameEntityValue,
  setEntityPath,
  writeEntityRecovery,
  type EntityAttributes,
  type EntityConflict,
} from "@/lib/entity-drafts"

const pretty = (value: unknown) => JSON.stringify(value, null, 2)
const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error)
const EDITABLE = new Set([
  "items",
  "ranks",
  "quests",
  "dialogs",
  "dialog_answers",
  "loot_groups",
  "monsters",
])
const FORM_EDITORS: Partial<
  Record<string, (props: EntityEditorProps) => React.ReactNode>
> = {
  items: lazy(() =>
    import("./editors/ItemEditor").then((module) => ({
      default: module.ItemEditor,
    }))
  ),
  ranks: lazy(() =>
    import("./editors/AchievementEditor").then((module) => ({
      default: module.AchievementEditor,
    }))
  ),
  dialogs: lazy(() =>
    import("./editors/DialogEditor").then((module) => ({
      default: module.DialogEditor,
    }))
  ),
  dialog_answers: lazy(() =>
    import("./editors/DialogEditor").then((module) => ({
      default: module.DialogEditor,
    }))
  ),
  loot_groups: lazy(() =>
    import("./editors/LootEditor").then((module) => ({
      default: module.LootEditor,
    }))
  ),
  quests: lazy(() =>
    import("./editors/QuestEditor").then((module) => ({
      default: module.QuestEditor,
    }))
  ),
  monsters: lazy(() =>
    import("./editors/MonsterEditor").then((module) => ({
      default: module.MonsterEditor,
    }))
  ),
}

export type EntityDetailHandle = {
  dirty: boolean
  busy: boolean
  canSave: boolean
  save: () => Promise<boolean>
  keepLocal: () => boolean
  forgetLocal: () => void
}

export function EntityDetail({
  table,
  id,
  editable,
  remoteRevision,
  onNavigate,
  onBack,
  onDirtyChange,
  onRecordChange,
  ref,
}: {
  table: string
  id: string
  editable: boolean
  remoteRevision?: string
  onNavigate: (link: CatalogLink) => void
  onBack: () => void
  onDirtyChange: (dirty: boolean) => void
  onRecordChange: (record: CatalogRecord) => void
  ref?: Ref<EntityDetailHandle>
}) {
  const [record, setRecord] = useState<CatalogRecord | null>(null)
  const [graph, setGraph] = useState<CatalogGraph | null>(null)
  const [graphError, setGraphError] = useState("")
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [attempt, setAttempt] = useState(0)
  const [draftText, setDraftText] = useState("")
  const [baseAttributes, setBaseAttributes] = useState<EntityAttributes>({})
  const [baseRevision, setBaseRevision] = useState("")
  const [validation, setValidation] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [operationError, setOperationError] = useState("")
  const [recoveryNotice, setRecoveryNotice] = useState("")
  const [recoveryError, setRecoveryError] = useState(false)
  const [remote, setRemote] = useState<CatalogRecord | null>(null)
  const [conflicts, setConflicts] = useState<EntityConflict[]>([])
  const [discardOpen, setDiscardOpen] = useState(false)
  const [replaceOpen, setReplaceOpen] = useState(false)
  const [formTouched, setFormTouched] = useState(false)
  const [formVersion, setFormVersion] = useState(0)
  const operation = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const callbacks = useRef({ onRecordChange, onDirtyChange })
  const parsed = useMemo(() => parseEntityAttributes(draftText), [draftText])
  const attributeDirty =
    !!record &&
    (parsed
      ? !sameEntityValue(parsed, baseAttributes)
      : draftText !== pretty(baseAttributes))
  const unfinishedInput = formTouched && !!validation.length && !attributeDirty
  const dirty = attributeDirty || unfinishedInput
  const canEdit =
    editable &&
    EDITABLE.has(table) &&
    record?.effective.class !== "Rank::PvP" &&
    !record?.jsonError &&
    (!!entityObject(record?.attributes) || record?.attributes == null)
  const missing = parsed ? missingEntityFields(baseAttributes, parsed) : []
  const canSave =
    !!record &&
    canEdit &&
    !!parsed &&
    dirty &&
    !busy &&
    !validation.length &&
    !conflicts.length &&
    !missing.length &&
    !remote &&
    !record.sourceChanged
  const latest = useRef({
    dirty,
    busy,
    draftText,
    baseAttributes,
    baseRevision,
    record,
    conflicts,
    unfinishedInput,
  })
  useLayoutEffect(() => {
    latest.current = {
      dirty,
      busy,
      draftText,
      baseAttributes,
      baseRevision,
      record,
      conflicts,
      unfinishedInput,
    }
    callbacks.current = { onRecordChange, onDirtyChange }
  }, [
    dirty,
    busy,
    draftText,
    baseAttributes,
    baseRevision,
    record,
    conflicts,
    unfinishedInput,
    onRecordChange,
    onDirtyChange,
  ])

  const adopt = (value: CatalogRecord) => {
    const attributes = entityObject(value.attributes) ?? {}
    setRecord(value)
    setBaseAttributes(attributes)
    setBaseRevision(value.revision)
    setDraftText(pretty(attributes))
    setRemote(null)
    setConflicts([])
    setOperationError("")
    setValidation([])
    setFormTouched(false)
    setFormVersion((value) => value + 1)
    clearEntityRecovery(localStorage, table, id)
    callbacks.current.onRecordChange(value)
  }

  useEffect(() => {
    let live = true
    void catalogRecord(table, id)
      .then((value) => {
        if (!live) return
        const attributes = entityObject(value.attributes) ?? {}
        const recovery = editable
          ? readEntityRecovery(localStorage, table, id)
          : null
        setRecord(value)
        setBaseAttributes(recovery?.baseAttributes ?? attributes)
        setBaseRevision(recovery?.baseRevision ?? value.revision)
        setDraftText(recovery?.text ?? pretty(attributes))
        setConflicts(recovery?.conflicts ?? [])
        setRemote(
          recovery && recovery.baseRevision !== value.revision ? value : null
        )
        setRecoveryNotice(
          recovery
            ? "Восстановлены локальные правки из этого браузера. Они ещё не сохранены на сервере."
            : ""
        )
        callbacks.current.onRecordChange(value)
      })
      .catch((error) => {
        if (live) setLoadError(message(error))
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    void catalogLinks(table, id)
      .then((value) => {
        if (live) {
          setGraph(value)
          setGraphError("")
        }
      })
      .catch((error) => {
        if (live) setGraphError(message(error))
      })
    return () => {
      live = false
    }
  }, [table, id, attempt, editable])

  const keepLocal = () => {
    const current = latest.current
    if (!current.record || current.unfinishedInput) {
      if (mounted.current) setRecoveryError(true)
      return false
    }
    const ok = writeEntityRecovery(localStorage, {
      version: 1,
      table,
      id,
      baseRevision: current.baseRevision,
      baseAttributes: current.baseAttributes,
      text: current.draftText,
      updatedAt: Date.now(),
      conflicts: current.conflicts,
    })
    if (mounted.current) setRecoveryError(!ok)
    return ok
  }
  useEffect(() => {
    callbacks.current.onDirtyChange(dirty)
    if (!record || !editable) return
    if (dirty) {
      let live = true
      const ok = writeEntityRecovery(localStorage, {
        version: 1,
        table,
        id,
        baseRevision,
        baseAttributes,
        text: draftText,
        updatedAt: Date.now(),
        conflicts,
      })
      queueMicrotask(() => {
        if (live) setRecoveryError(!ok)
      })
      return () => {
        live = false
      }
    } else if (!remote) clearEntityRecovery(localStorage, table, id)
  }, [
    dirty,
    draftText,
    record,
    editable,
    table,
    id,
    baseRevision,
    baseAttributes,
    remote,
    conflicts,
  ])

  const fetchRemote = async () => {
    const value = await catalogRecord(table, id)
    setRemote(value)
    return value
  }
  useEffect(() => {
    if (
      !remoteRevision ||
      !latest.current.record ||
      remoteRevision === baseRevision
    )
      return
    let live = true
    void catalogRecord(table, id)
      .then((value) => {
        if (!live || operation.current) return
        const current = latest.current
        if (value.revision === current.baseRevision) return
        if (!current.dirty) {
          const attributes = entityObject(value.attributes) ?? {}
          setRecord(value)
          setBaseAttributes(attributes)
          setBaseRevision(value.revision)
          setDraftText(pretty(attributes))
          setRemote(null)
          callbacks.current.onRecordChange(value)
        } else setRemote(value)
      })
      .catch((error) => {
        if (live) setOperationError(message(error))
      })
    return () => {
      live = false
    }
  }, [remoteRevision, table, id, baseRevision, busy, loading])

  const save = async (): Promise<boolean> => {
    if (!canSave || !record || !parsed || operation.current) return false
    if (!keepLocal()) {
      setRecoveryError(true)
    }
    operation.current = true
    setBusy(true)
    setOperationError("")
    try {
      const saved = await catalogSave(table, id, parsed, baseRevision)
      adopt(saved)
      setRecoveryNotice("")
      toast.success("Черновик сохранён. Игровая база не изменена.")
      return true
    } catch (error) {
      setOperationError(message(error))
      if (
        (error instanceof BrowserRequestError && error.status === 409) ||
        (typeof error === "string" && error.includes("Черновик изменён"))
      ) {
        await fetchRemote().catch(() => {})
      }
      return false
    } finally {
      operation.current = false
      setBusy(false)
    }
  }
  const discard = async () => {
    if (!canEdit || !record || operation.current) return
    operation.current = true
    setBusy(true)
    setOperationError("")
    try {
      const restored = await catalogDiscard(table, id, baseRevision)
      adopt(restored)
      setRecoveryNotice("")
      setDiscardOpen(false)
      toast.success("Черновик удалён; показана исходная запись.")
    } catch (error) {
      setOperationError(message(error))
      if (
        (error instanceof BrowserRequestError && error.status === 409) ||
        (typeof error === "string" && error.includes("Черновик изменён"))
      )
        await fetchRemote().catch(() => {})
    } finally {
      operation.current = false
      setBusy(false)
    }
  }
  useImperativeHandle(ref, () => ({
    dirty,
    busy,
    canSave,
    save,
    keepLocal,
    forgetLocal: () => {
      clearEntityRecovery(localStorage, table, id)
    },
  }))

  const combine = () => {
    if (!parsed || !remote) return
    const nextBase = entityObject(remote.attributes) ?? {}
    const result = mergeEntityAttributes(baseAttributes, parsed, nextBase)
    setRecord(remote)
    setBaseAttributes(nextBase)
    setBaseRevision(remote.revision)
    setDraftText(pretty(result.attributes))
    setConflicts(result.conflicts)
    setRemote(null)
    setOperationError("")
    setRecoveryNotice(
      result.conflicts.length
        ? "Нужно выбрать значение для каждого совпавшего поля. Ничего не перезаписано."
        : "Независимые правки объединены. Проверьте результат и сохраните черновик."
    )
  }
  const Editor = FORM_EDITORS[table]
  const data = useMemo(
    () =>
      parsed ? { ...record?.columns, ...parsed } : (record?.effective ?? {}),
    [parsed, record]
  )
  const comparisonRecord = useMemo(
    () =>
      record
        ? {
            ...record,
            revision: baseRevision,
            attributes: baseAttributes,
            effective: { ...record.columns, ...baseAttributes },
          }
        : null,
    [record, baseRevision, baseAttributes]
  )
  const update = (value: EntityAttributes) => {
    if (!canEdit || busy || conflicts.length) return
    setDraftText(pretty(value))
    setOperationError("")
  }

  if (loading)
    return (
      <div
        role="status"
        className="flex items-center gap-2 p-4 text-sm text-muted-foreground"
      >
        <LoaderCircle className="size-4 animate-spin" />
        Загружаем карточку…
      </div>
    )
  if (!record)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Карточка недоступна</EmptyTitle>
          <EmptyDescription>
            {loadError || "Запись не найдена."}
          </EmptyDescription>
        </EmptyHeader>
        <Button
          variant="outline"
          onClick={() => {
            setLoading(true)
            setLoadError("")
            setAttempt((value) => value + 1)
          }}
        >
          Повторить
        </Button>
      </Empty>
    )

  return (
    <div
      className="flex min-w-0 flex-col gap-4"
      data-entity-table={table}
      data-entity-id={id}
    >
      <header className="sticky top-0 -mx-3 -mt-3 flex flex-wrap items-center gap-2 border-b bg-background px-3 py-3 sm:-mx-4 sm:-mt-4 sm:px-4">
        <Button
          variant="ghost"
          size="icon-sm"
          className="md:hidden"
          aria-label="К списку"
          onClick={onBack}
        >
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1 basis-40">
          <h2 className="truncate text-sm font-medium">
            {typeof data.name === "string" && data.name
              ? data.name
              : record.name}
          </h2>
          <p className="truncate text-xs text-muted-foreground">
            {TABLE_LABELS[table] ?? table} · {id}
          </p>
        </div>
        <Badge variant={dirty || record.draft ? "secondary" : "outline"}>
          {dirty ? "не сохранено" : record.draft ? "черновик" : "исходник"}
        </Badge>
        {canEdit && ["quests", "dialogs", "dialog_answers"].includes(table) && (
          <QuestExport disabled={dirty || busy || !!remote || !!record.sourceChanged} />
        )}
        {canEdit && (
          <Button size="sm" onClick={() => void save()} disabled={!canSave}>
            <Save data-icon="inline-start" />
            <span className="hidden sm:inline">
              {busy ? "Сохраняем…" : "Сохранить черновик"}
            </span>
            <span className="sm:hidden">
              {busy ? "Сохраняем…" : "Сохранить"}
            </span>
          </Button>
        )}
      </header>
      {recoveryNotice && (
        <Alert>
          <AlertDescription>{recoveryNotice}</AlertDescription>
        </Alert>
      )}
      {recoveryError && (
        <Alert variant="destructive">
          <AlertTitle>Локальная копия не сохранена</AlertTitle>
          <AlertDescription>
            Локальная копия не готова: исправьте незавершённый ввод или
            проверьте доступность хранилища браузера. До сохранения не
            закрывайте карточку.
          </AlertDescription>
        </Alert>
      )}
      {operationError && (
        <Alert variant="destructive">
          <AlertDescription>{operationError}</AlertDescription>
        </Alert>
      )}
      {remote && (
        <Alert>
          <AlertTitle>Есть новая версия на сервере</AlertTitle>
          <AlertDescription>
            Локальные правки не заменены. Сначала объедините версии или явно
            загрузите серверную.
          </AlertDescription>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!parsed || busy}
              onClick={combine}
            >
              Объединить правки
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => setReplaceOpen(true)}
            >
              Загрузить серверную
            </Button>
          </div>
        </Alert>
      )}
      {!!conflicts.length && (
        <Alert variant="destructive">
          <AlertTitle>Совпавшие изменения: {conflicts.length}</AlertTitle>
          <AlertDescription>
            Для каждого поля выберите итоговое значение. Сохранение пока
            заблокировано.
          </AlertDescription>
          <div className="mt-3 flex flex-col gap-3">
            {conflicts.map((conflict) => (
              <div
                key={JSON.stringify(conflict.path)}
                className="flex min-w-0 flex-col gap-2"
              >
                <span className="text-sm">
                  {conflict.path.join(".") || "attributes"}
                </span>
                <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                  {(["local", "remote"] as const).map((side) => (
                    <Button
                      key={side}
                      variant="outline"
                      className="h-auto min-w-0 justify-start whitespace-normal"
                      onClick={() => {
                        if (!parsed) return
                        setDraftText(
                          pretty(
                            setEntityPath(parsed, conflict.path, conflict[side])
                          )
                        )
                        setConflicts((current) =>
                          current.filter((item) => item !== conflict)
                        )
                      }}
                    >
                      {side === "local" ? "Моё" : "Сервер"}:{" "}
                      <span className="line-clamp-3 min-w-0 break-all">
                        {pretty(conflict[side]) ?? "удалено"}
                      </span>
                    </Button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Alert>
      )}
      {record.jsonError && (
        <Alert variant="destructive">
          <AlertTitle>Исходный JSON не разобран</AlertTitle>
          <AlertDescription>
            {record.jsonError}. Запись доступна только для просмотра;
            автоматическое исправление не выполняется.
          </AlertDescription>
        </Alert>
      )}
      {record.sourceChanged && (
        <Alert variant="destructive">
          <AlertTitle>Исходная запись изменилась вне редактора</AlertTitle>
          <AlertDescription>
            Сохранение черновика заблокировано: его основа больше не совпадает с
            world.db. Текущие правки сохраните локально; возвращение исходной
            записи удалит старый серверный черновик только после подтверждения.
          </AlertDescription>
        </Alert>
      )}
      {!!missing.length && (
        <Alert variant="destructive">
          <AlertTitle>Нельзя удалить существующие поля</AlertTitle>
          <AlertDescription>
            В attributes отсутствуют: {missing.join(", ")}. Неизвестные данные
            не будут удалены.
          </AlertDescription>
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => {
              if (parsed) setDraftText(pretty({ ...baseAttributes, ...parsed }))
            }}
          >
            Вернуть пропущенные поля
          </Button>
        </Alert>
      )}
      <div className="grid min-w-0 gap-4 2xl:grid-cols-[minmax(0,1fr)_18rem]">
        <section className="flex min-w-0 flex-col gap-4">
          {table === "quests" && (
            <QuestRoute editable={canEdit && !busy && !dirty && !remote && !record.sourceChanged} id={id} revision={record.revision} onNavigate={onNavigate} />
          )}
          {Editor && parsed && comparisonRecord ? (
            <div
              onInputCapture={() => {
                if (canEdit)
                  setTimeout(() => {
                    if (mounted.current) setFormTouched(true)
                  }, 0)
              }}
            >
              <Suspense
                fallback={
                  <div
                    role="status"
                    className="p-3 text-sm text-muted-foreground"
                  >
                    Загружаем форму…
                  </div>
                }
              >
                <Editor
                  key={formVersion}
                  table={table}
                  record={comparisonRecord}
                  attributes={parsed}
                  effective={data}
                  disabled={!canEdit || busy || !!conflicts.length}
                  onChange={update}
                  onNavigate={onNavigate}
                  onValidationChange={setValidation}
                />
              </Suspense>
            </div>
          ) : (
            <>
              {["items", "ranks", "monsters", "abilities"].includes(table) && (
                <EntityImage table={table} data={data} className="size-24" />
              )}
              <EntitySummary table={table} data={data} />
              {table !== "items" && (
                <dl className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {Object.entries(data)
                    .filter(
                      ([field, value]) =>
                        field !== "attributes" &&
                        value !== null &&
                        value !== undefined &&
                        typeof value !== "object"
                    )
                    .map(([field, value]) => (
                      <div key={field} className="min-w-0">
                        <dt className="text-xs text-muted-foreground">
                          {field.replaceAll("_", " ")}
                        </dt>
                        <dd className="text-sm break-words whitespace-pre-wrap">
                          {String(value)}
                        </dd>
                      </div>
                    ))}
                </dl>
              )}
            </>
          )}
          {canEdit && (
            <>
              <Separator />
              {!!validation.length && (
                <Alert variant="destructive">
                  <AlertDescription>
                    Сохранение заблокировано: {validation[0]}
                    {validation.length > 1
                      ? ` · ещё ${validation.length - 1}`
                      : ""}
                  </AlertDescription>
                </Alert>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => void save()}
                  disabled={!canSave}
                >
                  <Save data-icon="inline-start" />
                  Сохранить черновик
                </Button>
                {dirty && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setDraftText(pretty(baseAttributes))
                      setConflicts([])
                      setRecoveryNotice("")
                      setFormTouched(false)
                      setFormVersion((value) => value + 1)
                      clearEntityRecovery(localStorage, table, id)
                    }}
                  >
                    Отменить локальные правки
                  </Button>
                )}
                {record.draft && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => setDiscardOpen(true)}
                  >
                    <RotateCcw data-icon="inline-start" />
                    Вернуть исходную запись
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Сохраняется только черновик в editor.db. Публикация в игровую
                базу не выполняется.
              </p>
            </>
          )}
          {!editable && (
            <p className="text-xs text-muted-foreground">
              Режим просмотра. Правки недоступны для этой сессии.
            </p>
          )}
          <details className="min-w-0 rounded-md border">
            <summary className="cursor-pointer px-3 py-2 text-sm">
              Технические данные и сравнение колонок
              {record.mismatches.length
                ? ` · ${record.mismatches.length} отличий`
                : ""}
            </summary>
            <div className="flex min-w-0 flex-col gap-3 p-3">
              <p className="text-xs text-muted-foreground">
                JSON используется для отображения. Колонки источника не
                синхронизируются автоматически; неизвестные поля сохраняются.
              </p>
              {canEdit && (
                <FieldGroup>
                  <Field data-invalid={!parsed}>
                    <FieldLabel htmlFor="entity-raw-json">
                      Полный attributes
                    </FieldLabel>
                    <Textarea
                      id="entity-raw-json"
                      value={draftText}
                      aria-invalid={!parsed}
                      disabled={busy || !!conflicts.length}
                      spellCheck={false}
                      className="[field-sizing:fixed] min-h-64 resize-y"
                      onChange={(event) => {
                        setDraftText(event.target.value)
                        setOperationError("")
                      }}
                    />
                    <FieldDescription>
                      Не удаляйте неизвестные поля. Идентификатор, класс и схема
                      защищены сервером.
                    </FieldDescription>
                  </Field>
                </FieldGroup>
              )}
              <pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 text-xs">
                {pretty({
                  sourceColumns: record.columns,
                  serverAttributes: record.attributes,
                  localAttributes: parsed,
                  mismatches: record.mismatches,
                })}
              </pre>
            </div>
          </details>
        </section>
        <aside className="flex min-w-0 flex-col gap-3 self-start rounded-md border p-3">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            <GitBranch className="size-4" />
            Связи<Badge variant="outline">{graph?.edges.length ?? 0}</Badge>
          </h3>
          <p className="text-xs text-muted-foreground">
            По исходной базе. Черновики не меняют этот граф.
          </p>
          {graphError && (
            <Alert>
              <AlertDescription>
                Связи не загружены: {graphError}
              </AlertDescription>
            </Alert>
          )}
          {graph?.warnings.map((warning, index) => (
            <Alert key={index}>
              <AlertDescription>{warning.message}</AlertDescription>
            </Alert>
          ))}
          {graph?.edges.length ? (
            <ul className="flex min-w-0 flex-col gap-3">
              {graph.edges.map((edge, index) => {
                const link =
                  edge.to.table === table && edge.to.id === id
                    ? edge.from
                    : edge.to
                const node = graph.nodes.find(
                  (item) => item.table === link.table && item.id === link.id
                )
                return (
                  <li
                    key={`${edge.path}:${index}`}
                    className="flex min-w-0 flex-col gap-1"
                  >
                    <Button
                      variant="link"
                      className="h-auto max-w-full justify-start px-0 whitespace-normal"
                      onClick={() => onNavigate(link)}
                    >
                      {node?.missing && (
                        <Badge variant="destructive">нет записи</Badge>
                      )}
                      {node?.label ??
                        `${TABLE_LABELS[link.table] ?? link.table} · ${link.id}`}
                    </Button>
                    <span className="text-xs break-all text-muted-foreground">
                      {edge.path}
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : (
            !graphError && (
              <p className="text-sm text-muted-foreground">Связи не найдены.</p>
            )
          )}
        </aside>
      </div>
      <AlertDialog
        open={discardOpen}
        onOpenChange={(open) => {
          if (!busy) setDiscardOpen(open)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить серверный черновик?</AlertDialogTitle>
            <AlertDialogDescription>
              Черновик этой записи будет удалён для всех участников. Локальные
              правки тоже сбросятся. Исходная игровая база не изменится.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Отмена</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault()
                void discard()
              }}
            >
              Вернуть исходную запись
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={replaceOpen} onOpenChange={setReplaceOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Заменить локальные правки?</AlertDialogTitle>
            <AlertDialogDescription>
              Будет загружена актуальная серверная версия. Текущие локальные
              изменения в этой карточке будут сброшены.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Остаться</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (remote) adopt(remote)
                setReplaceOpen(false)
                setRecoveryNotice("Загружена серверная версия.")
              }}
            >
              Загрузить серверную
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
