// Сетка комнаты 37x37 и типы ячеек (Data::Schema::Room).

export const SIZE = 37
export const CELLS = SIZE * SIZE

export const cellIndex = (x: number, y: number) => y * SIZE + x
export const inGrid = (x: number, y: number) =>
  x >= 0 && y >= 0 && x < SIZE && y < SIZE

export interface CellKind {
  title: string
  color: string
}

export const CELL_KINDS: CellKind[] = [
  { title: "Непроходимо, не простреливается", color: "#990000" },
  { title: "Непроходимо, простреливается", color: "#990099" },
  { title: "Проходимо", color: "#006600" },
  { title: "Проходимо, зона синих", color: "#0000ff" },
  { title: "Проходимо, зона красных", color: "#ff0000" },
  { title: "Проходимо, не простреливается", color: "#996600" },
]

/** Тип из битой базы: подпись для панели и нейтральный цвет для карты. */
export const UNKNOWN_CELL_KIND: CellKind = {
  title: "Неизвестный тип",
  color: "#555555",
}

/** Описание типа клетки; значения вне 0..5 получают нейтральное «неизвестный тип». */
export const cellKind = (kind: number): CellKind =>
  CELL_KINDS[kind] ?? UNKNOWN_CELL_KIND

/** Типы 0 и 1 непроходимы. */
export const isWalkable = (kind: number) => kind >= 2
