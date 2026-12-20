export type WebRole = "editor" | "viewer"
export interface WebSession {
  authenticated: boolean
  csrf?: string
  role: WebRole
}

let csrfToken: string | undefined
let webRole: WebRole | undefined
export const setWebSession = (session: WebSession) => {
  csrfToken = session.csrf
  webRole = session.authenticated ? session.role : undefined
}
export const clearWebSession = () => {
  csrfToken = undefined
  webRole = undefined
}
/** Session bootstrap/login populates this before App mounts in the browser. */
export const getWebRole = (): WebRole => webRole ?? "viewer"

export interface RoomSavedEvent {
  roomId: number
  revision: string
}
export interface EntitySavedEvent {
  table: string
  id: string
  revision: string
  draft: boolean
}

let eventSource: EventSource | null = null
const eventListeners = new Map<
  string,
  Set<(event: MessageEvent<string>) => void>
>()

/** Одно SSE-подключение на вкладку: браузер не упирается в лимит HTTP-соединений. */
export function subscribeEditorEvent(
  name: string,
  callback: (event: MessageEvent<string>) => void
): () => void {
  if (!eventSource)
    eventSource = new EventSource("/api/v1/events", { withCredentials: true })
  let listeners = eventListeners.get(name)
  if (!listeners) {
    listeners = new Set()
    eventListeners.set(name, listeners)
    eventSource.addEventListener(name, ((event: MessageEvent<string>) => {
      for (const listener of eventListeners.get(name) ?? []) {
        try {
          listener(event)
        } catch {
          /* Ошибка одного подписчика не блокирует остальные. */
        }
      }
    }) as EventListener)
  }
  listeners.add(callback)
  return () => {
    listeners.delete(callback)
    if ([...eventListeners.values()].every((list) => !list.size)) {
      eventSource?.close()
      eventSource = null
      eventListeners.clear()
    }
  }
}

export function subscribeEntityEvents(
  callback: (event: EntitySavedEvent) => void
): () => void {
  return subscribeEditorEvent("entity-saved", (event: MessageEvent<string>) => {
    try {
      const data: unknown = JSON.parse(event.data)
      if (!data || typeof data !== "object") return
      const { table, id, revision, draft } = data as Record<string, unknown>
      if (
        typeof table === "string" &&
        typeof id === "string" &&
        typeof revision === "string" &&
        typeof draft === "boolean"
      )
        callback({ table, id, revision, draft })
    } catch {
      /* Неполное сообщение не меняет карточку. */
    }
  })
}

export class BrowserRequestError extends Error {
  readonly status: number
  readonly body: unknown
  constructor(message: string, status: number, body: unknown) {
    super(message)
    this.name = "BrowserRequestError"
    this.status = status
    this.body = body
  }
}

/** EventSource owns reconnect behavior; unsubscribe closes this connection. */
export function subscribeWorldEvents(
  callback: (event: RoomSavedEvent) => void
): () => void {
  const onRoomSaved = (event: MessageEvent<string>) => {
    try {
      const data: unknown = JSON.parse(event.data)
      if (!data || typeof data !== "object") return
      const { roomId, revision } = data as Record<string, unknown>
      if (typeof roomId === "number" && typeof revision === "string")
        callback({ roomId, revision })
    } catch {
      // Ignore malformed or unrelated events; EventSource reconnects on transport errors.
    }
  }
  return subscribeEditorEvent("room-saved", onRoomSaved)
}

const messageFrom = (body: unknown, status: number) => {
  const bodyMessage =
    body &&
    typeof body === "object" &&
    "message" in body &&
    typeof body.message === "string"
      ? body.message
      : undefined
  if (status === 401 || status === 403)
    return (
      bodyMessage ??
      "Сессия истекла или доступ запрещён. Войдите снова. Запись не повторялась."
    )
  if (status === 409)
    return (
      bodyMessage ??
      "Черновик изменён на сервере (конфликт версии). Ваши локальные правки сохранены; загрузите актуальную версию и объедините изменения вручную."
    )
  return bodyMessage ?? `Ошибка сервера (${status})`
}

export async function browserRequest<T>(
  url: string,
  init: RequestInit = {}
): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, { ...init, credentials: "same-origin" })
  } catch {
    throw new Error(
      "Сервер недоступен. Проверьте подключение и повторите запрос."
    )
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    body = undefined
  }
  if (!response.ok)
    throw new BrowserRequestError(
      messageFrom(body, response.status),
      response.status,
      body
    )
  return body as T
}

export const getWebSession = () =>
  browserRequest<WebSession>("/api/v1/session", { method: "GET" })
export const loginWebSession = (token: string) =>
  browserRequest<WebSession>("/api/v1/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  })

const json = (args?: Record<string, unknown>): RequestInit => ({
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
  },
  body: JSON.stringify(args ?? {}),
})
export const browserCommand = <T>(
  command: string,
  args?: Record<string, unknown>
) => browserRequest<T>(`/api/v1/commands/${command}`, json(args))
