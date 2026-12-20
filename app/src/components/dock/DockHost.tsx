import { useRef, type MouseEvent } from "react"
import {
  DockviewReact,
  type DockviewApi,
  type DockviewReadyEvent,
} from "dockview-react"
import "dockview-react/dist/styles/dockview.css"

import { buildDefault, components, PANELS } from "./layout"

const STORAGE_KEY = "magic-editor:dock:v2"

/** В сохранённой раскладке лежат старые заголовки, поэтому подписи берём из PANELS. */
function refreshTitles(api: DockviewApi) {
  for (const panel of api.panels) {
    const known = PANELS.find((item) => item.id === panel.id)
    if (known) panel.api.setTitle(known.title)
  }
}

interface Props {
  onApi: (api: DockviewApi) => void
}

/** Окно с панелями, которые можно тянуть куда угодно: в бок, вниз, во вкладки, отдельным окном. Раскладка запоминается. */
export function DockHost({ onApi }: Props) {
  const apiRef = useRef<DockviewApi | null>(null)

  const ready = ({ api }: DockviewReadyEvent) => {
    apiRef.current = api
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) api.fromJSON(JSON.parse(saved))
      else buildDefault(api)
    } catch {
      api.clear()
      buildDefault(api)
    }
    refreshTitles(api)
    api.onDidLayoutChange(() =>
      localStorage.setItem(STORAGE_KEY, JSON.stringify(api.toJSON()))
    )
    onApi(api)
  }

  // Средняя кнопка по вкладке закрывает панель, как вкладку в браузере.
  const closeTab = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 1) return
    const tab = (event.target as HTMLElement).closest<HTMLElement>(".dv-tab")
    const id = tab?.dataset.tabPanelId
    if (id) apiRef.current?.getPanel(id)?.api.close()
  }

  // Без этого Chromium включает автопрокрутку кружком.
  const stopAutoscroll = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button === 1) event.preventDefault()
  }

  return (
    <div
      className="size-full"
      onAuxClick={closeTab}
      onMouseDown={stopAutoscroll}
    >
      <DockviewReact
        className="dockview-theme-dark magic-dock size-full"
        components={components}
        onReady={ready}
      />
    </div>
  )
}
