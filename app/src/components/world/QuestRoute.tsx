import { Check, ChevronRight, Pencil, X } from "lucide-react"
import {
  dialogAnswerClass,
  dialogOperatorTitle,
  dialogPreviewText,
} from "./editors/dialog-editor-model"
import { useEffect, useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  questRoute,
  catalogRecord,
  catalogSave,
  type CatalogLink,
  type QuestRouteData,
} from "@/lib/catalog-api"

type Props = {
  id: string
  revision: string
  onNavigate: (link: CatalogLink) => void
  editable?: boolean
}

type EditorState = {
  table: string
  id: string
  field: "message" | "text"
  original: string
  value: string
  revision: string
  pathIndex: number
  stepIndex: number
}

function InlineEditor({
  label,
  value,
  maxLength,
  saving,
  onChange,
  onSave,
  onCancel,
}: {
  label: string
  value: string
  maxLength?: number
  saving: boolean
  onChange: (value: string) => void
  onSave: () => void
  onCancel: () => void
}) {
  return (
    <div className="grid gap-1">
      <textarea
        maxLength={maxLength}
        aria-label={label}
        className="w-full rounded border bg-background p-2"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="flex gap-1">
        <Button size="sm" disabled={saving} onClick={onSave}>
          <Check className="mr-1 size-4" />
          Сохранить
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={saving}
          onClick={onCancel}
        >
          <X className="mr-1 size-4" />
          Отмена
        </Button>
      </div>
    </div>
  )
}

const kindLabel: Record<QuestRouteData["paths"][number]["kind"], string> = {
  give: "Выдача",
  turnin: "Сдача",
  condition: "Условия",
}

function conditionLabel(raw: string) {
  try {
    const row: unknown = JSON.parse(raw)
    if (!Array.isArray(row) || typeof row[0] !== "string") return raw
    const values = row
      .slice(1)
      .map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v)))
    return [dialogOperatorTitle(row[0]), ...values].join(" ")
  } catch {
    return raw
  }
}

export function QuestRoute({
  id,
  revision,
  onNavigate,
  editable = false,
}: Props) {
  const [result, setResult] = useState<{
    key: string
    data: QuestRouteData
  } | null>(null)
  const [error, setError] = useState<{ key: string; message: string } | null>(
    null
  )
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [editing, setEditing] = useState<EditorState | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")
  const key = `${id}\u0000${revision}`

  useEffect(() => {
    let active = true

    void questRoute(id)
      .then(
        (data) => {
          if (active) setResult({ key, data })
        },
        (reason: unknown) => {
          if (active)
            setError({
              key,
              message:
                reason instanceof Error ? reason.message : String(reason),
            })
        }
      )
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id, key, attempt])

  const data = result?.key === key ? result.data : null
  const currentError = error?.key === key ? error.message : ""
  const summary = currentError
    ? "Ошибка загрузки"
    : data
      ? `Диалоги · ${data.paths.length}   Связанные задания · ${data.previous.length + data.next.length}`
      : "Загружаем маршрут…"

  const beginEdit = (
    table: string,
    recordId: string,
    field: "message" | "text",
    value: string,
    pathIndex: number,
    stepIndex: number
  ) => {
    setSaveError("")
    setEditing({
      table,
      id: recordId,
      field,
      value,
      original: value,
      revision,
      pathIndex,
      stepIndex,
    })
  }
  const saveEdit = async () => {
    if (!editing || saving || editing.revision !== revision) return
    setSaving(true)
    setSaveError("")
    try {
      const record = await catalogRecord(editing.table, editing.id)
      const attributes = record.attributes
      if (!attributes) throw new Error("У записи нет редактируемых данных")
      if ((record.effective[editing.field] ?? "") !== editing.original)
        throw new Error(
          "Текст изменился после открытия маршрута. Скопируйте свой вариант перед обновлением."
        )
      if (!editing.value.trim()) throw new Error("Введите текст реплики.")
      await catalogSave(
        editing.table,
        editing.id,
        { ...attributes, [editing.field]: editing.value },
        record.revision
      )
      setEditing(null)
      setAttempt((value) => value + 1)
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setSaving(false)
    }
  }

  return (
    <details className="group/route min-w-0 rounded-lg border bg-card text-card-foreground">
      <summary className="cursor-pointer list-none px-3 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-sm font-medium">
            <ChevronRight className="size-4 transition-transform group-open/route:rotate-90" />
            Маршрут квеста
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">
            {summary}
          </span>
        </span>
      </summary>
      <div className="grid min-w-0 gap-3 border-t px-3 py-3">
        {saveError && (
          <Alert variant="destructive">
            <AlertTitle>Не удалось сохранить изменение</AlertTitle>
            <AlertDescription className="break-words">
              {saveError}
            </AlertDescription>
          </Alert>
        )}
        {loading && !data && (
          <p className="text-sm text-muted-foreground">
            Загружаем связи квеста…
          </p>
        )}
        {currentError && (
          <Alert variant="destructive">
            <AlertTitle>Не удалось загрузить маршрут</AlertTitle>
            <AlertDescription className="break-words">
              {currentError}
            </AlertDescription>
            <Button
              className="mt-2"
              size="sm"
              variant="outline"
              onClick={() => {
                setError(null)
                setLoading(true)
                setAttempt((value) => value + 1)
              }}
            >
              Повторить
            </Button>
          </Alert>
        )}
        {data &&
          data.paths.length === 0 &&
          data.previous.length === 0 &&
          data.next.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Связанные диалоги и квесты не найдены.
            </p>
          )}
        {data?.paths.map((path, pathIndex) => (
          <section
            className="min-w-0"
            key={`${path.kind}-${path.npc}-${path.room}-${pathIndex}`}
          >
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {kindLabel[path.kind]} · {path.npc || "NPC не указан"} ·{" "}
              {path.room || "локация не указана"}
            </h3>
            {path.steps.length ? (
              <ol className="mt-2 grid min-w-0 gap-2">
                {path.steps.map((step, index) => (
                  <li
                    className="min-w-0 rounded-md bg-muted/50 p-2 text-sm"
                    key={`${step.dialogId}-${step.answerId}-${index}`}
                  >
                    {editing?.revision === revision &&
                    editing.pathIndex === pathIndex &&
                    editing.stepIndex === index &&
                    editing.table === "dialogs" &&
                    editing.id === step.dialogId &&
                    editing.field === "message" ? (
                      <InlineEditor
                        label="Текст реплики"
                        value={editing.value}
                        saving={saving}
                        onChange={(value) => setEditing({ ...editing, value })}
                        onSave={() => void saveEdit()}
                        onCancel={() => {
                          setEditing(null)
                          setSaveError("")
                        }}
                      />
                    ) : (
                      <p className="break-words text-muted-foreground">
                        {dialogPreviewText(step.message) || "Без реплики"}
                        {editable && (
                          <Button
                            disabled={editing?.revision === revision}
                            aria-label="Редактировать реплику"
                            className="ml-1 h-7 px-2"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              beginEdit(
                                "dialogs",
                                step.dialogId,
                                "message",
                                step.message,
                                pathIndex,
                                index
                              )
                            }
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                        )}
                      </p>
                    )}
                    {editing?.revision === revision &&
                    editing.pathIndex === pathIndex &&
                    editing.stepIndex === index &&
                    editing.table === "dialog_answers" &&
                    editing.id === step.answerId &&
                    editing.field === "text" ? (
                      <div className="mt-1">
                        <InlineEditor
                          maxLength={300}
                          label="Текст ответа"
                          value={editing.value}
                          saving={saving}
                          onChange={(value) =>
                            setEditing({ ...editing, value })
                          }
                          onSave={() => void saveEdit()}
                          onCancel={() => {
                            setEditing(null)
                            setSaveError("")
                          }}
                        />
                      </div>
                    ) : (
                      <p className="mt-1 font-medium break-words">
                        → {dialogPreviewText(step.text) || "Без ответа"}
                        {editable && (
                          <Button
                            disabled={editing?.revision === revision}
                            aria-label="Редактировать ответ"
                            className="ml-1 h-7 px-2"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              beginEdit(
                                "dialog_answers",
                                step.answerId,
                                "text",
                                step.text,
                                pathIndex,
                                index
                              )
                            }
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                        )}
                      </p>
                    )}
                    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <button
                        className="text-primary underline-offset-4 hover:underline"
                        onClick={() =>
                          onNavigate({ table: "dialogs", id: step.dialogId })
                        }
                        type="button"
                      >
                        Реплика {step.dialogId}
                      </button>
                      <span
                        aria-hidden="true"
                        className="text-muted-foreground"
                      >
                        →
                      </span>
                      <button
                        className="text-primary underline-offset-4 hover:underline"
                        onClick={() =>
                          onNavigate({
                            table: "dialog_answers",
                            id: step.answerId,
                          })
                        }
                        type="button"
                      >
                        Ответ {step.answerId}
                        {step.action
                          ? ` · ${dialogAnswerClass(step.action).label}`
                          : ""}
                      </button>
                    </div>
                    {!!step.requirements.length && (
                      <p className="mt-1 text-xs break-words text-muted-foreground">
                        {step.requirements.map(conditionLabel).join(" · ")}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                Шаги не найдены.
              </p>
            )}
          </section>
        ))}
        {data && (data.previous.length > 0 || data.next.length > 0) && (
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            {(
              [
                ["Предыдущие квесты", data.previous],
                ["Следующие квесты", data.next],
              ] as const
            ).map(([label, quests]) => (
              <section className="min-w-0" key={label}>
                <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {label}
                </h3>
                <ul className="mt-1 grid min-w-0 gap-1">
                  {quests.map((quest) => (
                    <li className="min-w-0" key={quest.id}>
                      <button
                        className="block max-w-full truncate text-left text-sm text-primary underline-offset-4 hover:underline"
                        onClick={() =>
                          onNavigate({ table: "quests", id: quest.id })
                        }
                        type="button"
                      >
                        {quest.name || quest.id}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </details>
  )
}
