import { describe, expect, it } from "vitest"
import { counted, goalProblem, kinds, objective, targets } from "./goals"
import type { Choices } from "./model"

const choices: Choices = {
  npcs: [{ id: "npc", name: "Хранитель", detail: "" }],
  items: [{ id: "sword", name: "Меч", detail: "", kind: "Item::Equipment" }],
  monsters: [{ id: "wolf", name: "Волк", detail: "" }],
  rooms: [{ id: "forest", name: "Лес", detail: "" }],
  quests: [{ id: "q", name: "Поручение", detail: "" }],
  abilities: [{ id: "1", name: "Удар", detail: "Воин" }],
  questItems: [{ id: "token", name: "Жетон", detail: "" }],
}

describe("quest goals", () => {
  it("offers labels for all supported server goal kinds", () => {
    expect(Object.keys(kinds)).toHaveLength(20)
    expect(kinds.KillMobLevel).toBeTruthy()
  })

  it("uses appropriate choices for target based goals", () => {
    expect(targets(choices, "Dialog")).toEqual(choices.npcs)
    expect(targets(choices, "CollectQuest")).toEqual(choices.questItems)
    expect(targets(choices, "FindLocation")).toEqual(choices.rooms)
    expect(targets(choices, "WearItem")).toEqual(choices.items)
    expect(targets(choices, "KillMobLevel")).toEqual([])
  })

  it("sets defaults and validates special requirements", () => {
    expect(objective("KillMobLevel").levelDiff).toBe(0)
    expect(counted("KillMobLevel")).toBe(true)
    expect(counted("Dialog")).toBe(false)
    expect(
      goalProblem({
        ...objective("CollectHiddenQuest"),
        target: "7",
        monster: "8",
      })
    ).toBe("")
    expect(goalProblem(objective("AbilityQuest"))).toMatch(/Выберите/)
    expect(goalProblem({ ...objective("AbilityQuest"), target: "1" })).toBe("")
    expect(goalProblem({ ...objective("Dialog"), target: "npc" })).toMatch(
      /ответ игрока/
    )
    const collect = {
      ...objective("CollectQuest"),
      target: "token",
      monster: "wolf",
      probability: 101,
    }
    expect(goalProblem(collect)).toMatch(/от 1 до 100/)
    expect(goalProblem({ ...collect, probability: 35 })).toBe("")
  })

  it("rejects incomplete targets, labels, counts, and unsupported level ranges", () => {
    expect(goalProblem(objective("Map"))).toBe("")
    expect(goalProblem(objective("KillMob"))).toMatch(/Выберите цель/)
    expect(
      goalProblem({ ...objective("KillMob"), target: "wolf", label: "  " })
    ).toMatch(/название цели/)
    expect(
      goalProblem({ ...objective("KillMob"), target: "wolf", count: 0 })
    ).toMatch(/от 1 до 1 000 000/)
    expect(
      goalProblem({ ...objective("KillMob"), target: "wolf", count: 1.5 })
    ).toMatch(/целым числом/)
    expect(
      goalProblem({ ...objective("KillMobLevel"), levelDiff: -1 })
    ).toMatch(/от 0 до 1000/)
    expect(
      goalProblem({ ...objective("KillMobLevel"), levelDiff: 1001 })
    ).toMatch(/от 0 до 1000/)
    expect(goalProblem({ ...objective("KillMobLevel"), levelDiff: 1000 })).toBe(
      ""
    )
  })
})
