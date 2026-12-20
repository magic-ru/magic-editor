import { afterEach, describe, expect, it, vi } from "vitest"

const invokeMock = vi.fn()
vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }))

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

describe("API transport selection and browser revisions", () => {
  it("keeps Tauri on invoke even on Windows", async () => {
    vi.stubGlobal("navigator", { userAgent: "Windows" })
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} })
    invokeMock.mockResolvedValue([])
    const api = await import("./api")
    await api.listRooms()
    expect(invokeMock).toHaveBeenCalledWith("list_rooms", undefined)
  })

  it("uses loaded revision as save base, advances only on successful non-dry-run", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ room: { id: 4 }, objects: [], revision: "rev-1" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ report: {}, backup: null, revision: "rev-dry" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ report: {}, backup: null, revision: "rev-2" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ report: {}, backup: null, revision: "rev-3" }), { status: 200 }))
    vi.stubGlobal("fetch", fetch)
    vi.stubGlobal("window", {})
    const api = await import("./api")
    const room = { id: 4 } as import("./types").Room
    await api.loadRoom(4)
    await api.saveRoom(room, [], true)
    expect(JSON.parse(fetch.mock.calls[1][1].body).baseRevision).toBe("rev-1")
    await api.saveRoom(room, [], false)
    expect(JSON.parse(fetch.mock.calls[2][1].body).baseRevision).toBe("rev-1")
    await api.saveRoom(room, [], true)
    expect(JSON.parse(fetch.mock.calls[3][1].body).baseRevision).toBe("rev-2")
  })
})
