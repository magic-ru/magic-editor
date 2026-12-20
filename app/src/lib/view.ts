// Общие типы, которыми обмениваются экраны редактора.

import type { Room, RoomObject } from "@/lib/types"

/** Комната и её объекты в том виде, в каком их показывает и меняет редактор. */
export interface Draft {
  room: Room
  objects: RoomObject[]
}

/** Клетка под курсором. */
export interface Hover {
  x: number
  y: number
}

/** Что показывать на карте. */
export interface ViewOptions {
  /** Рисовать графику игры; иначе клетки закрашиваются цветом типа. */
  art: boolean
  /** Накладывать цвета проходимости и зон поверх графики. */
  zones: boolean
  /** Типы клеток, которые не подсвечиваются, хотя слой проходимости включён. */
  hiddenKinds: ReadonlySet<number>
  /** Классы объектов (`Room::NPC` и т.д.), скрытые пользователем. */
  hiddenClasses: ReadonlySet<string>
  /** Контуры клеток поверх графики. */
  grid: boolean
  /** Координаты клетки под курсором в углу карты. */
  coords: boolean
}
