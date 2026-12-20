import { useEffect, useMemo, useRef, useState } from "react"
import { CircleHelp, Plus, Shield, Skull, Swords, Trash2 } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { EntityEditorProps } from "@/components/world/entity-editor-types"
import {
  MonsterReferenceList,
  MonsterTotemAbility,
} from "./monster-editor-abilities"
import {
  MonsterCatalogPicker,
  MonsterEditorContext,
  MonsterExtraFields,
  MonsterField,
  MonsterFlag,
  MonsterLinkButton,
  MonsterLookupStatus,
  MonsterSection,
  MonsterSelectField,
  MonsterSprite,
  MonsterUnsupported,
  useMonsterEditor,
} from "./monster-editor-controls"
import { monsterLinkKey, useMonsterRecords } from "./monster-editor-lookups"
import { MonsterLootEditor } from "./monster-editor-loot"
import {
  MONSTER_EDITABLE_STATS,
  MONSTER_STAT_LABELS,
  monsterBaseStats,
  monsterColumn,
  monsterHas,
  monsterLinks,
  monsterNestedLinks,
  monsterNumber,
  monsterObject,
  monsterRewardPreview,
  monsterText,
  monsterValidation,
  withMonsterValue,
  withoutMonsterValue,
} from "./monster-editor-model"

const POWER_LABELS: Record<string, string> = {
  minion: "Миньон",
  normal: "Обычный",
  rare: "Редкий",
  elite: "Элитный",
  miniboss: "Мини-босс",
  boss: "Босс",
  weak: "Слабый",
  normal_unmod: "Обычный (без усиления)",
  fat_boss: "Мощный босс",
  small: "Малый",
  ny_mobs: "Новогодний",
}
const powerLabel = (power: string) =>
  monsterHas(POWER_LABELS, power) ? POWER_LABELS[power] : power
const AI_OPTIONS = [
  "Aggressive",
  "Furious",
  "Sniper",
  "TempRandom",
  "TempFurious",
  "Tempai",
  "TempClosest",
  "TempClosestAK",
  "Turret",
  "MelkotepMine",
  "Support",
]
const AI_DESCRIPTIONS: Record<string, string> = {
  Aggressive:
    "Ближайшая доступная цель, без памяти. Способности проверяются по убыванию веса, а не по случайному проценту.",
  Furious:
    "Сближается с ближайшей целью, запоминает её на один ход. Выбирает подходящую способность по весу.",
  Sniper:
    "Выходит на дистанцию атаки, выбирает подходящую способность по весу; после атаки может отступать.",
  TempRandom:
    "Запоминает случайную цель; при недоступности или большой дистанции переключается на ближайшую. view_dist участвует в этом выборе.",
  Turret:
    "Не перемещается: выбирает доступную способность по весу и стреляет в ближайшую цель.",
  Support:
    "Двигается к ближайшему союзнику и использует доступные дружественные способности по весу.",
}

const KNOWN_MONSTER_FIELDS = [
  "monster_id",
  "class",
  "schema",
  "name",
  "model",
  "avatar",
  "gender",
  "trait_type",
  "trait_power",
  "trait_stat",
  "default_level",
  "quality",
  "exp_mod",
  "loot_mod",
  "kill_number",
  "stats",
  "ai",
  "abilities",
  "perks",
  "loot_groups",
  "agro_attack",
  "agro_warn",
  "no_turn",
  "no_lockdown",
  "no_lockdown_stop",
  "lockdown_immune",
]
const KNOWN_TOTEM_FIELDS = [
  "monster_id",
  "class",
  "schema",
  "name",
  "model",
  "stats",
  "ability",
  "no_turn",
  "no_lockdown",
  "no_lockdown_stop",
  "lockdown_immune",
]

export function MonsterEditor(props: EntityEditorProps) {
  const { table, record } = props
  const contextKey = `${table}/${record.id}/${record.revision}`
  return <MonsterEditorContent key={contextKey} {...props} />
}

function MonsterEditorContent(props: EntityEditorProps) {
  const {
    attributes,
    effective,
    disabled,
    table,
    record,
    onChange,
    onValidationChange,
  } = props
  const contextKey = `${table}/${record.id}/${record.revision}`
  const schema = monsterText(monsterColumn(attributes, effective, "schema"))
  const totem =
    schema === "Totem" ||
    monsterColumn(attributes, effective, "class") === "Totem"
  const directLinks = useMemo(() => monsterLinks(attributes), [attributes])
  const direct = useMonsterRecords(directLinks, contextKey)
  const secondaryLinks = useMemo(
    () =>
      Object.values(direct.records)
        .flatMap((related) => monsterNestedLinks(related.attributes))
        .filter((link) => !direct.records[monsterLinkKey(link)]),
    [direct.records]
  )
  const secondary = useMonsterRecords(secondaryLinks, contextKey)
  const errors = useMemo(
    () => monsterValidation(attributes, totem),
    [attributes, totem]
  )
  const validationKey = JSON.stringify(errors)
  const validationCallback = useRef(onValidationChange)
  const lastValidation = useRef<{ context: string; errors: string } | null>(
    null
  )
  useEffect(() => {
    validationCallback.current = onValidationChange
    if (!onValidationChange) lastValidation.current = null
  }, [onValidationChange])
  useEffect(() => {
    if (
      lastValidation.current?.context === contextKey &&
      lastValidation.current.errors === validationKey
    )
      return
    if (!validationCallback.current) return
    lastValidation.current = { context: contextKey, errors: validationKey }
    validationCallback.current(JSON.parse(validationKey) as string[])
  }, [contextKey, validationKey, onValidationChange])
  const editor = useMemo(
    () => ({
      attributes,
      effective,
      disabled,
      onNavigate: props.onNavigate,
      change: (path: (string | number)[], value: unknown) => {
        if (!disabled) {
          const next = withMonsterValue(attributes, path, value)
          if (next !== attributes) onChange(next)
        }
      },
      remove: (path: (string | number)[]) => {
        if (!disabled) {
          const next = withoutMonsterValue(attributes, path)
          if (next !== attributes) onChange(next)
        }
      },
      records: { ...direct.records, ...secondary.records },
      lookupErrors: { ...direct.errors, ...secondary.errors },
      lookupBusy: direct.busy || secondary.busy,
    }),
    [
      attributes,
      effective,
      disabled,
      props.onNavigate,
      onChange,
      direct,
      secondary,
    ]
  )
  const name =
    monsterText(monsterColumn(attributes, effective, "name")) ||
    (!monsterHas(attributes, "name") && record.name) ||
    `Монстр #${record.id}`
  const model = monsterText(attributes.model)
  const baseStats = totem ? null : monsterBaseStats(attributes, effective)
  const level = monsterNumber(attributes.default_level)
  return (
    <MonsterEditorContext.Provider value={editor}>
      <div className="@container/monster-editor flex max-w-full min-w-0 flex-col gap-5 [overflow-wrap:anywhere]">
        <div className="grid min-w-0 grid-cols-1 gap-5 @2xl/monster-editor:grid-cols-[minmax(0,1fr)_13rem]">
          <FieldGroup>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">
                <Skull data-icon="inline-start" />
                Монстр #{record.id}
              </Badge>
              {level !== null && (
                <Badge variant="secondary">Уровень {level}</Badge>
              )}
              {monsterText(attributes.trait_power) && (
                <Badge
                  variant="secondary"
                  className="max-w-full"
                  title={monsterText(attributes.trait_power)}
                >
                  <span className="truncate">
                    {powerLabel(monsterText(attributes.trait_power))}
                  </span>
                </Badge>
              )}
              {disabled && <Badge variant="outline">Только просмотр</Badge>}
            </div>
            <FieldGroup className="grid grid-cols-1 gap-3 @lg/monster-editor:grid-cols-3">
              <MonsterField
                path={["monster_id"]}
                label="ID прототипа"
                column
                readOnly
              />
              <MonsterField
                path={["class"]}
                label="Игровой класс"
                column
                readOnly
              />
              <MonsterField path={["schema"]} label="Схема" column readOnly />
            </FieldGroup>
            <MonsterField path={["name"]} label="Название монстра" column />
          </FieldGroup>
          <MonsterSprite key={record.id} model={model} name={name} />
        </div>
        {errors.length > 0 && (
          <Alert variant="destructive">
            <CircleHelp />
            <AlertTitle>Проверьте значения перед сохранением</AlertTitle>
            <AlertDescription>
              <ul className="flex list-inside list-disc flex-col gap-1">
                {errors.slice(0, 5).map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
              {errors.length > 5 && <p>Ещё ошибок: {errors.length - 5}.</p>}
            </AlertDescription>
          </Alert>
        )}
        <Tabs defaultValue="combat" className="min-w-0">
          <div className="max-w-full overflow-x-auto pb-1">
            <TabsList variant="line">
              <TabsTrigger value="combat">
                <Swords data-icon="inline-start" />
                Характеристики
              </TabsTrigger>
              <TabsTrigger value="appearance">Модель и поведение</TabsTrigger>
              <TabsTrigger value="abilities">Способности и перки</TabsTrigger>
              <TabsTrigger value="loot">Награды и лут</TabsTrigger>
              <TabsTrigger value="relations">Связи и параметры</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="combat" className="pt-4">
            <FieldGroup>
              {!totem && (
                <MonsterSection
                  title="Уровень и качество"
                  description="Это настройки прототипа. Боевая версия получает фактический уровень при создании сервером."
                >
                  <FieldGroup className="grid grid-cols-1 gap-3 @sm/monster-editor:grid-cols-2">
                    <MonsterField
                      path={["default_level"]}
                      label="Уровень по умолчанию"
                      numeric
                      integer
                      min={1}
                      placeholder="Схема: 1"
                    />
                    <MonsterField
                      path={["quality"]}
                      label="Качество"
                      numeric
                      min={0}
                      placeholder="Схема: 0"
                      help="Влияет на бюджет усилений склонностей и базовый урон; это не редкость модели."
                    />
                  </FieldGroup>
                </MonsterSection>
              )}
              <MonsterCombatStats baseStats={baseStats} totem={totem} />
              {!totem && <MonsterTraitEditor />}
            </FieldGroup>
          </TabsContent>
          <TabsContent value="appearance" className="pt-4">
            <FieldGroup>
              <MonsterAppearance totem={totem} />
              <MonsterBehavior totem={totem} />
            </FieldGroup>
          </TabsContent>
          <TabsContent value="abilities" className="pt-4">
            <FieldGroup>
              {totem ? (
                <MonsterTotemAbility />
              ) : (
                <>
                  <MonsterReferenceList field="abilities" />
                  <MonsterReferenceList field="perks" />
                </>
              )}
            </FieldGroup>
          </TabsContent>
          <TabsContent value="loot" className="pt-4">
            <FieldGroup>
              {totem ? (
                <Alert>
                  <AlertTitle>Схема Totem</AlertTitle>
                  <AlertDescription>
                    В ней не определены награды Monster. Существующие
                    нестандартные поля сохранены в разделе параметров.
                  </AlertDescription>
                </Alert>
              ) : (
                <>
                  <MonsterRewards />
                  <MonsterLootEditor />
                </>
              )}
            </FieldGroup>
          </TabsContent>
          <TabsContent value="relations" className="pt-4">
            <FieldGroup>
              <MonsterRelations links={directLinks} />
              <MonsterSection
                title="Дополнительные данные"
                description="Нестандартные поля не удаляются и не переименовываются. Существующие ключи верхнего уровня сохраняются: сервер запрещает их удаление."
              >
                <MonsterExtraFields
                  object={attributes}
                  known={totem ? KNOWN_TOTEM_FIELDS : KNOWN_MONSTER_FIELDS}
                  title="Поля вне игрового редактора"
                />
              </MonsterSection>
            </FieldGroup>
          </TabsContent>
        </Tabs>
      </div>
    </MonsterEditorContext.Provider>
  )
}

function MonsterCombatStats({
  baseStats,
  totem,
}: {
  baseStats: ReturnType<typeof monsterBaseStats>
  totem: boolean
}) {
  const editor = useMonsterEditor()
  const stats = monsterObject(editor.attributes.stats)
  return (
    <MonsterSection
      title="Боевые характеристики"
      description="Редактируются реальные значения внутри stats. HP, основные характеристики и базовый урон сервер обычно вычисляет; отдельное поле hp в корне прототипа не создаётся."
    >
      {totem && (
        <FieldDescription>
          Totem принудительно использует HP = 1, ОД = 0, ОП = 0 и максимум
          ярости = 0. Сохранённые лимиты ниже показаны только для просмотра.
        </FieldDescription>
      )}
      {stats ? (
        <>
          <FieldGroup className="grid grid-cols-1 gap-3 @sm/monster-editor:grid-cols-2">
            <MonsterField
              path={["stats", "max_ap"]}
              label="Очки действия (ОД)"
              numeric
              min={0}
              readOnly={totem}
              help="Лимит ОД за ход · stats.max_ap"
            />
            <MonsterField
              path={["stats", "max_mp"]}
              label="Очки перемещения (ОП)"
              numeric
              min={0}
              readOnly={totem}
              help="Лимит перемещения · stats.max_mp"
            />
            {monsterHas(stats, "max_rage") && (
              <MonsterField
                path={["stats", "max_rage"]}
                label="Максимум ярости"
                numeric
                min={0}
                readOnly={totem}
              />
            )}
          </FieldGroup>
          {Object.keys(stats).some(
            (key) => key === "damage_mod" || key === "damage_seed"
          ) && (
            <MonsterSection title="Дополнительные сохранённые stats">
              <FieldGroup className="grid grid-cols-1 gap-3 @sm/monster-editor:grid-cols-2">
                {Object.keys(stats)
                  .filter(
                    (key) => key === "damage_mod" || key === "damage_seed"
                  )
                  .map((key) => (
                    <MonsterField
                      key={key}
                      path={["stats", key]}
                      label={MONSTER_STAT_LABELS[key]}
                      numeric
                      min={0}
                    />
                  ))}
              </FieldGroup>
            </MonsterSection>
          )}
          <MonsterExtraFields
            object={stats}
            known={MONSTER_EDITABLE_STATS}
            title="Вычисляемые, текущие и нестандартные stats"
          />
        </>
      ) : editor.attributes.stats === undefined ? (
        <Alert>
          <AlertTitle>stats не задан</AlertTitle>
          <AlertDescription>
            {totem
              ? "Лимиты задаются сервером; stats не создаётся автоматически."
              : "Можно задать подтверждённые лимиты ОД и ОП; отсутствующие значения не записываются до изменения поля."}
          </AlertDescription>
          {!totem && (
            <FieldGroup className="mt-3 grid grid-cols-1 gap-3 @sm/monster-editor:grid-cols-2">
              <MonsterField
                path={["stats", "max_ap"]}
                label="Очки действия (ОД)"
                numeric
                min={0}
                placeholder="Схема: 5"
              />
              <MonsterField
                path={["stats", "max_mp"]}
                label="Очки перемещения (ОП)"
                numeric
                min={0}
                placeholder="Схема: 4"
              />
            </FieldGroup>
          )}
        </Alert>
      ) : (
        <MonsterUnsupported
          title="stats: нестандартная структура"
          value={editor.attributes.stats}
        />
      )}
      {baseStats && <FieldSetBaseStats values={baseStats} />}
    </MonsterSection>
  )
}

function FieldSetBaseStats({
  values,
}: {
  values: NonNullable<ReturnType<typeof monsterBaseStats>>
}) {
  return (
    <MonsterSection
      title="База до склонностей и перков"
      description="Справочный расчёт из Mob.pm / Monster.pm и подклассов. Это не итоговая статистика боя: случайная склонность, перки, модификаторы и уровень спавна могут изменить её."
    >
      <dl className="grid grid-cols-2 gap-3 @xl/monster-editor:grid-cols-4">
        {Object.entries(values)
          .filter(([key]) => key !== "level")
          .map(([key, value]) => (
            <div
              key={key}
              className="flex flex-col gap-1 rounded-md border p-3"
            >
              <dt className="text-xs text-muted-foreground">
                {MONSTER_STAT_LABELS[key] ?? key}
              </dt>
              <dd className="text-lg font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
      </dl>
    </MonsterSection>
  )
}

function MonsterTraitEditor() {
  const editor = useMonsterEditor()
  const [picker, setPicker] = useState<"power" | "stat" | null>(null)
  const power = monsterText(editor.attributes.trait_power)
  const powerSupported =
    editor.attributes.trait_power === undefined ||
    editor.attributes.trait_power === null ||
    typeof editor.attributes.trait_power === "string"
  const traits = monsterObject(editor.attributes.trait_stat)
  return (
    <MonsterSection
      title="Сила и склонности"
      description="trait_power применяется постоянно; из trait_stat сервер выбирает одну склонность по весам. Веса — относительные значения, не проценты."
    >
      <Field>
        <FieldLabel>Склонность силы · trait_power</FieldLabel>
        <div className="flex flex-wrap items-center gap-2">
          {power ? (
            <MonsterLinkButton
              link={{ table: "traits", id: power }}
              label={
                monsterHas(POWER_LABELS, power)
                  ? `${powerLabel(power)} · ${power}`
                  : power
              }
            />
          ) : (
            <Badge variant="outline">
              {editor.attributes.trait_power === null
                ? "null — сохранён"
                : "Не задана"}
            </Badge>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={editor.disabled || !powerSupported}
            onClick={() => setPicker("power")}
          >
            Выбрать склонность
          </Button>
        </div>
        {power && <MonsterLookupStatus link={{ table: "traits", id: power }} />}
        {!powerSupported && (
          <MonsterUnsupported
            title="trait_power: нестандартный формат"
            value={editor.attributes.trait_power}
          />
        )}
      </Field>
      {traits ? (
        <FieldGroup>
          {Object.entries(traits).map(([id, value]) => (
            <FieldGroup key={id} className="rounded-lg border p-3">
              <div className="flex items-center justify-between gap-2">
                <MonsterLinkButton link={{ table: "traits", id }} />
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={editor.disabled}
                  onClick={() => editor.remove(["trait_stat", id])}
                  aria-label={`Удалить склонность ${id}`}
                >
                  <Trash2 data-icon="inline-start" />
                </Button>
              </div>
              <MonsterField
                path={["trait_stat", id]}
                label="Вес склонности"
                numeric
                min={0}
              />
              <MonsterTraitEffects id={id} />
              {typeof value !== "string" &&
                typeof value !== "number" &&
                value !== null && (
                  <FieldDescription>
                    Нестандартный вес сохраняется без преобразования.
                  </FieldDescription>
                )}
            </FieldGroup>
          ))}
        </FieldGroup>
      ) : editor.attributes.trait_stat !== undefined ? (
        <MonsterUnsupported
          title="trait_stat: нестандартный формат"
          value={editor.attributes.trait_stat}
        />
      ) : (
        <FieldDescription>Случайные склонности не заданы.</FieldDescription>
      )}
      {traits && !Object.keys(traits).length && (
        <FieldDescription>Список случайных склонностей пуст.</FieldDescription>
      )}
      {power && <MonsterTraitEffects id={power} />}
      {picker && (
        <MonsterCatalogPicker
          key={picker}
          table="traits"
          title={
            picker === "power" ? "Склонность силы" : "Случайная склонность"
          }
          occupied={picker === "stat" ? Object.keys(traits ?? {}) : []}
          onClose={() => setPicker(null)}
          onPick={(id) =>
            editor.change(
              picker === "power" ? ["trait_power"] : ["trait_stat", id],
              picker === "power" ? id : 1
            )
          }
        />
      )}
      <div className="flex">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={
            editor.disabled ||
            (editor.attributes.trait_stat !== undefined && !traits)
          }
          onClick={() => setPicker("stat")}
        >
          <Plus data-icon="inline-start" />
          Добавить случайную склонность
        </Button>
      </div>
    </MonsterSection>
  )
}

function MonsterTraitEffects({ id }: { id: string }) {
  const editor = useMonsterEditor()
  const attrs =
    editor.records[monsterLinkKey({ table: "traits", id })]?.attributes
  if (!attrs) return null
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground">
        Влияние склонности {id}
      </summary>
      <dl className="mt-2 flex flex-col gap-1">
        {["percent_modifiers", "modifier_price"].flatMap((field) =>
          Object.entries(monsterObject(attrs[field]) ?? {}).map(
            ([key, value]) => (
              <div
                key={`${field}-${key}`}
                className="flex flex-wrap justify-between gap-2"
              >
                <dt>
                  {monsterHas(MONSTER_STAT_LABELS, key)
                    ? MONSTER_STAT_LABELS[key]
                    : key}
                </dt>
                <dd className="tabular-nums">
                  {monsterText(value) || "нестандартное значение"}
                  {field === "percent_modifiers" ? "%" : "% бюджета качества"}
                </dd>
              </div>
            )
          )
        )}
      </dl>
    </details>
  )
}

function MonsterAppearance({ totem }: { totem: boolean }) {
  return (
    <MonsterSection
      title="Модель и обозначения"
      description="Модель используется для игрового спрайта. avatar — отдельное обозначение портрета; оно не подменяет отсутствующий спрайт монстра."
    >
      <FieldGroup>
        <MonsterField
          path={["model"]}
          label="Модель спрайта"
          placeholder="grafic.mobs.… или имя tilesprite"
          help="Путь разрешается только через manifest и @/lib/assets. Отсутствующий файл не заменяется иконкой предмета."
        />
        {!totem && (
          <FieldGroup className="grid grid-cols-1 gap-3 @sm/monster-editor:grid-cols-2">
            <MonsterField path={["avatar"]} label="Портрет · avatar" />
            <MonsterField
              path={["gender"]}
              label="Пол · gender"
              help="Сохранённое обозначение модели; в проверенных монстрах — male."
            />
            <MonsterSelectField
              path={["trait_type"]}
              label="Тип монстра · trait_type"
              options={[
                { value: "normal", label: "Обычный · normal" },
                { value: "minion", label: "Миньон · minion" },
              ]}
              help="Подтверждённые значения из каталога; не заменяет trait_power."
            />
          </FieldGroup>
        )}
      </FieldGroup>
    </MonsterSection>
  )
}

function MonsterBehavior({ totem }: { totem: boolean }) {
  const editor = useMonsterEditor()
  const ai = monsterObject(editor.attributes.ai)
  const aiClass = monsterText(ai?.class)
  const warrior =
    !totem &&
    monsterColumn(editor.attributes, editor.effective, "class") ===
      "Monster::Warrior"
  return (
    <MonsterSection
      title="Поведение в бою"
      description="Это свойства прототипа, не настройки точек спавна, NPC или проходимости карты."
    >
      {!totem && (
        <>
          {ai || editor.attributes.ai === undefined ? (
            <FieldGroup className="grid grid-cols-1 gap-3 @sm/monster-editor:grid-cols-2">
              <MonsterSelectField
                path={["ai", "class"]}
                label="Алгоритм AI"
                options={AI_OPTIONS.map((value) => ({ value, label: value }))}
                placeholder="Схема: Aggressive"
                help={
                  monsterHas(AI_DESCRIPTIONS, aiClass)
                    ? AI_DESCRIPTIONS[aiClass]
                    : "Сохранённые дополнительные параметры AI остаются без изменений."
                }
              />
              <MonsterField
                path={["ai", "view_dist"]}
                label="Дистанция выбора цели"
                numeric
                min={0}
                placeholder="Не задана"
                help="ai.view_dist. Подтверждён в TempRandom; другие AI могут его не использовать."
              />
            </FieldGroup>
          ) : (
            <MonsterUnsupported
              title="ai: нестандартная структура"
              value={editor.attributes.ai}
            />
          )}
          {ai && (
            <MonsterExtraFields
              object={ai}
              known={["class", "view_dist"]}
              title="Дополнительные параметры AI"
            />
          )}
          <FieldGroup className="grid grid-cols-1 gap-3 @sm/monster-editor:grid-cols-2">
            <MonsterField
              path={["agro_attack"]}
              label="Радиус нападения"
              numeric
              min={0}
              placeholder="Схема: 0"
              help="agro_attack · клетки. Прототип может передать значение инкубатору; размещение на карте настраивается отдельно."
            />
            <MonsterField
              path={["agro_warn"]}
              label="Радиус предупреждения"
              numeric
              min={0}
              placeholder="Схема: 0"
              help="agro_warn · клетки. Не создаёт новую точку спавна."
            />
          </FieldGroup>
        </>
      )}
      <FieldGroup>
        <MonsterFlag
          field="no_turn"
          label="Не получает ход"
          readOnly={totem}
          description={
            totem
              ? "no_turn — Totem принудительно выставляет 1 на сервере; сохранённое значение показано только для просмотра."
              : "no_turn — отсутствует в очереди ходов."
          }
        />
        <MonsterFlag
          field="no_lockdown"
          label="Нет зоны связывания"
          readOnly={warrior}
          description={
            warrior
              ? "no_lockdown — Warrior принудительно выставляет 0 на сервере; сохранённое значение показано только для просмотра."
              : "no_lockdown — не связывает соседних противников."
          }
        />
        <MonsterFlag
          field="no_lockdown_stop"
          label="Без остановки от блокирования"
          description="no_lockdown_stop — флаг схемы Mob. Не означает проходимость объекта карты."
        />
        <MonsterFlag
          field="lockdown_immune"
          label="Иммунитет к блокированию"
          description="lockdown_immune — флаг боевой механики Mob."
        />
      </FieldGroup>
    </MonsterSection>
  )
}

function MonsterRewards() {
  const editor = useMonsterEditor()
  const rewards = monsterRewardPreview(editor.attributes)
  return (
    <MonsterSection
      title="Награды за победу"
      description="Опыт и бюджет лута зависят от уровня созданного монстра. Расчёт здесь справочный, без внешних игровых коэффициентов."
    >
      <FieldGroup className="grid grid-cols-1 gap-3 @sm/monster-editor:grid-cols-2">
        <MonsterField
          path={["exp_mod"]}
          label="Множитель опыта"
          numeric
          min={0}
          placeholder="Схема: 1"
          help={`exp_mod × 5 × (уровень + 4)${rewards.exp !== null ? ` = ${rewards.exp}` : "; явный null не подменён единицей"}`}
        />
        <MonsterField
          path={["loot_mod"]}
          label="Множитель бюджета добычи"
          numeric
          min={0}
          placeholder="Схема: 1"
          help={
            rewards.loot !== null
              ? `Бюджет на уровне прототипа: ${rewards.loot}. Это не шанс выпадения.`
              : "Явный null сохранён; итоговый бюджет не рассчитан."
          }
        />
        <MonsterField
          path={["kill_number"]}
          label="Счётчик убийств · kill_number"
          numeric
          integer
          min={1}
          placeholder="Схема: 1"
          help="Подтверждённое поле Monster. Нестандартный массив не трактуется как диапазон или список перков."
        />
      </FieldGroup>
    </MonsterSection>
  )
}

function MonsterRelations({
  links,
}: {
  links: ReturnType<typeof monsterLinks>
}) {
  const editor = useMonsterEditor()
  const unique = links.filter(
    (link, index) =>
      links.findIndex(
        (entry) => entry.table === link.table && entry.id === link.id
      ) === index
  )
  const effectLinks = [
    ...links,
    ...unique.flatMap((link) =>
      monsterNestedLinks(editor.records[monsterLinkKey(link)]?.attributes)
    ),
  ].filter((link) => link.table === "effects")
  const effectIds = [...new Set(effectLinks.map((link) => link.id))]
  const effects = effectIds.flatMap((id) => {
    const record = editor.records[monsterLinkKey({ table: "effects", id })]
    return record ? [{ id, record }] : []
  })
  return (
    <MonsterSection
      title="Связанные игровые сущности"
      description="Переходы передаются общей оболочке: она проверяет несохранённые изменения. Названия запрашиваются из каталога; записи здесь не сохраняются отдельно."
    >
      {unique.length ? (
        <div className="flex flex-col gap-2">
          {unique.map((link) => (
            <div
              key={monsterLinkKey(link)}
              className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md border p-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Badge variant="outline">{link.table}</Badge>
                <MonsterLinkButton link={link} />
              </div>
              <span className="font-mono text-xs break-all text-muted-foreground">
                {link.path}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <FieldDescription>
          Подтверждённых связей в текущих attributes нет.
        </FieldDescription>
      )}
      {effects.length > 0 && (
        <MonsterSection
          title="Эффекты связанных сущностей"
          description="Только подтверждённые effect_id и числовые ID в self_effects / target_effects. Имена групп удаления не выдаются за эффекты; параметры модификаторов не вычисляются."
        >
          <div className="flex flex-col gap-3">
            {effects.map(({ id, record: effect }) => (
              <div
                key={id}
                className="flex items-start gap-3 rounded-md border p-3"
              >
                <MonsterSprite
                  model={monsterText(effect.attributes?.model)}
                  name={effect.name}
                  icon
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <MonsterLinkButton
                    link={{ table: "effects", id }}
                    label={effect.name}
                  />
                  <p className="text-sm text-muted-foreground">
                    {monsterText(effect.attributes?.description)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </MonsterSection>
      )}
      <Alert>
        <Shield />
        <AlertTitle>Размещение монстра на карте</AlertTitle>
        <AlertDescription>
          Инкубаторы, группы появления и NPC редактируются в соответствующих
          объектах карты. В этой карточке нет выдуманных полей спавна или
          проходимости.
        </AlertDescription>
      </Alert>
    </MonsterSection>
  )
}
