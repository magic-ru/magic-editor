// Графика игры из data/grafic: manifest.json с рамками спрайтов и подбор файла по значению тайла или модели.
// Файлы отдаёт протокол grafic:// (app/src-tauri/src/grafic.rs).

export interface Bounds {
  x: number
  y: number
  w: number
  h: number
}

const tauri = typeof window !== "undefined" &&
  ("__TAURI_INTERNALS__" in window || "__TAURI_INTERNALS__" in globalThis)
const BASE = tauri
  ? navigator.userAgent.includes("Windows") ? "http://grafic.localhost/" : "grafic://localhost/"
  : "/game-assets/"

export const graficUrl = (file: string) => BASE + file

let manifest: Record<string, Bounds> = {}

export async function loadManifest(): Promise<void> {
  const response = await fetch(graficUrl("manifest.json"))
  if (!response.ok) throw new Error(`manifest.json: ${response.status}`)
  manifest = await response.json()
}

// Горячая замена пересоздаёт модуль с пустым manifest, и картинки пропадают до перезагрузки.
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload())

export const boundsOf = (file: string): Bounds | undefined => manifest[file]

const firstKnown = (files: string[]) =>
  files.find((file) => file in manifest) ?? null

// Часть графики выгружена в SVG, поэтому расширение перебираем, а не подставляем .png.
const EXTENSIONS = [".png", ".svg"]

const withExtensions = (base: string) =>
  EXTENSIONS.map((extension) => base + extension)

/** Путь без расширения: подпись в палитре и значение для модели. */
export const assetName = (file: string) => file.slice(0, file.lastIndexOf("."))

/** Все файлы графики с таким началом пути (для палитр), отсортированные. */
export const listAssets = (prefix: string): string[] =>
  Object.keys(manifest)
    .filter(
      (file) =>
        file.startsWith(prefix) &&
        EXTENSIONS.some((extension) => file.endsWith(extension))
    )
    .sort()

/** Файл тайла по значению `Имя_кадр_сдвиг`; blank и cycle означают «не рисовать». */
export function tileFile(legend: string): string | null {
  const [name, frame] = legend.split("_")
  if (!name || name === "blank" || name === "cycle") return null
  const base = `tiles/bitmaps/${name}`
  return firstKnown([
    ...(frame ? withExtensions(`${base}_${frame}`) : []),
    ...withExtensions(`${base}_1`),
    ...withExtensions(base),
  ])
}

/** Сдвиг по высоте: третье число значения тайла. */
export const tileElevation = (legend: string) =>
  Number(legend.split("_")[2]) || 0

/** Файл модели объекта: `grafic.landscape.a.b.c` -> `landscape/a/b/c.png`, голое имя - из tilesprite. */
export function modelFile(model: string): string | null {
  if (!model) return null
  const path = model.includes(".")
    ? model.split(".").slice(1).join("/")
    : `tilesprite/bitmaps/${model}`
  return firstKnown(withExtensions(path))
}

interface ImageState {
  image: HTMLImageElement | null
  onLoad: () => void
  attempts: number
  failedAt: number
  retryTimer?: ReturnType<typeof setTimeout>
}

const images = new Map<string, ImageState>()
const loadedAt = new Map<string, number>()
const FADE_MS = 220
/** Пауза перед повтором и предел попыток: битый файл не должен грузиться на каждом кадре. */
const RETRY_MS = 2000
const MAX_ATTEMPTS = 3
const COOLDOWN_MS = 60_000

/** Прозрачность только что загруженной картинки: до 1 за время появления, чтобы спрайты не выскакивали резко. */
export function fadeOf(file: string): number {
  const at = loadedAt.get(file)
  return at === undefined ? 1 : Math.min(1, (performance.now() - at) / FADE_MS)
}

/** Картинка из кэша; пока не загружена, возвращает null и вызывает onLoad после загрузки. */
export function imageOf(
  file: string,
  onLoad: () => void
): HTMLImageElement | null {
  let state = images.get(file)
  if (!state) {
    state = { image: null, onLoad, attempts: 0, failedAt: 0 }
    images.set(file, state)
  }
  state.onLoad = onLoad
  const entry = state
  if (!entry.image) {
    if (entry.attempts > 0) {
      const delay = entry.attempts >= MAX_ATTEMPTS ? COOLDOWN_MS : RETRY_MS
      if (performance.now() - entry.failedAt < delay) return null
      if (entry.attempts >= MAX_ATTEMPTS) entry.attempts = 0
    }
    if (entry.retryTimer !== undefined) {
      clearTimeout(entry.retryTimer)
      entry.retryTimer = undefined
    }
    const image = new Image()
    image.crossOrigin = "anonymous"
    image.onload = () => {
      entry.attempts = 0
      loadedAt.set(file, performance.now())
      entry.onLoad()
    }
    image.onerror = () => {
      entry.image = null
      entry.attempts += 1
      entry.failedAt = performance.now()
      // После серии ошибок ждём реальную перерисовку, без вечного автоцикла.
      if (entry.attempts < MAX_ATTEMPTS) {
        entry.retryTimer = setTimeout(() => {
          entry.retryTimer = undefined
          entry.onLoad()
        }, RETRY_MS)
      }
    }
    entry.image = image
    image.src = graficUrl(file)
  }
  const image = entry.image
  if (!image) return null
  return image.complete && image.naturalWidth > 0 ? image : null
}

interface HitMask {
  width: number
  height: number
  alpha: Uint8Array
}

const hitMasks = new WeakMap<HTMLImageElement, HitMask | null>()

/** Прозрачные поля картинки пропускают указатель к объектам и клеткам под ними. */
export function spriteContains(image: HTMLImageElement, u: number, v: number) {
  if (u < 0 || v < 0 || u >= 1 || v >= 1) return false
  if (!hitMasks.has(image)) {
    let mask: HitMask | null = null
    try {
      const ratio = Math.min(
        1,
        512 / Math.max(image.naturalWidth, image.naturalHeight)
      )
      const width = Math.max(1, Math.ceil(image.naturalWidth * ratio))
      const height = Math.max(1, Math.ceil(image.naturalHeight * ratio))
      const canvas = document.createElement("canvas")
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext("2d", { willReadFrequently: true })
      if (ctx) {
        ctx.drawImage(image, 0, 0, width, height)
        const pixels = ctx.getImageData(0, 0, width, height).data
        const alpha = new Uint8Array(width * height)
        for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[i * 4 + 3]
        mask = { width, height, alpha }
      }
    } catch {
      // Недоступное чтение пикселей оставляет захват по рамке спрайта.
    }
    hitMasks.set(image, mask)
  }
  const mask = hitMasks.get(image)
  return (
    !mask ||
    mask.alpha[
      Math.floor(v * mask.height) * mask.width + Math.floor(u * mask.width)
    ] > 16
  )
}
