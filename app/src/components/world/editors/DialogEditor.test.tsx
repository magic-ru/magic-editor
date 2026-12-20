import { isValidElement, type ReactElement, type ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Button } from "@/components/ui/button"
import { Dialog } from "@/components/ui/dialog"
import { FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectItem } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { TabsList } from "@/components/ui/tabs"
import type { EntityEditorProps } from "@/components/world/entity-editor-types"
import {
  catalogLinks,
  catalogRecord,
  type CatalogGraph,
  type CatalogRecord,
} from "@/lib/catalog-api"
import { DialogEditor } from "./DialogEditor"

type Slot = { value?: unknown; deps?: readonly unknown[]; cleanup?: () => void }
type Scope = { name: string; cursor: number; slots: Slot[] }
const hooks = vi.hoisted(() => ({
  current: null as Scope | null,
  scopes: new Map<string, Scope>(),
  effects: [] as (() => void)[],
  id: 0,
}))

// Проверка controlled-обработчиков и эффектов без DOM и исполнения Radix-компонентов.
vi.mock("react", async (original) => {
  const slot = () => {
    const scope = hooks.current!
    const index = scope.cursor++
    scope.slots[index] ??= {}
    return scope.slots[index]
  }
  const equal = (a: readonly unknown[] | undefined, b: readonly unknown[]) =>
    a?.length === b.length && b.every((dep, index) => Object.is(dep, a[index]))
  return {
    ...(await original<typeof import("react")>()),
    useId: () => {
      const state = slot()
      state.value ??= `field-${hooks.id++}`
      return state.value
    },
    useState: <T,>(initial: T | (() => T)) => {
      const state = slot()
      if (!("value" in state))
        state.value =
          typeof initial === "function" ? (initial as () => T)() : initial
      return [
        state.value,
        (next: T | ((old: T) => T)) => {
          state.value =
            typeof next === "function"
              ? (next as (old: T) => T)(state.value as T)
              : next
        },
      ]
    },
    useMemo: <T,>(create: () => T, deps: readonly unknown[]) => {
      const state = slot()
      if (!equal(state.deps, deps)) {
        state.value = create()
        state.deps = deps
      }
      return state.value
    },
    useEffect: (
      effect: () => void | (() => void),
      deps: readonly unknown[]
    ) => {
      const state = slot()
      if (equal(state.deps, deps)) return
      state.cleanup?.()
      state.deps = deps
      hooks.effects.push(() => {
        state.cleanup = effect() || undefined
      })
    },
  }
})

vi.mock("@/lib/catalog-api", () => ({
  catalogLinks: vi.fn(),
  catalogRecord: vi.fn(),
}))

type Element = ReactElement<Record<string, unknown> & { children?: ReactNode }>
type Node = { element: Element; path: string }
const local = new Set([
  "DialogEditorForm",
  "Notice",
  "TechnicalValue",
  "ValueField",
  "AutoSubmitField",
  "TextPreview",
  "DataField",
  "ParamsEditor",
  "OperatorSelect",
  "RequirementList",
  "AddRequirement",
  "JsonValueDialog",
  "ReadLoading",
  "AnswerScope",
  "ReferenceView",
  "BranchAnswer",
  "PublishedEdges",
])

function render(props: EntityEditorProps): Node[] {
  const nodes: Node[] = []
  const visited = new Set<string>()
  const visit = (value: ReactNode, path: string) => {
    if (Array.isArray(value)) {
      value.forEach((child, index) =>
        visit(
          child,
          `${path}/${isValidElement(child) ? (child.key ?? index) : index}`
        )
      )
      return
    }
    if (!isValidElement(value)) return
    const element = value as Element
    const nodePath = `${path}/key:${element.key ?? ""}`
    nodes.push({ element, path: nodePath })
    if (typeof element.type === "function" && local.has(element.type.name)) {
      visited.add(nodePath)
      let scope = hooks.scopes.get(nodePath)
      if (!scope || scope.name !== element.type.name) {
        scope?.slots.forEach((state) => state.cleanup?.())
        scope = { name: element.type.name, cursor: 0, slots: [] }
        hooks.scopes.set(nodePath, scope)
      }
      scope.cursor = 0
      const previous = hooks.current
      hooks.current = scope
      const result = (element.type as (props: Element["props"]) => ReactNode)(
        element.props
      )
      hooks.current = previous
      visit(result, `${nodePath}/render`)
    } else visit(element.props.children, `${nodePath}/children`)
  }
  visit(DialogEditor(props), "editor")
  for (const [path, scope] of hooks.scopes) {
    if (visited.has(path)) continue
    scope.slots.forEach((state) => state.cleanup?.())
    hooks.scopes.delete(path)
  }
  hooks.effects.splice(0).forEach((effect) => effect())
  return nodes
}

const row = (
  id: string,
  attributes: Record<string, unknown> = {}
): CatalogRecord => ({
  id,
  name: `Запись ${id}`,
  attributes,
  columns: {},
  effective: attributes,
  mismatches: [],
  revision: `rev-${id}`,
  draft: false,
})
const emptyGraph = (): CatalogGraph => ({ nodes: [], edges: [], warnings: [] })
function setup(
  attributes: Record<string, unknown>,
  table = "dialog_answers"
): EntityEditorProps {
  const record = row(table === "dialogs" ? "50" : "10", attributes)
  return {
    table,
    record,
    attributes,
    effective: record.effective,
    disabled: false,
    onChange: vi.fn(),
    onNavigate: vi.fn(),
    onValidationChange: vi.fn(),
  }
}
function within(nodes: Node[], node: Node) {
  return nodes.filter(
    (child) =>
      child.path === node.path || child.path.startsWith(`${node.path}/`)
  )
}
function component(
  nodes: Node[],
  name: string,
  match: (props: Element["props"]) => boolean = () => true
): Node {
  const found = nodes.find(
    ({ element }) =>
      typeof element.type === "function" &&
      element.type.name === name &&
      match(element.props)
  )
  expect(found, name).toBeDefined()
  return found!
}
function control(nodes: Node[], label: string) {
  const field = nodes.find(
    ({ element }) =>
      element.type === FieldLabel && text(element.props.children) === label
  )
  expect(field, label).toBeDefined()
  const found = nodes.find(
    ({ element }) =>
      [Input, Textarea, Switch].includes(element.type as typeof Input) &&
      element.props.id === field!.element.props.htmlFor
  )
  expect(found, label).toBeDefined()
  return found!.element.props
}
const text = (value: ReactNode): string =>
  Array.isArray(value)
    ? value.map(text).join("")
    : isValidElement(value)
      ? text((value.props as Element["props"]).children)
      : typeof value === "string" || typeof value === "number"
        ? String(value)
        : ""
function button(nodes: Node[], label: string) {
  const found = nodes.find(
    ({ element }) =>
      element.type === Button &&
      text(element.props.children) === label &&
      typeof element.props.onClick === "function"
  )
  expect(found, label).toBeDefined()
  return found!.element.props
}
const input = (props: Element["props"], value: string) =>
  (props.onChange as (event: { target: { value: string } }) => void)({
    target: { value },
  })
const click = (props: Element["props"]) => (props.onClick as () => void)()
const changed = (props: EntityEditorProps) =>
  vi.mocked(props.onChange).mock.lastCall![0]
async function settle(turns = 20) {
  for (let index = 0; index < turns; index++) await Promise.resolve()
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

beforeEach(() => {
  vi.resetAllMocks()
  hooks.current = null
  hooks.scopes.clear()
  hooks.effects = []
  hooks.id = 0
  vi.mocked(catalogLinks).mockResolvedValue(emptyGraph())
  vi.mocked(catalogRecord).mockImplementation(async (_, id) => row(id))
})
afterEach(() => {
  hooks.scopes.forEach((scope) =>
    scope.slots.forEach((state) => state.cleanup?.())
  )
})

describe("controlled-форма DialogEditor", () => {
  it("переключает класс квеста или перехода, сохраняя остальные поля attributes", () => {
    const source = {
      answer_id: "10",
      dialog_id: "50",
      class: "TakeQuest",
      quest_id: "quest_a",
      reqs: [["level_gt", 3]],
      params: { keep: [1, "x"] },
      unknown: { preserved: true },
    }
    const props = setup(source)
    const nodes = render(props)
    const selector = nodes.find(({ element }) => element.type === Select)
    expect(selector).toBeDefined()
    ;(selector!.element.props.onValueChange as (value: string) => void)(
      "NextDialog"
    )
    expect(changed(props)).toEqual({ ...source, class: "NextDialog" })
  })

  it("не пишет при открытии и передаёт FULL attributes без колонок effective", () => {
    const source = {
      dialog_id: "50",
      class: null,
      schema: "Dialog",
      message: "До<br>После",
      unknown: { flags: [1, "1", null] },
    }
    const props = setup(source, "dialogs")
    props.effective = {
      ...source,
      name: "Название из колонки",
      room_id: 90,
      attributes: "blob",
    }
    let nodes = render(props)
    expect(control(nodes, "Название диалога").value).toBe("Название из колонки")
    expect(props.onChange).not.toHaveBeenCalled()
    expect(props.onValidationChange).toHaveBeenCalledExactlyOnceWith([])
    input(control(nodes, "Полный текст сообщения"), "Новый\n<B>текст</B>")
    expect(changed(props)).toEqual({
      ...source,
      message: "Новый\n<B>текст</B>",
    })
    expect(changed(props).unknown).toBe(source.unknown)
    nodes = render({ ...props, attributes: changed(props) })
    expect(control(nodes, "Полный текст сообщения").value).toBe(
      "Новый\n<B>текст</B>"
    )
    input(control(nodes, "ID диалога"), "99")
    input(control(nodes, "Класс записи"), "Other")
    expect(props.onChange).toHaveBeenCalledOnce()
    expect(source.message).toBe("До<br>После")
  })

  it("восстанавливает числовое редактирование после промежуточного текста и перемонтирования поля", () => {
    const source = {
      answer_id: "10",
      dialog_id: 50,
      class: "NextDialog",
      sort_by: 2,
      params: { next_dialog_id: 502, unknown: ["kept"] },
    }
    let props = setup(source)
    input(control(render(props), "params.next_dialog_id"), "")
    props = { ...props, attributes: changed(props) }
    for (const [path, scope] of hooks.scopes)
      if (scope.name === "ValueField") hooks.scopes.delete(path)
    input(control(render(props), "params.next_dialog_id"), "503")
    expect(changed(props)).toEqual({
      ...source,
      params: { ...source.params, next_dialog_id: 503 },
    })
    props = { ...props, attributes: changed(props) }
    input(control(render(props), "Родительский диалог · dialog_id"), "bad")
    props = { ...props, attributes: changed(props) }
    input(control(render(props), "Родительский диалог · dialog_id"), "51")
    expect(changed(props).dialog_id).toBe(51)
    expect(source.params.next_dialog_id).toBe(502)
  })

  it("меняет строковые ID и флаг без числовой нормализации, явно снимает привязку к квесту", () => {
    const source = {
      answer_id: "10",
      dialog_id: "050",
      quest_id: "q1",
      class: null,
      autosubmit: "1",
      params: null,
      extra: false,
    }
    const props = setup(source)
    const nodes = render(props)
    input(control(nodes, "Родительский диалог · dialog_id"), "051")
    expect(changed(props)).toEqual({ ...source, dialog_id: "051" })
    ;(
      control(nodes, "Автоматическая реплика · autosubmit").onCheckedChange as (
        value: boolean
      ) => void
    )(false)
    expect(changed(props)).toEqual({ ...source, autosubmit: "0" })
    click(button(nodes, "Снять привязку к квесту"))
    expect(changed(props)).toEqual({ ...source, quest_id: null })
  })

  it("disabled оставляет полноценную форму, но блокирует даже прямые вызовы изменяющих handlers", () => {
    const props = {
      ...setup({
        answer_id: "10",
        dialog_id: 50,
        quest_id: "q1",
        text: "Ответ",
        class: "NextDialog",
        params: { next_dialog_id: "502", flags: { enabled: true } },
        reqs: [
          ["level_gt", 8],
          ["level_lt", "20"],
        ],
        autosubmit: true,
      }),
      disabled: true,
    }
    const nodes = render(props)
    expect(control(nodes, "Текст реплики игрока").value).toBe("Ответ")
    for (const { element } of nodes) {
      if (
        (element.type === Input || element.type === Textarea) &&
        element.props.onChange
      ) {
        expect(element.props.disabled).toBe(true)
        input(element.props, "999")
      }
      if (element.type === Switch)
        (element.props.onCheckedChange as (value: boolean) => void)(false)
      if (element.type === Select)
        (element.props.onValueChange as (value: string) => void)("level_lt")
      if (
        element.type === Button &&
        element.props.disabled &&
        element.props.onClick
      )
        click(element.props)
    }
    expect(props.onChange).not.toHaveBeenCalled()
  })

  it.each(["opaque", ["raw"], 17, false])(
    "не преобразует нестандартный корень attributes: %j",
    (root) => {
      const props = setup({})
      props.record = {
        ...props.record,
        attributes: root as unknown as CatalogRecord["attributes"],
        effective: { text: "Из колонки" },
      }
      props.effective = props.record.effective
      const nodes = render(props)
      const field = control(nodes, "Текст реплики игрока")
      expect(field.value).toBe("Из колонки")
      expect(field.disabled).toBe(true)
      input(field, "Правка")
      expect(props.onChange).not.toHaveBeenCalled()
      expect(props.onValidationChange).toHaveBeenCalledOnce()
      expect(
        vi.mocked(props.onValidationChange!).mock.lastCall![0][0]
      ).toContain("нестандартную корневую структуру")
    }
  )

  it("не переписывает неизвестные params, reqs и class при изменении текста", () => {
    const source = {
      answer_id: 10,
      dialog_id: 50,
      class: "NextDailog",
      params: ["opaque"],
      reqs: { legacy: [["unknown", 1]] },
      text: "Старый",
    }
    const props = setup(source)
    const nodes = render(props)
    expect(
      component(
        nodes,
        "TechnicalValue",
        (item) => item.label === "params · только просмотр"
      ).element.props.value
    ).toBe(source.params)
    input(control(nodes, "Текст реплики игрока"), "Новый")
    expect(changed(props)).toEqual({ ...source, text: "Новый" })
    expect(changed(props).reqs).toBe(source.reqs)
    expect(changed(props).params).toBe(source.params)
  })

  it("показывает повреждённые attributes по fallback без возможности записи", () => {
    const props = setup({})
    props.record = {
      ...props.record,
      attributes: null,
      jsonError: "Invalid JSON",
    }
    props.effective = { text: "Доступный текст", dialog_id: 50 }
    const field = control(render(props), "Текст реплики игрока")
    expect(field.value).toBe("Доступный текст")
    expect(field.disabled).toBe(true)
    input(field, "Правка")
    expect(props.onChange).not.toHaveBeenCalled()
    expect(vi.mocked(props.onValidationChange!).mock.lastCall![0][0]).toContain(
      "не разобраны"
    )
  })

  it("стабильно сообщает validation при новых объектах и callback parent", () => {
    const props = setup({ answer_id: 10, dialog_id: 50, class: null })
    render(props)
    const notify = vi.fn()
    render({
      ...props,
      record: { ...props.record },
      attributes: { ...props.attributes },
      effective: { ...props.effective },
      onValidationChange: notify,
    })
    expect(notify).not.toHaveBeenCalled()
    const invalid = {
      ...props,
      attributes: { ...props.attributes, dialog_id: "bad" },
      onValidationChange: notify,
    }
    render(invalid)
    render({
      ...invalid,
      attributes: { ...invalid.attributes },
      onValidationChange: vi.fn(),
    })
    expect(notify).toHaveBeenCalledOnce()
    expect(notify.mock.lastCall![0][0]).toContain("dialog_id:")
    render({ ...props, onValidationChange: notify })
    expect(notify).toHaveBeenLastCalledWith([])
    expect(notify).toHaveBeenCalledTimes(2)
  })

  it("не смешивает операторы разной структуры аргументов и сохраняет хвосты условий", () => {
    const source = {
      dialog_id: 50,
      reqs: [
        ["All", [["quest_taken", "q1", { keep: true }]], "opaque-tail"],
        ["unknown", [1, "1"]],
      ],
    }
    const props = setup(source)
    let nodes = render(props)
    const operator = component(
      nodes,
      "OperatorSelect",
      (item) => item.value === "All"
    )
    const select = within(nodes, operator).find(
      ({ element }) => element.type === Select
    )!.element.props
    ;(select.onValueChange as (value: string) => void)("level_gt")
    expect(props.onChange).not.toHaveBeenCalled()
    expect(
      within(nodes, operator)
        .filter(({ element }) => element.type === SelectItem)
        .map(({ element }) => element.props.value)
    ).toEqual(["All", "NotAll", "OR", "NotOR"])
    ;(select.onValueChange as (value: string) => void)("NotAll")
    expect(changed(props)).toEqual({
      ...source,
      reqs: [["NotAll", ...source.reqs[0].slice(1)], source.reqs[1]],
    })
    nodes = render(props)
    const argument = component(
      nodes,
      "ValueField",
      (item) => item.value === "q1"
    )
    const inputNode = within(nodes, argument).find(
      ({ element }) => element.type === Input
    )!
    input(inputNode.element.props, "q2")
    expect(changed(props).reqs).toEqual([
      ["All", [["quest_taken", "q2", { keep: true }]], "opaque-tail"],
      source.reqs[1],
    ])
  })

  it("после перемещения и перемонтирования условий сохраняет типы аргументов и unknown хвосты", () => {
    const source = {
      dialog_id: 50,
      reqs: [
        ["All", [["level_gt", 8, { unknown: [null, "1"] }]], "tail"],
        ["level_lt", "20"],
      ],
    }
    let props = setup(source)
    const argument = (nodes: Node[], value: unknown) => {
      const field = component(
        nodes,
        "ValueField",
        (item) => item.value === value && item.label === "Аргумент 1"
      )
      return within(nodes, field).find(({ element }) => element.type === Input)!
        .element.props
    }
    input(argument(render(props), 8), "")
    props = { ...props, attributes: changed(props) }
    const nodes = render(props)
    expect(
      vi.mocked(props.onValidationChange!).mock.lastCall![0].join(" ")
    ).toContain("reqs[0][1][0][1]")
    const move = nodes.find(
      ({ element }) =>
        element.type === Button &&
        element.props["aria-label"] === "Опустить условие 1" &&
        !element.props.disabled
    )!
    click(move.element.props)
    props = { ...props, attributes: changed(props) }
    for (const [path, scope] of hooks.scopes)
      if (["RequirementList", "DataField", "ValueField"].includes(scope.name))
        hooks.scopes.delete(path)
    input(argument(render(props), ""), "9")
    expect(changed(props).reqs).toEqual([
      ["level_lt", "20"],
      ["All", [["level_gt", 9, { unknown: [null, "1"] }]], "tail"],
    ])
    render({ ...props, attributes: changed(props) })
    expect(props.onValidationChange).toHaveBeenLastCalledWith([])
    expect(source.reqs[0]).toEqual([
      "All",
      [["level_gt", 8, { unknown: [null, "1"] }]],
      "tail",
    ])
  })

  it("безопасный preview оставляет декодированные теги строкой, не узлами HTML", () => {
    const props = setup({
      dialog_id: 50,
      text: '&lt;img src=x onerror=alert(1)&gt;<svg onload="alert(2)"></svg><script>alert(3)</script>Текст',
    })
    const nodes = render(props)
    const preview = within(
      nodes,
      component(
        nodes,
        "TextPreview",
        (item) => item.title === "Предпросмотр ответа"
      )
    )
    expect(
      preview.some(
        ({ element }) =>
          element.type === "p" &&
          element.props.children === "<img src=x onerror=alert(1)>Текст"
      )
    ).toBe(true)
    expect(
      preview.some(
        ({ element }) =>
          ["img", "svg", "script", "iframe"].includes(String(element.type)) ||
          element.props.dangerouslySetInnerHTML
      )
    ).toBe(false)
    expect(props.onChange).not.toHaveBeenCalled()
  })

  it("wrapped-вкладки имеют автоматическую высоту, technical JSON и длинные ID могут переноситься", () => {
    const nodes = render(
      setup({
        dialog_id: 50,
        text: "Текст",
        class: "NextDialog",
        params: { next_dialog_id: 502 },
      })
    )
    const tabs = nodes.find(({ element }) => element.type === TabsList)!
    expect(tabs.element.props.className).toContain(
      "group-data-horizontal/tabs:h-auto"
    )
    const trigger = nodes.find(
      ({ element }) =>
        element.type === Button &&
        text(element.props.children) === "Техническое редактирование reqs"
    )!
    expect(trigger.element.props.className).toContain("whitespace-normal")
    expect(
      nodes.some(
        ({ element }) =>
          element.type === "div" &&
          String(element.props.className).includes("[overflow-wrap:anywhere]")
      )
    ).toBe(true)
  })

  it("добавляет структурный item_list только из явного корректного JSON-массива", () => {
    const source = { dialog_id: 50, reqs: [["unknown", { keep: true }]] }
    const props = setup(source)
    let nodes = render(props)
    let add = within(nodes, component(nodes, "AddRequirement"))
    ;(
      add.find(({ element }) => element.type === Select)!.element.props
        .onValueChange as (value: string) => void
    )("item_list")
    nodes = render(props)
    add = within(nodes, component(nodes, "AddRequirement"))
    input(control(add, "Массив ID предметов"), '{"bad":1}')
    nodes = render(props)
    add = within(nodes, component(nodes, "AddRequirement"))
    click(button(add, "Добавить условие"))
    expect(props.onChange).not.toHaveBeenCalled()
    nodes = render(props)
    add = within(nodes, component(nodes, "AddRequirement"))
    input(control(add, "Массив ID предметов"), "[1e999]")
    nodes = render(props)
    add = within(nodes, component(nodes, "AddRequirement"))
    click(button(add, "Добавить условие"))
    expect(props.onChange).not.toHaveBeenCalled()
    nodes = render(props)
    add = within(nodes, component(nodes, "AddRequirement"))
    input(control(add, "Массив ID предметов"), '[2052,"2059"]')
    nodes = render(props)
    add = within(nodes, component(nodes, "AddRequirement"))
    const buttons = add.filter(
      ({ element }) =>
        element.type === Button &&
        text(element.props.children) === "Добавить условие"
    )
    click(buttons[buttons.length - 1].element.props)
    expect(changed(props)).toEqual({
      ...source,
      reqs: [...source.reqs, ["item_list", [2052, "2059"]]],
    })
  })

  it("технический JSON сливает параметры без потери вложенных ключей и не меняет их типы", () => {
    const source = {
      dialog_id: "50",
      class: "NextDialog",
      params: {
        next_dialog_id: "502",
        nested: { known: 1, extra: [null, true] },
      },
      unknown: "kept",
    }
    const props = setup(source)
    let nodes = render(props)
    let json = within(
      nodes,
      component(
        nodes,
        "JsonValueDialog",
        (item) => item.label === "Техническое редактирование params"
      )
    )
    ;(
      json.find(({ element }) => element.type === Dialog)!.element.props
        .onOpenChange as (open: boolean) => void
    )(true)
    nodes = render(props)
    json = within(
      nodes,
      component(
        nodes,
        "JsonValueDialog",
        (item) => item.label === "Техническое редактирование params"
      )
    )
    input(control(json, "JSON · объект"), '{"next_dialog_id":503}')
    nodes = render(props)
    json = within(
      nodes,
      component(
        nodes,
        "JsonValueDialog",
        (item) => item.label === "Техническое редактирование params"
      )
    )
    click(button(json, "Применить к форме"))
    expect(props.onChange).not.toHaveBeenCalled()
    nodes = render(props)
    json = within(
      nodes,
      component(
        nodes,
        "JsonValueDialog",
        (item) => item.label === "Техническое редактирование params"
      )
    )
    input(
      control(json, "JSON · объект"),
      '{"next_dialog_id":"503","nested":{"known":2}}'
    )
    nodes = render(props)
    json = within(
      nodes,
      component(
        nodes,
        "JsonValueDialog",
        (item) => item.label === "Техническое редактирование params"
      )
    )
    click(button(json, "Применить к форме"))
    expect(changed(props)).toEqual({
      ...source,
      params: {
        next_dialog_id: "503",
        nested: { known: 2, extra: [null, true] },
      },
    })
  })

  it("JSON может исправить промежуточный текст числового параметра до исходного типа", () => {
    const source = {
      dialog_id: 50,
      class: "NextDialog",
      params: { next_dialog_id: 502, keep: true },
    }
    const props = {
      ...setup(source),
      attributes: {
        ...source,
        params: { ...source.params, next_dialog_id: "bad" },
      },
    }
    let nodes = render(props)
    let json = within(
      nodes,
      component(
        nodes,
        "JsonValueDialog",
        (item) => item.label === "Техническое редактирование params"
      )
    )
    ;(
      json.find(({ element }) => element.type === Dialog)!.element.props
        .onOpenChange as (open: boolean) => void
    )(true)
    nodes = render(props)
    json = within(
      nodes,
      component(
        nodes,
        "JsonValueDialog",
        (item) => item.label === "Техническое редактирование params"
      )
    )
    input(control(json, "JSON · объект"), '{"next_dialog_id":503}')
    nodes = render(props)
    json = within(
      nodes,
      component(
        nodes,
        "JsonValueDialog",
        (item) => item.label === "Техническое редактирование params"
      )
    )
    click(button(json, "Применить к форме"))
    expect(changed(props)).toEqual({
      ...source,
      params: { next_dialog_id: 503, keep: true },
    })
  })

  it("навигация идёт только через parent после нахождения целевой записи", async () => {
    const props = setup({
      dialog_id: 50,
      class: "NextDialog",
      params: { next_dialog_id: 502, reject_dialog_id: 999 },
    })
    vi.mocked(catalogRecord).mockImplementation(async (_, id) => {
      if (id === "999") throw new Error("Нет записи")
      return row(id)
    })
    let nodes = render(props)
    let reference = component(
      nodes,
      "ReferenceView",
      (item) =>
        (item.reference as { path: string }).path === "params.next_dialog_id"
    )
    expect(
      within(nodes, reference).some(({ element }) => element.type === Button)
    ).toBe(false)
    await settle()
    nodes = render(props)
    reference = component(
      nodes,
      "ReferenceView",
      (item) =>
        (item.reference as { path: string }).path === "params.next_dialog_id"
    )
    click(button(within(nodes, reference), "Запись 502 · 502"))
    expect(props.onNavigate).toHaveBeenCalledExactlyOnceWith({
      table: "dialogs",
      id: "502",
    })
    const missing = component(
      nodes,
      "ReferenceView",
      (item) =>
        (item.reference as { path: string }).path === "params.reject_dialog_id"
    )
    expect(
      within(nodes, missing).some(({ element }) => element.type === Button)
    ).toBe(false)
    expect(props.onChange).not.toHaveBeenCalled()
  })

  it("поздний результат проверки ID не возвращает ссылку старого controlled attributes", async () => {
    const old = deferred<CatalogRecord>()
    vi.mocked(catalogRecord).mockImplementation(async (_, id) =>
      id === "50" ? old.promise : row(id)
    )
    const props = setup({ dialog_id: 50, class: null })
    render(props)
    const current = {
      ...props,
      attributes: { ...props.attributes, dialog_id: 51 },
    }
    render(current)
    await settle()
    old.resolve(row("50", { message: "Старый контекст" }))
    await settle()
    const nodes = render(current)
    const reference = component(
      nodes,
      "ReferenceView",
      (item) => (item.reference as { path: string }).path === "dialog_id"
    )
    expect(
      (reference.element.props.result as { record: CatalogRecord }).record.id
    ).toBe("51")
    expect(props.onNavigate).not.toHaveBeenCalled()
  })

  it("при возврате A → B → A скрывает старую подтверждённую цель до новой проверки", async () => {
    const props = setup({ dialog_id: 50 })
    render(props)
    await settle()
    render(props)
    const fresh = deferred<CatalogRecord>()
    vi.mocked(catalogRecord).mockImplementation(async (_, id) =>
      id === "50" ? fresh.promise : row(id)
    )
    render({ ...props, attributes: { dialog_id: 51 } })
    const nodes = render(props)
    const reference = component(
      nodes,
      "ReferenceView",
      (item) => (item.reference as { path: string }).path === "dialog_id"
    )
    expect(reference.element.props.result).toBeUndefined()
    expect(reference.element.props.busy).toBe(true)
    expect(
      within(nodes, reference).some(({ element }) => element.type === Button)
    ).toBe(false)
    fresh.resolve(row("50"))
    await settle()
    expect(
      (
        component(
          render(props),
          "ReferenceView",
          (item) => (item.reference as { path: string }).path === "dialog_id"
        ).element.props.result as { record: CatalogRecord }
      ).record.id
    ).toBe("50")
  })

  it("пагинирует усечённый граф по 20 ответов и ограничивает страницу после перечитывания", async () => {
    const ids = Array.from({ length: 199 }, (_, index) => String(index + 1))
    const published: CatalogGraph = {
      nodes: [],
      edges: ids.map((id) => ({
        from: { table: "dialogs", id: "50" },
        to: { table: "dialog_answers", id },
        kind: "dialog-answer",
        path: "dialog_id",
      })),
      warnings: [{ message: "Граф обрезан на 200 узлах" }],
    }
    vi.mocked(catalogLinks).mockResolvedValue(published)
    vi.mocked(catalogRecord).mockImplementation(async (table, id) =>
      row(
        id,
        table === "dialog_answers"
          ? {
              dialog_id: 50,
              sort_by: Number(id),
              params: { next_dialog_id: id },
            }
          : {}
      )
    )
    const props = setup({ dialog_id: 50 }, "dialogs")
    render(props)
    await settle(250)
    let nodes = render(props)
    expect(
      (
        component(nodes, "AnswerScope").element.props.index as {
          capped: boolean
        }
      ).capped
    ).toBe(true)
    const branchIds = (list: Node[]) =>
      list
        .filter(
          ({ element }) =>
            typeof element.type === "function" &&
            element.type.name === "BranchAnswer"
        )
        .map(({ element }) => element.props.id)
    expect(branchIds(nodes)).toEqual(ids.slice(-20).reverse())
    for (let page = 0; page < 9; page++) {
      click(button(nodes, "Дальше"))
      nodes = render(props)
    }
    expect(branchIds(nodes)).toEqual(ids.slice(0, 19).reverse())
    expect(button(nodes, "Дальше").disabled).toBe(true)
    await settle(100)
    nodes = render(props)
    vi.mocked(catalogLinks).mockResolvedValue({
      ...published,
      edges: published.edges.slice(0, 2),
      warnings: [],
    })
    click(button(nodes, "Перечитать связи"))
    render(props)
    await settle()
    nodes = render(props)
    expect(branchIds(nodes)).toEqual(["2", "1"])
    expect(button(nodes, "Назад").disabled).toBe(true)
    expect(button(nodes, "Дальше").disabled).toBe(true)
  })

  it("после смены карточки не читает ответы из позднего опубликованного графа", async () => {
    const old = deferred<CatalogGraph>()
    vi.mocked(catalogLinks).mockImplementation(async (_, id) =>
      id === "50" ? old.promise : emptyGraph()
    )
    const props = setup({ dialog_id: 50, message: "Первый" }, "dialogs")
    render(props)
    const current = {
      ...props,
      record: row("51", { dialog_id: 51 }),
      attributes: { dialog_id: 51 },
      effective: { dialog_id: 51 },
    }
    render(current)
    await settle()
    old.resolve({
      nodes: [],
      edges: [
        {
          from: { table: "dialogs", id: "50" },
          to: { table: "dialog_answers", id: "stale" },
          kind: "dialog-answer",
          path: "dialog_id",
        },
      ],
      warnings: [],
    })
    await settle()
    const scope = component(render(current), "AnswerScope")
    expect(
      (scope.element.props.index as { answers: CatalogRecord[] }).answers
    ).toEqual([])
    expect(catalogRecord).not.toHaveBeenCalled()
  })
})
