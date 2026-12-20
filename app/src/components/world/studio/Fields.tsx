import { BranchEditor } from "./BranchEditor"
import { useId, useState } from "react"
import { Gift, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Picker } from "./Picker"
import { goalProblem } from "./goals"
import {
  kinds,
  objective,
  targets,
  counted,
  nameOf,
  type Choices,
  type Project,
  type Kind,
} from "./model"

function Text({
  label,
  value,
  change,
  hint,
  rows = 0,
  max = 300,
}: {
  label: string
  value: string
  change: (s: string) => void
  hint?: string
  rows?: number
  max?: number
}) {
  const id = useId()
  const props = { id, value, placeholder: hint, maxLength: max }
  return (
    <div className="grid gap-2">
      <label className="text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      {rows ? (
        <Textarea
          {...props}
          rows={rows}
          className="min-h-24 resize-y bg-background leading-relaxed md:text-[15px]"
          onChange={(e) => change(e.target.value)}
        />
      ) : (
        <Input
          {...props}
          className="h-10 bg-background"
          onChange={(e) => change(e.target.value)}
        />
      )}
    </div>
  )
}
function Amount({
  label,
  value,
  change,
  min = 0,
  max = 2147483647,
  step = "1",
}: {
  label: string
  value: number
  change: (n: number) => void
  min?: number
  max?: number
  step?: string
}) {
  const id = useId()
  return (
    <div className="grid min-w-0 gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Input
        type="number"
        step={step}
        min={min}
        max={max}
        id={id}
        className="h-10 bg-background tabular-nums"
        value={Number.isFinite(value) ? value : ""}
        onChange={(e) => change(e.target.valueAsNumber)}
        onBlur={() => {
          if (!Number.isFinite(value)) change(min)
        }}
      />
    </div>
  )
}
function Menu({
  label,
  value,
  change,
  options,
}: {
  label: string
  value: string
  change: (s: string) => void
  options: Record<string, string>
}) {
  const id = useId()
  return (
    <div className="grid min-w-0 gap-2">
      <label className="text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <select
        className="h-10 w-full rounded-lg border bg-background px-3 text-sm text-foreground"
        id={id}
        value={value}
        onChange={(e) => change(e.target.value)}
      >
        {Object.entries(options).map(([v, n]) => (
          <option key={v} value={v}>
            {n}
          </option>
        ))}
      </select>
    </div>
  )
}
function Remove({ label, click }: { label: string; click: () => void }) {
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={label}
      title={label}
      onClick={click}
    >
      <Trash2 />
    </Button>
  )
}
type Props = {
  p: Project
  choices: Choices
  update: (patch: Partial<Project>) => void
}
function Basics({ p, choices, update }: Props) {
  const [custom, setCustom] = useState(![0, 1200, 1440].includes(p.interval))
  return (
    <>
      <Text
        label="Название квеста"
        value={p.title}
        change={(title) => update({ title })}
        hint="Например, Пропавший картограф"
        max={60}
      />
      <Picker
        label="Кто выдаёт задание"
        value={p.giver}
        options={choices.npcs}
        placeholder="Найти NPC по имени или локации"
        onPick={(giver) =>
          update({
            giver,
            finisher:
              !p.finisher || p.giver === p.finisher ? giver : p.finisher,
          })
        }
      />
      <p className="-mt-3 text-xs text-muted-foreground">
        В списке видимые NPC с собственным диалогом. Если имена совпадают,
        смотрите на локацию.
      </p>
      <Text
        label="Описание в журнале игрока"
        value={p.description}
        change={(description) => update({ description })}
        hint="Что произошло и чем должен помочь игрок?"
        rows={3}
        max={4096}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
        <Amount
          label="С уровня"
          value={p.minLevel}
          change={(minLevel) => update({ minLevel })}
          min={1}
          max={1000}
        />
        <Menu
          label="Когда можно взять снова"
          options={{
            "0": "Только один раз",
            "1200": "Через 20 часов после сдачи",
            "1440": "Через сутки после сдачи",
            custom: "Свой интервал",
          }}
          value={custom ? "custom" : String(p.interval)}
          change={(v) => {
            setCustom(v === "custom")
            update({ interval: v === "custom" ? 60 : Number(v) })
          }}
        />
      </div>
      {custom && (
        <Amount
          label="Минут после сдачи"
          step="any"
          min={0.01}
          value={p.interval}
          change={(interval) => update({ interval })}
        />
      )}
      <Picker
        label="Предыдущий квест · необязательно"
        value={p.previous}
        options={choices.quests}
        placeholder="Без предыдущего задания"
        optional
        onPick={(previous) => update({ previous })}
      />
    </>
  )
}
function Dialogue({ p, choices, update }: Props) {
  return (
    <>
      <Text
        label="Начало разговора · игрок"
        value={p.offer}
        change={(offer) => update({ offer })}
      />
      <Text
        label={nameOf(choices.npcs, p.giver) || "Реплика NPC"}
        value={p.startText}
        hint="Что NPC скажет, когда игрок выберет этот вопрос?"
        rows={3}
        max={4096}
        change={(startText) => update({ startText })}
      />
      <BranchEditor
        answers={p.answers}
        onChange={(answers) => update({ answers })}
      />
    </>
  )
}
function Objectives({ p, choices, update }: Props) {
  const [add, setAdd] = useState(false)
  return (
    <>
      {p.objectives.map((t, i) => {
        const set = (change: Partial<typeof t>) =>
          update({
            objectives: p.objectives.map((old, j) =>
              j === i ? { ...old, ...change } : old
            ),
          })
        return (
          <div className="grid gap-4 rounded-xl border bg-card p-4" key={i}>
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">
                {i + 1}. {kinds[t.kind]}
              </h3>
              <Remove
                label={"Удалить цель " + (i + 1)}
                click={() =>
                  update({ objectives: p.objectives.filter((_, j) => j !== i) })
                }
              />
            </div>
            {targets(choices, t.kind).length > 0 && (
              <Picker
                label={
                  t.kind === "FindLocation"
                    ? "Локация"
                    : t.kind === "KillMob"
                      ? "Монстр"
                      : t.kind === "Dialog"
                        ? "Персонаж"
                        : t.kind === "AbilityQuest"
                          ? "Боевое умение"
                          : "Предмет"
                }
                options={targets(choices, t.kind)}
                value={t.target}
                onPick={(target, name) =>
                  set({ target, label: kinds[t.kind] + " · " + name })
                }
                placeholder="Найти по названию"
              />
            )}
            <div
              className={
                counted(t.kind)
                  ? "grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]"
                  : ""
              }
            >
              <Text
                label="Как увидит игрок"
                value={t.label}
                change={(label) => set({ label })}
              />
              {counted(t.kind) && (
                <Amount
                  label="Количество"
                  min={1}
                  max={1000000}
                  value={t.count}
                  change={(count) => set({ count })}
                />
              )}
            </div>
            {t.kind === "KillMobLevel" && (
              <Amount
                label="Разница уровней монстра и игрока"
                min={0}
                max={1000}
                value={t.levelDiff ?? 0}
                change={(levelDiff) => set({ levelDiff })}
              />
            )}
            {(t.kind === "CollectQuest" || t.kind === "CollectHiddenQuest") && (
              <>
                <Picker
                  label="Монстр, с которого выпадает предмет"
                  options={choices.monsters}
                  value={t.monster ?? ""}
                  onPick={(monster) => set({ monster })}
                  placeholder="Найти монстра"
                />
                <Amount
                  label="Шанс выпадения, %"
                  min={1}
                  max={100}
                  value={t.probability ?? 50}
                  change={(probability) => set({ probability })}
                />
              </>
            )}
            {t.kind === "Dialog" && (
              <Text
                label="Ответ игрока для зачёта"
                value={t.line ?? ""}
                change={(line) => set({ line })}
                hint="Фраза в корневом диалоге NPC"
              />
            )}
            {t.kind === "CollectHiddenQuest" && (
              <p className="text-sm text-muted-foreground">
                Прогресс виден в журнале. Добыча не занимает место в инвентаре.
              </p>
            )}
            {t.kind === "AbilityQuest" && (
              <>
                <p className="text-sm text-muted-foreground">
                  Одно свободное умение на квест. Каждый поражённый противник
                  засчитывается отдельно. Убедитесь, что класс игрока может
                  изучить умение.
                </p>
                <Picker
                  label="По кому применить · необязательно"
                  value={t.monster || ""}
                  options={choices.monsters}
                  placeholder="Любой противник"
                  onPick={(monster) => set({ monster })}
                />
                {t.monster && (
                  <Button variant="ghost" onClick={() => set({ monster: "" })}>
                    Любой противник
                  </Button>
                )}
              </>
            )}
            {goalProblem(t) && (
              <p role="alert" className="text-sm text-destructive">
                {goalProblem(t)}
              </p>
            )}
          </div>
        )
      })}
      {add || p.objectives.length === 0 ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {(["Путешествие", "Бой", "Предметы", "Арена и турниры"] as const).map(
            (group) => {
              const groupKinds: Kind[] =
                group === "Путешествие"
                  ? ["Dialog", "FindLocation", "Map"]
                  : group === "Бой"
                    ? [
                        "KillMob",
                        "KillMobLevel",
                        "AbilityQuest",
                        "SpellUpgrade",
                      ]
                    : group === "Предметы"
                      ? [
                          "CollectQuest",
                          "CollectHiddenQuest",
                          "BuyItem",
                          "WearItem",
                          "SellItem",
                          "ItemAdd",
                          "ItemUpgrade",
                        ]
                      : [
                          "PartArena",
                          "WinArena",
                          "WinArenaRow",
                          "PartTourney",
                          "WinTourney",
                          "PrizeTourney",
                        ]
              return (
                <section
                  className="col-span-full grid gap-2 sm:grid-cols-2"
                  key={group}
                >
                  <h3 className="col-span-full text-sm font-semibold text-muted-foreground">
                    {group}
                  </h3>
                  {groupKinds.map((k) => (
                    <Button
                      variant="outline"
                      className="h-12 justify-start"
                      key={k}
                      onClick={() => {
                        update({ objectives: [...p.objectives, objective(k)] })
                        setAdd(false)
                      }}
                    >
                      <Plus />
                      {kinds[k]}
                    </Button>
                  ))}
                </section>
              )
            }
          )}
        </div>
      ) : (
        <Button
          variant="outline"
          className="border-dashed"
          disabled={p.objectives.length >= 12}
          onClick={() => setAdd(true)}
        >
          <Plus />
          Добавить цель
        </Button>
      )}
      <p className="rounded-xl bg-muted/60 p-4 text-sm leading-relaxed">
        Все цели обязательны. Когда выполнена последняя, над NPC для сдачи
        появляется яркий{" "}
        <strong className="text-amber-600 dark:text-amber-300">?</strong>
      </p>
    </>
  )
}
function Finish({ p, choices, update }: Props) {
  return (
    <>
      <Picker
        label="Кому сдавать задание"
        value={p.finisher}
        options={choices.npcs}
        placeholder="Найти NPC по имени или локации"
        onPick={(finisher) => update({ finisher })}
      />
      <Text
        label="Игрок сообщает о выполнении"
        value={p.turnIn}
        change={(turnIn) => update({ turnIn })}
      />
      <Text
        label="Ответ NPC"
        value={p.finishText}
        rows={3}
        max={4096}
        change={(finishText) => update({ finishText })}
      />
      <Text
        label="Кнопка получения награды"
        value={p.claim}
        change={(claim) => update({ claim })}
      />
    </>
  )
}
function Rewards({ p, choices, update }: Props) {
  const r = p.reward
  const set = (items: typeof r.items) => update({ reward: { ...r, items } })
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        {(["money", "exp", "honour"] as const).map((key) => (
          <Amount
            key={key}
            label={{ money: "Монеты", exp: "Опыт", honour: "Честь" }[key]}
            value={r[key]}
            change={(value) => update({ reward: { ...r, [key]: value } })}
          />
        ))}
      </div>
      <h3 className="text-sm font-semibold">Гарантированные предметы</h3>
      {r.items.map((item, i) => {
        const replace = (patch: Partial<typeof item>) =>
          set(r.items.map((o, j) => (j === i ? { ...o, ...patch } : o)))
        return (
          <div
            className="grid grid-cols-[minmax(0,1fr)_5.5rem_2rem] items-end gap-3"
            key={i}
          >
            <Picker
              label="Предмет"
              options={choices.items}
              placeholder="Название предмета"
              value={item.id}
              onPick={(id) => replace({ id })}
            />
            <Amount
              label="Сколько"
              min={1}
              max={10000}
              value={item.count}
              change={(count) => replace({ count })}
            />
            <Remove
              label="Убрать предмет"
              click={() => set(r.items.filter((_, j) => j !== i))}
            />
          </div>
        )
      })}
      <Button
        variant="outline"
        className="h-11 border-dashed"
        disabled={r.items.length >= 8}
        onClick={() => set([...r.items, { id: "", count: 1 }])}
      >
        <Gift />
        Добавить предмет
      </Button>
      {r.items.length === 0 && !r.money && !r.exp && !r.honour && (
        <p className="text-sm text-muted-foreground">
          Задание останется без награды.
        </p>
      )}
    </>
  )
}
export const sections = [Basics, Dialogue, Objectives, Finish, Rewards]
