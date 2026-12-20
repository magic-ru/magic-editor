import { describe, expect, it } from "vitest"

import { LatestRequest } from "@/lib/latestRequest"

describe("устаревшие асинхронные ответы", () => {
  it("принимает только последний запрос, независимо от порядка ответов", async () => {
    const gate = new LatestRequest()
    let resolve!: (value: string) => void
    const pending = new Promise<string>((done) => {
      resolve = done
    })
    const first = gate.start()
    const results: string[] = []
    const late = pending.then((value) => {
      if (first()) results.push(value)
    })
    const second = gate.start()
    if (second()) results.push("новая комната")
    resolve("старая комната")
    await late
    expect(results).toEqual(["новая комната"])
  })

  it("отмена при размонтировании или смене черновика запрещает ответ", () => {
    const gate = new LatestRequest()
    const current = gate.start()
    expect(current()).toBe(true)
    gate.cancel()
    expect(current()).toBe(false)
    expect(gate.start()()).toBe(true)
    expect(current()).toBe(false)
  })
})
