import { afterEach, describe, expect, it, vi } from "vitest"
import { blankRoom } from "@/lib/draft"
import {
  clearRoomRecovery,
  readRoomRecovery,
  writeRoomRecovery,
} from "./room-recovery"

afterEach(() => vi.unstubAllGlobals())
describe("восстановление карт", () => {
  it("сохраняет локальную карту и точную ревизию основы", () => {
    const values = new Map<string, string>()
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    })
    const base = {
      room: blankRoom(1, "Исходник", "plot"),
      objects: [],
      revision: "r1",
    }
    const local = {
      room: { ...base.room, extra: { opaque: [null, "001"] } },
      objects: [],
    }
    expect(writeRoomRecovery(base, local)).toBe(true)
    const restored = readRoomRecovery(1)
    expect(restored?.base?.revision).toBe("r1")
    expect(restored?.local.room.extra).toEqual({ opaque: [null, "001"] })
    expect(readRoomRecovery(2)).toBeNull()
    clearRoomRecovery(1)
    expect(readRoomRecovery(1)).toBeNull()
  })
  it("сломанное хранилище и неполные слои безопасны", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => '{"version":1,"id":1,"local":{"room":{"id":1}}}',
    })
    expect(readRoomRecovery(1)).toBeNull()
    vi.stubGlobal("localStorage", {
      setItem: () => {
        throw Error()
      },
      getItem: () => {
        throw Error()
      },
    })
    expect(
      writeRoomRecovery(null, { room: blankRoom(1, "", "plot"), objects: [] })
    ).toBe(false)
    expect(readRoomRecovery(1)).toBeNull()
  })
})
