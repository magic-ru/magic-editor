import { createContext, useContext, type Dispatch, type SetStateAction } from "react"

import type { ToolState } from "@/lib/tools"
import type { Issue } from "@/lib/types"
import type { useEditor } from "@/lib/useEditor"
import type { Hover } from "@/lib/view"

/** Всё, что нужно панелям от приложения: они лежат в разных местах окна и сами ничего не хранят. */
export interface DockState {
  active?: boolean
  peers?: import("@/lib/usePresence").PeerCursor[]
  editor: ReturnType<typeof useEditor>
  hover: Hover | null
  setHover: (hover: Hover | null) => void
  /** Клетка из замечания, которую надо подсветить и показать в центре. */
  focus: Hover | null
  go: (target: "new" | number) => void
  changeTool: (tool: ToolState) => void
  pickObject: (index: number | null) => void
  showIssue: (issue: Issue) => void
  mobile?: boolean
  revealPanel?: Dispatch<SetStateAction<string | null>>
  touchMode?: "draw" | "pan"
  setTouchMode?: (mode: "draw" | "pan") => void
  mobilePanel?: string | null
}

export const DockContext = createContext<DockState | null>(null)

export function useDock(): DockState {
  const state = useContext(DockContext)
  if (!state) throw new Error("Панель выведена вне окна редактора")
  return state
}
