import { describe, expect, it } from "vitest"
import {
  sectionForRecord,
  sectionFromHash,
  sectionTables,
  WORLD_SECTIONS,
} from "./world-navigation"

describe("разделы редактора мира", () => {
  it("основные таблицы идут первыми", () => {
    expect(sectionTables("Предметы")[0]).toBe("items")
    expect(sectionTables("Лут")[0]).toBe("loot_groups")
    expect(sectionTables("Мобы")[0]).toBe("monsters")
    expect(
      WORLD_SECTIONS.some((section) => String(section.label) === "База")
    ).toBe(false)
  })
  it("достижения не подменяются репутациями или PvP", () => {
    expect(sectionForRecord("ranks", { class: "Rank::Achivement" })).toBe(
      "Достижения"
    )
    expect(
      sectionForRecord("ranks", { class: "Rank::Reputation", tier: "pve" })
    ).toBe("Репутации")
    expect(sectionForRecord("ranks", { class: "Rank::PvP" })).toBe("Репутации")
  })
  it("поддерживает прямые ссылки на разделы", () => {
    expect(sectionFromHash("#items")).toBe("Предметы")
    expect(sectionFromHash("#achievements")).toBe("Достижения")
    expect(sectionFromHash("#unknown")).toBe("Карты")
  })
})
