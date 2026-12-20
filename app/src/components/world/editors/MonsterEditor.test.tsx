import type { ReactElement, ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type {
  EntityAttributes,
  EntityEditorProps,
} from "@/components/world/entity-editor-types"
import type { CatalogRecord, CatalogRows } from "@/lib/catalog-api"

const hooks = vi.hoisted(() => ({
  cursor: 0,
  slots: [] as {
    value: unknown
    deps?: readonly unknown[]
    cleanup?: () => void
  }[],
  effects: [] as (() => void)[],
  context: null as unknown,
}))

vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>()
  const sameDeps = (
    left: readonly unknown[] | undefined,
    right: readonly unknown[] | undefined
  ) =>
    !!left &&
    !!right &&
    left.length === right.length &&
    right.every((value, index) => Object.is(value, left[index]))
  return {
    ...react,
    useState: <T,>(initial: T | (() => T)) => {
      const index = hooks.cursor++
      hooks.slots[index] ??= {
        value: typeof initial === "function" ? (initial as () => T)() : initial,
      }
      return [
        hooks.slots[index].value,
        (next: T | ((previous: T) => T)) => {
          const slot = hooks.slots[index]
          slot.value =
            typeof next === "function"
              ? (next as (previous: T) => T)(slot.value as T)
              : next
        },
      ]
    },
    useRef: <T,>(initial: T) => {
      const index = hooks.cursor++
      hooks.slots[index] ??= { value: { current: initial } }
      return hooks.slots[index].value
    },
    useMemo: <T,>(factory: () => T, deps: readonly unknown[]) => {
      const index = hooks.cursor++
      const previous = hooks.slots[index]
      if (!sameDeps(previous?.deps, deps))
        hooks.slots[index] = { value: factory(), deps }
      return hooks.slots[index].value
    },
    useEffect: (
      effect: () => void | (() => void),
      deps?: readonly unknown[]
    ) => {
      const index = hooks.cursor++
      const previous = hooks.slots[index]
      if (sameDeps(previous?.deps, deps)) return
      const slot = {
        value: undefined,
        deps,
        cleanup: undefined as (() => void) | undefined,
      }
      hooks.slots[index] = slot
      hooks.effects.push(() => {
        previous?.cleanup?.()
        slot.cleanup = effect() || undefined
      })
    },
    useContext: () => hooks.context,
    useId: () => `monster-test-${hooks.cursor++}`,
  }
})

vi.mock("@/lib/catalog-api", () => ({
  catalogRecord: vi.fn(),
  catalogRows: vi.fn(),
}))

import { isValidElement } from "react"
import * as catalog from "@/lib/catalog-api"
import { loadManifest } from "@/lib/assets"
import { MonsterEditor } from "./MonsterEditor"
import {
  FieldSetRow,
  MonsterReferenceList,
  MonsterTotemAbility,
} from "./monster-editor-abilities"
import {
  MonsterCatalogPicker,
  MonsterExtraFields,
  MonsterField,
  MonsterFlag,
  MonsterLinkButton,
  MonsterOriginal,
  MonsterSelectField,
  MonsterSprite,
  MonsterUnsupported,
  resolveMonsterSprite,
  type MonsterEditorState,
} from "./monster-editor-controls"
import { MonsterLootEditor } from "./monster-editor-loot"
import {
  monsterLinkKey,
  useMonsterRecords,
  useMonsterSearch,
} from "./monster-editor-lookups"
import { withMonsterValue, withoutMonsterValue } from "./monster-editor-model"

type Node = ReactElement<Record<string, unknown>>

function elements(node: ReactNode): Node[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (!isValidElement<Record<string, unknown>>(node)) return []
  return [node, ...elements(node.props.children as ReactNode)]
}

function find(node: ReactNode, predicate: (element: Node) => boolean): Node {
  const result = elements(node).find(predicate)
  if (!result) throw new Error("Отсутствует тестовый элемент")
  return result
}

function propsWith(node: ReactNode, key: string) {
  return find(node, (element) => key in element.props).props
}

function text(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(text).join(" ")
  return isValidElement<{ children?: ReactNode }>(node)
    ? text(node.props.children)
    : ""
}

function render<T>(factory: () => T): T {
  hooks.cursor = 0
  const result = factory()
  hooks.effects.splice(0).forEach((effect) => effect())
  return result
}

function resetHooks() {
  hooks.slots.forEach((slot) => slot.cleanup?.())
  hooks.cursor = 0
  hooks.slots = []
  hooks.effects = []
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

async function settle() {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

function record(id: string, attributes: EntityAttributes = {}): CatalogRecord {
  return {
    id,
    name: `Запись ${id}`,
    columns: {},
    attributes,
    effective: attributes,
    mismatches: [],
    revision: "r1",
    draft: false,
  }
}

function records(table: string, ids: string[]): CatalogRows {
  return {
    table,
    primaryKey: ["id"],
    total: ids.length,
    offset: 0,
    rows: ids.map((id) => record(id)),
  }
}

function editorProps(
  overrides: Partial<EntityEditorProps> = {}
): EntityEditorProps {
  return {
    table: "monsters",
    record: record("157"),
    attributes: { name: "Раккудус", stats: { max_ap: "5", max_mp: "4" } },
    effective: {},
    disabled: false,
    onChange: vi.fn(),
    onNavigate: vi.fn(),
    ...overrides,
  }
}

function renderEditor(props: EntityEditorProps) {
  const node = MonsterEditor(props)
  const content = node.type as (
    props: EntityEditorProps
  ) => ReactElement<{ value: MonsterEditorState; children: ReactNode }>
  return render(() => content(node.props as EntityEditorProps))
}

function context(
  attributes: EntityAttributes = {},
  overrides: Partial<MonsterEditorState> = {}
) {
  const changes = vi.fn()
  const editor: MonsterEditorState = {
    attributes,
    effective: {},
    disabled: false,
    records: {},
    lookupErrors: {},
    lookupBusy: false,
    onNavigate: vi.fn(),
    change: (path, value) => changes(withMonsterValue(attributes, path, value)),
    remove: (path) => changes(withoutMonsterValue(attributes, path)),
    ...overrides,
  }
  hooks.context = editor
  return { editor, changes }
}

beforeEach(() => {
  resetHooks()
  hooks.context = null
  vi.clearAllMocks()
  vi.mocked(catalog.catalogRecord).mockImplementation(async (_table, id) =>
    record(id)
  )
  vi.mocked(catalog.catalogRows).mockImplementation(async (table) =>
    records(table, [])
  )
})

afterEach(() => {
  resetHooks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("контракт MonsterEditor", () => {
  it("возвращает полный черновик и не копирует effective в attributes", () => {
    const attributes = {
      stats: { max_ap: "5", max_mp: null, custom: { raw: true } },
      unknown: [false, "", null],
      perks: null,
    }
    const props = editorProps({
      attributes,
      effective: {
        name: "Из колонки",
        class: "Monster::Warrior",
        stats: { max_ap: 99 },
        fallbackOnly: true,
      },
    })
    const editor = renderEditor(props).props.value
    editor.change(["stats", "max_ap"], "6")
    expect(props.onChange).toHaveBeenLastCalledWith({
      ...attributes,
      stats: { ...attributes.stats, max_ap: "6" },
    })
    const changed = vi.mocked(props.onChange).mock.calls[0][0]
    expect(changed).not.toHaveProperty("fallbackOnly")
    expect(changed).not.toHaveProperty("name")
    expect(changed.unknown).toBe(attributes.unknown)
    editor.remove(["stats", "max_mp"])
    expect(props.onChange).toHaveBeenLastCalledWith({
      ...attributes,
      stats: { max_ap: "5", custom: attributes.stats.custom },
    })
  })

  it("не сообщает onChange при прежнем значении, неизвестном пути или disabled", () => {
    const props = editorProps()
    let editor = renderEditor(props).props.value
    editor.change(["stats", "max_ap"], "5")
    editor.remove(["absent"])
    expect(props.onChange).not.toHaveBeenCalled()
    editor = renderEditor({ ...props, disabled: true }).props.value
    editor.change(["name"], "Другое")
    editor.change(["abilities"], [{ ability_id: 5 }])
    editor.remove(["stats", "max_ap"])
    expect(props.onChange).not.toHaveBeenCalled()
  })

  it("не позволяет удалить верхнеуровневое поле или потерять его при JSON-сериализации", () => {
    const props = editorProps({
      attributes: {
        name: "Монстр",
        old: null,
        unknown: { raw: false },
        perks: [],
      },
    })
    const editor = renderEditor(props).props.value
    editor.remove(["name"])
    editor.remove(["old"])
    editor.change(["unknown"], undefined)
    expect(props.onChange).not.toHaveBeenCalled()
    editor.change(["name"], "Новое")
    expect(
      Object.keys(
        JSON.parse(JSON.stringify(vi.mocked(props.onChange).mock.calls[0][0]))
      )
    ).toEqual(Object.keys(props.attributes))
  })

  it("сообщает одинаковую валидацию один раз при новых inline callbacks и объектах", () => {
    const notify = vi.fn()
    let props = editorProps({ onValidationChange: (errors) => notify(errors) })
    renderEditor(props)
    expect(notify).toHaveBeenCalledExactlyOnceWith([])
    for (let index = 0; index < 5; index++) {
      props = {
        ...props,
        attributes: { ...props.attributes },
        onValidationChange: (errors) => notify(errors),
      }
      renderEditor(props)
    }
    expect(notify).toHaveBeenCalledOnce()
    props = {
      ...props,
      attributes: { ...props.attributes, stats: { max_ap: "", max_mp: "4" } },
    }
    renderEditor(props)
    expect(notify).toHaveBeenCalledTimes(2)
    expect(notify.mock.calls[1][0][0]).toContain("stats.max_ap")
    props = { ...props, onValidationChange: (errors) => notify(errors) }
    renderEditor(props)
    expect(notify).toHaveBeenCalledTimes(2)
    renderEditor({
      ...props,
      attributes: { ...props.attributes, stats: { max_ap: "5", max_mp: "4" } },
    })
    expect(notify).toHaveBeenLastCalledWith([])
    expect(notify).toHaveBeenCalledTimes(3)
  })

  it("передаёт текущие ошибки при позднем подключении callback и меняет key на новой записи", () => {
    const props = editorProps({ attributes: { stats: { max_ap: "" } } })
    renderEditor(props)
    const notify = vi.fn()
    renderEditor({ ...props, onValidationChange: notify })
    expect(notify).toHaveBeenCalledOnce()
    expect(notify.mock.calls[0][0][0]).toContain("stats.max_ap")
    const first = MonsterEditor(props)
    const next = MonsterEditor({
      ...props,
      record: { ...props.record, id: "158" },
    })
    const revision = MonsterEditor({
      ...props,
      record: { ...props.record, revision: "r2" },
    })
    expect(first.key).not.toBe(next.key)
    expect(first.key).not.toBe(revision.key)
  })

  it("повторно сообщает ошибки после явного отключения и подключения callback", () => {
    const notify = vi.fn()
    const props = editorProps({ onValidationChange: notify })
    renderEditor(props)
    renderEditor({ ...props, onValidationChange: undefined })
    renderEditor(props)
    expect(notify.mock.calls).toEqual([[[]], [[]]])
  })

  it("не выдаёт способность с тем же ID за эффект при показе связей", () => {
    const node = renderEditor(
      editorProps({ attributes: { abilities: [6], extra: { effect_id: 6 } } })
    )
    const relations = find(
      node,
      (element) =>
        typeof element.type === "function" &&
        element.type.name === "MonsterRelations"
    )
    hooks.context = {
      ...node.props.value,
      records: {
        "abilities/6": record("6", { model: "base_warrior" }),
        "effects/6": { ...record("6", { model: "impale" }), name: "Ранение" },
      },
    }
    const component = relations.type as (
      props: Record<string, unknown>
    ) => ReactElement
    const tree = render(() => component(relations.props))
    const sprites = elements(tree).filter(
      (element) => element.type === MonsterSprite
    )
    expect(sprites).toHaveLength(1)
    expect(sprites[0].props.name).toBe("Ранение")
    expect(sprites[0].props.model).toBe("impale")
  })
})

describe("игровые поля и действия просмотра", () => {
  it("показывает колонку только при отсутствующем значении и меняет ровно её поле", () => {
    const change = vi.fn()
    context(
      {},
      { effective: { name: "Из колонки", monster_id: "157" }, change }
    )
    const node = render(() =>
      MonsterField({ path: ["name"], label: "Имя", column: true })
    )
    const input = propsWith(node, "onChange")
    expect(input.value).toBe("Из колонки")
    ;(input.onChange as (event: { target: { value: string } }) => void)({
      target: { value: "Новое" },
    })
    expect(change).toHaveBeenCalledExactlyOnceWith(["name"], "Новое")
    resetHooks()
    context({ name: null }, { effective: { name: "Колонка" } })
    expect(
      propsWith(
        render(() =>
          MonsterField({ path: ["name"], label: "Имя", column: true })
        ),
        "onChange"
      ).value
    ).toBe("")
  })

  it("сохраняет строковые числа и отображает ошибку пустого значения вместо нуля", () => {
    const change = vi.fn()
    context({ stats: { max_ap: "5" } }, { change })
    const node = render(() =>
      MonsterField({
        path: ["stats", "max_ap"],
        label: "ОД",
        numeric: true,
        min: 0,
      })
    )
    const input = propsWith(node, "onChange")
    const edit = input.onChange as (event: {
      target: { value: string }
    }) => void
    edit({ target: { value: "6" } })
    edit({ target: { value: "" } })
    expect(change.mock.calls).toEqual([
      [["stats", "max_ap"], "6"],
      [["stats", "max_ap"], ""],
    ])
    resetHooks()
    context({ stats: { max_ap: "" } })
    const blank = render(() =>
      MonsterField({
        path: ["stats", "max_ap"],
        label: "ОД",
        numeric: true,
        min: 0,
      })
    )
    expect(propsWith(blank, "onChange")["aria-invalid"]).toBe(true)
    expect(blank.props["data-invalid"]).toBe(true)
    expect(text(blank)).toContain("Пустое значение не равно 0")
  })

  it("даёт набрать десятичное число, не меняя числовой тип после промежуточной строки", () => {
    const change = vi.fn()
    const props = { path: ["quality"], label: "Качество", numeric: true }
    context({ quality: 1 }, { change })
    let input = propsWith(
      render(() => MonsterField(props)),
      "onChange"
    )
    ;(input.onChange as (event: { target: { value: string } }) => void)({
      target: { value: "1." },
    })
    context({ quality: 1 }, { change })
    input = propsWith(
      render(() => MonsterField(props)),
      "onChange"
    )
    expect(input.value).toBe("1.")
    ;(input.onChange as (event: { target: { value: string } }) => void)({
      target: { value: "1.5" },
    })
    expect(change).toHaveBeenLastCalledWith(["quality"], 1.5)
    context({ quality: 1.5 }, { change })
    input = propsWith(
      render(() => MonsterField(props)),
      "onChange"
    )
    ;(input.onChange as (event: { target: { value: string } }) => void)({
      target: { value: "" },
    })
    context({ quality: "" }, { change })
    input = propsWith(
      render(() => MonsterField(props)),
      "onChange"
    )
    ;(input.onChange as (event: { target: { value: string } }) => void)({
      target: { value: "2" },
    })
    expect(change).toHaveBeenLastCalledWith(["quality"], 2)
    context({ quality: 2 }, { change })
    input = propsWith(
      render(() => MonsterField(props)),
      "onChange"
    )
    ;(input.onBlur as () => void)()
    expect(
      propsWith(
        render(() => MonsterField(props)),
        "onChange"
      ).value
    ).toBe("2")
  })

  it("не переносит локальный текст числа на другой путь с тем же значением", () => {
    context({ stats: { max_ap: 1, max_mp: 1 } })
    const first = render(() =>
      MonsterField({ path: ["stats", "max_ap"], label: "ОД", numeric: true })
    )
    ;(
      propsWith(first, "onChange").onChange as (event: {
        target: { value: string }
      }) => void
    )({ target: { value: "1." } })
    const second = render(() =>
      MonsterField({ path: ["stats", "max_mp"], label: "ОП", numeric: true })
    )
    expect(propsWith(second, "onChange").value).toBe("1")
  })

  it("сохраняет исходный числовой JSON-тип после неполного ввода и blur", () => {
    const change = vi.fn()
    const props = { path: ["quality"], label: "Качество", numeric: true }
    context({ quality: 2 }, { change })
    let input = propsWith(
      render(() => MonsterField(props)),
      "onChange"
    )
    ;(input.onChange as (event: { target: { value: string } }) => void)({
      target: { value: "2e" },
    })
    expect(change).toHaveBeenLastCalledWith(["quality"], "2e")
    context({ quality: "2e" }, { change })
    input = propsWith(
      render(() => MonsterField(props)),
      "onChange"
    )
    expect(input["aria-invalid"]).toBe(true)
    ;(input.onBlur as () => void)()
    input = propsWith(
      render(() => MonsterField(props)),
      "onChange"
    )
    ;(input.onChange as (event: { target: { value: string } }) => void)({
      target: { value: "2e2" },
    })
    expect(change).toHaveBeenLastCalledWith(["quality"], 200)
  })

  it("не предлагает сброс верхнеуровневых полей и не меняет буфер при disabled", () => {
    const change = vi.fn()
    context(
      { quality: "2", trait_type: "normal", no_turn: "0" },
      { change, disabled: true }
    )
    let node = render(() =>
      MonsterField({ path: ["quality"], label: "Качество", numeric: true })
    )
    ;(
      propsWith(node, "onChange").onChange as (event: {
        target: { value: string }
      }) => void
    )({ target: { value: "3" } })
    expect(change).not.toHaveBeenCalled()
    expect(
      elements(node).some(
        (element) => element.props.children === "Убрать переопределение"
      )
    ).toBe(false)
    resetHooks()
    node = render(() =>
      MonsterSelectField({
        path: ["trait_type"],
        label: "Тип",
        options: [{ value: "normal", label: "Обычный" }],
      })
    )
    expect(text(node)).not.toContain("Убрать переопределение")
    resetHooks()
    node = render(() =>
      MonsterFlag({ field: "no_turn", label: "Ход", description: "Флаг" })
    )
    expect(text(node)).not.toContain("Убрать")
  })

  it("ограничивает длинную ссылку, список и JSON-текст шириной узкой карточки", () => {
    const long = "Имя".repeat(300)
    context({}, { records: { "abilities/5": { ...record("5"), name: long } } })
    const root = find(renderEditor(editorProps()), (element) =>
      String(element.props.className).includes("@container/monster-editor")
    )
    expect(root.props.className).toContain("[overflow-wrap:anywhere]")
    resetHooks()
    const link = MonsterLinkButton({
      link: { table: "abilities", id: "5" },
      label: long,
    })
    expect(link.props.className).toContain("max-w-full")
    expect(link.props.className).toContain("shrink")
    expect(
      find(link, (element) => element.type === "span").props.className
    ).toContain("truncate")
    const select = render(() =>
      MonsterSelectField({
        path: ["ai", "class"],
        label: "AI",
        options: [{ value: "long", label: long }],
      })
    )
    expect(
      elements(select).some((element) =>
        String(element.props.className).includes(
          "w-(--radix-select-trigger-width) max-w-[calc(100vw-2rem)]"
        )
      )
    ).toBe(true)
    expect(
      elements(select).some((element) =>
        String(element.props.className).includes("min-w-0 truncate")
      )
    ).toBe(true)
    resetHooks()
    const original = MonsterOriginal({ value: { [long]: long } })
    expect(
      find(original, (element) => element.type === "code").props.className
    ).toContain("overflow-auto")
    const extra = MonsterExtraFields({ object: { [long]: long }, known: [] })
    expect(
      find(extra, (element) => element.type === "dt").props.className
    ).toContain("break-all")
  })

  it.each(["abilities", "perks", "loot_groups"] as const)(
    "меняет ключ строки %s при замене ID, сбрасывая её временные буферы",
    (field) => {
      const idField =
        field === "abilities"
          ? "ability_id"
          : field === "perks"
            ? "perk_id"
            : "group_id"
      const component =
        field === "loot_groups"
          ? () => MonsterLootEditor()
          : () => MonsterReferenceList({ field })
      context({ [field]: [{ [idField]: 5, weight: 1, raw: null }] })
      const first = find(
        render(component),
        (element) => element.type === FieldSetRow
      )
      context({ [field]: [{ [idField]: 6, weight: 1, raw: null }] })
      const second = find(
        render(component),
        (element) => element.type === FieldSetRow
      )
      expect(first.key).not.toBe(second.key)
    }
  )

  it("оставляет неподдерживаемую структуру видимой без редактирующего Input", () => {
    context({ kill_number: [163, 166] })
    const node = render(() =>
      MonsterField({ path: ["kill_number"], label: "Счётчик", numeric: true })
    )
    expect(elements(node).some((element) => "onChange" in element.props)).toBe(
      false
    )
    const original = find(
      node,
      (element) => element.type === MonsterUnsupported
    )
    expect(original.props.value).toEqual([163, 166])
  })

  it("сохраняет строковый тип флага и блокирует readOnly, не запрещая навигацию", () => {
    const change = vi.fn()
    const navigate = vi.fn()
    context({ no_turn: "0" }, { change, onNavigate: navigate, disabled: true })
    const flag = render(() =>
      MonsterFlag({ field: "no_turn", label: "Нет хода", description: "Флаг" })
    )
    expect(propsWith(flag, "onCheckedChange").disabled).toBe(true)
    resetHooks()
    context({ no_turn: "0" }, { change, onNavigate: navigate })
    const editable = render(() =>
      MonsterFlag({ field: "no_turn", label: "Нет хода", description: "Флаг" })
    )
    ;(
      propsWith(editable, "onCheckedChange").onCheckedChange as (
        value: boolean
      ) => void
    )(true)
    expect(change).toHaveBeenCalledExactlyOnceWith(["no_turn"], "1")
    resetHooks()
    const readOnly = render(() =>
      MonsterFlag({
        field: "no_turn",
        label: "Нет хода",
        description: "Флаг",
        readOnly: true,
      })
    )
    ;(
      propsWith(readOnly, "onCheckedChange").onCheckedChange as (
        value: boolean
      ) => void
    )(false)
    expect(change).toHaveBeenCalledOnce()
    expect(propsWith(readOnly, "onCheckedChange").disabled).toBe(true)
    resetHooks()
    context({}, { onNavigate: navigate, disabled: true })
    const link = { table: "abilities", id: "106" }
    const button = MonsterLinkButton({ link })
    expect(button.props.disabled).toBe(false)
    button.props.onClick()
    expect(navigate).toHaveBeenCalledExactlyOnceWith(link)
  })

  it("сохраняет неизвестное значение Select и уважает disabled", () => {
    context({ ai: { class: "CustomAI" } }, { disabled: true })
    const node = render(() =>
      MonsterSelectField({
        path: ["ai", "class"],
        label: "AI",
        options: [{ value: "Aggressive", label: "Aggressive" }],
      })
    )
    expect(propsWith(node, "onValueChange").value).toBe("CustomAI")
    expect(propsWith(node, "onValueChange").disabled).toBe(true)
    expect(
      elements(node).some(
        (element) =>
          element.props.value === "CustomAI" &&
          text(element).includes("сохранённое значение")
      )
    ).toBe(true)
  })

  it("заменяет perks = null только при явном добавлении связи", () => {
    const attributes = { perks: null, unknown: { nested: [false, null] } }
    const { changes } = context(attributes)
    let node = render(() => MonsterReferenceList({ field: "perks" }))
    expect(changes).not.toHaveBeenCalled()
    expect(text(node).replace(/\s+/g, " ")).toContain("perks = null сохранено")
    const add = find(
      node,
      (element) =>
        text(element).includes("Добавить перк") &&
        typeof element.props.onClick === "function"
    )
    ;(add.props.onClick as () => void)()
    node = render(() => MonsterReferenceList({ field: "perks" }))
    const picker = find(
      node,
      (element) => element.type === MonsterCatalogPicker
    )
    ;(picker.props.onPick as (id: string) => void)("12")
    expect(changes).toHaveBeenCalledExactlyOnceWith({
      perks: [12],
      unknown: attributes.unknown,
    })
    expect(attributes.perks).toBeNull()
  })

  it("у Totem правит только одиночную ability, сохраняя все переопределения", () => {
    const attributes = {
      ability: { ability_id: "290", param: { raw: null }, unknown: false },
      perks: null,
      extra: true,
    }
    const { changes } = context(attributes)
    let node = render(() => MonsterTotemAbility())
    const pick = find(
      node,
      (element) =>
        typeof element.props.onClick === "function" &&
        text(element).includes("Выбрать способность")
    )
    ;(pick.props.onClick as () => void)()
    node = render(() => MonsterTotemAbility())
    ;(
      find(node, (element) => element.type === MonsterCatalogPicker).props
        .onPick as (id: string) => void
    )("291")
    expect(changes).toHaveBeenCalledExactlyOnceWith({
      ...attributes,
      ability: { ...attributes.ability, ability_id: "291" },
    })
    expect(changes.mock.calls[0][0]).not.toHaveProperty("abilities")
  })
})

describe("каталог: устаревшие ответы и подбор", () => {
  it("различает table/ID, убирает дубли и игнорирует ответ прежней записи", async () => {
    const old = deferred<CatalogRecord>()
    const current = deferred<CatalogRecord>()
    vi.mocked(catalog.catalogRecord).mockImplementation((_table, id) =>
      id === "5" ? old.promise : current.promise
    )
    let links = [
      { table: "abilities", id: "5" },
      { table: "abilities", id: "5" },
    ]
    let result = render(() => useMonsterRecords(links, "monsters/157/r1"))
    expect(result.busy).toBe(true)
    expect(catalog.catalogRecord).toHaveBeenCalledTimes(1)
    links = [{ table: "abilities", id: "6" }]
    result = render(() => useMonsterRecords(links, "monsters/158/r1"))
    expect(result.records).toEqual({})
    current.resolve(record("6"))
    await settle()
    result = render(() => useMonsterRecords(links, "monsters/158/r1"))
    expect(result.records["abilities/6"].id).toBe("6")
    old.resolve(record("5"))
    await settle()
    expect(
      render(() => useMonsterRecords(links, "monsters/158/r1")).records
    ).toEqual({ "abilities/6": record("6") })
    expect(monsterLinkKey({ table: "perks", id: "6" })).not.toBe(
      monsterLinkKey({ table: "effects", id: "6" })
    )
  })

  it("сохраняет успешные имена при частичной ошибке и не перезагружает при новом массиве тех же связей", async () => {
    vi.mocked(catalog.catalogRecord).mockImplementation(async (table, id) => {
      if (table === "perks") throw new Error("Запись отсутствует")
      return record(id)
    })
    const links = [
      { table: "effects", id: "6" },
      { table: "perks", id: "6" },
    ]
    render(() => useMonsterRecords(links, "157"))
    await settle()
    const result = render(() => useMonsterRecords([...links].reverse(), "157"))
    expect(result.records["effects/6"].id).toBe("6")
    expect(result.errors["perks/6"]).toBe("Запись отсутствует")
    expect(result.busy).toBe(false)
    expect(catalog.catalogRecord).toHaveBeenCalledTimes(2)
  })

  it("не принимает ответ после размонтирования", async () => {
    const request = deferred<CatalogRecord>()
    vi.mocked(catalog.catalogRecord).mockReturnValue(request.promise)
    render(() => useMonsterRecords([{ table: "abilities", id: "5" }], "157"))
    const slot = hooks.slots[0]
    hooks.slots.forEach((entry) => entry.cleanup?.())
    request.resolve(record("5"))
    await settle()
    expect(slot.value).toEqual({ request: null, records: {}, errors: {} })
  })

  it("не показывает старый draft overlay при возвращении к тому же table/ID", async () => {
    const fresh = deferred<CatalogRecord>()
    vi.mocked(catalog.catalogRecord)
      .mockResolvedValueOnce({
        ...record("5", { name: "Старый" }),
        draft: true,
      })
      .mockReturnValueOnce(new Promise<CatalogRecord>(() => {}))
      .mockReturnValueOnce(fresh.promise)
    const a = [{ table: "abilities", id: "5" }]
    render(() => useMonsterRecords(a, "157"))
    await settle()
    expect(
      render(() => useMonsterRecords(a, "157")).records["abilities/5"]
        .attributes?.name
    ).toBe("Старый")
    render(() => useMonsterRecords([{ table: "abilities", id: "6" }], "157"))
    let returned = render(() => useMonsterRecords(a, "157"))
    expect(returned.records).toEqual({})
    expect(returned.busy).toBe(true)
    fresh.resolve({
      ...record("5", { name: "Свежий черновик" }),
      draft: true,
      revision: "r2",
    })
    await settle()
    returned = render(() => useMonsterRecords(a, "157"))
    expect(returned.records["abilities/5"].attributes?.name).toBe(
      "Свежий черновик"
    )
    expect(returned.records["abilities/5"].draft).toBe(true)
  })

  it("не возвращает старые результаты поиска A → B → A", async () => {
    vi.useFakeTimers()
    const fresh = deferred<CatalogRows>()
    vi.mocked(catalog.catalogRows)
      .mockResolvedValueOnce(records("abilities", ["5"]))
      .mockReturnValueOnce(fresh.promise)
    render(() => useMonsterSearch("abilities", "a", true))
    vi.advanceTimersByTime(180)
    await settle()
    expect(
      render(() => useMonsterSearch("abilities", "a", true)).rows
    ).toHaveLength(1)
    render(() => useMonsterSearch("abilities", "b", true))
    let returned = render(() => useMonsterSearch("abilities", "a", true))
    expect(returned.rows).toEqual([])
    expect(returned.busy).toBe(true)
    vi.advanceTimersByTime(180)
    fresh.resolve(records("abilities", ["6"]))
    await settle()
    returned = render(() => useMonsterSearch("abilities", "a", true))
    expect(returned.rows.map((row) => row.id)).toEqual(["6"])
  })

  it("debounce отменяет прежний поиск и не принимает ответы старого запроса", async () => {
    vi.useFakeTimers()
    const old = deferred<CatalogRows>()
    const current = deferred<CatalogRows>()
    vi.mocked(catalog.catalogRows).mockImplementation((_table, query) =>
      query === "old" ? old.promise : current.promise
    )
    render(() => useMonsterSearch("abilities", "o", true))
    vi.advanceTimersByTime(100)
    render(() => useMonsterSearch("abilities", "old", true))
    vi.advanceTimersByTime(180)
    expect(catalog.catalogRows).toHaveBeenCalledExactlyOnceWith(
      "abilities",
      "old",
      0,
      30
    )
    render(() => useMonsterSearch("abilities", "new", true))
    vi.advanceTimersByTime(180)
    current.resolve(records("abilities", ["6"]))
    await settle()
    expect(
      render(() => useMonsterSearch("abilities", "new", true)).rows[0].id
    ).toBe("6")
    old.resolve(records("abilities", ["5"]))
    await settle()
    expect(
      render(() => useMonsterSearch("abilities", "new", true)).rows.map(
        (entry) => entry.id
      )
    ).toEqual(["6"])
    expect(render(() => useMonsterSearch("abilities", "new", false))).toEqual({
      rows: [],
      total: 0,
      error: "",
      busy: false,
    })
    vi.advanceTimersByTime(1000)
    expect(catalog.catalogRows).toHaveBeenCalledTimes(2)
  })

  it("позволяет указать строковый ID склонности вручную, блокируя дубли и disabled", () => {
    vi.useFakeTimers()
    context()
    const onPick = vi.fn()
    const onClose = vi.fn()
    const props = { table: "traits", title: "Склонность", onPick, onClose }
    let node = render(() => MonsterCatalogPicker(props))
    ;(
      propsWith(node, "onChange").onChange as (event: {
        target: { value: string }
      }) => void
    )({ target: { value: "warrior_fury" } })
    node = render(() => MonsterCatalogPicker(props))
    const apply = find(
      node,
      (element) =>
        typeof element.props.onClick === "function" &&
        text(element).includes("Применить")
    )
    expect(apply.props.disabled).toBe(false)
    ;(apply.props.onClick as () => void)()
    expect(onPick).toHaveBeenCalledExactlyOnceWith("warrior_fury")
    node = render(() =>
      MonsterCatalogPicker({ ...props, occupied: ["warrior_fury"] })
    )
    const duplicate = find(
      node,
      (element) =>
        typeof element.props.onClick === "function" &&
        text(element).includes("Применить")
    )
    expect(duplicate.props.disabled).toBe(true)
    ;(duplicate.props.onClick as () => void)()
    expect(onPick).toHaveBeenCalledOnce()
    context({}, { disabled: true })
    node = render(() => MonsterCatalogPicker(props))
    const readonly = find(
      node,
      (element) =>
        typeof element.props.onClick === "function" &&
        text(element).includes("Применить")
    )
    ;(readonly.props.onClick as () => void)()
    expect(onPick).toHaveBeenCalledOnce()
  })
})

describe("спрайты через manifest", () => {
  beforeEach(async () => {
    const bounds = { x: 0, y: 0, w: 32, h: 32 }
    const manifest = Object.fromEntries(
      [
        "mobs/plot/rakkud/rakkud.svg",
        "tilesprite/bitmaps/training_doll.png",
        "items/bitmaps/sword.png",
        "avatars/bitmaps/rakkudus.png",
        "abilities/bitmaps/base_warrior_enabled.png",
        "abilities/bitmaps/impale.png",
      ].map((file) => [file, bounds])
    )
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => manifest })
    )
    await loadManifest()
  })

  it("разрешает dotted mobs и bare tilesprite, не подменяя монстра предметом или портретом", () => {
    expect(resolveMonsterSprite("grafic.mobs.plot.rakkud.rakkud")).toBe(
      "mobs/plot/rakkud/rakkud.svg"
    )
    expect(resolveMonsterSprite("training_doll")).toBe(
      "tilesprite/bitmaps/training_doll.png"
    )
    expect(resolveMonsterSprite("grafic.items.bitmaps.sword")).toBeNull()
    expect(resolveMonsterSprite("grafic.avatars.bitmaps.rakkudus")).toBeNull()
    expect(resolveMonsterSprite("grafic.abilities.bitmaps.impale")).toBeNull()
    expect(resolveMonsterSprite("missing")).toBeNull()
    expect(resolveMonsterSprite("")).toBeNull()
    expect(resolveMonsterSprite("base_warrior", true)).toBe(
      "abilities/bitmaps/base_warrior_enabled.png"
    )
    expect(resolveMonsterSprite("impale", true)).toBe(
      "abilities/bitmaps/impale.png"
    )
  })

  it("показывает честный fallback при отсутствии файла и ошибке загрузки, затем новую модель", () => {
    let node = render(() => MonsterSprite({ model: "missing", name: "Монстр" }))
    expect(elements(node).some((element) => element.type === "img")).toBe(false)
    expect(text(node)).toContain("Спрайт недоступен")
    node = render(() =>
      MonsterSprite({
        model: "grafic.mobs.plot.rakkud.rakkud",
        name: "Раккудус",
      })
    )
    const image = find(node, (element) => element.type === "img")
    expect(image.props.src).toBe("/game-assets/mobs/plot/rakkud/rakkud.svg")
    ;(image.props.onError as () => void)()
    node = render(() =>
      MonsterSprite({
        model: "grafic.mobs.plot.rakkud.rakkud",
        name: "Раккудус",
      })
    )
    expect(elements(node).some((element) => element.type === "img")).toBe(false)
    expect(text(node)).toContain("Не удалось загрузить файл")
    node = render(() =>
      MonsterSprite({ model: "training_doll", name: "Кукла" })
    )
    expect(find(node, (element) => element.type === "img").props.src).toBe(
      "/game-assets/tilesprite/bitmaps/training_doll.png"
    )
  })
})
