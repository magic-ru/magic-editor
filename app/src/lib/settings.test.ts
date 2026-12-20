import { afterEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_OPTIONS, parseOptions, saveOptions } from "./settings"

afterEach(() => vi.unstubAllGlobals())
describe("настройки отображения", () => {
  it("сохраняет незнакомые настройки вместе с нормализованными известными полями", () => {
    const parsed = parseOptions(
      '{"art":false,"custom":{"value":"01"},"hiddenKinds":[2,99],"hiddenClasses":["Room::NPC"]}'
    )
    expect(parsed.art).toBe(false)
    expect(parsed.hiddenKinds).toEqual(new Set([2]))
    expect((parsed as unknown as Record<string, unknown>).custom).toEqual({
      value: "01",
    })
    let raw = '{"art":false,"future":{"keep":[null,"001"]}}'
    vi.stubGlobal("localStorage", {
      getItem: () => raw,
      setItem: (_key: string, value: string) => {
        raw = value
      },
    })
    saveOptions({ ...DEFAULT_OPTIONS, art: true })
    expect(JSON.parse(raw).future).toEqual({ keep: [null, "001"] })
    expect(JSON.parse(raw).art).toBe(true)
  })
  it("повреждённые корни безопасно заменяются умолчаниями", () => {
    for (const value of ["null", "[]", "1", "broken"])
      expect(parseOptions(value)).toEqual(DEFAULT_OPTIONS)
  })
})
