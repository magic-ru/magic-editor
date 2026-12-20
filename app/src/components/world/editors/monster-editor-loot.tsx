import { useState } from "react"
import { Gift, Plus } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { FieldDescription, FieldGroup } from "@/components/ui/field"
import {
  FieldSetRow,
  MonsterReferenceActions,
} from "./monster-editor-abilities"
import {
  MonsterCatalogPicker,
  MonsterExtraFields,
  MonsterField,
  MonsterLinkButton,
  MonsterLookupStatus,
  MonsterOriginal,
  MonsterSection,
  MonsterUnsupported,
  useMonsterEditor,
} from "./monster-editor-controls"
import { monsterLinkKey } from "./monster-editor-lookups"
import {
  monsterAddReference,
  monsterChangeReferenceId,
  monsterHas,
  monsterObject,
  monsterReferencePath,
  monsterReferenceRows,
  monsterText,
} from "./monster-editor-model"

export function MonsterLootEditor() {
  const editor = useMonsterEditor()
  const [picker, setPicker] = useState<
    { key: string | number; id: string } | "add" | null
  >(null)
  const rows = monsterReferenceRows(editor.attributes.loot_groups, "group_id")
  const selected =
    typeof picker === "object" && picker !== null
      ? rows?.find(
          (row) => row.key === picker.key && monsterText(row.id) === picker.id
        )
      : null
  return (
    <MonsterSection
      title="Группы добычи"
      description="prob — процентная база вероятности, в данных встречается и 150%; итоговый шанс сервер ограничивает после игровых коэффициентов. weight — относительный вес, не процент. 0 в prob отключает эту группу. Для удаления значения используется «Убрать переопределение», а не пустая строка."
    >
      {rows === null ? (
        <MonsterUnsupported
          title="loot_groups: нестандартный формат"
          value={editor.attributes.loot_groups}
        />
      ) : (
        <>
          {!rows.length && (
            <Empty className="border p-4">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Gift />
                </EmptyMedia>
                <EmptyTitle>Группы добычи не назначены</EmptyTitle>
                <EmptyDescription>
                  Добавьте связь с существующей группой, чтобы настроить
                  выпадение.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          <div className="flex flex-col gap-3">
            {rows.map((row) => {
              const link = { table: "loot_groups", id: monsterText(row.id) }
              const record = editor.records[monsterLinkKey(link)]
              const attrs = record?.attributes ?? {}
              const path = monsterReferencePath("loot_groups", row)
              const explicit =
                row.object &&
                monsterHas(row.object, "prob") &&
                row.object.prob !== null
              return (
                <FieldSetRow key={JSON.stringify([row.key, row.id])}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1">
                      <Badge
                        variant="outline"
                        className="max-w-full"
                        title={link.id}
                      >
                        <span className="truncate">#{link.id || "?"}</span>
                      </Badge>
                      <MonsterLinkButton
                        link={link}
                        label={record?.name || `Группа #${link.id || "?"}`}
                      />
                      <Badge variant="secondary">
                        {explicit ? "Явная вероятность" : "Расчёт сервера"}
                      </Badge>
                    </div>
                    <MonsterReferenceActions
                      field="loot_groups"
                      row={row}
                      count={rows.length}
                      onReplace={() => setPicker({ key: row.key, id: link.id })}
                    />
                  </div>
                  <MonsterLookupStatus link={link} />
                  {!row.supported ? (
                    <MonsterUnsupported
                      title="Нестандартная запись группы добычи"
                      value={row.value}
                    />
                  ) : row.object ? (
                    <>
                      <FieldGroup className="grid grid-cols-1 gap-3 @sm/monster-editor:grid-cols-2">
                        <MonsterField
                          path={[...path, "prob"]}
                          label="Базовая вероятность prob, %"
                          numeric
                          min={0}
                          placeholder="Расчёт по стоимости группы"
                          help="В загрузчике prob делится на 100; значение выше 100 не обрезается в черновике. Вес не преобразуется в проценты."
                        />
                        <MonsterField
                          path={[...path, "weight"]}
                          label="Вес группы"
                          numeric
                          min={0}
                          placeholder="Сервер: 1"
                          help="При явном prob вероятность задаётся им. В загрузчике нулевой вес заменяется на 1; вес нельзя использовать для отключения группы."
                        />
                      </FieldGroup>
                      {monsterHas(row.object, "min_count") ||
                      monsterHas(row.object, "max_count") ? (
                        <Alert>
                          <AlertTitle>
                            Дополнительные min_count / max_count
                          </AlertTitle>
                          <AlertDescription>
                            Эти поля встречаются в записи, но
                            Monster::_inflate_loot_groups не переносит их в
                            группу. Значения сохранены; количество предметов
                            настраивается внутри карточки группы.
                            <MonsterOriginal
                              value={{
                                min_count: row.object.min_count,
                                max_count: row.object.max_count,
                              }}
                            />
                          </AlertDescription>
                        </Alert>
                      ) : null}
                      <MonsterExtraFields
                        object={row.object}
                        known={[
                          "group",
                          "group_id",
                          "prob",
                          "weight",
                          "min_count",
                          "max_count",
                        ]}
                        title="Дополнительные поля связи"
                      />
                    </>
                  ) : (
                    <FieldDescription>
                      Связь сохранена как простой ID. Вес по умолчанию — 1;
                      параметры связи не добавляются автоматически.
                    </FieldDescription>
                  )}
                  {record && (
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap gap-1">
                        <Badge variant="outline" className="max-w-full">
                          <span className="truncate">
                            Стоимость: {monsterText(attrs.cost) || "не задана"}
                          </span>
                        </Badge>
                        <Badge variant="outline" className="max-w-full">
                          <span className="truncate">
                            kill_count:{" "}
                            {monsterText(attrs.kill_count) || "не задано"}
                          </span>
                        </Badge>
                        <Badge variant="outline">
                          Предметов:{" "}
                          {Array.isArray(attrs.subitems)
                            ? attrs.subitems.length
                            : "?"}
                        </Badge>
                        <Badge variant="outline">
                          Подгрупп:{" "}
                          {Array.isArray(attrs.subgroups)
                            ? attrs.subgroups.length
                            : attrs.subgroups === null
                              ? "0"
                              : "?"}
                        </Badge>
                      </div>
                      <FieldDescription>
                        kill_count относится к размеру группы игроков при
                        расчёте выпадения. Это не количество предметов
                        (loot_count).
                      </FieldDescription>
                      <MonsterLootContents group={attrs} />
                    </div>
                  )}
                  {row.supported && (
                    <MonsterOriginal
                      value={row.value}
                      title="Сохранённая ссылка группы"
                    />
                  )}
                </FieldSetRow>
              )
            })}
          </div>
          {(picker === "add" || selected) && (
            <MonsterCatalogPicker
              key={
                selected
                  ? `replace/${selected.key}/${monsterText(selected.id)}`
                  : "add"
              }
              table="loot_groups"
              title={
                selected ? "Заменить группу добычи" : "Добавить группу добычи"
              }
              occupied={rows
                .filter((row) => row !== selected)
                .map((row) => String(row.id))}
              onClose={() => setPicker(null)}
              onPick={(id) => {
                const next = selected
                  ? monsterChangeReferenceId(
                      editor.attributes,
                      "loot_groups",
                      selected,
                      "group_id",
                      id
                    )
                  : monsterAddReference(editor.attributes, "loot_groups", id)
                editor.change(["loot_groups"], next.loot_groups)
              }}
            />
          )}
          <div className="flex">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={editor.disabled}
              onClick={() => setPicker("add")}
            >
              <Plus data-icon="inline-start" />
              Добавить группу добычи
            </Button>
          </div>
        </>
      )}
    </MonsterSection>
  )
}

function MonsterLootContents({ group }: { group: Record<string, unknown> }) {
  const entries = Array.isArray(group.subitems) ? group.subitems : []
  if (!entries.length) return null
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground">
        Состав группы · только просмотр
      </summary>
      <ul className="mt-2 flex flex-col gap-1">
        {entries.slice(0, 8).map((entry, index) => {
          const item = monsterObject(entry)
          return (
            <li key={index} className="flex flex-wrap items-center gap-2">
              {item && monsterText(item.item_id) ? (
                <>
                  <MonsterLinkButton
                    link={{ table: "items", id: monsterText(item.item_id) }}
                  />
                  <Badge variant="outline" className="max-w-full">
                    <span className="truncate">
                      Вес: {monsterText(item.weight) || "не задан"}
                    </span>
                  </Badge>
                  {(item.min_count !== undefined ||
                    item.max_count !== undefined) && (
                    <Badge variant="secondary" className="max-w-full">
                      <span className="truncate">
                        Количество: {monsterText(item.min_count) || "?"}–
                        {monsterText(item.max_count) || "?"}
                      </span>
                    </Badge>
                  )}
                </>
              ) : (
                <MonsterOriginal value={entry} />
              )}
            </li>
          )
        })}
      </ul>
      {entries.length > 8 && (
        <FieldDescription>
          Ещё {entries.length - 8} записей — в карточке группы.
        </FieldDescription>
      )}
    </details>
  )
}
