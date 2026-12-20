import type { View } from "@/components/roomCanvasDraw"

/** Конечный масштаб и неподвижная точка под курсором или в центре панели. */
export function zoomView(
  view: View,
  scale: number,
  x: number,
  y: number
): View {
  const next =
    Number.isFinite(scale) && scale > 0 ? Math.min(8, Math.max(0.05, scale)) : 1
  const k = next / view.scale
  return { x: x - (x - view.x) * k, y: y - (y - view.y) * k, scale: next }
}
