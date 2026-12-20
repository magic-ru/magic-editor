import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type {
  EntityAttributes,
  EntityEditorProps,
} from "../entity-editor-types"
import { ItemEditor } from "./ItemEditor"

function editor(
  attributes: EntityAttributes,
  effective: EntityAttributes = {},
  disabled = false
) {
  const props: EntityEditorProps = {
    table: "items",
    record: {
      id: "100",
      name: "Спецзаказ: шлем",
      columns: { item_id: 100 },
      attributes,
      effective: { ...effective, ...attributes },
      mismatches: [],
      revision: "r1",
      draft: false,
    },
    attributes,
    effective,
    disabled,
    onChange: vi.fn(),
    onNavigate: vi.fn(),
    onValidationChange: vi.fn(),
  }
  return { props, html: renderToStaticMarkup(<ItemEditor {...props} />) }
}

const equipment = {
  item_id: "100",
  class: "Item::Equipment",
  schema: "Item",
  name: "Спецзаказ: шлем",
  icon: "grafic.itemicons.bitmaps.special_01_helmet.png",
  quality: "3.55",
  equipment_type: "helmet",
  req_class: ["mage"],
  allowed_slots: null,
  req_rank: { kaktusklan: 4 },
  ability_id: "1222",
  stackable: "0",
  modifiers: {
    absolute: { power: "270" },
    maximum: { armor: { source: "15" } },
    noseed: ["power"],
  },
}

describe("карточка предмета", () => {
  it("рендерит настоящую PNG-иконку, русские поля и вложенные модификаторы", () => {
    const { html, props } = editor(equipment)
    expect(html).toContain(
      'src="/game-assets/itemicons/bitmaps/special_01_helmet.png"'
    )
    expect(html).toContain("Качество 3.55")
    expect(html).toContain("Начальный уровень")
    expect(html).toContain("Требуемая ступень")
    expect(html).toContain("Открыть способность")
    expect(html).toContain("Открыть ранг")
    expect(html).toContain("maximum.armor.source")
    expect(html).toContain('value="270"')
    expect(html).toContain("Дополнительные группы (1)")
    expect(props.onChange).not.toHaveBeenCalled()
  })

  it("сохраняет missing-image fallback для отсутствующей иконки и исходной SWF", () => {
    expect(editor({ name: "Материал", icon: null }).html).toContain(
      "Иконка не задана"
    )
    const { html } = editor({
      name: "Подарок",
      icon: "grafic.itemicons.bitmaps.blackcat_anim.swf",
    })
    expect(html).toContain("SWF-анимация")
    expect(html).not.toContain("blackcat_anim.png")
    expect(
      editor({ name: "Материал", icon: "https://example.com/item.png" }).html
    ).not.toContain('src="https://')
  })

  it("использует fallback колонок без записи их в attributes", () => {
    const { props, html } = editor(
      { custom: { untouched: "01" } },
      { ...equipment, quality: "2.8" }
    )
    expect(html).toContain("Качество 2.8")
    expect(props.attributes).toEqual({ custom: { untouched: "01" } })
    expect(props.onChange).not.toHaveBeenCalled()
  })

  it("оставляет read-only идентификаторы и отключает редактирование в viewer", () => {
    const { html } = editor(equipment, {}, true)
    expect(html).toContain('readOnly="" aria-label="ID предмета"')
    expect(html).toContain('readOnly="" aria-label="Игровой класс"')
    expect(html).toContain('readOnly="" aria-label="Схема"')
    expect(html).toMatch(
      /disabled=""[^>]*value="3\.55"|value="3\.55"[^>]*disabled=""/
    )
    expect(html).toContain("Технические поля")
  })

  it("показывает общую сводку ошибок из неактивных вкладок", () => {
    const { html, props } = editor({
      ...equipment,
      quality: "3,55",
      modifiers: { absolute: { power: "не число" } },
    })
    expect(html).toContain("Есть ошибки в полях предмета")
    expect(html).toContain("<li>Качество: Нужно конечное число")
    expect(html).toContain("<li>modifiers.absolute.power: Нужно конечное число")
    expect(html).toContain('aria-invalid="true"')
    expect(props.onChange).not.toHaveBeenCalled()
  })

  it("выводит автоматические слоты и для скалярного allowed_slots, как FG::Item", () => {
    for (const allowed_slots of [null, "", "legacy", 0]) {
      const { html, props } = editor({
        ...equipment,
        equipment_type: "ring",
        allowed_slots,
      })
      expect(html).toContain("Кольцо 1")
      expect(html).toContain("Кольцо 2")
      expect(html).toContain("Задать слоты вручную")
      expect(props.onChange).not.toHaveBeenCalled()
    }
    const { html } = editor({ ...equipment, allowed_slots: [] })
    expect(html).toContain("Вернуть автоматические слоты")
    expect(html).not.toContain("Задать слоты вручную")
  })

  it("не принимает неизвестные ключи модификаторов за свойства прототипа словаря", () => {
    const modifiers = JSON.parse(
      '{"absolute":{"__proto__":"003","constructor":"4"},"future":[null,false,"01"]}'
    )
    const extra = JSON.parse(
      '{"__proto__":{"keep":"001"},"constructor":[false,null,"03"]}'
    )
    const attributes = { ...equipment, ...extra, modifiers }
    const { html, props } = editor(attributes)
    expect(html).toContain("absolute.__proto__")
    expect(html).toContain("absolute.constructor")
    expect(html).toContain('value="003"')
    expect(html).not.toContain("Есть ошибки в полях предмета")
    expect(props.attributes.__proto__).toEqual({ keep: "001" })
    expect(props.attributes.modifiers).toBe(modifiers)
    expect(props.onChange).not.toHaveBeenCalled()
  })
})
