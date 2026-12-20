import { useState, type ReactNode } from "react"
import {
  ArrowDown,
  ArrowUp,
  Plus,
  RefreshCw,
  Trash2,
  WandSparkles,
} from "lucide-react"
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
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import type { CatalogLink } from "@/lib/catalog-api"
import {
  MonsterCatalogPicker,
  MonsterExtraFields,
  MonsterField,
  MonsterLinkButton,
  MonsterLookupStatus,
  MonsterOriginal,
  MonsterSection,
  MonsterSprite,
  MonsterUnsupported,
  useMonsterEditor,
} from "./monster-editor-controls"
import { monsterLinkKey } from "./monster-editor-lookups"
import {
  monsterAddReference,
  monsterChangeReferenceId,
  monsterConditionText,
  monsterMoveReference,
  monsterNestedLinks,
  monsterObject,
  monsterReferencePath,
  monsterReferenceRows,
  monsterText,
  monsterValue,
  type MonsterPath,
  type MonsterReferenceRow,
} from "./monster-editor-model"

function MonsterGroups({ value }: { value: unknown }) {
  if (
    value === undefined ||
    value === null ||
    (Array.isArray(value) && !value.length)
  )
    return null
  if (
    !Array.isArray(value) ||
    !value.every((entry) => typeof entry === "string")
  )
    return (
      <MonsterUnsupported
        title="Нестандартные группы способности"
        value={value}
      />
    )
  return (
    <Field>
      <FieldLabel>Группы общей задержки</FieldLabel>
      <div className="flex flex-wrap gap-1">
        {value.map((group, index) => (
          <Badge
            key={`${group}-${index}`}
            variant="outline"
            className="max-w-full"
            title={group}
          >
            <span className="truncate">{group}</span>
          </Badge>
        ))}
      </div>
    </Field>
  )
}

export function MonsterAbilityConditions({
  value,
  title = "Условия применения",
}: {
  value: unknown
  title?: string
}) {
  if (
    value === undefined ||
    value === null ||
    (Array.isArray(value) && !value.length)
  )
    return null
  if (!Array.isArray(value))
    return (
      <MonsterUnsupported
        title={`${title}: нестандартный формат`}
        value={value}
      />
    )
  return (
    <Field>
      <FieldLabel>{title}</FieldLabel>
      <ul className="flex flex-col gap-1">
        {value.map((condition, index) => (
          <li key={index}>
            {monsterConditionText(condition) ?? (
              <MonsterOriginal
                value={condition}
                title="Неразобранное условие · сохраняется"
              />
            )}
          </li>
        ))}
      </ul>
    </Field>
  )
}

export function MonsterAbilityDetail({
  id,
  overrides,
  path,
}: {
  id: string
  overrides: unknown
  path?: MonsterPath
}) {
  const editor = useMonsterEditor()
  const base = editor.records[monsterLinkKey({ table: "abilities", id })]
  const attrs = base?.attributes ?? {}
  const display = (key: string) => attrs[key]
  const model = monsterText(display("model"))
  const cost = display("cost")
  const aim = monsterObject(display("aim"))
  const modifiers = display("modifiers")
  const linked = monsterNestedLinks({
    param: display("param"),
    modifiers,
    overrides,
  }).filter(
    (link) =>
      link.table === "effects" ||
      link.table === "ability_modifiers" ||
      link.table === "quests"
  )
  const uniqueLinks = linked.filter(
    (link, index) =>
      linked.findIndex(
        (entry) => entry.table === link.table && entry.id === link.id
      ) === index
  )
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {base && (
        <div className="flex items-start gap-3">
          <MonsterSprite
            model={model}
            name={base.name || `Способность #${id}`}
            icon
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="text-sm text-muted-foreground">
              {monsterText(display("description")) ||
                monsterText(display("tooltip")) ||
                "Описание способности отсутствует."}
            </p>
            <div className="flex flex-wrap gap-1">
              {monsterText(display("hostility")) && (
                <Badge variant="outline" className="max-w-full">
                  <span className="truncate">
                    {monsterText(display("hostility"))}
                  </span>
                </Badge>
              )}
              {aim && (
                <Badge variant="secondary" className="max-w-full">
                  <span className="truncate">
                    {monsterText(aim.class)} ·{" "}
                    {monsterText(aim.min_distance) || "?"}–
                    {monsterText(aim.max_distance) || "?"} кл.
                  </span>
                </Badge>
              )}
              {monsterObject(cost) &&
                Object.entries(monsterObject(cost)!).map(([key, value]) => (
                  <Badge variant="outline" key={key} className="max-w-full">
                    <span className="truncate">
                      {key}: {monsterText(value) || "модификатор"}
                    </span>
                  </Badge>
                ))}
            </div>
            <FieldDescription>
              Описание, стоимость и дальность из каталога; переопределения и
              модификаторы здесь не вычисляются.
            </FieldDescription>
          </div>
        </div>
      )}
      {path && (
        <FieldGroup className="grid grid-cols-1 gap-3 @lg/monster-editor:grid-cols-3">
          <MonsterField
            path={[...path, "cooldown"]}
            label="Задержка, раунды"
            numeric
            min={0}
            placeholder={`Каталог: ${monsterText(attrs.cooldown) || "0"}`}
          />
          <MonsterField
            path={[...path, "pre_cooldown"]}
            label="Начальная задержка"
            numeric
            min={0}
            placeholder="Не задана"
          />
          <MonsterField
            path={[...path, "movie"]}
            label="Анимация применения"
            placeholder={
              monsterText(monsterObject(attrs.param)?.movie) || "Каталог"
            }
          />
        </FieldGroup>
      )}
      <MonsterGroups value={display("groups")} />
      <MonsterAbilityConditions value={display("reqs")} />
      {uniqueLinks.length > 0 && (
        <Field>
          <FieldLabel>Эффекты и модификаторы</FieldLabel>
          <div className="flex flex-wrap gap-2">
            {uniqueLinks.map((link) => (
              <MonsterLinkButton key={monsterLinkKey(link)} link={link} />
            ))}
          </div>
          <FieldDescription>
            Связи из param / modifiers каталога и сохранённых переопределений.
            Их параметры редактируются в карточках сущностей.
          </FieldDescription>
        </Field>
      )}
      {path && (
        <MonsterExtraFields
          object={overrides}
          known={["ability_id", "weight", "cooldown", "pre_cooldown", "movie"]}
          title="Переопределения param / modifier и прочие поля"
        />
      )}
      {!path && (
        <MonsterExtraFields
          object={overrides}
          known={["ability_id"]}
          title="Переопределения тотема"
        />
      )}
    </div>
  )
}

function MonsterReferenceActions({
  field,
  row,
  count,
  onReplace,
}: {
  field: "abilities" | "perks" | "loot_groups"
  row: MonsterReferenceRow
  count: number
  onReplace: () => void
}) {
  const editor = useMonsterEditor()
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        disabled={editor.disabled || !row.supported}
        onClick={onReplace}
        aria-label="Заменить связанную запись"
        title="Заменить"
      >
        <RefreshCw data-icon="inline-start" />
      </Button>
      {typeof row.key === "number" && (
        <>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            disabled={editor.disabled || row.key === 0}
            onClick={() =>
              editor.change(
                [field],
                monsterMoveReference(
                  editor.attributes,
                  field,
                  Number(row.key),
                  Number(row.key) - 1
                )[field]
              )
            }
            aria-label="Переместить выше"
            title="Выше"
          >
            <ArrowUp data-icon="inline-start" />
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            disabled={editor.disabled || row.key === count - 1}
            onClick={() =>
              editor.change(
                [field],
                monsterMoveReference(
                  editor.attributes,
                  field,
                  Number(row.key),
                  Number(row.key) + 1
                )[field]
              )
            }
            aria-label="Переместить ниже"
            title="Ниже"
          >
            <ArrowDown data-icon="inline-start" />
          </Button>
        </>
      )}
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        disabled={editor.disabled}
        onClick={() => editor.remove(monsterReferencePath(field, row))}
        aria-label="Удалить связь"
        title="Удалить связь"
      >
        <Trash2 data-icon="inline-start" />
      </Button>
    </div>
  )
}

export function MonsterReferenceList({
  field,
}: {
  field: "abilities" | "perks"
}) {
  const editor = useMonsterEditor()
  const [picker, setPicker] = useState<
    { key: string | number; id: string } | "add" | null
  >(null)
  const idField = field === "abilities" ? "ability_id" : "perk_id"
  const nullList = editor.attributes[field] === null
  const rows = nullList
    ? []
    : monsterReferenceRows(editor.attributes[field], idField)
  const title =
    field === "abilities" ? "Боевые способности" : "Постоянные перки"
  const selected =
    typeof picker === "object" && picker !== null
      ? rows?.find(
          (row) => row.key === picker.key && monsterText(row.id) === picker.id
        )
      : null
  const occupied = (rows ?? [])
    .filter((row) => row !== selected)
    .map((row) => String(row.id))
  return (
    <MonsterSection
      title={title}
      description={
        field === "abilities"
          ? "Вес влияет на выбор или приоритет способности в зависимости от AI. Это не процент вероятности. Массив и словарь ID сохраняются в своём исходном формате."
          : "Пассивные усиления монстра. Параметры и неизвестные переопределения каждого перка сохраняются."
      }
    >
      {rows === null ? (
        <MonsterUnsupported
          title={`${field}: нестандартный формат`}
          value={editor.attributes[field]}
        />
      ) : (
        <>
          {nullList && (
            <FieldDescription>
              {field} = null сохранено. Выбор первой записи явно заменит null
              списком; остальные изменения карточки этого не делают.
            </FieldDescription>
          )}
          {!rows.length && (
            <Empty className="border p-4">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <WandSparkles />
                </EmptyMedia>
                <EmptyTitle>
                  {field === "abilities" ? "Способностей нет" : "Перков нет"}
                </EmptyTitle>
                <EmptyDescription>
                  Добавление связи меняет только текущий черновик монстра.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          <div className="flex flex-col gap-3">
            {rows.map((row) => {
              const link: CatalogLink = {
                table: field,
                id: monsterText(row.id),
              }
              const record = editor.records[monsterLinkKey(link)]
              const path = monsterReferencePath(field, row)
              return (
                <FieldSetRow key={JSON.stringify([row.key, row.id])}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex max-w-full min-w-0 flex-wrap items-center gap-1">
                      <Badge
                        variant="outline"
                        className="max-w-full"
                        title={monsterText(row.id)}
                      >
                        <span className="truncate">
                          #{monsterText(row.id) || "?"}
                        </span>
                      </Badge>
                      <MonsterLinkButton
                        link={link}
                        label={
                          record?.name ||
                          `${field === "abilities" ? "Способность" : "Перк"} #${monsterText(row.id) || "?"}`
                        }
                      />
                    </div>
                    <MonsterReferenceActions
                      field={field}
                      row={row}
                      count={rows.length}
                      onReplace={() => setPicker({ key: row.key, id: link.id })}
                    />
                  </div>
                  <MonsterLookupStatus link={link} />
                  {!row.supported ? (
                    <MonsterUnsupported
                      title="Нестандартная запись связи"
                      value={row.value}
                    />
                  ) : field === "abilities" ? (
                    <>
                      {row.object ? (
                        <MonsterField
                          path={[...path, "weight"]}
                          label="Вес способности"
                          numeric
                          min={0}
                          placeholder="Сервер: 1"
                        />
                      ) : (
                        <Alert>
                          <AlertTitle>Связь сохранена как ID</AlertTitle>
                          <AlertDescription>
                            Вес по умолчанию — 1, задержка задаётся каталогом.
                            Подбор заменит только ID; формат не будет превращён
                            в объект.
                          </AlertDescription>
                        </Alert>
                      )}
                      <MonsterAbilityDetail
                        id={link.id}
                        overrides={row.value}
                        path={row.object ? path : undefined}
                      />
                    </>
                  ) : (
                    <>
                      {record && (
                        <p className="text-sm text-muted-foreground">
                          {monsterText(record.attributes?.description) ||
                            monsterText(record.attributes?.tooltip) ||
                            "Описание отсутствует."}
                        </p>
                      )}
                      {record?.attributes?.modifiers !== undefined && (
                        <MonsterOriginal
                          value={record.attributes.modifiers}
                          title="Усиления из каталога"
                        />
                      )}
                      {row.object && (
                        <MonsterExtraFields
                          object={row.object}
                          known={["perk_id"]}
                          title="Переопределения перка"
                        />
                      )}
                    </>
                  )}
                  {row.supported && (
                    <MonsterOriginal
                      value={row.value}
                      title={
                        row.mode === "map"
                          ? `Запись словаря · ключ ${row.key}`
                          : "Сохранённая ссылка"
                      }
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
              table={field}
              title={
                selected
                  ? "Заменить связь"
                  : field === "abilities"
                    ? "Добавить способность"
                    : "Добавить перк"
              }
              occupied={occupied}
              onClose={() => setPicker(null)}
              onPick={(id) => {
                const source = nullList
                  ? { ...editor.attributes, [field]: [] }
                  : editor.attributes
                const next = selected
                  ? monsterChangeReferenceId(
                      source,
                      field,
                      selected,
                      idField,
                      id
                    )
                  : monsterAddReference(source, field, id)
                if (next !== source) editor.change([field], next[field])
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
              {field === "abilities" ? "Добавить способность" : "Добавить перк"}
            </Button>
          </div>
        </>
      )}
    </MonsterSection>
  )
}

export function FieldSetRow({ children }: { children: ReactNode }) {
  return (
    <FieldGroup className="min-w-0 gap-3 rounded-lg border p-3">
      {children}
    </FieldGroup>
  )
}

export function MonsterTotemAbility() {
  const editor = useMonsterEditor()
  const [picker, setPicker] = useState(false)
  const value = monsterValue(editor.attributes, ["ability"])
  const object = monsterObject(value)
  const id = monsterText(object?.ability_id)
  const idSupported =
    object?.ability_id === undefined ||
    object.ability_id === null ||
    typeof object.ability_id === "string" ||
    typeof object.ability_id === "number"
  return (
    <MonsterSection
      title="Способность тотема"
      description="У Totem используется одиночное поле ability, а не список abilities."
    >
      {(value !== undefined && value !== null && !object) || !idSupported ? (
        <MonsterUnsupported title="Нестандартное поле ability" value={value} />
      ) : (
        <>
          {value === null && (
            <FieldDescription>
              ability = null сохранено; выбор способности явно заменит его
              объектом связи.
            </FieldDescription>
          )}
          {id && (
            <>
              <MonsterLinkButton link={{ table: "abilities", id }} />
              <MonsterAbilityDetail id={id} overrides={value} />
            </>
          )}
          {!id && (
            <MonsterExtraFields
              object={value}
              known={["ability_id"]}
              title="Переопределения тотема без ID"
            />
          )}
          {picker && (
            <MonsterCatalogPicker
              table="abilities"
              title="Способность тотема"
              onClose={() => setPicker(false)}
              onPick={(nextId) => {
                const next =
                  typeof object?.ability_id === "string"
                    ? nextId
                    : Number(nextId)
                if (value === null)
                  editor.change(["ability"], { ability_id: next })
                else editor.change(["ability", "ability_id"], next)
              }}
            />
          )}
          <div className="flex">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={editor.disabled}
              onClick={() => setPicker(true)}
            >
              Выбрать способность
            </Button>
          </div>
        </>
      )}
    </MonsterSection>
  )
}

export { MonsterReferenceActions }
