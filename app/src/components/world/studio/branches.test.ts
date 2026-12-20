import { describe, expect, it } from "vitest"
import { branchProblem } from "./branches"
import type { Answer } from "./model"

const a = (
  text: string,
  action: Answer["action"],
  extra: Partial<Answer> = {}
): Answer => ({ text, action, reply: "", ...extra })

describe("branchProblem", () => {
  it("accepts simple accept and exit answers", () => {
    expect(branchProblem([a("Беру", "accept"), a("Позже", "exit")])).toBe("")
  })

  it("supports legacy more answers that show top level choices", () => {
    expect(
      branchProblem([
        a("Расскажи", "more", { reply: "Вот подробности" }),
        a("Беру", "accept"),
        a("Позже", "exit"),
      ])
    ).toBe("")
  })

  it("checks explicit children and requires a terminating choice", () => {
    const answers = [
      a("Расскажи", "more", {
        reply: "Подробности",
        children: [a("Да", "accept"), a("Нет", "exit")],
      }),
      a("Позже", "exit"),
    ]
    expect(branchProblem(answers)).toBe("")
    expect(
      branchProblem([
        a("Расскажи", "more", {
          reply: "Подробности",
          children: [],
        }),
        a("Беру", "accept"),
      ])
    ).toContain("ветке")
  })

  it("rejects missing reply, duplicate choices and a missing accept path", () => {
    expect(branchProblem([a("Ещё", "more"), a("Нет", "exit")])).toContain(
      "реплику"
    )
    expect(branchProblem([a("Нет", "exit"), a(" нет ", "exit")])).toContain(
      "отличаться"
    )
    expect(branchProblem([a("Нет", "exit")])).toContain("принять")
  })

  it("enforces node and total limits", () => {
    expect(
      branchProblem(
        Array.from({ length: 9 }, (_, i) =>
          a(`Ответ ${i}`, i === 0 ? "accept" : "exit")
        )
      )
    ).toContain("8 вариантов")
    const answers = Array.from({ length: 8 }, (_, i) =>
      a(`Ответ ${i}`, i === 0 ? "accept" : "exit")
    )
    answers.push(
      a("Ветка", "more", {
        reply: "Продолжение",
        children: Array.from({ length: 8 }, (_, i) =>
          a(`Дальше ${i}`, i === 0 ? "accept" : "exit")
        ),
      })
    )
    expect(branchProblem(answers)).toContain("8 вариантов")
  })
})
