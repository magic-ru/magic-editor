// Набор панелей и раскладка по умолчанию.

import type { DockviewApi } from "dockview-react"

import {
  InfoPanel,
  IssuesPanel,
  MapPanel,
  ObjectPanel,
  PalettePanel,
  RoomPanel,
  RoomsPanel,
} from "./panels"

export const PANELS = [
  { id: "rooms", title: "Локации", component: RoomsPanel },
  { id: "map", title: "Карта", component: MapPanel },
  { id: "palette", title: "Палитра", component: PalettePanel },
  { id: "room", title: "Локация", component: RoomPanel },
  { id: "object", title: "Объект", component: ObjectPanel },
  { id: "info", title: "Инфо", component: InfoPanel },
  { id: "issues", title: "Проверка", component: IssuesPanel },
] as const

export const components = Object.fromEntries(
  PANELS.map(({ id, component }) => [id, component])
)

const title = (id: string) =>
  PANELS.find((panel) => panel.id === id)?.title ?? id

/** Раскладка по умолчанию: список слева, палитра внизу на всю ширину, свойства справа вкладками. */
export function buildDefault(api: DockviewApi) {
  api.addPanel({ id: "map", component: "map", title: title("map") })
  api.addPanel({
    id: "rooms",
    component: "rooms",
    title: title("rooms"),
    position: { referencePanel: "map", direction: "left" },
    initialWidth: 300,
  })
  api.addPanel({
    id: "room",
    component: "room",
    title: title("room"),
    position: { referencePanel: "map", direction: "right" },
    initialWidth: 340,
  })
  for (const id of ["object", "info", "issues"]) {
    api.addPanel({
      id,
      component: id,
      title: title(id),
      position: { referencePanel: "room", direction: "within" },
    })
  }
  api.addPanel({
    id: "palette",
    component: "palette",
    title: title("palette"),
    position: { referencePanel: "map", direction: "below" },
    initialHeight: 280,
  })
  api.getPanel("room")?.api.setActive()
}

/** Возвращает закрытую панель на её привычное место. */
export function restorePanel(api: DockviewApi, id: string) {
  const anchor = id === "rooms" ? "left" : id === "palette" ? "below" : "right"
  const reference = api.getPanel("map") ? "map" : undefined
  api.addPanel({
    id,
    component: id,
    title: title(id),
    position: reference
      ? { referencePanel: reference, direction: anchor }
      : undefined,
    initialWidth: id === "rooms" ? 300 : 340,
    initialHeight: id === "palette" ? 280 : undefined,
  })
}
