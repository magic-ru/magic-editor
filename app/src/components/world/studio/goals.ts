import type { Choices, Objective, Option } from "./model"

export const kinds = {
  Map: "Открыть карту мира",
  FindLocation: "Посетить локацию",
  KillMob: "Победить монстров",
  KillMobLevel: "Победить монстров своего уровня",
  ItemAdd: "Получить предмет",
  WearItem: "Надеть предмет",
  BuyItem: "Купить предмет",
  SellItem: "Продать предмет",
  CollectQuest: "Собрать квестовые предметы",
  CollectHiddenQuest: "Найти тайный предмет",
  AbilityQuest: "Использовать способность",
  Dialog: "Поговорить с персонажем",
  PartArena: "Пройти арену",
  WinArena: "Победить на арене",
  WinArenaRow: "Победить подряд на арене",
  PartTourney: "Участвовать в турнире",
  WinTourney: "Победить в турнире",
  PrizeTourney: "Занять призовое место в турнире",
  SpellUpgrade: "Улучшить способность",
  ItemUpgrade: "Улучшить предмет",
} as const
export type Kind = keyof typeof kinds

export function counted(kind: Kind) {
  return ![
    "Map",
    "FindLocation",
    "WearItem",
    "Dialog",
    "WinArena",
    "PartTourney",
    "WinTourney",
    "PrizeTourney",
    "SpellUpgrade",
    "ItemUpgrade",
  ].includes(kind)
}

export function targets(choices: Choices, kind: Kind): Option[] {
  if (
    [
      "Map",
      "KillMobLevel",
      "PartArena",
      "WinArena",
      "WinArenaRow",
      "PartTourney",
      "WinTourney",
      "PrizeTourney",
      "SpellUpgrade",
      "ItemUpgrade",
    ].includes(kind)
  )
    return []
  if (kind === "AbilityQuest") return choices.abilities
  if (kind === "FindLocation") return choices.rooms
  if (kind === "KillMob") return choices.monsters
  if (kind === "Dialog") return choices.npcs
  if (kind === "CollectQuest" || kind === "CollectHiddenQuest")
    return choices.questItems
  if (kind === "WearItem")
    return choices.items.filter((o) => o.kind === "Item::Equipment")
  return choices.items
}

export function objective(kind: Kind): Objective {
  return {
    kind,
    target: "",
    count: 1,
    label: kinds[kind],
    levelDiff: kind === "KillMobLevel" ? 0 : undefined,
    monster: "",
    probability: 100,
    line: "",
  }
}

export function goalProblem(o: Objective): string {
  if (!o.label.trim()) return "Добавьте понятное название цели для игрока"
  if (
    counted(o.kind) &&
    (!Number.isInteger(o.count) || o.count < 1 || o.count > 1_000_000)
  ) {
    return "Количество цели должно быть целым числом от 1 до 1 000 000"
  }
  if (
    [
      "FindLocation",
      "KillMob",
      "ItemAdd",
      "WearItem",
      "BuyItem",
      "SellItem",
      "CollectQuest",
      "CollectHiddenQuest",
      "AbilityQuest",
      "Dialog",
    ].includes(o.kind) &&
    !o.target
  ) {
    return o.kind === "Dialog"
      ? "Выберите персонажа для разговора"
      : "Выберите цель по названию"
  }
  if (o.kind === "CollectQuest" || o.kind === "CollectHiddenQuest") {
    if (!o.monster) return "Укажите монстра, который выдаёт предмет"
    if (
      !Number.isInteger(o.probability) ||
      (o.probability ?? 0) < 1 ||
      (o.probability ?? 0) > 100
    )
      return "Шанс выпадения должен быть от 1 до 100%"
  }
  if (o.kind === "Dialog" && !o.line?.trim())
    return "Напишите ответ игрока, который засчитывает разговор"
  if (
    o.kind === "KillMobLevel" &&
    (!Number.isInteger(o.levelDiff) ||
      (o.levelDiff ?? -1) < 0 ||
      (o.levelDiff ?? 1001) > 1000)
  )
    return "Укажите допустимую разницу уровней от 0 до 1000"
  return ""
}
