import type { ToolState } from "@/lib/tools"
import { useEffect } from "react"

export interface PaletteDrag {
  tool: ToolState
  pointerId: number
  startX: number
  startY: number
  x: number
  y: number
  active: boolean
  shift: boolean
}
let current: PaletteDrag | null = null
const listeners = new Set<(drag: PaletteDrag | null) => void>()
const emit = () =>
  listeners.forEach((listener) => listener(current && { ...current }))
export const paletteDragSnapshot = () => current && { ...current }
export const subscribePaletteDrag = (
  listener: (drag: PaletteDrag | null) => void
) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export function beginPaletteDrag(
  tool: ToolState,
  event: {
    pointerId: number
    pointerType: string
    button?: number
    clientX: number
    clientY: number
  }
) {
  if (
    event.pointerType === "touch" ||
    (event.button !== undefined && event.button !== 0)
  )
    return
  current = {
    tool: { ...tool },
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    x: event.clientX,
    y: event.clientY,
    active: false,
    shift: false,
  }
  emit()
}
export function movePaletteDrag(event: {
  pointerId: number
  clientX: number
  clientY: number
  shiftKey: boolean
}) {
  if (!current || event.pointerId !== current.pointerId) return
  current.x = event.clientX
  current.y = event.clientY
  current.shift = event.shiftKey
  if (
    !current.active &&
    Math.hypot(current.x - current.startX, current.y - current.startY) >= 6
  )
    current.active = true
  emit()
}
export function endPaletteDrag(pointerId: number, cancel = false) {
  if (!current || pointerId !== current.pointerId) return null
  const result = current.active && !cancel ? { ...current } : null
  current = null
  emit()
  return result
}
export function cancelPaletteDrag() {
  current = null
  emit()
}
export function usePaletteDragEvents() {
  useEffect(() => {
    const move = (e: PointerEvent) => movePaletteDrag(e)
    const up = (e: PointerEvent) => endPaletteDrag(e.pointerId)
    const cancel = (e: PointerEvent) => endPaletteDrag(e.pointerId, true)
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancelPaletteDrag()
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", key)
    window.addEventListener("blur", cancelPaletteDrag)
    return () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", key)
      window.removeEventListener("blur", cancelPaletteDrag)
    }
  }, [])
}
