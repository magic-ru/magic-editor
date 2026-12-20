import { describe, expect, it } from "vitest"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { QuestEditor } from "./QuestEditor"
import {
  deleteQuestTask, editedQuestReferences, joinQuestItemReward, moveQuestTask, newQuestTask,
  questDisplayValue, questFlagInput, questItemIconPath, questItemRewardDraft, questListTouched, questNumberDraft, questNumericInput, questParentIndex, questPathKey,
  questItemRewardError, questRankCondition, questTaskSpec, questTaskStructureWarning, remapQuestDrafts, remapQuestTouched,
  questTimingMode, questTimingPreview,
  removeQuestPath, setQuestPath, splitQuestItemReward, validateQuestEdits,
} from "./quest-model"

const touched = (...paths: (string | number)[][]) => new Set(paths.map(questPathKey))

describe("quest attributes", () => {
  it("keeps repeat intervals as exact minutes and describes expiry after turn-in", () => {
    expect(questTimingMode("1200")).toBe("20-hours")
    expect(questTimingMode(1440)).toBe("daily")
    expect(questTimingMode("1200.5")).toBe("custom")
    expect(questTimingMode("0.02")).toBe("custom")
    expect(questTimingMode(null)).toBe("once")
    expect(questTimingPreview("1200")).toContain("после сдачи")
    expect(questTimingPreview("0.02")).toContain("0.02 мин.")
  })
  it("changes one nested field without normalizing unknown fields, siblings or types", () => {
    const attributes = {
      quest_id: "projival_1_merz", schema: "Quest", dif_level: "undef", expire_minutes: "60",
      reward: { exp: 90, honour: "0", items: ["2534x3"], unknown: { future: [1, "2", null] } },
      tasks: [{ class: "CollectQuest", name: "Челюстей мерзов добыто:", object_id: [214], item_id: 2538, limit: 12, prob: 77 }],
      extra: { data: true },
    }
    const next = setQuestPath(attributes, ["tasks", 0, "limit"], 15)
    expect(next.tasks).toEqual([{ ...attributes.tasks[0], limit: 15 }])
    expect(next.reward).toBe(attributes.reward)
    expect(next.extra).toBe(attributes.extra)
    expect(next.expire_minutes).toBe("60")
    expect(attributes.tasks[0].limit).toBe(12)
    expect(removeQuestPath(next, ["tasks", 0, "compass_room"])).toBe(next)
  })

  it("uses column values for display only and refuses to overwrite nonstandard containers", () => {
    const attributes = { reward: { items: [2534], extra: "keep" }, custom: "source" }
    expect(questDisplayValue(attributes, { money: 100, exp: 90 }, ["reward", "money"])).toBe(100)
    const next = setQuestPath(attributes, ["reward", "money"], 200)
    expect(next).toEqual({ reward: { items: [2534], extra: "keep", money: 200 }, custom: "source" })
    expect(next).not.toHaveProperty("exp")
    expect(questDisplayValue({ reward: { money: null } }, { money: 100 }, ["reward", "money"])).toBeNull()
    const malformed = { reward: ["legacy"], tasks: "original" }
    expect(setQuestPath(malformed, ["reward", "money"], 1)).toBe(malformed)
    expect(setQuestPath(malformed, ["tasks", 0, "name"], "new")).toBe(malformed)
  })

  it("keeps empty numbers empty and preserves existing numeric string and flag representations", () => {
    expect(questNumericInput(12, "")).toBeNull()
    expect(questNumericInput("1200", "")).toBeNull()
    expect(questNumericInput("0.02", "0.01")).toBe("0.01")
    expect(questNumericInput(undefined, "0.01")).toBe(0.01)
    expect(questNumericInput(12, "-oops")).toBe("-oops")
    expect(questFlagInput("0", true)).toBe("1")
    expect(questFlagInput(false, true)).toBe(true)
    expect(questFlagInput(1, false)).toBe(0)
  })

  it("retains intermediate numeric text and the original value type while clearing or correcting an input", () => {
    const decimal = questNumberDraft(0, null, "0.")
    expect(decimal).toEqual({ value: 0, text: "0.", stringValue: false })
    expect(questNumberDraft(decimal.value, decimal, "0.02").value).toBe(0.02)
    const invalid = questNumberDraft(12, null, "-")
    expect(questNumberDraft(invalid.value, invalid, "-1").value).toBe(-1)
    const empty = questNumberDraft("60", null, "")
    expect(empty.value).toBeNull()
    expect(questNumberDraft(empty.value, empty, "0.02").value).toBe("0.02")
    expect(questNumberDraft("external", decimal, "3").value).toBe("3")
  })

  it("keeps unsupported class/type-only tasks read-only and creates only known shapes", () => {
    expect(questTaskSpec({ type: "KillMob", custom: true })).toBeUndefined()
    expect(questTaskSpec({ class: "FutureQuest" })).toBeUndefined()
    expect(newQuestTask("FutureQuest")).toBeNull()
    expect(newQuestTask("KillMob")).toEqual({ class: "KillMob", name: "Уничтожение монстров", limit: 1, object_id: [0] })
    expect(newQuestTask("CollectHiddenQuest")).toEqual({ class: "CollectHiddenQuest", name: "Скрытый сбор предметов", limit: 1, item_id: null, object_id: [], prob: 100 })
    expect(newQuestTask("KillMob")).not.toHaveProperty("prob")
    expect(newQuestTask("KillMob")).not.toHaveProperty("generated")
    expect(newQuestTask("AbilityFight")).toBeNull()
    expect(questTaskSpec({ class: "AbilityFight", limit: "100" })).toBeUndefined()
    expect(newQuestTask("Map")).toEqual({ class: "Map", name: "Открытие карты" })
    expect(newQuestTask("SpellUpgrade")).not.toHaveProperty("limit")
    expect(questTaskSpec({ class: "KillMobLevel" })).not.toHaveProperty("effect")
  })
})

describe("quest task structure", () => {
  const steps = [
    { class: "FindLocation", name: "Старт", object_id: 17, custom: { keep: true } },
    { class: "FindLocation", name: "Берег", object_id: 51, parents: [0], done: "0" },
    { class: "Dialog", name: "Вернуться", object_id: 502, parents: ["0", "1"], count: 0 },
  ]

  it("reorders tasks and remaps parents, retaining unknown parts and numeric types", () => {
    const result = moveQuestTask(steps, 0, 2)
    expect(result.order).toEqual([1, 2, 0])
    expect(result.tasks).toEqual([
      { ...steps[1], parents: [2] }, { ...steps[2], parents: ["2", "0"] }, steps[0],
    ])
    expect(result.tasks[2]).toBe(steps[0])
    expect(steps[1].parents).toEqual([0])
    const fields = remapQuestTouched(touched(["tasks", 0, "object_id"], ["tasks", 2, "name"], ["reward", "money"]), ["tasks"], result.order)
    expect(fields).toEqual(touched(["tasks", 2, "object_id"], ["tasks", 1, "name"], ["reward", "money"]))
  })

  it("removes dependencies on a deleted task and drops only that task's validation paths", () => {
    const result = deleteQuestTask(steps, 1)
    expect(result.tasks).toEqual([steps[0], { ...steps[2], parents: ["0"] }])
    expect(remapQuestTouched(touched(["tasks", 1, "limit"], ["tasks", 2, "object_id"]), ["tasks"], result.order))
      .toEqual(touched(["tasks", 1, "object_id"]))
    const unsupported = { class: "FutureQuest", params: { preserve: true } }
    expect(moveQuestTask([unsupported, steps[0]], 0, 1).tasks[1]).toBe(unsupported)
    expect(questTaskStructureWarning([{ class: "FutureQuest", parents: [0] }])).toContain("неизвестного класса")
    expect(questTaskStructureWarning([{ ...steps[0], parents: [42] }])).toContain("нестандартный формат")
    expect(questParentIndex(null)).toBeNull()
    expect(questParentIndex("")).toBeNull()
    expect(questParentIndex("0")).toBe(0)
  })

  it("preserves unchanged parent spellings and protects helpers against unsupported structures", () => {
    const tasks = [steps[0], { ...steps[1], parents: ["00"] }, steps[2]]
    expect(moveQuestTask(tasks, 0, 0).tasks[1]).toBe(tasks[1])
    expect((moveQuestTask(tasks, 1, 2).tasks[2] as typeof tasks[1]).parents).toEqual(["00"])
    const unsupported = [steps[0], { class: "FutureQuest", parents: [0], extra: ["keep"] }]
    expect(moveQuestTask(unsupported, 0, 1).tasks).toEqual(unsupported)
    expect(deleteQuestTask(unsupported, 0).tasks).toEqual(unsupported)
  })

  it("remaps numeric and reward input drafts with their entries and drops deleted drafts", () => {
    const number = questNumberDraft("60", null, "")
    const reward = questItemRewardDraft(2534, null, "2534", "3")
    const drafts = new Map([[questPathKey(["tasks", 0, "limit"]), { number }], [questPathKey(["tasks", 1, "limit"]), { number }]])
    expect(remapQuestDrafts(drafts, ["tasks"], [1])).toEqual(new Map([[questPathKey(["tasks", 0, "limit"]), { number }]]))
    expect(questNumberDraft(number.value, number, "2").value).toBe("2")
    const rewards = new Map([[questPathKey(["reward", "items", 1]), reward]])
    const remapped = remapQuestDrafts(rewards, ["reward", "items"], [1])
    expect(remapped.get(questPathKey(["reward", "items", 0]))).toBe(reward)
    expect(questItemRewardDraft(reward.value, reward, "2534", "1").value).toBe(2534)
  })
})

describe("quest rewards", () => {
  it("round-trips integer IDs, string IDs and IDxcount rewards without homogenizing them", () => {
    expect(splitQuestItemReward(2534)).toEqual({ id: "2534", count: "1", multiplied: false })
    expect(joinQuestItemReward(2534, "2534", "1")).toBe(2534)
    expect(joinQuestItemReward("2534", "2534", "1")).toBe("2534")
    expect(joinQuestItemReward("2534x3", "2644", "3")).toBe("2644x3")
    expect(joinQuestItemReward(2534, "2534", "5")).toBe("2534x5")
    expect(joinQuestItemReward("2534x1", "2644", "1")).toBe("2644x1")
    expect(joinQuestItemReward("2534x3", "2534", "")).toBe("2534x")
    const unknown = { item_id: 2534, future: true }
    expect(joinQuestItemReward(unknown, "2644", "2")).toBe(unknown)
    expect(questItemRewardError("2534 x 3")).toBeNull()
    expect(joinQuestItemReward("2534 x 3", "2534 ", " 3")).toBe("2534 x 3")
  })

  it("keeps reward representations when clearing an ID or correcting a quantity", () => {
    const cleared = questItemRewardDraft(2534, null, "", "1")
    expect(cleared.value).toBe("")
    expect(questItemRewardDraft(cleared.value, cleared, "2644", "1").value).toBe(2644)
    const multiple = questItemRewardDraft(2534, null, "2534", "3")
    expect(multiple.value).toBe("2534x3")
    expect(questItemRewardDraft(multiple.value, multiple, "2534", "1").value).toBe(2534)
    const stringId = questItemRewardDraft("2534", null, "", "1")
    expect(questItemRewardDraft(stringId.value, stringId, "2644", "1").value).toBe("2644")
    const multiplied = questItemRewardDraft("2534x3", null, "2534", "")
    expect(questItemRewardDraft(multiplied.value, multiplied, "2644", "1").value).toBe("2644x1")
  })

  it("maps actual dotted bitmap icons and recognizes only the observed rank condition", () => {
    expect(questItemIconPath("grafic.itemicons.bitmaps.arkela_ring.png")).toBe("itemicons/bitmaps/arkela_ring.png")
    expect(questItemIconPath("grafic.itemicons.bitmaps.1june_03.png")).toBe("itemicons/bitmaps/1june_03.png")
    expect(questItemIconPath("grafic.itemicons.bitmaps.../x.png")).toBeNull()
    expect(questItemIconPath("https://unrelated/image.png")).toBeNull()
    expect(questRankCondition(["dziar", ["exp_lt", 6000]])).toEqual({ rank: "dziar", threshold: 6000 })
    expect(questRankCondition(["dziar", ["unconfirmed", 6000]])).toBeNull()
    const attributes = { reward: { rank: { dziar: { exp: 100, reqs: ["dziar", ["exp_lt", 6000]], custom: ["keep"] } } } }
    const next = setQuestPath(attributes, ["reward", "rank", "dziar", "exp"], 200)
    expect(next).toEqual({ reward: { rank: { dziar: { exp: 200, reqs: ["dziar", ["exp_lt", 6000]], custom: ["keep"] } } } })
  })
})

describe("quest edit validation", () => {
  it("does not block untouched historical records and validates only edited fields", () => {
    const historical = { name: "", dif_level: "undef", version: "", expire_minutes: "0.02", reward: { honour: "0", items: ["old-format"] }, tasks: [{ class: "Dialog", name: "Исторический шаг" }] }
    expect(validateQuestEdits(historical, new Set())).toEqual([])
    expect(validateQuestEdits(historical, touched(["tasks", 0, "name"]))).toEqual([])
    expect(validateQuestEdits(historical, touched(["expire_minutes"], ["version"]))).toEqual([])
    expect(validateQuestEdits(historical, touched(["reward", "items", 0]))).toHaveLength(1)
    expect(validateQuestEdits({ version: "nope" }, touched(["version"]))[0].message).toBe("Введите число.")
    expect(validateQuestEdits({ reward: { money: null } }, touched(["reward", "money"]))[0].message).toBe("Значение не задано.")
  })

  it("checks new task requirements, missing targets, quantities and parent cycles", () => {
    expect(validateQuestEdits({ tasks: [newQuestTask("CollectQuest")] }, touched(["tasks", 0])).map(issue => issue.path)).toEqual([["tasks", 0, "item_id"]])
    expect(validateQuestEdits({ tasks: [newQuestTask("KillMob")] }, touched(["tasks", 0]))).toEqual([])
    expect(validateQuestEdits({ tasks: [{ class: "Dialog", name: "NPC", object_id: null }] }, touched(["tasks", 0, "object_id"]))).toHaveLength(1)
    expect(validateQuestEdits({ reward: { items: ["2534x0"] } }, touched(["reward", "items", 0]))[0].message).toContain("Количество")
    const tasks = [{ class: "FindLocation", object_id: 17, parents: [1] }, { class: "Dialog", object_id: 502, parents: [0] }]
    expect(validateQuestEdits({ tasks }, touched(["tasks", 0, "parents", 0]))[0].message).toBe("Зависимости образуют цикл.")
  })

  it("matches server wildcard and array rules rather than assuming required targets or purchase groups", () => {
    const buy = { tasks: [{ class: "BuyItem", group: "", limit: 1 }] }
    expect(validateQuestEdits(buy, touched(["tasks", 0, "group"]))).toEqual([])
    expect(validateQuestEdits(buy, touched(["tasks", 0, "name"]))).toEqual([{ path: ["tasks", 0, "name"], message: "Укажите подпись шага." }])
    expect(validateQuestEdits({ tasks: [{ ...buy.tasks[0], group: "q_rep5" }] }, touched(["tasks", 0, "group"]))).toEqual([])
    const kill = { tasks: [{ class: "KillMob", name: "Цель по эффекту", limit: 5, target_effect_id: null }] }
    expect(validateQuestEdits(kill, touched(["tasks", 0, "target_effect_id"])))
      .toEqual([])
    expect(validateQuestEdits(kill, touched(["tasks", 0, "name"]))).toEqual([])
    expect(validateQuestEdits({ tasks: [{ class: "KillMob", effect_id: [0], target_effect_id: [0] }] }, touched(["tasks", 0, "effect_id"], ["tasks", 0, "target_effect_id"]))).toEqual([])
    expect(validateQuestEdits({ tasks: [{ class: "KillMob", target_effect_id: 200 }] }, touched(["tasks", 0, "target_effect_id"]))[0].message).toContain("массив ID")
    expect(validateQuestEdits({ tasks: [{ class: "KillMobLevel", level_diff: -1 }] }, touched(["tasks", 0, "level_diff"]))).toHaveLength(1)
    expect(validateQuestEdits({ tasks: [{ class: "CollectQuest", prob: 101 }] }, touched(["tasks", 0, "prob"]))).toHaveLength(1)
  })

  it("resolves class-specific targets, rewards and effect references, not every object_id as a room object", () => {
    const attributes = {
      tasks: [
        { class: "KillMob", object_id: [112, 0], effect_id: [354] },
        { class: "Dialog", object_id: 502 },
        { class: "FindLocation", object_id: "17" },
        { class: "CollectHiddenQuest", object_id: [999], item_id: 2031 },
        { type: "KillMob", object_id: 999 },
      ],
      reward: { items: [2534, "2644x5"], alter: [["3110x5"]] },
    }
    const fields = touched(["tasks", 0], ["tasks", 1], ["tasks", 2], ["tasks", 3], ["tasks", 4], ["reward", "items", 1], ["reward", "alter", 0, 0])
    expect(editedQuestReferences(attributes, fields).map(({ table, id }) => [table, id])).toEqual([
      ["monsters", "112"], ["effects", "354"], ["room_objects", "502"], ["rooms", "17"], ["items", "2031"], ["monsters", "999"], ["items", "2644"], ["items", "3110"],
    ])
    expect(editedQuestReferences(attributes, new Set())).toEqual([])
  })

  it("validates list structure and new entries without marking retained historical entries as edited", () => {
    const path = ["tasks", 0, "object_id"]
    const historical = { tasks: [{ class: "KillMob", object_id: [999, 112] }] }
    const removed = questListTouched(new Set(), path, [0])
    expect(validateQuestEdits({ tasks: [{ ...historical.tasks[0], object_id: [999] }] }, removed)).toEqual([])
    expect(editedQuestReferences(historical, removed)).toEqual([])
    const added = questListTouched(new Set(), path, [0, 1], [2])
    expect(editedQuestReferences({ tasks: [{ ...historical.tasks[0], object_id: [999, 112, 214] }] }, added))
      .toEqual([{ path: ["tasks", 0, "object_id", 2], table: "monsters", id: "214" }])
    expect(validateQuestEdits({ tasks: [{ class: "KillMob", object_id: [] }] }, questListTouched(new Set(), path, [])))
      .toEqual([{ path, message: "Пустой массив не выполняет условие. Добавьте ID или 0 без ограничения." }])
    const choices = ["reward", "alter", 0]
    expect(validateQuestEdits({ reward: { alter: [[]] } }, questListTouched(new Set(), choices, [])))
      .toEqual([{ path: choices, message: "Добавьте хотя бы один вариант награды." }])
    expect(validateQuestEdits({ reward: { alter: [["old-format"]] } }, questListTouched(new Set(), choices, [0]))).toEqual([])
  })
})

describe("quest form safeguards", () => {
  const record = { id: "review", name: "Квест", attributes: {}, columns: {}, effective: {}, mismatches: [], revision: "1", draft: false }
  const base = { table: "quests", record, effective: {}, disabled: false, onChange: () => {}, onNavigate: () => {} }

  it("renders invalid JSON roots without replacing them and disables editable controls in read-only mode", () => {
    for (const attributes of [null, [], "{"]) {
      const html = renderToStaticMarkup(createElement(QuestEditor, { ...base, attributes: attributes as never }))
      expect(html).toContain("Форма временно недоступна")
      expect(html).not.toContain("data-slot=\"input\"")
    }
    const html = renderToStaticMarkup(createElement(QuestEditor, { ...base, disabled: true, attributes: { name: "Квест", description: "Описание", hidden: "1", expire_minutes: "0.02", future: { keep: true } } }))
    const controls = html.match(/<(?:input|textarea)\b[^>]*>/g) ?? []
    expect(controls.length).toBeGreaterThan(0)
    expect(controls.every(control => /\b(?:disabled|readOnly)=/.test(control))).toBe(true)
    expect(html).toMatch(/<button[^>]*role="checkbox"[^>]*disabled=""/)
    expect(html).toContain("future")
  })
})
