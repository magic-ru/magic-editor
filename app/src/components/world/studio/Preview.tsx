import { useState } from "react"
import {
  Check,
  Coins,
  RotateCcw,
  Sparkles,
  Shield,
  UserRound,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { nameOf, ready, type Project, type Choices } from "./model"
import { EntityImage } from "../EntityImage"

type BranchAnswer = Project["answers"][number]

export function answersAt(answers: BranchAnswer[], path: number[]) {
  let node = answers
  let selected: BranchAnswer | undefined
  for (const index of path) {
    selected = node[index]
    if (!selected || selected.action !== "more")
      return { reply: "", answers: [] as BranchAnswer[] }
    node = selected.children?.length ? selected.children : answers
  }
  return {
    reply: selected?.reply ?? "",
    answers:
      path.length && !selected?.children?.length
        ? node.filter((answer) => answer.action !== "more")
        : node,
  }
}

export function Preview({
  p,
  choices,
  step,
}: {
  p: Project
  choices: Choices
  step: number
}) {
  const [scene, setScene] = useState<
    "offer" | "talk" | "work" | "finish" | "paid"
  >(
    step === 0
      ? "offer"
      : step === 1
        ? "talk"
        : step === 2
          ? "work"
          : step === 3
            ? "finish"
            : "paid"
  )
  const [done, setDone] = useState<number[]>([])
  const [branch, setBranch] = useState<number[]>([])
  const complete = scene === "finish" || (scene === "work" && ready(p, done))
  const handing = complete || scene === "work" || scene === "paid"
  const npc = choices.npcs.find(
    (n) => n.id === (handing ? p.finisher : p.giver)
  )
  const reset = () => {
    setScene("offer")
    setDone([])
    setBranch([])
  }
  const action =
    "w-full rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-left text-sm text-amber-800 hover:bg-amber-500/15 dark:text-amber-200 disabled:opacity-40"
  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Глазами игрока</h3>
        <Button size="sm" variant="ghost" onClick={reset}>
          <RotateCcw />
          Сначала
        </Button>
      </div>
      <div className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-400/10 to-card p-4">
        <div className="flex items-center gap-3">
          <div className="relative grid size-11 shrink-0 place-items-center rounded-full border border-amber-400/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
            <UserRound className="size-6" />
            {scene !== "paid" && (
              <span
                className={cn(
                  "absolute -top-2 -right-1 grid size-6 place-items-center rounded-full border-2 border-background text-base leading-none font-black",
                  scene === "work" && !complete
                    ? "bg-zinc-400 text-zinc-950"
                    : "bg-amber-400 text-amber-950"
                )}
              >
                {handing ? "?" : "!"}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <p className="font-semibold">{npc?.name || "Выберите NPC"}</p>
            <p className="text-xs text-muted-foreground">{npc?.detail}</p>
          </div>
        </div>
        <div className="mt-4 grid gap-2 text-sm">
          {scene === "offer" && (
            <button className={action} onClick={() => setScene("talk")}>
              {p.offer || "Первая реплика игрока"}
            </button>
          )}
          {scene === "talk" && (
            <>
              {(() => {
                const current = answersAt(p.answers as BranchAnswer[], branch)
                return (
                  <>
                    <p className="mb-1 leading-relaxed break-words whitespace-pre-wrap">
                      {(branch.length ? current.reply : p.startText) ||
                        "Здесь появится реплика NPC"}
                    </p>
                    {current.answers.map((a, i) => (
                      <button
                        key={`${branch.join(".")}-${i}`}
                        className={action}
                        onClick={() =>
                          a.action === "accept"
                            ? setScene("work")
                            : a.action === "more"
                              ? setBranch([...branch, i])
                              : reset()
                        }
                      >
                        {a.text || "Ответ игрока"}
                      </button>
                    ))}
                  </>
                )
              })()}
            </>
          )}
          {scene === "work" && (
            <>
              <strong className="break-words">
                {p.title || "Новое задание"}
              </strong>
              <p className="break-words whitespace-pre-wrap text-muted-foreground">
                {p.description}
              </p>
              {p.objectives.map((o, i) => (
                <label
                  key={i}
                  className="flex cursor-pointer items-start gap-2 rounded-lg bg-background/60 p-2"
                >
                  <input
                    type="checkbox"
                    className="mt-1 accent-amber-500"
                    checked={done.includes(i)}
                    onChange={(e) =>
                      setDone(
                        e.target.checked
                          ? [...done, i]
                          : done.filter((n) => n !== i)
                      )
                    }
                  />
                  <span className="break-words">
                    {o.label} {o.count > 1 ? "× " + o.count : ""}
                  </span>
                </label>
              ))}
              {!p.objectives.length && <p>Добавьте цель для проверки.</p>}
              <button
                disabled={!complete}
                className={action}
                onClick={() => setScene("finish")}
              >
                {complete ? p.turnIn : "Цели ещё не выполнены"}
              </button>
            </>
          )}
          {scene === "finish" && (
            <>
              <p className="break-words whitespace-pre-wrap">{p.finishText}</p>
              <button className={action} onClick={() => setScene("paid")}>
                {p.claim}
              </button>
            </>
          )}
          {scene === "paid" && (
            <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
              <Check className="size-4" />
              Задание выполнено
            </div>
          )}
        </div>
      </div>
      <div className="space-y-2 text-sm">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          За выполнение
        </span>
        <div className="flex flex-wrap gap-3 text-sm tabular-nums">
          <span className="inline-flex items-center gap-1">
            <Coins className="size-4 text-amber-500" />
            {p.reward.money || 0}
          </span>
          <span className="inline-flex items-center gap-1">
            <Sparkles className="size-4 text-violet-400" />
            {p.reward.exp || 0} опыта
          </span>
          <span className="inline-flex items-center gap-1">
            <Shield className="size-4 text-sky-500" />
            {p.reward.honour || 0} чести
          </span>
        </div>
        {p.reward.items.map((item, i) => {
          const found = choices.items.find((o) => o.id === item.id)
          return found ? (
            <div className="flex items-center gap-2" key={i}>
              <EntityImage
                table="items"
                data={{ icon: found.icon }}
                className="size-7"
              />
              {found.name} × {item.count}
            </div>
          ) : null
        })}
      </div>
      <div className="space-y-2 border-t pt-4 text-xs leading-relaxed text-muted-foreground">
        <p>Взять у NPC · {nameOf(choices.npcs, p.giver) || "не выбран"}</p>
        <p>Сдать у NPC · {nameOf(choices.npcs, p.finisher) || "не выбран"}</p>
        <p>
          {p.interval
            ? "Повтор через " + p.interval + " мин. после сдачи"
            : "Разовое задание"}
        </p>
        <p>
          Можно нажимать ответы и отмечать цели. Это пробный разговор, прогресс
          в игре не меняется.
        </p>
      </div>
    </div>
  )
}
