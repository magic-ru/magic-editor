import { boundsOf, graficUrl, modelFile } from "@/lib/assets"

export function entityIconFile(
  table: string,
  data: Record<string, unknown>
): string | null {
  const icon = typeof data.icon === "string" ? data.icon : ""
  if (icon.startsWith("grafic.") && /\.(png|svg)$/i.test(icon)) {
    const extension = icon.slice(icon.lastIndexOf("."))
    const file =
      icon.slice(7, icon.lastIndexOf(".")).replaceAll(".", "/") + extension
    return boundsOf(file) ? file : null
  }
  if (table === "ranks" && icon) {
    const file = `utils/bitmaps/${icon}.png`
    return boundsOf(file) ? file : null
  }
  if (table === "abilities" && typeof data.model === "string") {
    const file = `abilities/bitmaps/${data.model}_enabled.png`
    return boundsOf(file) ? file : null
  }
  if (table === "monsters" && typeof data.model === "string")
    return modelFile(data.model)
  return null
}

export const entityIconUrl = (table: string, data: Record<string, unknown>) => {
  const file = entityIconFile(table, data)
  return file ? graficUrl(file) : null
}
