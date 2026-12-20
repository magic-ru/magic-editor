import type { Answer } from "./model"

const MAX_DEPTH = 7
const MAX_NODE = 8
const MAX_TOTAL = 120

export function branchProblem(answers: Answer[]): string {
  if (!answers.length)
    return "Добавьте ответ, который запускает задание или завершает разговор"
  let total = 0
  let hasAccept = false
  const legacy = answers.filter((a) => a.action !== "more")
  let tooDeep = false
  const visit = (node: Answer[], depth: number): string => {
    if (!node.length) return "В ветке отсутствуют ответы"
    if (node.length > MAX_NODE)
      return "В одном месте можно добавить не более 8 вариантов"
    total += node.length
    const seen = new Set<string>()
    for (const answer of node) {
      const text = answer.text.trim().toLocaleLowerCase()
      if (!text) return "Заполните текст каждого ответа"
      if (Array.from(text).length > 300)
        return "Ответ не должен превышать 300 символов"
      if (seen.has(text)) return "Ответы на одном уровне должны отличаться"
      seen.add(text)
      if (answer.action === "accept") hasAccept = true
      if (answer.action === "more") {
        if (!answer.reply.trim())
          return "Добавьте реплику NPC после ответа «Показать ещё»"
        if (depth >= MAX_DEPTH) {
          tooDeep = true
          continue
        }
        if (Array.from(answer.reply).length > 4096)
          return "Пояснение не должно превышать 4096 символов"
        if (answer.children === undefined && !legacy.length)
          return "В ветке нужен ответ для принятия или выхода"
        const error =
          answer.children === undefined ? "" : visit(answer.children, depth + 1)
        if (error) return error
      }
    }
    return ""
  }
  const problem = visit(answers, 1)
  if (problem) return problem
  if (tooDeep)
    return "Вложенность ответов не должна превышать 7 уровней после реплики NPC"
  if (total > MAX_TOTAL) return "В диалоге может быть не более 120 вариантов"
  if (!hasAccept)
    return "Добавьте путь, по которому игрок сможет принять задание"
  return ""
}
