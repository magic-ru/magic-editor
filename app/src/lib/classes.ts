// Классы объектов комнаты: название для интерфейса, цвет маркера, схема и правила постановки.

import type { Attributes } from "@/lib/types"

export interface ClassInfo {
  title: string
  color: string
  /** Схема, с которой объект создаётся и на которую переключается класс. */
  schema: string
  /** Новый объект создаётся скрытым: так оригинал ставит инкубаторы. */
  hidden?: boolean
  /** Атрибуты нового объекта кроме модели и координат: умолчания схемы на сервере. */
  defaults?: Attributes
  /** Нужна проходимая клетка (тип 2 и выше). */
  live?: boolean
  /** Можно ставить в клетку, где уже стоят другие объекты. */
  stackable?: boolean
}

/** Умолчания схемы RoomObject::Incubator: без них инкубатор ничего не делает. */
const INCUBATOR_DEFAULTS: Attributes = {
  monsters: [],
  interval: 30,
  radius: 8,
  auto_level: 0,
}

const CLASSES: Record<string, ClassInfo> = {
  "Room::Landscape": {
    title: "Ландшафт",
    color: "#7d8a6a",
    schema: "RoomObject",
    stackable: true,
  },
  "Room::Tilesprite": {
    title: "Тайлспрайт",
    color: "#5a6477",
    schema: "RoomObject",
    stackable: true,
  },
  "Room::ActiveObject": {
    title: "Активный объект",
    color: "#6ec8ff",
    schema: "RoomObject::ActiveObject",
    defaults: { interval: 30 },
  },
  "Room::ActiveObjectLandscape": {
    title: "Активный ландшафт",
    color: "#4fa0d8",
    schema: "RoomObject::ActiveObject",
    defaults: { interval: 30 },
  },
  "Room::LootObject": {
    title: "Лут",
    color: "#e8e86a",
    schema: "RoomObject::ActiveObject",
    defaults: { interval: 30 },
  },
  "Room::NPC": {
    title: "NPC",
    color: "#5be3a2",
    schema: "RoomObject::NPC",
    live: true,
    defaults: { dialog: 1, tradeset: [] },
  },
  "Room::Incubator": {
    title: "Инкубатор мобов",
    color: "#ff7a7a",
    schema: "RoomObject::Incubator",
    hidden: true,
    live: true,
    defaults: INCUBATOR_DEFAULTS,
  },
  "Room::HiddenIncubator": {
    title: "Скрытый инкубатор",
    color: "#ff9a7a",
    schema: "RoomObject::Incubator",
    hidden: true,
    live: true,
    defaults: INCUBATOR_DEFAULTS,
  },
  "Room::DungeonIncubator": {
    title: "Инкубатор подземелья",
    color: "#ff4f9a",
    schema: "RoomObject::DungeonIncubator",
    hidden: true,
    live: true,
    defaults: { ...INCUBATOR_DEFAULTS, auto_level: 0 },
  },
  "Room::DungeonBossIncubator": {
    title: "Инкубатор босса",
    color: "#c04fff",
    schema: "RoomObject::Incubator",
    hidden: true,
    live: true,
    defaults: INCUBATOR_DEFAULTS,
  },
  "Room::Exit": {
    title: "Выход",
    color: "#ffd34d",
    schema: "RoomObject::Exit",
  },
  "Room::InstanceExit": {
    title: "Выход из инстанса",
    color: "#ffb020",
    schema: "RoomObject::Exit",
  },
  "Room::InstanceEntrance": {
    title: "Вход в инстанс",
    color: "#ff9d2e",
    schema: "RoomObject::InstanceEntrance",
  },
  "Room::GroupInstanceEntrance": {
    title: "Вход в групповой инстанс",
    color: "#ff9d2e",
    schema: "RoomObject::InstanceEntrance",
  },
  "Room::SoloInstanceEntrance": {
    title: "Вход в соло-инстанс",
    color: "#ff9d2e",
    schema: "RoomObject::InstanceEntrance",
  },
}

const FALLBACK: ClassInfo = {
  title: "Другое",
  color: "#b0b0b0",
  schema: "RoomObject",
}

export const classInfo = (cls: string): ClassInfo => CLASSES[cls] ?? FALLBACK

/** Умолчания Perl-схемы; каждый объект получает собственные массивы и словари. */
export function schemaDefaults(schema: string): Attributes {
  const defaults = Object.values(CLASSES).find((info) => info.schema === schema)
  return structuredClone({ static: 0, ...defaults?.defaults })
}

/** Порядок классов в списках интерфейса: сначала то, что ставят чаще. */
export const CLASS_NAMES: readonly string[] = [
  "Room::Landscape",
  "Room::Tilesprite",
  "Room::ActiveObject",
  "Room::ActiveObjectLandscape",
  "Room::LootObject",
  "Room::NPC",
  "Room::Incubator",
  "Room::HiddenIncubator",
  "Room::DungeonIncubator",
  "Room::DungeonBossIncubator",
  "Room::Exit",
  "Room::InstanceExit",
  "Room::InstanceEntrance",
  "Room::GroupInstanceEntrance",
  "Room::SoloInstanceEntrance",
]

/** Схемы объектов, которые есть в базе: выбор в свойствах объекта. */
export const OBJECT_SCHEMAS: readonly string[] = [
  "RoomObject",
  "RoomObject::Exit",
  "RoomObject::Incubator",
  "RoomObject::DungeonIncubator",
  "RoomObject::ActiveObject",
  "RoomObject::NPC",
  "RoomObject::InstanceEntrance",
]

export const isStackable = (cls: string) => classInfo(cls).stackable === true

export const needsWalkable = (cls: string) => classInfo(cls).live === true

/** Тысячи штук на карте: мелкие маркеры и скрыты по умолчанию в списках. */
export const BULKY_CLASSES: readonly string[] = [
  "Room::Landscape",
  "Room::Tilesprite",
]
