import { command } from "@/lib/catalog-api"

export interface Option {
  id: string
  name: string
  detail: string
  icon?: string | null
  kind?: string | null
}
export type Choices = Record<
  "npcs" | "items" | "monsters" | "rooms" | "quests",
  Option[]
>
export const kinds = {
  Map: "Открыть карту мира",
  FindLocation: "Посетить локацию",
  KillMob: "Победить монстра",
  ItemAdd: "Получить предмет",
  WearItem: "Надеть предмет",
  BuyItem: "Купить предмет",
  SellItem: "Продать предмет",
} as const
export type Kind = keyof typeof kinds
export type Objective = {
  kind: Kind
  target: string
  count: number
  label: string
}
export type Answer = {
  text: string
  action: "accept" | "more" | "exit"
  reply: string
}
export interface Project {
  title: string
  description: string
  giver: string
  finisher: string
  minLevel: number
  previous: string
  interval: number
  offer: string
  startText: string
  answers: Answer[]
  turnIn: string
  finishText: string
  claim: string
  objectives: Objective[]
  reward: {
    money: number
    exp: number
    honour: number
    items: { id: string; count: number }[]
  }
}
export type Saved = { id: string; revision: string; project: Project }
export const listProjects = () => command<Saved[]>("quest_projects")
export const saveProject = (id: string, revision: string, project: Project) =>
  command<Saved>("quest_save", { id, revision, project })
export const deleteProject = (id: string, revision: string) =>
  command("quest_delete", { id, revision })
export const loadChoices = () => command<Choices>("quest_choices")
export const createId = () =>
  "quest_" +
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) =>
    n.toString(16).padStart(2, "0")
  ).join("")
export const objective = (kind: Kind): Objective => ({
  kind,
  target: "",
  count: 1,
  label: kinds[kind],
})
export function blank(): Project {
  return {
    title: "",
    description: "",
    giver: "",
    finisher: "",
    minLevel: 1,
    previous: "",
    interval: 0,
    offer: "Есть задание?",
    startText: "",
    answers: [
      { action: "accept", text: "Я помогу!", reply: "" },
      { action: "exit", text: "Может, позже", reply: "" },
    ],
    turnIn: "Задание выполнено",
    finishText: "Отличная работа!",
    claim: "Получить награду",
    objectives: [],
    reward: { money: 0, exp: 0, honour: 0, items: [] },
  }
}
export const nameOf = (options: Option[], id: string) =>
  options.find((o) => o.id === id)?.name ?? ""
export function targets(choices: Choices, kind: Kind) {
  if (kind === "Map") return []
  if (kind === "FindLocation") return choices.rooms
  if (kind === "KillMob") return choices.monsters
  if (kind === "WearItem")
    return choices.items.filter((o) => o.kind === "Item::Equipment")
  return choices.items
}
export const counted = (kind: Kind) =>
  !["Map", "FindLocation", "WearItem"].includes(kind)
export const steps = ["Начало", "Диалог", "Цели", "Сдача", "Награда"]
export function issues(p: Project) {
  const valid = (n: number, min: number, max: number) =>
    Number.isInteger(n) && n >= min && n <= max
  return [
    !p.giver
      ? "Выберите, кто выдаёт задание"
      : !p.title.trim()
        ? "Дайте квесту название"
        : !p.description.trim()
          ? "Заполните описание для журнала"
          : !valid(p.minLevel, 1, 1000)
            ? "Укажите уровень от 1 до 1000"
            : !Number.isFinite(p.interval) || p.interval < 0
              ? "Проверьте интервал повтора"
              : "",
    !p.offer.trim()
      ? "Напишите первый вопрос игрока"
      : !p.startText.trim()
        ? "Напишите реплику NPC"
        : !p.answers.some((a) => a.action === "accept")
          ? "Добавьте ответ, который запускает задание"
          : p.answers.some(
                (a) =>
                  !a.text.trim() || (a.action === "more" && !a.reply.trim())
              )
            ? "Заполните тексты ответов и пояснений"
            : new Set(p.answers.map((a) => a.text.trim().toLowerCase()))
                  .size !== p.answers.length
              ? "Ответы игрока должны отличаться"
              : "",
    !p.objectives.length
      ? "Добавьте хотя бы одну цель"
      : p.objectives.some((t) => t.kind !== "Map" && !t.target)
        ? "Выберите цель по названию"
        : p.objectives.some(
              (t) => !t.label.trim() || !valid(t.count, 1, 1000000)
            )
          ? "Проверьте текст и количество в каждой цели"
          : "",
    !p.finisher
      ? "Выберите, кому сдавать квест"
      : ![p.turnIn, p.finishText, p.claim].every((s) => s.trim())
        ? "Заполните диалог сдачи"
        : "",
    [p.reward.money, p.reward.exp, p.reward.honour].some(
      (n) => !valid(n, 0, 2147483647)
    )
      ? "Проверьте размер награды"
      : p.reward.items.some((i) => !i.id || !valid(i.count, 1, 10000))
        ? "Выберите предмет и положительное количество"
        : "",
  ]
}
export function ready(p: Project, done: number[]) {
  return (
    p.objectives.length > 0 && p.objectives.every((_, i) => done.includes(i))
  )
}
