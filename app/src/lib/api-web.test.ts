import { afterEach, describe, expect, it, vi } from "vitest"
import {
  BrowserRequestError,
  browserCommand,
  browserRequest,
  clearWebSession,
  loginWebSession,
  setWebSession,
  subscribeEntityEvents,
  subscribeWorldEvents,
} from "./api-web"

afterEach(() => {
  vi.unstubAllGlobals()
  clearWebSession()
})
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })

describe("browser session and RPC transport", () => {
  it("logs in without persisting token and uses same-origin credentials", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        response({ authenticated: true, role: "editor", csrf: "csrf-value" })
      )
    vi.stubGlobal("fetch", fetch)
    await loginWebSession("secret")
    expect(fetch).toHaveBeenCalledWith(
      "/api/v1/session",
      expect.objectContaining({
        credentials: "same-origin",
        method: "POST",
        body: JSON.stringify({ token: "secret" }),
      })
    )
  })

  it("sends CSRF on each command POST", async () => {
    const fetch = vi.fn().mockResolvedValue(response({ ok: true }))
    vi.stubGlobal("fetch", fetch)
    setWebSession({ authenticated: true, role: "editor", csrf: "csrf-value" })
    await browserCommand("load_room", { id: 7 })
    expect(fetch).toHaveBeenCalledWith(
      "/api/v1/commands/load_room",
      expect.objectContaining({
        credentials: "same-origin",
        method: "POST",
        body: '{"id":7}',
        headers: expect.objectContaining({ "X-CSRF-Token": "csrf-value" }),
      })
    )
  })

  it("reports structured conflict and auth errors without retry", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        response({ message: "Changed", code: "conflict", revision: "r2" }, 409)
      )
      .mockResolvedValueOnce(response({}, 401))
    vi.stubGlobal("fetch", fetch)
    await expect(browserRequest("/write", { method: "POST" })).rejects.toThrow(
      "Changed"
    )
    await expect(browserRequest("/write", { method: "POST" })).rejects.toThrow(
      "Войдите снова"
    )
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it("makes network and generic non-2xx errors actionable", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockRejectedValueOnce(new TypeError())
        .mockResolvedValueOnce(response({}, 500))
    )
    await expect(browserRequest("/x")).rejects.toThrow("Сервер недоступен")
    await expect(browserRequest("/x")).rejects.toThrow("Ошибка сервера (500)")
  })
  it("сохраняет код конфликта для защищённого объединения карточки", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(response({ code: "conflict", revision: "r2" }, 409))
    )
    const error = await browserRequest("/write").catch(
      (error: unknown) => error
    )
    expect(error).toBeInstanceOf(BrowserRequestError)
    expect((error as BrowserRequestError).status).toBe(409)
    expect((error as BrowserRequestError).body).toEqual({
      code: "conflict",
      revision: "r2",
    })
  })
  it("принимает только корректные entity SSE и закрывает подписку", () => {
    const handlers = new Map<string, (event: { data: string }) => void>()
    const close = vi.fn()
    vi.stubGlobal(
      "EventSource",
      class {
        close = close
        addEventListener(
          name: string,
          callback: (event: { data: string }) => void
        ) {
          handlers.set(name, callback)
        }
      }
    )
    const callback = vi.fn()
    const unsubscribe = subscribeEntityEvents(callback)
    const receive = handlers.get("entity-saved")!
    receive({ data: "broken" })
    receive({ data: '{"table":"items","id":10,"revision":"r2","draft":true}' })
    receive({
      data: '{"table":"items","id":"10","revision":"r2","draft":true}',
    })
    expect(callback).toHaveBeenCalledExactlyOnceWith({
      table: "items",
      id: "10",
      revision: "r2",
      draft: true,
    })
    unsubscribe()
    expect(close).toHaveBeenCalledOnce()
  })
  it("карты и сущности делят одно SSE-соединение до последней отписки", () => {
    const close = vi.fn()
    const created = vi.fn()
    vi.stubGlobal(
      "EventSource",
      class {
        constructor() {
          created()
        }
        close = close
        addEventListener() {}
      }
    )
    const stopEntity = subscribeEntityEvents(vi.fn())
    const stopRoom = subscribeWorldEvents(vi.fn())
    expect(created).toHaveBeenCalledOnce()
    stopEntity()
    expect(close).not.toHaveBeenCalled()
    stopRoom()
    expect(close).toHaveBeenCalledOnce()
  })
})
