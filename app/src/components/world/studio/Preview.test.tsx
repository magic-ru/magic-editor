import { describe, expect, it } from "vitest"
import { answersAt } from "./Preview"
import { blank, objective, ready } from "./model"

describe("Пробный разговор", () => {
  it("показывает вложенные ответы и их текст NPC", () => {
    const answers = [
      {
        text: "Расскажите подробнее",
        action: "more" as const,
        reply: "Найдите башню.",
        children: [
          { text: "Беру", action: "accept" as const, reply: "" },
          { text: "Позже", action: "exit" as const, reply: "" },
        ],
      },
    ]
    expect(answersAt(answers, []).answers).toHaveLength(1)
    expect(answersAt(answers, [0])).toEqual({
      reply: "Найдите башню.",
      answers: answers[0].children,
    })
  })

  it("сохраняет старое more без children и отбрасывает сломанную ветку", () => {
    const answers = [
      { text: "Подробнее", action: "more" as const, reply: "Подробности." },
      { text: "Принять", action: "accept" as const, reply: "" },
      { text: "Уйти", action: "exit" as const, reply: "" },
    ]
    expect(answersAt(answers, [0])).toEqual({
      reply: "Подробности.",
      answers: answers.slice(1),
    })
    expect(answersAt(answers, [9])).toEqual({ reply: "", answers: [] })
  })

  it("разрешает сдачу только после каждой цели", () => {
    const project = blank()
    project.objectives = [objective("Map"), objective("KillMob")]
    expect(ready(project, [0])).toBe(false)
    expect(ready(project, [1])).toBe(false)
    expect(ready(project, [0, 1])).toBe(true)
  })
})
