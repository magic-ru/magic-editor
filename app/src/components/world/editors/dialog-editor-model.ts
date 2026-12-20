import type { EntityAttributes } from "@/components/world/entity-editor-types"
import type { CatalogRecord, CatalogRow } from "@/lib/catalog-api"

export type DialogPath = (string | number)[]
export type DialogParamField = {
  key: string
  label: string
  table?: "dialogs" | "room_objects"
  optional?: boolean
}

export type DialogAnswerClass = {
  label: string
  known: boolean
  fields: DialogParamField[]
  description?: string
}

const nextDialog: DialogParamField = {
  key: "next_dialog_id",
  label: "Указанный диалог",
  table: "dialogs",
}
const object: DialogParamField = {
  key: "object_id",
  label: "Объект мира",
  table: "room_objects",
}

// Поля и эффекты сверены с FG::DialogAnswer и его обработчиками; выполнение не симулируется.
const observedAnswerClasses: Record<string, DialogAnswerClass> = {
  NextDialog: {
    label: "Следующий диалог",
    known: true,
    fields: [nextDialog],
    description:
      "NextDialog выбирает next_dialog_id и проверяет видимые autosubmit-ответы. Фактический переход зависит от серверного контекста.",
  },
  NextDialogAndTakeItems: {
    label: "Диалог и параметры предметов",
    known: true,
    fields: [
      nextDialog,
      { key: "item_give", label: "Данные предметов", optional: true },
    ],
    description:
      "NextDialogAndTakeItems использует первый item_list верхнего уровня reqs для изъятия предметов и params.item_give для выдачи. Вложенный item_list не является списком изъятия.",
  },
  TakeQuest: {
    label: "Взять квест",
    known: true,
    fields: [],
    description:
      "TakeQuest использует quest_id и добавляет quest_not_taken при загрузке на сервере. Это автоматическое условие не записывается редактором в reqs.",
  },
  TurninQuest: {
    label: "Подготовить награду квеста",
    known: true,
    fields: [],
    description:
      "TurninQuest добавляет quest_ready при загрузке и открывает QUESTREWARD после set_ready. Редактор не считает это автоматическим завершением квеста.",
  },
  InteractObject: {
    label: "Реплика с объектом",
    known: true,
    fields: [object],
    description:
      "InteractObject вызывает interact объекта владельца по object_id. Проверенная запись каталога не гарантирует наличие объекта в текущем экземпляре комнаты.",
  },
  TakeQuestAndInteract: {
    label: "Квест и параметр объекта",
    known: true,
    fields: [{ key: "object_id", label: "Параметр object_id" }],
    description:
      "TakeQuestAndInteract сначала вызывает TakeQuest, затем interact по object_id. Привязка к статической комнате этим обработчиком не доказана.",
  },
  EnterGroupInstance: {
    label: "Параметры группового входа",
    known: true,
    fields: [
      { key: "object_id", label: "Параметр object_id" },
      {
        key: "reject_dialog_id",
        label: "Дополнительный диалог",
        table: "dialogs",
      },
    ],
    description:
      "EnterGroupInstance переходит в reject_dialog_id, если группа не определена; иначе вызывает InteractObject. Это не проверка всех условий входа в экземпляр.",
  },
  Attack: {
    label: "Параметр инкубатора",
    known: true,
    fields: [{ key: "incubator_id", label: "Параметр incubator_id" }],
    description:
      "Attack ищет incubator_id среди объектов текущего экземпляра комнаты и вызывает interact. Это не гарантированный запуск боя.",
  },
  Trade: {
    label: "Параметры торговли",
    known: true,
    fields: [{ key: "set_id", label: "Параметр set_id" }],
    description:
      "Trade передаёт action = trade и set_id собеседнику через interact; результат зависит от объекта.",
  },
  JoinTourney: {
    label: "Параметр турнира",
    known: true,
    fields: [{ key: "tourney_id", label: "Параметр tourney_id" }],
    description:
      "JoinTourney проверяет турнир со статусом ADMITTING и открывает его информацию. Этот обработчик не подтверждает автоматическую регистрацию.",
  },
  Exit: {
    label: "Exit · отдельный обработчик не найден",
    known: true,
    fields: [],
    description:
      "Exit встречается в данных, но FG::DialogAnswer::Exit не найден. В просмотренном загрузчике незагруженный класс использует базовый обработчик; next_dialog_id не означает переход для Exit.",
  },
}

export const DIALOG_REQUIREMENT_GROUPS = [
  {
    label: "Уровень и персонаж",
    operators: ["level_gt", "level_lt", "gender", "class", "class_not", "rank"],
  },
  {
    label: "Проверки квестов",
    operators: [
      "quest_complete",
      "quest_completed",
      "quest_not_complete",
      "quest_taken",
      "quest_not_taken",
      "quest_ready",
      "quest_taken_or_ready",
      "quest_ready_or_complete",
      "quest_not_taken_or_complete",
      "quest_exist",
      "quest_exists",
    ],
  },
  {
    label: "Другие проверки",
    operators: ["in_date", "item_list", "solo", "group"],
  },
  { label: "Вложенные группы", operators: ["All", "NotAll", "OR", "NotOR"] },
] as const

export const DIALOG_GROUP_OPERATORS = new Set(["All", "NotAll", "OR", "NotOR"])
export const DIALOG_KNOWN_OPERATORS = new Set<string>(
  DIALOG_REQUIREMENT_GROUPS.flatMap((group) => [...group.operators])
)

export const dialogObject = (value: unknown): EntityAttributes | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as EntityAttributes)
    : null

export const dialogHas = (attributes: EntityAttributes, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(attributes, key)

export function dialogValue(
  attributes: EntityAttributes,
  effective: EntityAttributes,
  key: string
): unknown {
  return dialogHas(attributes, key) ? attributes[key] : effective[key]
}

export function dialogAt(value: unknown, path: DialogPath): unknown {
  let current = value
  for (const key of path) {
    if (typeof key === "number") {
      if (!Array.isArray(current)) return undefined
      current = current[key]
    } else {
      const object = dialogObject(current)
      if (!object) return undefined
      current = dialogHas(object, key) ? object[key] : undefined
    }
  }
  return current
}

export function dialogPatchAt(
  value: unknown,
  path: DialogPath,
  next: unknown
): unknown {
  if (!path.length) return next
  const [key, ...rest] = path
  if (typeof key === "number") {
    if (!Array.isArray(value) || key < 0 || key >= value.length) return value
    return value.map((entry, index) =>
      index === key ? dialogPatchAt(entry, rest, next) : entry
    )
  }
  const object = dialogObject(value)
  if (!object) return value
  return { ...object, [key]: dialogPatchAt(object[key], rest, next) }
}

export function dialogSetParam(
  attributes: EntityAttributes,
  effective: EntityAttributes,
  key: string,
  value: unknown
): EntityAttributes | null {
  const source = dialogValue(attributes, effective, "params")
  const params = dialogObject(source)
  if (!params && source !== null && source !== undefined) return null
  return { ...attributes, params: { ...params, [key]: value } }
}

export function dialogScalarEdit(original: unknown, text: string): unknown {
  if (typeof original === "number") {
    const number = text.trim() !== "" ? Number(text) : NaN
    return Number.isFinite(number) ? number : text
  }
  if (original === null && text === "") return null
  return text
}

export function dialogFlag(value: unknown): boolean | null {
  if (value === true || value === 1 || value === "1") return true
  if (value === false || value === 0 || value === "0" || value === "")
    return false
  if (value === null || value === undefined) return false
  return null
}

export function dialogFlagEdit(original: unknown, checked: boolean): unknown {
  if (typeof original === "string") return checked ? "1" : "0"
  if (typeof original === "boolean") return checked
  return checked ? 1 : 0
}

export function dialogType(value: unknown): string {
  if (value === undefined) return "поле отсутствует"
  if (value === null) return "null"
  if (Array.isArray(value)) return "массив"
  if (typeof value === "object") return "объект"
  if (typeof value === "number") return "число"
  if (typeof value === "boolean") return "логическое значение"
  return "строка"
}

export const dialogText = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value) : ""

export const dialogJson = (value: unknown): string =>
  value === undefined ? "(поле отсутствует)" : JSON.stringify(value, null, 2)

export function dialogAnswerClass(value: unknown): DialogAnswerClass {
  if (value === null || value === undefined || value === "") {
    return {
      label: "Базовая реплика",
      known: true,
      fields: [],
      description:
        "Базовый FG::DialogAnswer выдаёт params.item_give, если задан массив, удаляет dialog_context и отправляет DIALOGEND. Здесь это не выполняется.",
    }
  }
  return typeof value === "string" && dialogHas(observedAnswerClasses, value)
    ? observedAnswerClasses[value]
    : { label: "Неподдерживаемый класс", known: false, fields: [] }
}

export function dialogRequirement(
  value: unknown
): value is [string, ...unknown[]] {
  return (
    Array.isArray(value) &&
    typeof value[0] === "string" &&
    value[0].trim() !== ""
  )
}

export function dialogRequirementLabel(operator: string): string {
  return (
    DIALOG_REQUIREMENT_GROUPS.find((group) =>
      (group.operators as readonly string[]).includes(operator)
    )?.label ?? "Неизвестный оператор"
  )
}

const operatorTitles: Record<string, string> = {
  level_gt: "Уровень больше",
  level_lt: "Уровень меньше",
  gender: "Пол персонажа",
  class: "Класс персонажа",
  class_not: "Другой класс персонажа",
  rank: "Параметры ранга",
  quest_complete: "Завершённый квест",
  quest_completed: "Завершённый квест · alias",
  quest_not_complete: "Незавершённый квест",
  quest_taken: "Взятый квест",
  quest_not_taken: "Квест не взят",
  quest_ready: "Квест готов к сдаче",
  quest_taken_or_ready: "Квест взят или готов",
  quest_ready_or_complete: "Квест готов или завершён",
  quest_not_taken_or_complete: "Нет квеста или статус не taken",
  quest_exist: "Проверка существования квеста",
  quest_exists: "Проверка существования квеста · alias",
  in_date: "Период дат",
  item_list: "Список предметов",
  solo: "Одиночная проверка",
  group: "Групповая проверка",
  All: "Группа All",
  NotAll: "Группа NotAll",
  OR: "Группа OR",
  NotOR: "Группа NotOR",
}

export const dialogOperatorTitle = (operator: string): string =>
  dialogHas(operatorTitles, operator) ? operatorTitles[operator] : operator

export type DialogRequirementShape =
  "scalar" | "group" | "items" | "rank" | "none"

export function dialogRequirementShape(
  operator: string
): DialogRequirementShape {
  if (DIALOG_GROUP_OPERATORS.has(operator)) return "group"
  if (operator === "item_list") return "items"
  if (operator === "rank") return "rank"
  if (operator === "solo" || operator === "group") return "none"
  return "scalar"
}

export function dialogNewRequirement(operator: string): unknown[] {
  const shape = dialogRequirementShape(operator)
  if (shape === "none") return [operator]
  if (shape === "group" || shape === "items") return [operator, []]
  if (shape === "rank") return [operator, ["", ["exp_ge", 0]]]
  return [operator, ""]
}

function orderNumber(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0
  const number =
    typeof value === "number" || typeof value === "string" ? Number(value) : NaN
  return Number.isFinite(number) ? number : 0
}

function compareIds(a: string, b: string): number {
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
    const left = BigInt(a)
    const right = BigInt(b)
    if (left !== right) return left < right ? -1 : 1
  }
  return a === b ? 0 : a < b ? -1 : 1
}

export function sortDialogAnswers(rows: CatalogRow[]): CatalogRow[] {
  return [...rows].sort((a, b) => {
    const left = dialogValue(a.attributes ?? {}, a.effective, "sort_by")
    const right = dialogValue(b.attributes ?? {}, b.effective, "sort_by")
    return orderNumber(right) - orderNumber(left) || compareIds(a.id, b.id)
  })
}

const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  laquo: "«",
  raquo: "»",
}

export function dialogPreviewText(value: unknown): string {
  if (typeof value !== "string") return ""
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/<!--(?:[\s\S]*?)-->/g, "")
    .replace(
      /<(script|style|iframe|object)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,
      ""
    )
    .replace(/<br\b[^>]*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])\s*>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
      if (!code.startsWith("#")) {
        const key = code.toLowerCase()
        return dialogHas(entities, key) ? entities[key] : entity
      }
      const hexadecimal = /^#x/i.test(code)
      const number = Number.parseInt(
        code.slice(hexadecimal ? 2 : 1),
        hexadecimal ? 16 : 10
      )
      return number > 0 &&
        number <= 0x10ffff &&
        !(number >= 0xd800 && number <= 0xdfff)
        ? String.fromCodePoint(number)
        : entity
    })
}

export function mergeDialogJson(original: unknown, next: unknown): unknown {
  const oldObject = dialogObject(original)
  const newObject = dialogObject(next)
  if (oldObject && newObject) {
    return {
      ...oldObject,
      ...Object.fromEntries(
        Object.entries(newObject).map(([key, value]) => [
          key,
          dialogHas(oldObject, key)
            ? mergeDialogJson(oldObject[key], value)
            : value,
        ])
      ),
    }
  }
  if (Array.isArray(original) && Array.isArray(next)) {
    return Array.from(
      { length: Math.max(original.length, next.length) },
      (_, index) =>
        index < next.length
          ? mergeDialogJson(original[index], next[index])
          : original[index]
    )
  }
  return next
}

export function dialogJsonEditError(
  original: unknown,
  next: unknown,
  path = "значение"
): string | null {
  if (typeof next === "number" && !Number.isFinite(next)) {
    return `${path}: ожидается конечное JSON-число.`
  }
  if (
    original !== null &&
    original !== undefined &&
    dialogType(original) !== dialogType(next)
  ) {
    return `${path}: исходный тип «${dialogType(original)}» нельзя заменить на «${dialogType(next)}».`
  }
  const oldObject = dialogObject(original)
  const newObject = dialogObject(next)
  if (newObject) {
    for (const [key, value] of Object.entries(newObject)) {
      const error = dialogJsonEditError(
        oldObject && dialogHas(oldObject, key) ? oldObject[key] : undefined,
        value,
        `${path}.${key}`
      )
      if (error) return error
    }
  }
  if (Array.isArray(next)) {
    for (let index = 0; index < next.length; index++) {
      const error = dialogJsonEditError(
        Array.isArray(original) ? original[index] : undefined,
        next[index],
        `${path}[${index}]`
      )
      if (error) return error
    }
  }
  return null
}

export function dialogId(value: unknown): string | null {
  if (typeof value === "string" && value !== "") return value
  return typeof value === "number" && Number.isFinite(value)
    ? String(value)
    : null
}

function integerId(value: unknown): boolean {
  return typeof value === "number"
    ? Number.isSafeInteger(value) && value >= 0
    : typeof value === "string" && /^\d+$/.test(value)
}

export function validateDialogAttributes(
  table: string,
  attributes: EntityAttributes,
  effective: EntityAttributes,
  record: CatalogRecord,
  requirementBasis?: unknown
): string[] {
  const errors: string[] = []
  if (record.jsonError)
    errors.push(
      "Исходные attributes не разобраны; безопасное редактирование недоступно."
    )
  if (
    record.attributes !== null &&
    record.attributes !== undefined &&
    !dialogObject(record.attributes)
  ) {
    errors.push(
      "Исходный attributes имеет нестандартную корневую структуру; преобразование в объект запрещено."
    )
    return errors
  }
  const original = record.attributes ?? {}
  for (const key of Object.keys(original).sort()) {
    if (!dialogHas(attributes, key))
      errors.push(`Нельзя удалить существующее поле attributes.${key}.`)
  }
  const primary = table === "dialog_answers" ? "answer_id" : "dialog_id"
  for (const key of (table === "dialog_answers" ? [primary, "schema"] : [primary, "class", "schema"])) {
    if (
      dialogHas(original, key) &&
      JSON.stringify(attributes[key]) !== JSON.stringify(original[key])
    ) {
      errors.push(
        `Поле ${key} является идентификатором и доступно только для чтения.`
      )
    }
  }
  const changed = (key: string) =>
    JSON.stringify(dialogValue(attributes, effective, key)) !==
    JSON.stringify(dialogValue(original, record.effective, key))
  for (const key of table === "dialogs"
    ? ["name", "dialog_group", "npc_name", "message"]
    : ["text", "comment", "quest_event"]) {
    const value = dialogValue(attributes, effective, key)
    if (
      changed(key) &&
      value !== null &&
      value !== undefined &&
      typeof value !== "string"
    ) {
      errors.push(`Поле ${key} должно оставаться строкой или null.`)
    }
  }
  if (table !== "dialog_answers") return errors
  if (
    changed("class") &&
    !["TakeQuest", "TurninQuest", "NextDialog"].includes(
      String(dialogValue(attributes, effective, "class"))
    )
  ) {
    errors.push(
      "class: разрешён переход только между TakeQuest, TurninQuest и NextDialog."
    )
  }
  if (changed("class")) {
    const nextClass = dialogValue(attributes, effective, "class")
    if (nextClass === "TakeQuest" || nextClass === "TurninQuest") {
      const questId = dialogValue(attributes, effective, "quest_id")
      if (questId === null || questId === undefined || questId === "")
        errors.push(
          `${nextClass === "TakeQuest" ? "Выдача" : "Сдача"} квеста: укажите quest_id.`
        )
    }
    if (nextClass === "NextDialog") {
      const params = dialogObject(dialogValue(attributes, effective, "params"))
      const nextDialogId = params?.next_dialog_id
      if (
        nextDialogId === null ||
        nextDialogId === undefined ||
        nextDialogId === ""
      )
        errors.push("Переход к диалогу: укажите params.next_dialog_id.")
      else if (!integerId(nextDialogId))
        errors.push(
          "Переход к диалогу: params.next_dialog_id должен быть числовым ID."
        )
    }
  }
  if (
    changed("dialog_id") &&
    !integerId(dialogValue(attributes, effective, "dialog_id"))
  ) {
    errors.push(
      "dialog_id: нужен существующий числовой ID диалога (число или строка цифр)."
    )
  }
  if (changed("quest_id")) {
    const value = dialogValue(attributes, effective, "quest_id")
    if (
      value !== null &&
      value !== undefined &&
      typeof value !== "string" &&
      typeof value !== "number"
    ) {
      errors.push(
        "quest_id: ожидается строковый или числовой ID квеста, либо null."
      )
    }
  }
  if (changed("sort_by")) {
    const value = dialogValue(attributes, effective, "sort_by")
    if (
      value !== null &&
      value !== undefined &&
      value !== "" &&
      ((typeof value !== "number" && typeof value !== "string") ||
        !Number.isFinite(Number(value)))
    ) {
      errors.push("sort_by: нужен конечный числовой порядок.")
    }
  }
  if (
    changed("autosubmit") &&
    dialogFlag(dialogValue(attributes, effective, "autosubmit")) === null
  ) {
    errors.push("autosubmit: ожидается флаг 0/1 или логическое значение.")
  }
  if (changed("params")) {
    const value = dialogValue(attributes, effective, "params")
    const params = dialogObject(value)
    const originalParams = dialogValue(original, record.effective, "params")
    if (value !== null && value !== undefined && !params) {
      errors.push(
        "params: нестандартную исходную структуру нельзя преобразовывать; ожидается объект или null."
      )
    }
    const typeError = dialogJsonEditError(originalParams, value, "params")
    if (typeError) errors.push(typeError)
    const oldParams = dialogObject(originalParams)
    for (const key of [
      "next_dialog_id",
      "reject_dialog_id",
      ...(dialogValue(attributes, effective, "class") === "InteractObject"
        ? ["object_id"]
        : []),
    ]) {
      const next = params?.[key]
      if (
        JSON.stringify(next) !== JSON.stringify(oldParams?.[key]) &&
        next !== undefined &&
        next !== null &&
        next !== "" &&
        !integerId(next)
      ) {
        errors.push(
          `params.${key}: ожидается числовой ID, исходные строковые ID сохраняются строками.`
        )
      }
    }
  }
  if (changed("reqs")) {
    const value = dialogValue(attributes, effective, "reqs")
    if (value !== null && value !== undefined && !Array.isArray(value)) {
      errors.push(
        "reqs: исходную нестандартную структуру нельзя преобразовывать; ожидается массив или null."
      )
    }
    const issue = dialogJsonEditError(
      requirementBasis === undefined
        ? dialogValue(original, record.effective, "reqs")
        : requirementBasis,
      value,
      "reqs"
    )
    if (issue) errors.push(issue)
  }
  return errors
}

export function createDialogValidationReporter() {
  let previous: string | null = null
  return (
    key: string,
    errors: string[],
    notify?: (errors: string[]) => void
  ) => {
    if (!notify) return
    const signature = JSON.stringify([key, errors])
    if (previous === signature) return
    previous = signature
    notify([...errors])
  }
}
