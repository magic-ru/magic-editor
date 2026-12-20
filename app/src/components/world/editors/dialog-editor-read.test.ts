import { describe, expect, it, vi } from "vitest"
import type { CatalogGraph, CatalogRecord } from "@/lib/catalog-api"
import {
  DIALOG_ANSWER_SCOPE,
  dialogAnswerReferences,
  readDialogAnswerIndex,
  readDialogReferences,
  type DialogReadApi,
} from "./dialog-editor-read"

vi.mock("@/lib/catalog-api", () => ({
  catalogLinks: vi.fn(),
  catalogRecord: vi.fn(),
}))

const row = (
  id: string,
  attributes: Record<string, unknown> = {}
): CatalogRecord => ({
  id,
  name: `Запись ${id}`,
  attributes,
  effective: attributes,
  columns: {},
  mismatches: [],
  revision: `rev-${id}`,
  draft: false,
})

const graph = (ids: string[]): CatalogGraph => ({
  nodes: [
    {
      table: "dialogs",
      id: "50",
      label: "Диалог",
      kind: "dialogs",
      missing: false,
    },
    ...ids.map((id) => ({
      table: "dialog_answers",
      id,
      label: `Ответ ${id}`,
      kind: "dialog_answers",
      missing: false,
    })),
  ],
  edges: ids.map((id) => ({
    from: { table: "dialogs", id: "50" },
    to: { table: "dialog_answers", id },
    kind: "dialog-answer",
    path: "dialog_id",
  })),
  warnings: [{ message: "Опубликованный граф, без черновиков." }],
})

describe("чтение связей диалогов без мутирующих запросов", () => {
  it("читает только связанные ответы, дедуплицирует edges и упорядочивает по attributes", async () => {
    const published = graph(["10", "2", "10"])
    published.edges.push({
      from: { table: "dialogs", id: "99" },
      to: { table: "dialog_answers", id: "bad" },
      kind: "dialog-answer",
      path: "dialog_id",
    })
    published.edges.push({
      from: { table: "dialogs", id: "50" },
      to: { table: "quests", id: "q1" },
      kind: "unrelated",
      path: "unknown",
    })
    const source: DialogReadApi = {
      links: vi.fn().mockResolvedValue(published),
      record: vi.fn(async (_, id) =>
        row(id, { sort_by: id === "10" ? "5" : "1", dialog_id: "50" })
      ),
    }
    const result = await readDialogAnswerIndex("50", () => true, source)
    expect(result.answers.map((item) => item.id)).toEqual(["10", "2"])
    expect(result.referencedCount).toBe(2)
    expect(source.record).toHaveBeenCalledTimes(2)
    expect(result.graph.warnings).toEqual(published.warnings)
  })

  it("обрабатывает missing и отдельные ошибки без ложного полного списка", async () => {
    const published = graph(["1", "2", "3"])
    published.nodes.find((node) => node.id === "2")!.missing = true
    const source: DialogReadApi = {
      links: vi.fn().mockResolvedValue(published),
      record: vi.fn(async (_, id) => {
        if (id === "3") throw new Error("Недоступно")
        return row(id)
      }),
    }
    const result = await readDialogAnswerIndex("50", () => true, source)
    expect(result.answers.map((item) => item.id)).toEqual(["1"])
    expect(result.failures.map((item) => item.link.id)).toEqual(["2", "3"])
    expect(result.failures[1].error).toBe("Недоступно")
    expect(source.record).not.toHaveBeenCalledWith("dialog_answers", "2")
  })

  it("честно ограничивает область и не сканирует весь каталог", async () => {
    const ids = Array.from({ length: 205 }, (_, index) => String(index + 1))
    const source: DialogReadApi = {
      links: vi.fn().mockResolvedValue(graph(ids)),
      record: vi.fn(async (_, id) => row(id)),
    }
    const result = await readDialogAnswerIndex("50", () => true, source)
    expect(result.capped).toBe(true)
    expect(result.answers).toHaveLength(DIALOG_ANSWER_SCOPE)
    expect(result.referencedCount).toBe(205)
    expect(source.record).toHaveBeenCalledTimes(DIALOG_ANSWER_SCOPE)
  })

  it("не запускает больше шести параллельных чтений ответов", async () => {
    let pending = 0
    let peak = 0
    const source: DialogReadApi = {
      links: vi
        .fn()
        .mockResolvedValue(
          graph(Array.from({ length: 25 }, (_, index) => String(index)))
        ),
      record: vi.fn(async (_, id) => {
        pending++
        peak = Math.max(peak, pending)
        await Promise.resolve()
        pending--
        return row(id)
      }),
    }
    const result = await readDialogAnswerIndex("50", () => true, source)
    expect(result.answers).toHaveLength(25)
    expect(peak).toBe(6)
    expect(pending).toBe(0)
  })

  it("учитывает серверное усечение графа даже при меньшем числе доступных answer edges", async () => {
    const published = graph(["1", "2"])
    published.warnings.push({ message: "Граф обрезан на 200 узлах" })
    const source: DialogReadApi = {
      links: vi.fn().mockResolvedValue(published),
      record: vi.fn(async (_, id) => row(id)),
    }
    const result = await readDialogAnswerIndex("50", () => true, source)
    expect(result.capped).toBe(true)
    expect(result.referencedCount).toBe(2)
    expect(result.answers).toHaveLength(2)
  })

  it("не начинает чтение комнат объекта после отмены проверки ID", async () => {
    let active = true
    let finish!: (value: CatalogRecord) => void
    const pending = new Promise<CatalogRecord>((resolve) => {
      finish = resolve
    })
    const source: DialogReadApi = {
      record: vi.fn(() => pending),
      links: vi.fn(),
    }
    const reading = readDialogReferences(
      dialogAnswerReferences(
        { class: "InteractObject", params: { object_id: 44 } },
        {},
        false
      ),
      () => active,
      source
    )
    active = false
    finish(row("44"))
    await reading
    expect(source.links).not.toHaveBeenCalled()
  })

  it("после смены карточки не планирует новые группы устаревшего чтения", async () => {
    let active = true
    let finish!: (value: CatalogRecord) => void
    const pending = new Promise<CatalogRecord>((resolve) => {
      finish = resolve
    })
    const source: DialogReadApi = {
      links: vi
        .fn()
        .mockResolvedValue(
          graph(Array.from({ length: 20 }, (_, index) => String(index)))
        ),
      record: vi.fn(() => pending),
    }
    const reading = readDialogAnswerIndex("50", () => active, source)
    await Promise.resolve()
    expect(source.record).toHaveBeenCalledTimes(6)
    active = false
    finish(row("0"))
    await reading
    expect(source.record).toHaveBeenCalledTimes(6)
  })

  it("использует актуальные ID attributes, не stale effective и не npc_name", () => {
    const refs = dialogAnswerReferences(
      {
        dialog_id: "051",
        quest_id: "q2",
        class: "InteractObject",
        params: { object_id: 50, next_dialog_id: "502" },
        npc_name: "21150",
        incubator_id: 21150,
      },
      { dialog_id: 50, quest_id: "q1", params: { object_id: 60 } }
    )
    expect(refs.map((item) => [item.table, item.id, item.evidence])).toEqual([
      ["dialogs", "051", "schema"],
      ["quests", "q2", "schema"],
      ["dialogs", "502", "parameter"],
      ["room_objects", "50", "catalog"],
    ])
    expect(
      dialogAnswerReferences(
        { class: "Attack", params: { incubator_id: 21150, object_id: 55 } },
        {},
        false
      )
    ).toEqual([])
    expect(
      dialogAnswerReferences(
        { class: "TakeQuestAndInteract", params: { object_id: 55 } },
        {},
        false
      )
    ).toEqual([])
  })

  it("подтверждает существование цели до навигации и комнаты только по проверенным edges", async () => {
    const refs = dialogAnswerReferences(
      {
        dialog_id: "50",
        quest_id: "missing",
        class: "InteractObject",
        params: { object_id: 44, next_dialog_id: 502 },
      },
      {}
    )
    const objectGraph: CatalogGraph = {
      nodes: [
        {
          table: "rooms",
          id: "7",
          label: "Комната 7",
          kind: "rooms",
          missing: false,
        },
        {
          table: "rooms",
          id: "8",
          label: "Комната 8",
          kind: "rooms",
          missing: true,
        },
      ],
      edges: [
        {
          from: { table: "room_objects", id: "44" },
          to: { table: "rooms", id: "7" },
          kind: "object-room",
          path: "room_id",
        },
        {
          from: { table: "room_objects", id: "44" },
          to: { table: "rooms", id: "8" },
          kind: "object-destination",
          path: "dest_id",
        },
        {
          from: { table: "room_objects", id: "99" },
          to: { table: "rooms", id: "7" },
          kind: "object-room",
          path: "room_id",
        },
      ],
      warnings: [],
    }
    const source: DialogReadApi = {
      links: vi.fn().mockResolvedValue(objectGraph),
      record: vi.fn(async (_, id) => {
        if (id === "missing") throw new Error("Not found")
        return row(id)
      }),
    }
    const result = await readDialogReferences(refs, () => true, source)
    expect(
      result.find((item) => item.path === "quest_id")?.record
    ).toBeUndefined()
    expect(result.find((item) => item.path === "quest_id")?.error).toBe(
      "Not found"
    )
    expect(
      result.find((item) => item.path === "params.next_dialog_id")?.record?.id
    ).toBe("502")
    expect(
      result
        .find((item) => item.table === "room_objects")
        ?.rooms.map((item) => item.link.id)
    ).toEqual(["7"])
    expect(source.links).toHaveBeenCalledExactlyOnceWith("room_objects", "44")
  })

  it("дедуплицирует запросы одинаковых целей, сохраняя разные path", async () => {
    const refs = dialogAnswerReferences(
      {
        dialog_id: "50",
        params: { next_dialog_id: "50", reject_dialog_id: "50" },
      },
      {}
    )
    const source: DialogReadApi = {
      links: vi.fn(),
      record: vi.fn(async (_, id) => row(id)),
    }
    const result = await readDialogReferences(refs, () => true, source)
    expect(source.record).toHaveBeenCalledOnce()
    expect(result.map((item) => item.path)).toEqual([
      "dialog_id",
      "params.next_dialog_id",
      "params.reject_dialog_id",
    ])
    expect(result.every((item) => item.record?.id === "50")).toBe(true)
  })
})
