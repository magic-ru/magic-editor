import { useId } from "react"
import { Plus, Trash2, ArrowUp, ArrowDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type { Answer } from "./model"

const actionNames: Record<Answer["action"], string> = {
  accept: "Принять задание",
  exit: "Завершить разговор",
  more: "Показать ещё",
}

export function BranchEditor({
  answers,
  onChange,
}: {
  answers: Answer[]
  onChange: (answers: Answer[]) => void
}) {
  const tree = answers
  const updateAt = (path: number[], next: Answer[]) => {
    const update = (node: Answer[], depth: number): Answer[] => {
      if (depth === path.length) return next
      return node.map((item, index) =>
        index === path[depth]
          ? {
              ...item,
              children:
                depth + 1 === path.length && !next.length
                  ? undefined
                  : update(item.children ?? [], depth + 1),
            }
          : item
      )
    }
    onChange(update(tree, 0))
  }
  const add = (path: number[]) =>
    updateAt(path, [...at(tree, path), { text: "", action: "exit", reply: "" }])
  const atPath = at(tree, [])
  return (
    <section
      className="@container grid min-w-0 gap-3"
      aria-label="Ветвление ответов"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Ответы игрока</h3>
        <span className="text-xs text-muted-foreground">
          до 8 вариантов на каждом шаге
        </span>
      </div>
      <AnswerList answers={atPath} path={[]} update={updateAt} add={add} />
    </section>
  )
}

function at(node: Answer[], path: number[]): Answer[] {
  let current = node
  for (const index of path) current = current[index]?.children ?? []
  return current
}

function AnswerList({
  answers,
  path,
  update,
  add,
}: {
  answers: Answer[]
  path: number[]
  update: (path: number[], next: Answer[]) => void
  add: (path: number[]) => void
}) {
  return (
    <>
      {answers.map((answer, index) => {
        const itemPath = [...path, index]
        const move = (offset: number) => {
          const reordered = answers.slice()
          reordered.splice(index + offset, 0, reordered.splice(index, 1)[0])
          update(path, reordered)
        }
        const legacy = answer.action === "more" && !answer.children?.length
        return (
          <div
            key={index}
            className="grid min-w-0 gap-3 rounded-xl border bg-card p-3"
          >
            <div className="grid min-w-0 gap-2 @min-[30rem]:grid-cols-[minmax(0,1fr)_12rem_auto] @min-[30rem]:items-end">
              <Field
                label={`Ответ ${index + 1}`}
                value={answer.text}
                onChange={(text) =>
                  update(
                    path,
                    answers.map((a, i) => (i === index ? { ...a, text } : a))
                  )
                }
              />
              <label className="grid gap-2 text-sm font-medium">
                Действие
                <select
                  className="h-10 min-w-0 rounded-lg border bg-background px-3 text-sm text-foreground"
                  aria-label={`Действие ${index + 1}`}
                  value={answer.action}
                  onChange={(e) =>
                    update(
                      path,
                      answers.map((a, i) =>
                        i === index
                          ? { ...a, action: e.target.value as Answer["action"] }
                          : a
                      )
                    )
                  }
                >
                  {Object.entries(actionNames).map(([key, name]) => (
                    <option
                      key={key}
                      disabled={key === "more" && itemPath.length >= 7}
                      value={key}
                    >
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-center self-end">
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Поднять ответ"
                  disabled={!index}
                  onClick={() => move(-1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Опустить ответ"
                  disabled={index + 1 === answers.length}
                  onClick={() => move(1)}
                >
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Удалить ответ ${index + 1}`}
                  onClick={() =>
                    update(
                      path,
                      answers.filter((_, i) => i !== index)
                    )
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
            {answer.action !== "more" && answer.children?.length ? (
              <p className="text-xs text-muted-foreground">
                Вложенные ответы сохранены и снова появятся, если выбрать
                «Показать ещё».
              </p>
            ) : null}
            {answer.action === "more" && (
              <>
                <Field
                  label="Реплика NPC"
                  multiline
                  value={answer.reply}
                  onChange={(reply) =>
                    update(
                      path,
                      answers.map((a, i) => (i === index ? { ...a, reply } : a))
                    )
                  }
                />
                <div className="@container min-w-0 rounded-lg bg-muted/50 p-2">
                  <p className="mb-2 text-xs text-muted-foreground">
                    {legacy
                      ? "После реплики доступны все верхние ответы принятия и выхода."
                      : "После реплики игрок увидит только ответы этой ветки."}
                  </p>
                  {!legacy && (
                    <AnswerList
                      answers={answer.children ?? []}
                      path={itemPath}
                      update={update}
                      add={add}
                    />
                  )}
                  {legacy && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={itemPath.length >= 7}
                      onClick={() =>
                        update(
                          path,
                          answers.map((a, i) =>
                            i === index
                              ? {
                                  ...a,
                                  children: [
                                    { text: "", action: "exit", reply: "" },
                                  ],
                                }
                              : a
                          )
                        )
                      }
                    >
                      <Plus /> Настроить отдельные ответы
                    </Button>
                  )}
                </div>
              </>
            )}
          </div>
        )
      })}
      <Button
        type="button"
        className="w-full border-dashed"
        variant="outline"
        disabled={answers.length >= 8}
        onClick={() => add(path)}
      >
        <Plus /> Добавить ответ
      </Button>
    </>
  )
}

function Field({
  label,
  value,
  onChange,
  multiline = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  multiline?: boolean
}) {
  const id = useId()
  return (
    <div className="grid min-w-0 gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {multiline ? (
        <Textarea
          id={id}
          rows={2}
          maxLength={4096}
          className="min-h-16 resize-y bg-background"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <Input
          id={id}
          maxLength={300}
          className="h-10 bg-background"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  )
}
