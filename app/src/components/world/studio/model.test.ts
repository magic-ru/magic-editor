import { describe, expect, it } from "vitest"
import { blank, issues, objective, ready, targets, type Choices } from "./model"

describe("Конструктор квестов", () => {
  it("показывает сдачу только после последней цели", () => {
    const p = blank()
    expect(ready(p, [])).toBe(false)
    p.objectives = [
      objective("Map"),
      { ...objective("KillMob"), target: "112", count: 3 },
    ]
    expect(ready(p, [1])).toBe(false)
    expect(ready(p, [0, 1])).toBe(true)
  })
  it("находит незаполненные ответы и отсутствие принятия задания", () => {
    const p = { ...blank(), startText: "Открой карту." }
    p.answers = [{ text: "Потом", action: "exit", reply: "" }]
    expect(issues(p)[1]).toBeTruthy()
    p.answers.push({ text: "Беру", action: "accept", reply: "" })
    expect(issues(p)[1]).toBe("")
    p.answers.push({ text: "Что за карта?", action: "more", reply: "" })
    expect(issues(p)[1]).toBeTruthy()
  })
  it("отсекает неэкипируемые предметы и незаполненную награду", () => {
    const p = blank()
    p.reward.items = [{ id: "", count: 1 }]
    expect(issues(p)[4]).toBeTruthy()
    const items = [
      { id: "1", name: "Кольцо", detail: "", kind: "Item::Equipment" },
      { id: "2", name: "Свиток", detail: "", kind: "Item::Cast" },
    ]
    const c: Choices = {
      abilities: [{ id: "1", name: "Удар", detail: "Воин" }],
      questItems: [],
      items,
      npcs: [],
      quests: [],
      rooms: [],
      monsters: [],
    }
    expect(targets(c, "WearItem")).toEqual(items.slice(0, 1))
    expect(targets(c, "BuyItem")).toEqual(items)
  })
})
