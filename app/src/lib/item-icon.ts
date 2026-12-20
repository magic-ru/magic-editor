const ITEM_ICON_NAME = "[A-Za-z0-9_!+\\-]+"
const DOTTED_ITEM_ICON = new RegExp(
  `^grafic\\.itemicons\\.bitmaps\\.(${ITEM_ICON_NAME})\\.png$`
)
const RELATIVE_ITEM_ICON = new RegExp(
  `^(?:grafic/)?itemicons/bitmaps/(${ITEM_ICON_NAME})\\.png$`
)
const ANIMATED_ITEM_ICON = new RegExp(
  `^grafic\\.itemicons\\.bitmaps\\.${ITEM_ICON_NAME}\\.swf$`
)

export function itemIconFile(icon: unknown): string | null {
  if (typeof icon !== "string") return null
  const match = DOTTED_ITEM_ICON.exec(icon) ?? RELATIVE_ITEM_ICON.exec(icon)
  return match?.[0] === icon ? `itemicons/bitmaps/${match[1]}.png` : null
}

export function isAnimatedItemIcon(icon: unknown): boolean {
  return typeof icon === "string" && ANIMATED_ITEM_ICON.exec(icon)?.[0] === icon
}
