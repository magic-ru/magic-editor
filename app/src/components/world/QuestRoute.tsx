import { ChevronRight } from "lucide-react"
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
  type CatalogLink,
  type QuestRouteData,
} from "@/lib/catalog-api"

type Props = {
  id: string
  revision: string
  onNavigate: (link: CatalogLink) => void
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

export function QuestRoute({ id, revision, onNavigate }: Props) {
  const [result, setResult] = useState<{
    key: string
    data: QuestRouteData
  } | null>(null)
  const [error, setError] = useState<{ key: string; message: string } | null>(
    null
  )
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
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
                    <p className="break-words text-muted-foreground">
                      {dialogPreviewText(step.message) || "Без реплики"}
                    </p>
                    <p className="mt-1 font-medium break-words">
                      → {dialogPreviewText(step.text) || "Без ответа"}
                    </p>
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
