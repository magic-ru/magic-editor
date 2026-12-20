import { describe, expect, it } from "vitest"
import { isAnimatedItemIcon, itemIconFile } from "./item-icon"

describe("пути настоящих иконок предметов", () => {
  it("переводит путь из attributes в относительный файл grafic", () => {
    expect(itemIconFile("grafic.itemicons.bitmaps.woodenstick.png")).toBe(
      "itemicons/bitmaps/woodenstick.png"
    )
    expect(itemIconFile("grafic.itemicons.bitmaps.special_01_helmet.png")).toBe(
      "itemicons/bitmaps/special_01_helmet.png"
    )
  })

  it("принимает безопасные относительные пути и реальные специальные имена", () => {
    expect(itemIconFile("itemicons/bitmaps/!unused1.png")).toBe(
      "itemicons/bitmaps/!unused1.png"
    )
    expect(itemIconFile("grafic/itemicons/bitmaps/t2_hand+right.png")).toBe(
      "itemicons/bitmaps/t2_hand+right.png"
    )
  })

  it("не подставляет внешние URL, произвольные каталоги или обходы пути", () => {
    for (const icon of [
      null,
      undefined,
      12,
      "",
      "woodenstick",
      "https://example.com/item.png",
      "//example.com/item.png",
      "data:image/png;base64,AAAA",
      "file:///C:/image.png",
      "grafic.itemicons.bitmaps...woodenstick.png",
      "grafic.itemicons.bitmaps.foo/bar.png",
      "grafic.itemicons.bitmaps.foo%2fbar.png",
      "itemicons/bitmaps/../woodenstick.png",
      "itemicons\\bitmaps\\woodenstick.png",
      "/itemicons/bitmaps/woodenstick.png",
      "itemicons/bitmaps/woodenstick.png?x=1",
      "grafic.itemicons.bitmaps.woodenstick.png\n",
      " grafic.itemicons.bitmaps.woodenstick.png",
      "grafic.abilities.bitmaps.woodenstick.png",
      "grafic.itemicons.bitmaps.woodenstick.svg",
    ]) {
      expect(itemIconFile(icon), String(icon)).toBeNull()
    }
  })

  it("отличает исходную анимацию SWF от отсутствующего PNG, не выдумывая замену", () => {
    const icon = "grafic.itemicons.bitmaps.blackcat_anim.swf"
    expect(itemIconFile(icon)).toBeNull()
    expect(isAnimatedItemIcon(icon)).toBe(true)
    expect(isAnimatedItemIcon("https://example.com/blackcat_anim.swf")).toBe(
      false
    )
  })
})
