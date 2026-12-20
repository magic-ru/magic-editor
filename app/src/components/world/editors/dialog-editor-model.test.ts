import { describe, expect, it, vi } from "vitest"
import type { CatalogRecord } from "@/lib/catalog-api"
import {
  createDialogValidationReporter,
  DIALOG_KNOWN_OPERATORS,
  dialogAnswerClass,
  dialogAt,
  dialogFlag,
  dialogFlagEdit,
  dialogJsonEditError,
  dialogNewRequirement,
  dialogPatchAt,
  dialogPreviewText,
  dialogRequirementShape,
  dialogScalarEdit,
  dialogSetParam,
  dialogValue,
  mergeDialogJson,
  sortDialogAnswers,
  validateDialogAttributes,
} from "./dialog-editor-model"

const answer = (
  id: string,
  attributes: Record<string, unknown>
): CatalogRecord => ({
  id,
  name: `Ответ ${id}`,
  columns: { answer_id: Number(id), dialog_id: 50, class: "NextDialog" },
  attributes,
  effective: {
    answer_id: Number(id),
    dialog_id: 50,
    class: "NextDialog",
    ...attributes,
  },
  mismatches: [],
  revision: `revision-${id}`,
  draft: false,
})

describe("данные специализированного редактора диалогов", () => {
  it("использует effective только при отсутствии конкретного поля, не вместо null", () => {
    const source = { message: null, class: null, unknown: { flag: true } }
    const fallback = {
      message: "колонка",
      name: "Подпись",
      room_id: 32,
      attributes: "blob",
    }
    expect(dialogValue(source, fallback, "message")).toBeNull()
    expect(dialogValue(source, fallback, "name")).toBe("Подпись")
    const changed = { ...source, message: "Новый текст" }
    expect(changed).toEqual({
      message: "Новый текст",
      class: null,
      unknown: { flag: true },
    })
    expect(changed).not.toHaveProperty("room_id")
  })

  it("сохраняет неизвестные вложенные ключи и исходные типы при правке params", () => {
    const original = {
      answer_id: "1001",
      dialog_id: "499",
      class: "NextDialog",
      params: {
        next_dialog_id: 502,
        mystery: { flags: [1, "1", null], enabled: false },
      },
      extension: ["raw"],
    }
    const next = dialogSetParam(original, {}, "next_dialog_id", 503)
    expect(next).toEqual({
      ...original,
      params: { ...original.params, next_dialog_id: 503 },
    })
    expect(next?.params).not.toBe(original.params)
    expect((next?.params as typeof original.params).mystery).toBe(
      original.params.mystery
    )
    expect(original.params.next_dialog_id).toBe(502)
    expect(next?.answer_id).toBe("1001")
  })

  it("не заменяет нестандартный params объектом и создаёт его из null только при явной правке", () => {
    expect(
      dialogSetParam({ params: "opaque", unknown: 1 }, {}, "object_id", 50)
    ).toBeNull()
    expect(dialogSetParam({ params: [50] }, {}, "object_id", 50)).toBeNull()
    expect(
      dialogSetParam({ params: null, unknown: 1 }, {}, "object_id", "50")
    ).toEqual({ params: { object_id: "50" }, unknown: 1 })
    expect(
      dialogSetParam(
        { text: "x" },
        { room_id: 9, params: { keep: 1 } },
        "next_dialog_id",
        502
      )
    ).toEqual({ text: "x", params: { keep: 1, next_dialog_id: 502 } })
  })

  it("меняет одно значение внутри вложенного условия без потери хвоста кортежа", () => {
    const source = {
      reqs: [
        [
          "All",
          [
            ["quest_complete", "q1", { extra: true }],
            ["level_gt", "8"],
          ],
          "opaque-tail",
        ],
      ],
      other: 4,
    }
    const next = dialogPatchAt(source, ["reqs", 0, 1, 0, 1], "q2")
    expect(dialogAt(next, ["reqs", 0, 1, 0])).toEqual([
      "quest_complete",
      "q2",
      { extra: true },
    ])
    expect(dialogAt(next, ["reqs", 0, 2])).toBe("opaque-tail")
    expect(dialogAt(source, ["reqs", 0, 1, 0, 1])).toBe("q1")
    expect(dialogPatchAt(source, ["reqs", 15, 1], "q9")).toEqual(source)
    expect(dialogAt(null, ["params"])).toBeUndefined()
  })

  it("не нормализует нетронутые строковые ID и флаги", () => {
    expect(dialogScalarEdit("050", "051")).toBe("051")
    expect(dialogScalarEdit(50, "51")).toBe(51)
    expect(dialogScalarEdit(50, "")).toBe("")
    expect(dialogScalarEdit(50, "not-an-id")).toBe("not-an-id")
    expect(dialogScalarEdit(null, "")).toBeNull()
    expect(dialogFlag("1")).toBe(true)
    expect(dialogFlag(null)).toBe(false)
    expect(dialogFlag("strange")).toBeNull()
    expect(dialogFlagEdit("1", false)).toBe("0")
    expect(dialogFlagEdit(1, false)).toBe(0)
    expect(dialogFlagEdit(true, false)).toBe(false)
  })

  it("сортирует как FG::Dialog: sort_by по убыванию, answer_id по возрастанию", () => {
    const records = [
      answer("100", { sort_by: "10" }),
      answer("9", { sort_by: null }),
      answer("10", { sort_by: "2" }),
      answer("2", { sort_by: "0" }),
    ]
    expect(sortDialogAnswers(records).map((row) => row.id)).toEqual([
      "100",
      "10",
      "2",
      "9",
    ])
    expect(records.map((row) => row.id)).toEqual(["100", "9", "10", "2"])
    expect(records[0].attributes?.sort_by).toBe("10")
  })

  it("не исправляет опечатки класса и не приписывает next-dialog чужим параметрам", () => {
    expect(dialogAnswerClass("NextDailog").known).toBe(false)
    expect(dialogAnswerClass("exit").known).toBe(false)
    expect(dialogAnswerClass(null).fields).toEqual([])
    expect(dialogAnswerClass("Attack").fields).toEqual([
      { key: "incubator_id", label: "Параметр incubator_id" },
    ])
    expect(dialogAnswerClass("NextDialog").fields[0].key).toBe("next_dialog_id")
    expect(dialogAnswerClass("constructor").known).toBe(false)
    expect(dialogAnswerClass("TakeQuest").fields).toEqual([])
    expect(dialogAnswerClass("TurninQuest").fields).toEqual([])
    expect(dialogAnswerClass("Exit").fields).toEqual([])
    expect(dialogAnswerClass("JoinTourney").description).toContain(
      "не подтверждает автоматическую регистрацию"
    )
  })

  it("не предлагает отсутствующие серверные методы и сохраняет реальные aliases", () => {
    expect(DIALOG_KNOWN_OPERATORS.has("quest_not_ready")).toBe(false)
    expect(DIALOG_KNOWN_OPERATORS.has("quest_taken_or_complete")).toBe(false)
    for (const operator of [
      "quest_ready_or_complete",
      "quest_completed",
      "quest_exists",
      "class_not",
    ]) {
      expect(DIALOG_KNOWN_OPERATORS.has(operator)).toBe(true)
      expect(dialogNewRequirement(operator)).toEqual([operator, ""])
    }
  })

  it("разделяет операторы по форме аргументов, не смешивая group и вложенную группу", () => {
    expect(dialogRequirementShape("level_gt")).toBe("scalar")
    expect(dialogRequirementShape("quest_not_complete")).toBe("scalar")
    expect(dialogRequirementShape("All")).toBe("group")
    expect(dialogRequirementShape("NotOR")).toBe("group")
    expect(dialogRequirementShape("item_list")).toBe("items")
    expect(dialogRequirementShape("rank")).toBe("rank")
    expect(dialogRequirementShape("solo")).toBe("none")
    expect(dialogRequirementShape("group")).toBe("none")
  })

  it("создаёт отдельные кортежи с наблюдаемой формой аргументов", () => {
    expect(dialogNewRequirement("quest_taken")).toEqual(["quest_taken", ""])
    expect(dialogNewRequirement("solo")).toEqual(["solo"])
    expect(dialogNewRequirement("group")).toEqual(["group"])
    expect(dialogNewRequirement("All")).toEqual(["All", []])
    expect(dialogNewRequirement("item_list")).toEqual(["item_list", []])
    const rank = dialogNewRequirement("rank")
    expect(rank).toEqual(["rank", ["", ["exp_ge", 0]]])
    ;(rank[1] as unknown[])[0] = "changed"
    expect(dialogNewRequirement("rank")).toEqual(["rank", ["", ["exp_ge", 0]]])
  })

  it("создаёт читабельный безопасный текст, не HTML", () => {
    const markup =
      'До\r<B>Важно &amp; нужно</B><br />После<script>alert(1)</script><img src="https://invalid.test" onerror="alert(2)"><a href="javascript:evil()">ссылка</a>&#x410;'
    expect(dialogPreviewText(markup)).toBe("До\nВажно & нужно\nПослессылкаА")
    expect(
      dialogPreviewText(
        "<style>body{display:none}</style><iframe src='x'>bad</iframe>Текст"
      )
    ).toBe("Текст")
    expect(dialogPreviewText("&lt;script&gt;evil&lt;/script&gt;")).toBe(
      "<script>evil</script>"
    )
    expect(dialogPreviewText("&#999999999; &unknown;")).toBe(
      "&#999999999; &unknown;"
    )
    expect(dialogPreviewText("&constructor; &toString; &AMP;")).toBe(
      "&constructor; &toString; &"
    )
    expect(dialogPreviewText({ message: "не строка" })).toBe("")
    expect(markup).toContain("<B>")
  })

  it("техническое слияние JSON не удаляет неизвестные вложенные ключи", () => {
    const original = {
      next_dialog_id: "502",
      nested: { known: 1, unknown: [true, null] },
      list: [{ item_id: 5, extra: "kept" }, { item_id: 6 }],
    }
    const update = {
      next_dialog_id: "503",
      nested: { known: 2 },
      list: [{ item_id: 7 }],
    }
    expect(mergeDialogJson(original, update)).toEqual({
      next_dialog_id: "503",
      nested: { known: 2, unknown: [true, null] },
      list: [{ item_id: 7, extra: "kept" }, { item_id: 6 }],
    })
    expect(dialogJsonEditError(original, update)).toBeNull()
    expect(dialogJsonEditError(original, { next_dialog_id: 503 })).toContain(
      "исходный тип"
    )
    expect(dialogJsonEditError(original, null)).toContain("исходный тип")
    expect(dialogJsonEditError(null, { next_dialog_id: 502 })).toBeNull()
  })

  it("не допускает нечисловые JSON-числа в новых вложенных параметрах", () => {
    const next = JSON.parse('{"new":{"values":[1,1e999]}}')
    expect(dialogJsonEditError(null, next)).toContain("значение.new.values[1]")
    expect(dialogJsonEditError({ known: 1 }, next)).toContain(
      "конечное JSON-число"
    )
    expect(dialogJsonEditError({}, { known: [1, null, "1"] })).toBeNull()
  })

  it.each(["opaque", ["raw"], 17, false])(
    "блокирует преобразование нестандартного корня attributes: %j",
    (root) => {
      const record = {
        ...answer("10", {}),
        attributes: root as unknown as CatalogRecord["attributes"],
      }
      expect(
        validateDialogAttributes("dialog_answers", {}, record.effective, record)
      ).toEqual([
        "Исходный attributes имеет нестандартную корневую структуру; преобразование в объект запрещено.",
      ])
    }
  )

  it("не блокирует неизменённую нестандартную запись, но защищает identity и новые значения", () => {
    const original = {
      answer_id: "1001",
      dialog_id: "050",
      quest_id: "q1",
      class: "NextDailog",
      schema: "DialogAnswer",
      params: "opaque",
      reqs: { custom: true },
      sort_by: "legacy",
      text: "Текст",
    }
    const record = answer("1001", original)
    expect(
      validateDialogAttributes(
        "dialog_answers",
        { ...original, text: "Правка" },
        record.effective,
        record
      )
    ).toEqual([])
    expect(
      validateDialogAttributes(
        "dialog_answers",
        { ...original, dialog_id: "51", quest_id: "q2" },
        record.effective,
        record
      )
    ).toEqual([])
    expect(
      validateDialogAttributes(
        "dialog_answers",
        { ...original, class: "NextDialog" },
        record.effective,
        record
      )
    ).toContain("Переход к диалогу: укажите params.next_dialog_id.")
    expect(
      validateDialogAttributes(
        "dialog_answers",
        { ...original, dialog_id: "bad", sort_by: "NaN" },
        record.effective,
        record
      )
    ).toHaveLength(2)
    expect(
      validateDialogAttributes(
        "dialog_answers",
        { ...original, params: {} },
        record.effective,
        record
      ).join(" ")
    ).toContain("исходный тип")
  })

  it("разрешает только три переключаемых класса и требует целевое поле нового действия", () => {
    const original = {
      answer_id: "10",
      dialog_id: "50",
      class: "TakeQuest",
      schema: "DialogAnswer",
      quest_id: "q1",
      reqs: [["level_gt", 3]],
      params: { keep: true },
    }
    const record = answer("10", original)
    expect(
      validateDialogAttributes(
        "dialog_answers",
        { ...original, class: "TurninQuest", quest_id: null },
        record.effective,
        record
      )
    ).toContain("Сдача квеста: укажите quest_id.")
    expect(
      validateDialogAttributes(
        "dialog_answers",
        {
          ...original,
          class: "NextDialog",
          params: { keep: true, next_dialog_id: "51" },
        },
        record.effective,
        record
      )
    ).toEqual([])
    expect(
      validateDialogAttributes(
        "dialog_answers",
        { ...original, class: "InteractObject" },
        record.effective,
        record
      )
    ).toContain(
      "class: разрешён переход только между TakeQuest, TurninQuest и NextDialog."
    )
  })

  it("не принимает удаление исходных ключей и смену типа ID внутри params", () => {
    const original = {
      answer_id: "10",
      dialog_id: "50",
      class: "NextDialog",
      schema: "DialogAnswer",
      params: { next_dialog_id: "502", extra: false },
      unknown: null,
    }
    const record = answer("10", original)
    const { unknown: omitted, ...next } = original
    void omitted
    expect(
      validateDialogAttributes("dialog_answers", next, record.effective, record)
    ).toContain("Нельзя удалить существующее поле attributes.unknown.")
    expect(
      validateDialogAttributes(
        "dialog_answers",
        { ...original, params: { next_dialog_id: 502, extra: false } },
        record.effective,
        record
      ).join(" ")
    ).toContain("params.next_dialog_id")
  })

  it("не сохраняет промежуточную строку числового условия и учитывает явную перестановку", () => {
    const original = {
      dialog_id: 50,
      reqs: [
        ["level_gt", 8],
        ["level_lt", "20"],
      ],
    }
    const record = answer("10", original)
    expect(
      validateDialogAttributes(
        "dialog_answers",
        { ...original, reqs: [["level_gt", "bad"], original.reqs[1]] },
        record.effective,
        record
      ).join(" ")
    ).toContain("reqs[0][1]")
    const moved = { ...original, reqs: [original.reqs[1], ["level_gt", 9]] }
    expect(
      validateDialogAttributes(
        "dialog_answers",
        moved,
        record.effective,
        record,
        [original.reqs[1], original.reqs[0]]
      )
    ).toEqual([])
  })

  it("сообщает validation только при изменении стабильной сигнатуры, не при новой функции parent", () => {
    const reporter = createDialogValidationReporter()
    const first = vi.fn()
    const second = vi.fn()
    reporter("dialog_answers/10", [], first)
    reporter("dialog_answers/10", [], second)
    expect(first).toHaveBeenCalledOnce()
    expect(second).not.toHaveBeenCalled()
    reporter("dialog_answers/10", ["Ошибка"], second)
    reporter("dialog_answers/11", ["Ошибка"], second)
    expect(second).toHaveBeenCalledTimes(2)
  })
})
