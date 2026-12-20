import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { QuestRoute } from "./QuestRoute"

vi.mock("@/lib/catalog-api", () => ({ questRoute: vi.fn() }))

describe("QuestRoute", () => {
  it("показывает компактный сворачиваемый блок маршрута", () => {
    const html = renderToStaticMarkup(
      <QuestRoute id="42" revision="r1" onNavigate={vi.fn()} />
    )
    expect(html).toContain("<details")
    expect(html).toContain("Маршрут квеста")
    expect(html).toContain("Загружаем маршрут")
  })
})
