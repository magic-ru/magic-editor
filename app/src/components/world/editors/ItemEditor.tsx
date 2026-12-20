import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ArrowUpRightIcon,
  ImageOffIcon,
  InfoIcon,
  RotateCwIcon,
} from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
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
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { graficUrl } from "@/lib/assets"
import { isAnimatedItemIcon, itemIconFile } from "@/lib/item-icon"
import { cn } from "@/lib/utils"
import type {
  EntityAttributes,
  EntityEditorProps,
} from "../entity-editor-types"
import {
  ItemChoiceList,
  ItemDescriptionField,
  ItemJsonField,
  ItemNumberField,
  ItemSelectField,
  ItemSwitchField,
  ItemTextField,
  type ItemFieldScope,
  type ItemIssueReporter,
} from "./item-editor-fields"
import {
  ITEM_CHARACTER_CLASSES,
  ITEM_CLASSES,
  ITEM_EQUIPMENT,
  ITEM_FIELD_LABELS,
  ITEM_READONLY_FIELDS,
  ITEM_SLOTS,
  itemDefaultSlots,
  itemFlag,
  itemNumber,
  itemObject,
  itemReferenceId,
  itemScalar,
  itemText,
  itemValue,
  sameItemValue,
  validateItem,
  withItemField,
} from "./item-editor-model"
import { ItemModifiers } from "./item-modifiers"
import { ItemRankRequirements } from "./item-rank-requirements"

const CORE_FIELDS = new Set(Object.keys(ITEM_FIELD_LABELS))
const READONLY_METADATA = new Set(["created", "last_updated"])
const GRID = "grid grid-cols-1 gap-4 @xl/item-editor:grid-cols-2"
const SECTION = "min-w-0 rounded-lg border p-4"
const CONSUMPTION_TYPES = [
  ["battle", "В бою (battle)"],
  ["global", "Глобальный (global)"],
  ["non-battle", "Вне боя (non-battle)"],
] as const
const ARMOR_TYPES = [
  ["light", "Лёгкая"],
  ["medium", "Средняя"],
  ["heavy", "Тяжёлая"],
] as const
const BIND_TARGETS = [
  ["", "Персонаж"],
  ["account", "Аккаунт"],
  ["clan", "Клан"],
] as const
const BIND_TYPES = [
  ["", "Без события привязки"],
  ["on_acquire", "При получении"],
  ["on_dress", "При надевании"],
  ["on_use", "При использовании"],
] as const
const DROP_TAGS = [
  ["", "Без метки"],
  ["pvp", "pvp"],
  ["tourney", "tourney"],
  ["1", "1"],
] as const

type ItemLocalIssue = {
  path: readonly string[]
  source: unknown
  message: string
}

function valueAt(
  attributes: EntityAttributes,
  effective: EntityAttributes,
  path: readonly string[]
): unknown {
  let value = itemValue(attributes, effective, path[0])
  for (const key of path.slice(1)) {
    const object = itemObject(value)
    value = object && Object.hasOwn(object, key) ? object[key] : undefined
  }
  return value
}

function ItemIconPreview({ icon, name }: { icon: unknown; name: string }) {
  const file = itemIconFile(icon)
  const [failedFile, setFailedFile] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  if (file && failedFile !== file) {
    return (
      <figure className="flex min-h-48 items-center justify-center rounded-lg border bg-muted/20 p-6">
        <img
          key={`${file}:${attempt}`}
          src={graficUrl(file)}
          alt={`Иконка: ${name || "предмет"}`}
          className="size-36 object-contain [image-rendering:pixelated]"
          onError={() => setFailedFile(file)}
        />
      </figure>
    )
  }
  const missing = file !== null
  const absent = icon == null || icon === ""
  return (
    <Empty className="min-h-48 border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ImageOffIcon />
        </EmptyMedia>
        <EmptyTitle>
          {missing
            ? "Файл иконки не найден"
            : absent
              ? "Иконка не задана"
              : "Предпросмотр недоступен"}
        </EmptyTitle>
        <EmptyDescription className="[overflow-wrap:anywhere]">
          {missing
            ? `Ожидается data/grafic/${file}.`
            : isAnimatedItemIcon(icon)
              ? "В исходнике задана SWF-анимация. Здесь отображаются настоящие PNG-иконки, а исходное значение сохраняется."
              : absent
                ? "Укажите путь к игровой PNG-иконке."
                : "Нужен путь grafic.itemicons.bitmaps.имя.png. Внешние URL не загружаются."}
        </EmptyDescription>
      </EmptyHeader>
      {missing && (
        <EmptyContent>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setAttempt((value) => value + 1)
              setFailedFile(null)
            }}
          >
            <RotateCwIcon data-icon="inline-start" />
            Повторить загрузку
          </Button>
        </EmptyContent>
      )}
    </Empty>
  )
}

export function ItemEditor(props: EntityEditorProps) {
  return (
    <ItemEditorBody
      key={`${props.table}:${props.record.id}:${props.record.revision}`}
      {...props}
    />
  )
}

function ItemEditorBody({
  record,
  attributes,
  effective,
  disabled,
  onChange,
  onNavigate,
  onValidationChange,
}: EntityEditorProps) {
  const [localIssues, setLocalIssues] = useState<
    Record<string, ItemLocalIssue>
  >({})
  const get = (field: string) => itemValue(attributes, effective, field)
  const errors = useMemo(
    () => validateItem(attributes, effective),
    [attributes, effective]
  )
  const activeLocalIssues = useMemo(
    () =>
      Object.values(localIssues).filter((issue) =>
        sameItemValue(valueAt(attributes, effective, issue.path), issue.source)
      ),
    [attributes, effective, localIssues]
  )
  const validationMessages = [
    ...new Set([
      ...Object.entries(errors).map(
        ([path, message]) =>
          `${Object.hasOwn(ITEM_FIELD_LABELS, path) ? ITEM_FIELD_LABELS[path] : path}: ${message}`
      ),
      ...activeLocalIssues.map(
        (issue) => `${issue.path.join(".")}: ${issue.message}`
      ),
    ]),
  ]
  const validationSignature = JSON.stringify([...validationMessages].sort())
  const validationCallback = useRef(onValidationChange)
  const validationEnabled = Boolean(onValidationChange)
  const reported = useRef<string | null>(null)
  useEffect(() => {
    validationCallback.current = onValidationChange
  }, [onValidationChange])
  useEffect(() => {
    if (!validationEnabled) {
      reported.current = null
      return
    }
    if (reported.current === validationSignature) return
    reported.current = validationSignature
    validationCallback.current?.(JSON.parse(validationSignature) as string[])
  }, [validationEnabled, validationSignature])
  const onIssueChange: ItemIssueReporter = useCallback(
    (path, source, message, editorId) => {
      const key = JSON.stringify([path, editorId])
      setLocalIssues((previous) => {
        if (message === null) {
          if (!Object.hasOwn(previous, key)) return previous
          const next = { ...previous }
          delete next[key]
          return next
        }
        if (
          previous[key]?.message === message &&
          sameItemValue(previous[key].source, source)
        )
          return previous
        return { ...previous, [key]: { path, source, message } }
      })
    },
    []
  )
  const scope = (field: string): ItemFieldScope => ({
    path: [field],
    value: get(field),
    disabled,
    error: Object.hasOwn(errors, field) ? errors[field] : undefined,
    onIssueChange,
    onValueChange: (value) => {
      if (!disabled) onChange(withItemField(attributes, field, value))
    },
  })
  const name = itemText(get("name")) || record.name
  const classCode = itemText(get("class"))
  const slots = get("allowed_slots")
  const automaticSlots = itemDefaultSlots(get("equipment_type"))
  const explicitSlots = Array.isArray(slots)
  const abilityId = itemReferenceId(get("ability_id"))
  const technicalFields = Object.keys(attributes)
    .filter((key) => !CORE_FIELDS.has(key) && !ITEM_READONLY_FIELDS.has(key))
    .sort()
  const testValue = get("test")
  const testActive = testValue != null && testValue !== "" && testValue !== " "
  const apply = (field: string, value: unknown) => {
    if (!disabled) onChange(withItemField(attributes, field, value))
  }
  return (
    <div className="@container/item-editor mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-5">
      <FieldGroup className="grid grid-cols-1 gap-5 @xl/item-editor:grid-cols-[14rem_minmax(0,1fr)]">
        <FieldSet className="min-w-0">
          <FieldLegend variant="label">Иконка предмета</FieldLegend>
          <ItemIconPreview icon={get("icon")} name={name} />
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">
              {Object.hasOwn(ITEM_CLASSES, classCode)
                ? ITEM_CLASSES[classCode]
                : classCode || "Предмет"}
            </Badge>
            {itemNumber(get("quality")) !== null && (
              <Badge variant="outline">
                Качество {itemText(get("quality"))}
              </Badge>
            )}
            {itemFlag(get("stackable")) && (
              <Badge variant="outline">Стопка</Badge>
            )}
            {testActive && <Badge variant="secondary">Тестовый</Badge>}
          </div>
        </FieldSet>
        <FieldSet className="min-w-0">
          <FieldLegend>Название и описание</FieldLegend>
          <FieldGroup>
            <ItemTextField
              {...scope("name")}
              label="Название"
              nullable={false}
            />
            <ItemDescriptionField
              {...scope("description")}
              label="Описание для игрока"
            />
            <ItemTextField
              {...scope("icon")}
              label="Путь к иконке"
              placeholder="grafic.itemicons.bitmaps.woodenstick.png"
              description={
                itemIconFile(get("icon")) ??
                "Игровые PNG из itemicons/bitmaps; модель предмета не используется вместо иконки."
              }
            />
          </FieldGroup>
        </FieldSet>
      </FieldGroup>

      {validationMessages.length > 0 && (
        <Alert variant="destructive">
          <InfoIcon />
          <AlertTitle>Есть ошибки в полях предмета</AlertTitle>
          <AlertDescription>
            <ul className="ml-4 flex list-disc flex-col gap-1 [overflow-wrap:anywhere]">
              {validationMessages.slice(0, 5).map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
            {validationMessages.length > 5 && (
              <p>Ещё ошибок: {validationMessages.length - 5}.</p>
            )}
          </AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="properties">
        <div className="max-w-full overflow-x-auto pb-1">
          <TabsList
            className="w-max min-w-full"
            aria-label="Разделы карточки предмета"
          >
            <TabsTrigger value="properties">Свойства</TabsTrigger>
            <TabsTrigger value="requirements">Требования и слоты</TabsTrigger>
            <TabsTrigger value="modifiers">Модификаторы</TabsTrigger>
            <TabsTrigger value="technical">Технические поля</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent
          value="properties"
          forceMount
          className="pt-3 data-[state=inactive]:hidden"
        >
          <FieldGroup className={GRID}>
            <FieldSet className={SECTION}>
              <FieldLegend>Качество и уровни</FieldLegend>
              <FieldGroup>
                <ItemNumberField
                  {...scope("quality")}
                  label="Качество"
                  description="Числовой параметр, включая дробные значения (например, 3.55), не список редкости."
                />
                <FieldGroup className={GRID}>
                  <ItemNumberField
                    {...scope("default_level")}
                    label="Начальный уровень"
                  />
                  <ItemNumberField
                    {...scope("max_level")}
                    label="Максимальный уровень"
                  />
                </FieldGroup>
                <ItemSwitchField
                  {...scope("auto_level")}
                  label="Автоматический уровень"
                  description="Подстраивается под уровень персонажа, не выше max_level. Исходные null и числовые строки сохраняются до редактирования."
                />
              </FieldGroup>
            </FieldSet>

            <FieldSet className={SECTION}>
              <FieldLegend>Вес и использование</FieldLegend>
              <FieldGroup>
                <ItemNumberField
                  {...scope("weight")}
                  label="Вес"
                  description="Вес шаблона. FG::Item::_new назначает игровой вес по equipment_type независимо от этого поля; при отсутствующем типе — 1."
                />
                <ItemSwitchField
                  {...scope("stackable")}
                  label="Складывается в стопку"
                />
                <ItemSelectField
                  {...scope("consument_type")}
                  label="Тип использования"
                  options={CONSUMPTION_TYPES}
                  description="Сохранённый код режима использования; при null сервер использует battle."
                />
                <ItemSelectField
                  {...scope("dropable")}
                  label="Метка выпадения"
                  options={DROP_TAGS}
                  description="В исходных данных это строка (pvp, tourney, 1), а не переключатель. Используется dropable, не droppable."
                />
              </FieldGroup>
            </FieldSet>

            <FieldSet className={SECTION}>
              <FieldLegend>Привязка и срок</FieldLegend>
              <FieldGroup>
                <ItemSelectField
                  {...scope("bind_type")}
                  label="Когда привязывать"
                  options={BIND_TYPES}
                />
                <ItemSelectField
                  {...scope("bind_target")}
                  label="Кому привязывать"
                  options={BIND_TARGETS}
                  description="Пустой код / null — персонажу; account — аккаунту; clan — клану."
                />
                <ItemTextField
                  {...scope("bound_to")}
                  label="Значение привязки"
                  description="UID персонажа, логин аккаунта или ID клана; формат зависит от bind_target."
                />
                <ItemNumberField
                  {...scope("expire_time")}
                  label="Срок существования, сек."
                  description="Для шаблона Item это длительность, не дата. При создании CharItem сервер прибавляет её к текущему времени; для Gift она переносится в param.gift_expire_time."
                />
              </FieldGroup>
            </FieldSet>

            <FieldSet className={SECTION}>
              <FieldLegend>Модели и категории</FieldLegend>
              <FieldGroup>
                <ItemTextField {...scope("model")} label="Модель предмета" />
                <ItemTextField
                  {...scope("avatar_model")}
                  label="Модель на персонаже"
                />
                <ItemTextField
                  {...scope("color")}
                  label="Цвет / код оттенка"
                  description="Сохраняется исходный код: например, 0x000000, violet или другое значение. Это не только HEX-цвет."
                />
                <ItemTextField
                  {...scope("item_group")}
                  label="Группа в редакторе"
                  description="item_group · строковая категория, используемая только редактором."
                />
              </FieldGroup>
            </FieldSet>

            <FieldSet className={cn(SECTION, "@xl/item-editor:col-span-2")}>
              <FieldLegend>Цена и группа предмета</FieldLegend>
              <FieldGroup className={GRID}>
                <ItemNumberField
                  {...scope("override_price")}
                  label="Цена вместо расчётной"
                  description="null — сервер рассчитывает цену; явный 0 сохраняется как 0."
                />
                <ItemTextField
                  {...scope("shop_type")}
                  label="Категория магазина"
                />
                <ItemTextField
                  {...scope("group")}
                  label="Группа предмета"
                  description="group · строка для тира, комплекта и других групп. Это не ID loot_groups или item_sets; переход не создаётся."
                />
              </FieldGroup>
            </FieldSet>
          </FieldGroup>
        </TabsContent>

        <TabsContent
          value="requirements"
          forceMount
          className="pt-3 data-[state=inactive]:hidden"
        >
          <FieldGroup className={GRID}>
            <FieldSet className={SECTION}>
              <FieldLegend>Требования персонажа</FieldLegend>
              <FieldGroup>
                <ItemNumberField
                  {...scope("req_level")}
                  label="Требуемый уровень"
                />
                <ItemChoiceList
                  {...scope("req_class")}
                  label="Допущенные классы"
                  choices={ITEM_CHARACTER_CLASSES}
                  description="req_class · массив кодов. Пустой массив или null не ограничивает выбор класса."
                />
                <details>
                  <summary className="cursor-pointer text-sm text-muted-foreground">
                    Исходный массив требований к классу
                  </summary>
                  <FieldGroup className="pt-3">
                    <ItemJsonField {...scope("req_class")} label="req_class" />
                  </FieldGroup>
                </details>
              </FieldGroup>
            </FieldSet>

            <FieldSet className={SECTION}>
              <FieldLegend>Экипировка и слоты</FieldLegend>
              <FieldGroup>
                <ItemSelectField
                  {...scope("equipment_type")}
                  label="Тип экипировки"
                  options={ITEM_EQUIPMENT}
                />
                <ItemSelectField
                  {...scope("armor_type")}
                  label="Тип брони"
                  options={ARMOR_TYPES}
                />
                {itemScalar(slots) ? (
                  <FieldGroup>
                    <FieldDescription>
                      allowed_slots не является массивом или объектом. FG::Item
                      выводит слоты из типа экипировки:
                    </FieldDescription>
                    <div className="flex flex-wrap gap-2">
                      {automaticSlots.length ? (
                        automaticSlots.map((slot) => (
                          <Badge key={slot} variant="outline">
                            {ITEM_SLOTS.find(([code]) => code === slot)?.[1] ??
                              (slot || "Пустой код")}
                          </Badge>
                        ))
                      ) : (
                        <Badge variant="outline">Тип не задан</Badge>
                      )}
                    </div>
                    <Field>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-fit"
                        disabled={disabled}
                        onClick={() => apply("allowed_slots", automaticSlots)}
                      >
                        Задать слоты вручную
                      </Button>
                    </Field>
                  </FieldGroup>
                ) : (
                  <ItemChoiceList
                    {...scope("allowed_slots")}
                    label="Разрешённые слоты"
                    choices={ITEM_SLOTS}
                    description="Явный массив allowed_slots; неизвестные элементы сохраняются."
                  />
                )}
                {explicitSlots && (
                  <Field>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-fit"
                      disabled={disabled}
                      onClick={() => apply("allowed_slots", null)}
                    >
                      Вернуть автоматические слоты
                    </Button>
                  </Field>
                )}
                <details>
                  <summary className="cursor-pointer text-sm text-muted-foreground">
                    Исходное значение allowed_slots
                  </summary>
                  <FieldGroup className="pt-3">
                    <ItemJsonField
                      {...scope("allowed_slots")}
                      label="allowed_slots"
                    />
                  </FieldGroup>
                </details>
              </FieldGroup>
            </FieldSet>

            <FieldSet className={SECTION}>
              <FieldLegend>Требования к рангам</FieldLegend>
              <FieldDescription>
                req_rank: код ранга → требуемая ступень. Переходы ведут в
                таблицу ranks.
              </FieldDescription>
              <ItemRankRequirements
                {...scope("req_rank")}
                errors={errors}
                onNavigate={onNavigate}
              />
            </FieldSet>

            <FieldSet className={SECTION}>
              <FieldLegend>Связанная способность</FieldLegend>
              <FieldGroup>
                <ItemNumberField
                  {...scope("ability_id")}
                  label="ID способности"
                  description="FG::Item загружает способность из abilities по ability_id."
                />
                <Field>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-fit"
                    disabled={abilityId === null}
                    onClick={() => {
                      if (abilityId !== null)
                        onNavigate({ table: "abilities", id: abilityId })
                    }}
                  >
                    <ArrowUpRightIcon data-icon="inline-start" />
                    Открыть способность
                  </Button>
                </Field>
              </FieldGroup>
            </FieldSet>
          </FieldGroup>
        </TabsContent>

        <TabsContent
          value="modifiers"
          forceMount
          className="pt-3 data-[state=inactive]:hidden"
        >
          <FieldGroup>
            <FieldSet className={SECTION}>
              <FieldLegend>Генерация характеристик</FieldLegend>
              <FieldGroup className={GRID}>
                <ItemNumberField
                  {...scope("mod_seed")}
                  label="Параметр генерации (mod_seed)"
                  description="Исходный числовой параметр схемы; значение по умолчанию в Item.pm — 25."
                />
                <ItemNumberField
                  {...scope("pool")}
                  label="Пул генерации"
                  description="pool · размер пула для автоматической генерации."
                />
              </FieldGroup>
            </FieldSet>
            <FieldSet className={SECTION}>
              <FieldLegend>Характеристики предмета</FieldLegend>
              <FieldDescription>
                Редактируется реальная ветка modifiers: строки, вложенные
                источники и неизвестные ключи не теряются.
              </FieldDescription>
              <ItemModifiers {...scope("modifiers")} errors={errors} />
            </FieldSet>
          </FieldGroup>
        </TabsContent>

        <TabsContent
          value="technical"
          forceMount
          className="pt-3 data-[state=inactive]:hidden"
        >
          <FieldGroup>
            <Alert>
              <InfoIcon />
              <AlertTitle>Поля подтипа и исходные данные</AlertTitle>
              <AlertDescription>
                Сложные структуры редактируются отдельно. Изменения сохраняет
                общая панель карточки; неприкосновенные поля и значения из
                колонок не добавляются в JSON автоматически.
              </AlertDescription>
            </Alert>
            <FieldSet className={SECTION}>
              <FieldLegend>Идентификация · только чтение</FieldLegend>
              <FieldGroup className="grid grid-cols-1 gap-4 @xl/item-editor:grid-cols-3">
                {[
                  ["item_id", "ID предмета"],
                  ["class", "Игровой класс"],
                  ["schema", "Схема"],
                ].map(([field, label]) => (
                  <Field key={field}>
                    <FieldLabel>{label}</FieldLabel>
                    <Input
                      readOnly
                      aria-label={label}
                      value={
                        itemText(get(field)) ||
                        (field === "item_id" ? record.id : "")
                      }
                    />
                  </Field>
                ))}
              </FieldGroup>
            </FieldSet>
            <FieldSet className={SECTION}>
              <FieldLegend>Специальные параметры</FieldLegend>
              <FieldGroup className={GRID}>
                <ItemNumberField
                  {...scope("crystal")}
                  label="Тип кристалла (crystal)"
                  description="В данных есть 0, 1 и 2. Значение не подменяется простым переключателем."
                />
                <ItemSwitchField
                  {...scope("level_overmax")}
                  label="Уровень сверх максимума"
                  description="level_overmax · дополнительное поле кристаллов."
                />
                <ItemTextField
                  {...scope("test")}
                  label="Метка тестового предмета"
                  description="В Item.pm любое значение, кроме пустой строки или одиночного пробела, помечает предмет тестовым. null не меняется самопроизвольно."
                />
              </FieldGroup>
            </FieldSet>
            <details>
              <summary className="cursor-pointer text-sm">
                Параметры подтипа · param
              </summary>
              <FieldGroup className="pt-4">
                <ItemJsonField
                  {...scope("param")}
                  label="Параметры подтипа (param)"
                  description="У разных подтипов здесь эффекты, координаты, репутация и другие структуры. Они не интерпретируются как универсальные характеристики."
                />
              </FieldGroup>
            </details>
            <details>
              <summary className="cursor-pointer text-sm">
                Срабатывания · procs
              </summary>
              <FieldGroup className="pt-4">
                <ItemJsonField
                  {...scope("procs")}
                  label="Срабатывания (procs)"
                  description="Каноническая структура ID срабатывания → модификаторы. Автоматическое создание структуры не выполняется."
                />
              </FieldGroup>
            </details>
            <details>
              <summary className="cursor-pointer text-sm">
                Полная структура модификаторов
              </summary>
              <FieldGroup className="pt-4">
                <ItemJsonField {...scope("modifiers")} label="modifiers" />
              </FieldGroup>
            </details>
            <details>
              <summary className="cursor-pointer text-sm">
                Другие сохранённые поля ({technicalFields.length})
              </summary>
              <FieldGroup className="pt-4">
                {technicalFields.map((field) => (
                  <ItemJsonField
                    key={field}
                    {...scope(field)}
                    disabled={disabled || READONLY_METADATA.has(field)}
                    label={field}
                    description={
                      READONLY_METADATA.has(field)
                        ? "Служебная метка · только чтение."
                        : "Дополнительное поле из attributes. Его исходный JSON-тип сохраняется."
                    }
                  />
                ))}
              </FieldGroup>
            </details>
          </FieldGroup>
        </TabsContent>
      </Tabs>
    </div>
  )
}
