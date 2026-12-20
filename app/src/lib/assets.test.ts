import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

class FakeImage {
  static instances: FakeImage[] = []
  complete = false
  naturalWidth = 0
  crossOrigin: string | null = null
  src = ""
  onload: (() => void) | null = null
  onerror: (() => void) | null = null

  constructor() {
    FakeImage.instances.push(this)
  }

  succeed() {
    this.complete = true
    this.naturalWidth = 32
    this.onload?.()
  }

  fail() {
    this.complete = true
    this.onerror?.()
  }
}

describe("кэш картинок и повторные загрузки", () => {
  let imageOf: typeof import("./assets").imageOf
  let fadeOf: typeof import("./assets").fadeOf

  beforeEach(async () => {
    vi.resetModules()
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
    vi.stubGlobal("navigator", { userAgent: "Windows" })
    vi.stubGlobal("Image", FakeImage)
    FakeImage.instances = []
    ;({ imageOf, fadeOf } = await import("./assets"))
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("кэширует загрузку и вызывает свежий callback при успехе", () => {
    const first = vi.fn()
    const latest = vi.fn()
    expect(imageOf("tile.png", first)).toBeNull()
    expect(imageOf("tile.png", latest)).toBeNull()
    expect(FakeImage.instances).toHaveLength(1)
    const image = FakeImage.instances[0]
    expect(image.crossOrigin).toBe("anonymous")
    expect(image.src).toBe("/game-assets/tile.png")
    image.succeed()
    expect(first).not.toHaveBeenCalled()
    expect(latest).toHaveBeenCalledOnce()
    expect(imageOf("tile.png", latest)).toBe(image)
    expect(fadeOf("tile.png")).toBe(0)
    vi.advanceTimersByTime(220)
    expect(fadeOf("tile.png")).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it("сохраняет экспорт проверки попадания по прозрачности", async () => {
    const assets = await import("./assets")
    expect(assets.spriteContains).toBeTypeOf("function")
  })

  it("выбирает Tauri asset protocol по runtime marker, а не user agent", async () => {
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} })
    vi.resetModules()
    const assets = await import("./assets")
    expect(assets.graficUrl("sprite.png")).toBe("http://grafic.localhost/sprite.png")
    vi.stubGlobal("navigator", { userAgent: "Linux" })
    vi.resetModules()
    const linux = await import("./assets")
    expect(linux.graficUrl("sprite.png")).toBe("grafic://localhost/sprite.png")
  })

  it("после ошибки ждёт паузу и запрашивает перерисовку свежим callback", () => {
    const first = vi.fn()
    const latest = vi.fn()
    imageOf("tile.png", first)
    FakeImage.instances[0].fail()
    for (let i = 0; i < 20; i++) {
      expect(imageOf("tile.png", latest)).toBeNull()
    }
    expect(FakeImage.instances).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(1999)
    expect(latest).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(first).not.toHaveBeenCalled()
    expect(latest).toHaveBeenCalledOnce()
    expect(imageOf("tile.png", latest)).toBeNull()
    expect(FakeImage.instances).toHaveLength(2)
    FakeImage.instances[1].succeed()
    expect(imageOf("tile.png", latest)).toBe(FakeImage.instances[1])
    expect(vi.getTimerCount()).toBe(0)
  })

  it("ограничивает автоповторы и после cooldown ждёт реальную перерисовку", () => {
    const redraw = vi.fn(() => {
      imageOf("tile.png", redraw)
    })
    imageOf("tile.png", redraw)
    for (let attempt = 0; attempt < 3; attempt++) {
      expect(FakeImage.instances).toHaveLength(attempt + 1)
      FakeImage.instances[attempt].fail()
      if (attempt < 2) vi.advanceTimersByTime(2000)
    }
    expect(redraw).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(59_999)
    expect(imageOf("tile.png", redraw)).toBeNull()
    expect(FakeImage.instances).toHaveLength(3)
    vi.advanceTimersByTime(1)
    expect(FakeImage.instances).toHaveLength(3)
    expect(redraw).toHaveBeenCalledTimes(2)
    imageOf("tile.png", redraw)
    expect(FakeImage.instances).toHaveLength(4)
    FakeImage.instances[3].fail()
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(2000)
    expect(FakeImage.instances).toHaveLength(5)
    FakeImage.instances[4].succeed()
    expect(imageOf("tile.png", redraw)).toBe(FakeImage.instances[4])
    vi.advanceTimersByTime(120_000)
    expect(vi.getTimerCount()).toBe(0)
    expect(FakeImage.instances).toHaveLength(5)
  })

  it("не создаёт фоновых попыток для невидимого файла", () => {
    const redraw = vi.fn()
    imageOf("tile.png", redraw)
    FakeImage.instances[0].fail()
    vi.advanceTimersByTime(120_000)
    expect(redraw).toHaveBeenCalledOnce()
    expect(FakeImage.instances).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it("захват пропускает прозрачные пиксели и кэширует альфа-маску", async () => {
    const { spriteContains } = await import("./assets")
    const getImageData = vi.fn(() => ({
      data: new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 255]),
    }))
    const createElement = vi.fn(() => ({
      getContext: () => ({ drawImage: vi.fn(), getImageData }),
    }))
    vi.stubGlobal("document", { createElement })
    const image = { naturalWidth: 2, naturalHeight: 1 } as HTMLImageElement
    expect(spriteContains(image, 0.25, 0.5)).toBe(false)
    expect(spriteContains(image, 0.75, 0.5)).toBe(true)
    expect(spriteContains(image, -0.1, 0.5)).toBe(false)
    expect(spriteContains(image, 1, 0.5)).toBe(false)
    expect(createElement).toHaveBeenCalledOnce()
    expect(getImageData).toHaveBeenCalledOnce()
  })

  it("при запрете чтения пикселей оставляет захват внутри рамки без повторных исключений", async () => {
    const { spriteContains } = await import("./assets")
    const createElement = vi.fn(() => {
      throw new Error("SecurityError")
    })
    vi.stubGlobal("document", { createElement })
    const image = { naturalWidth: 2, naturalHeight: 1 } as HTMLImageElement
    expect(spriteContains(image, 0.25, 0.5)).toBe(true)
    expect(spriteContains(image, 0.75, 0.5)).toBe(true)
    expect(createElement).toHaveBeenCalledOnce()
  })
})
