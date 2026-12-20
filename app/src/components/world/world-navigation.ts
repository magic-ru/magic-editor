import { createContext, useContext } from "react"
import {
  Box,
  CircleHelp,
  Flag,
  Gem,
  Landmark,
  Map,
  MessageSquareText,
  Skull,
  Sparkles,
  Trophy,
} from "lucide-react"

export type WorldSection =
  | "Карты"
  | "Предметы"
  | "Достижения"
  | "Квесты"
  | "Диалоги"
  | "Лут"
  | "Мобы"
  | "Умения"
  | "Репутации"
  | "Правила"
  | "События"
  | "Мир"

export const WORLD_SECTIONS: {
  label: WorldSection
  icon: typeof Map
  tables: string[]
  secondary?: boolean
}[] = [
  {
    label: "Карты",
    icon: Map,
    tables: ["rooms"],
  },
  { label: "Предметы", icon: Box, tables: ["items", "item_sets"] },
  { label: "Достижения", icon: Trophy, tables: ["ranks"] },
  { label: "Квесты", icon: CircleHelp, tables: ["quests"] },
  {
    label: "Диалоги",
    icon: MessageSquareText,
    tables: ["dialogs", "dialog_answers", "chat_messages"],
  },
  { label: "Лут", icon: Gem, tables: ["loot_groups", "daily_bonus"] },
  { label: "Мобы", icon: Skull, tables: ["monsters"] },
  {
    label: "Умения",
    icon: Sparkles,
    tables: [
      "abilities",
      "class_abilities",
      "ability_modifiers",
      "effects",
      "perks",
      "procs",
      "traits",
    ],
    secondary: true,
  },
  {
    label: "Репутации",
    icon: Flag,
    tables: ["ranks", "rank_levels", "rank_schemas"],
    secondary: true,
  },
  {
    label: "Правила",
    icon: Landmark,
    tables: ["laws", "moderators"],
    secondary: true,
  },
  { label: "События", icon: Flag, tables: ["tourneys"], secondary: true },
  {
    label: "Мир",
    icon: Map,
    tables: ["worlds", "zones", "room_objects"],
    secondary: true,
  },
]

export const TABLE_LABELS: Record<string, string> = {
  items: "Предметы",
  item_sets: "Комплекты",
  ranks: "Достижения и ранги",
  rank_levels: "Уровни репутаций",
  rank_schemas: "Шкалы репутаций",
  quests: "Квесты",
  dialogs: "Диалоги",
  dialog_answers: "Ответы",
  chat_messages: "Сообщения",
  loot_groups: "Группы лута",
  daily_bonus: "Ежедневные награды",
  monsters: "Мобы",
  abilities: "Умения",
  class_abilities: "Умения классов",
  ability_modifiers: "Модификаторы умений",
  effects: "Эффекты",
  perks: "Перки",
  procs: "Срабатывания",
  traits: "Характеристики",
  laws: "Правила",
  moderators: "Модераторы",
  tourneys: "Турниры",
  rooms: "Локации",
  room_objects: "Объекты локаций",
  worlds: "Миры",
  zones: "Зоны",
}

export const sectionTables = (section: WorldSection) =>
  WORLD_SECTIONS.find((item) => item.label === section)?.tables ?? []

export const sectionForRecord = (
  table: string,
  effective?: Record<string, unknown>
): WorldSection => {
  if (table === "ranks") {
    return effective?.class === "Rank::Achivement" ? "Достижения" : "Репутации"
  }
  return (
    WORLD_SECTIONS.find((item) => item.tables.includes(table))?.label ??
    "Правила"
  )
}

export type MapRequest = { roomId: number; objectId?: number; sequence: number }

export const SECTION_SLUGS: Record<WorldSection, string> = {
  Карты: "maps",
  Предметы: "items",
  Достижения: "achievements",
  Квесты: "quests",
  Диалоги: "dialogs",
  Лут: "loot",
  Мобы: "monsters",
  Умения: "abilities",
  Репутации: "reputations",
  Правила: "rules",
  События: "events",
  Мир: "world",
}

export const sectionFromHash = (hash: string): WorldSection =>
  WORLD_SECTIONS.find(
    (item) => SECTION_SLUGS[item.label] === hash.replace(/^#/, "")
  )?.label ?? "Карты"

export const WorldNavigationContext = createContext<{
  section: WorldSection
  select: (section: WorldSection) => void
  mapRequest?: MapRequest
} | null>(null)

export const useWorldNavigation = () => useContext(WorldNavigationContext)
