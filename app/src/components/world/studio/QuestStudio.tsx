import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react"
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Flag,
  Gift,
  MessageCircle,
  ScrollText,
  Save,
  Target,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { QuestExport } from "../QuestExport"
import type { EntityDetailHandle } from "../EntityDetail"
import {
  blank,
  createId,
  deleteProject,
  issues,
  loadChoices,
  saveProject,
  steps,
  type Choices,
  type Project,
  type Saved,
} from "./model"
import { sections } from "./Fields"
import { Preview } from "./Preview"

const icons = [ScrollText, MessageCircle, Target, Flag, Gift]
const titles = [
  "Кто выдаёт задание?",
  "Что скажет NPC?",
  "Что нужно сделать?",
  "Как сдать задание?",
  "Что получит игрок?",
]
const notes = [
  "Укажите, кому доступен квест и что игрок увидит в журнале.",
  "Каждому ответу игрока назначьте действие. Проверьте разговор в предпросмотре.",
  "Выберите действие и цель. Для нескольких целей игроку нужно выполнить их все.",
  "Выберите NPC и напишите заключительный разговор.",
  "Награду выдаст NPC после подтверждения игрока.",
]
const key = (id: string) => "magic:quest-studio:" + id
type Props = {
  saved?: Saved
  projects: Saved[]
  onBack: () => void
  onSaved: (s: Saved) => void
  onDelete: (id: string) => void
  onDirtyChange: (dirty: boolean) => void
  ref?: Ref<EntityDetailHandle>
}

export function QuestStudio({
  saved,
  projects,
  onBack,
  onSaved,
  onDelete,
  onDirtyChange,
  ref,
}: Props) {
  const [id] = useState(() => saved?.id || createId())
  const [base, setBase] = useState(saved)
  const [p, setP] = useState<Project>(() => {
    try {
      const item = JSON.parse(
        localStorage.getItem(key(saved?.id || "new")) || "null"
      )
      if (item && item.base === (saved?.revision || "")) return item.project
    } catch {
      /* Local recovery is optional. */
    }
    return saved?.project ?? blank()
  })
  const [choices, setChoices] = useState<Choices>()
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState(0)
  const [visited, setVisited] = useState<number[]>(
    saved ? [0, 1, 2, 3, 4] : [0]
  )
  const [deleting, setDeleting] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const dirty = JSON.stringify(p) !== JSON.stringify(base?.project ?? blank())
  const problems = issues(p)
  const first = problems.findIndex(Boolean)
  const recoveryKey = key(base?.id || "new")
  function keepLocal() {
    try {
      localStorage.setItem(
        recoveryKey,
        JSON.stringify({ base: base?.revision || "", project: p })
      )
      return true
    } catch {
      return false
    }
  }
  function forgetLocal() {
    try {
      localStorage.removeItem(recoveryKey)
    } catch {
      /* No access to local storage */
    }
  }
  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])
  useEffect(() => {
    let active = true
    void loadChoices().then(
      (c) => {
        if (active) setChoices(c)
      },
      (e) => {
        if (active) setError(String(e))
      }
    )
    return () => {
      active = false
    }
  }, [])
  function go(i: number) {
    setStep(i)
    setError("")
    setVisited((old) => (old.includes(i) ? old : [...old, i]))
    body.current?.scrollTo(0, 0)
  }
  const update = (patch: Partial<Project>) => {
    setP((old) => ({ ...old, ...patch }))
    setError("")
  }
  async function save() {
    if (!choices || busy) return false
    if (first >= 0) {
      go(first)
      setError(problems[first])
      return false
    }
    if (!dirty && base) return true
    setBusy(true)
    setError("")
    try {
      const result = await saveProject(id, base?.revision || "", p)
      forgetLocal()
      setBase(result)
      onSaved(result)
      onDirtyChange(false)
      toast.success("Квест сохранён в черновиках")
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    if (!base) return
    setBusy(true)
    try {
      await deleteProject(id, base.revision)
      forgetLocal()
      onDirtyChange(false)
      onDelete(id)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }
  useImperativeHandle(ref, () => ({
    dirty,
    busy,
    canSave: !!choices && first < 0 && !busy,
    save,
    keepLocal,
    forgetLocal,
  }))
  const Section = sections[step]
  const options = choices
    ? {
        ...choices,
        quests: [
          ...projects
            .filter((o) => o.id !== id)
            .map((o) => ({
              id: o.id,
              name: o.project.title,
              detail: "Новый квест",
            })),
          ...choices.quests,
        ],
      }
    : null
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-studio="">
      <header className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <Button size="sm" variant="ghost" onClick={onBack}>
          <ArrowLeft />
          Все квесты
        </Button>
        <span className="min-w-0 flex-1 truncate border-l pl-4 text-sm font-medium">
          {p.title || "Новый квест"}
        </span>
        <span className="text-xs text-muted-foreground">
          {dirty ? "Есть изменения" : base ? "Черновик сохранён" : ""}
        </span>
        {base && (
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Удалить черновик"
              disabled={busy}
              onClick={() => setDeleting(true)}
            >
              <Trash2 />
            </Button>
            <QuestExport disabled={dirty || busy} />
          </>
        )}
        <Button
          size="sm"
          disabled={busy || !choices || (!dirty && !!base)}
          onClick={() => void save()}
        >
          <Save />
          {busy ? "Сохранение…" : "Сохранить квест"}
        </Button>
      </header>
      {deleting && (
        <div className="flex flex-wrap items-center justify-end gap-3 border-b p-3 text-sm">
          Удалить этот черновик вместе с его диалогами?
          <Button variant="outline" onClick={() => setDeleting(false)}>
            Отмена
          </Button>
          <Button
            disabled={busy}
            variant="destructive"
            onClick={() => void remove()}
          >
            Удалить
          </Button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav
          className="flex shrink-0 gap-1 overflow-auto border-b p-3 md:w-48 md:flex-col md:border-r md:border-b-0 xl:w-56"
          aria-label="Этапы создания задания"
        >
          {steps.map((label, i) => {
            const Icon = icons[i]
            return (
              <button
                key={label}
                onClick={() => go(i)}
                aria-current={i === step ? "step" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-3 text-sm whitespace-nowrap text-muted-foreground hover:bg-muted",
                  step === i &&
                    "bg-amber-500/10 text-amber-800 dark:text-amber-300"
                )}
              >
                <Icon className="size-4" />
                {label}
                {visited.includes(i) && !problems[i] && (
                  <Check className="ml-auto size-4 text-emerald-500" />
                )}
              </button>
            )
          })}
        </nav>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto" ref={body}>
          <div className="mx-auto max-w-[740px] px-5 py-7 lg:px-9">
            <p className="text-xs font-semibold tracking-widest text-amber-700 uppercase dark:text-amber-300">
              Шаг {step + 1} из 5
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight">
              {titles[step]}
            </h2>
            <p className="mt-2 mb-7 text-sm leading-relaxed text-muted-foreground">
              {notes[step]}
            </p>
            {error && (
              <div
                role="alert"
                className="mb-5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {error}
              </div>
            )}
            {options ? (
              <fieldset disabled={busy} className="grid min-w-0 gap-5">
                <Section p={p} choices={options} update={update} />
              </fieldset>
            ) : (
              !error && "Загружаем каталог…"
            )}
            <div className="mt-6 flex items-center justify-between gap-3 border-t pt-5">
              <Button
                variant="ghost"
                disabled={!step}
                onClick={() => go(step - 1)}
              >
                <ArrowLeft />
                Назад
              </Button>
              {step < 4 ? (
                <Button
                  onClick={() => {
                    if (problems[step]) setError(problems[step])
                    else {
                      setError("")
                      go(step + 1)
                    }
                  }}
                >
                  Далее · {steps[step + 1]}
                  <ArrowRight />
                </Button>
              ) : base && !dirty ? (
                <QuestExport disabled={busy} />
              ) : (
                <Button disabled={busy} onClick={() => void save()}>
                  Сохранить квест
                  <Check />
                </Button>
              )}
            </div>
            {options && (
              <div className="mt-7 border-t pt-5 lg:hidden">
                <Preview
                  key={JSON.stringify([step, p.answers, p.objectives])}
                  p={p}
                  step={step}
                  choices={options}
                />
              </div>
            )}
          </div>
        </div>
        {options && (
          <aside className="hidden w-[310px] shrink-0 overflow-y-auto border-l bg-muted/15 p-5 lg:block xl:w-[355px]">
            <Preview
              key={JSON.stringify([step, p.answers, p.objectives])}
              p={p}
              step={step}
              choices={options}
            />
          </aside>
        )}
      </div>
    </div>
  )
}
