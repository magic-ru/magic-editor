import { useEffect, useId, useMemo, useState, type ReactNode } from "react"
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ExternalLink,
  GitBranch,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import type {
  EntityAttributes,
  EntityEditorProps,
} from "@/components/world/entity-editor-types"
import {
  catalogLinks,
  type CatalogGraph,
  type CatalogLink,
} from "@/lib/catalog-api"
import {
  createDialogValidationReporter,
  DIALOG_GROUP_OPERATORS,
  DIALOG_KNOWN_OPERATORS,
  DIALOG_REQUIREMENT_GROUPS,
  dialogAnswerClass,
  dialogAt,
  dialogFlag,
  dialogFlagEdit,
  dialogHas,
  dialogId,
  dialogJson,
  dialogJsonEditError,
  dialogObject,
  dialogNewRequirement,
  dialogOperatorTitle,
  dialogPatchAt,
  dialogPreviewText,
  dialogRequirement,
  dialogRequirementLabel,
  dialogRequirementShape,
  dialogScalarEdit,
  dialogSetParam,
  dialogText,
  dialogType,
  dialogValue,
  mergeDialogJson,
  validateDialogAttributes,
} from "./dialog-editor-model"
import {
  DIALOG_ANSWER_PAGE_SIZE,
  DIALOG_ANSWER_SCOPE,
  dialogAnswerReferences,
  readDialogAnswerIndex,
  readDialogReferences,
  type DialogAnswerIndex,
  type DialogReference,
  type DialogReferenceResult,
} from "./dialog-editor-read"

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error)
const groupLayout = "grid grid-cols-1 gap-4 @lg/field-group:grid-cols-2"

export function DialogEditor(props: EntityEditorProps) {
  return (
    <DialogEditorForm
      key={JSON.stringify([
        props.table,
        props.record.id,
        props.record.revision,
      ])}
      {...props}
    />
  )
}

function DialogEditorForm({
  table,
  record,
  attributes,
  effective,
  disabled,
  onChange,
  onNavigate,
  onValidationChange,
}: EntityEditorProps) {
  const answerMode = table === "dialog_answers"
  const unsupportedTable = !answerMode && table !== "dialogs"
  const unsupportedRoot =
    record.attributes !== null &&
    record.attributes !== undefined &&
    !dialogObject(record.attributes)
  const blocked =
    disabled || !!record.jsonError || unsupportedRoot || unsupportedTable
  const value = (key: string) => dialogValue(attributes, effective, key)
  const originalValue = (key: string) =>
    dialogValue(dialogObject(record.attributes) ?? {}, record.effective, key)
  const change = (key: string, next: unknown) => {
    if (!blocked) onChange({ ...attributes, [key]: next })
  }
  const changeParam = (key: string, next: unknown) => {
    if (blocked) return
    const updated = dialogSetParam(attributes, effective, key, next)
    if (updated) onChange(updated)
  }
  const working =
    record.draft ||
    JSON.stringify(attributes) !== JSON.stringify(record.attributes ?? {})
  const classValue = value("class")
  const classInfo = dialogAnswerClass(classValue)
  const [page, setPage] = useState(0)
  const [reload, setReload] = useState(0)
  const [requirementBasis, setRequirementBasis] = useState<{
    signature: string
    value: unknown
  } | null>(null)
  const requirementOriginal =
    requirementBasis &&
    requirementBasis.signature === JSON.stringify(value("reqs"))
      ? requirementBasis.value
      : originalValue("reqs")
  const errors = useMemo(
    () =>
      validateDialogAttributes(
        table,
        attributes,
        effective,
        record,
        requirementOriginal
      ),
    [table, attributes, effective, record, requirementOriginal]
  )
  const [reportValidation] = useState(() => createDialogValidationReporter())
  useEffect(() => {
    reportValidation(
      JSON.stringify([table, record.id]),
      errors,
      onValidationChange
    )
  }, [table, record.id, errors, onValidationChange, reportValidation])
  const fieldError = (key: string) =>
    errors.find((error) => error.startsWith(`${key}:`))
  const answerIndex = useDialogAnswers(
    answerMode || unsupportedTable ? null : record.id,
    record.revision,
    reload
  )
  const published = usePublishedDialogGraph(
    answerMode ? { table, id: record.id } : null,
    record.revision,
    reload
  )
  const answers = answerIndex.value?.answers ?? []
  const lastPage = Math.max(
    0,
    Math.ceil(answers.length / DIALOG_ANSWER_PAGE_SIZE) - 1
  )
  const currentPage = Math.min(page, lastPage)
  const visibleAnswers = answers.slice(
    currentPage * DIALOG_ANSWER_PAGE_SIZE,
    (currentPage + 1) * DIALOG_ANSWER_PAGE_SIZE
  )
  const references = answerMode
    ? dialogAnswerReferences(attributes, effective)
    : visibleAnswers.flatMap((answer) =>
        dialogAnswerReferences(answer.attributes ?? {}, answer.effective, false)
      )
  const related = useDialogReferences(references, record.revision, reload)
  const findReference = (reference: DialogReference) =>
    related.value?.find(
      (item) =>
        item.table === reference.table &&
        item.id === reference.id &&
        item.path === reference.path
    )
  const parentReference = answerMode
    ? references.find((item) => item.path === "dialog_id")
    : undefined
  const parent = parentReference
    ? findReference(parentReference)?.record
    : undefined
  const knownFields = answerMode
    ? [
        "answer_id",
        "dialog_id",
        "class",
        "schema",
        "text",
        "comment",
        "sort_by",
        "autosubmit",
        "quest_id",
        "quest_event",
        "reqs",
        "params",
      ]
    : [
        "dialog_id",
        "class",
        "schema",
        "name",
        "dialog_group",
        "npc_name",
        "message",
      ]
  const extra = Object.entries(attributes).filter(
    ([key]) => !knownFields.includes(key)
  )

  if (unsupportedTable) {
    return (
      <Notice title="Неподдерживаемая таблица">
        DialogEditor предназначен только для dialogs и dialog_answers. Атрибуты
        не изменены.
      </Notice>
    )
  }

  const answerPagination = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-muted-foreground">
        {answers.length ? currentPage * DIALOG_ANSWER_PAGE_SIZE + 1 : 0}–
        {Math.min((currentPage + 1) * DIALOG_ANSWER_PAGE_SIZE, answers.length)}{" "}
        из {answers.length} прочитанных ответов
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={currentPage === 0}
          onClick={() => setPage(currentPage - 1)}
        >
          Назад
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={currentPage >= lastPage}
          onClick={() => setPage(currentPage + 1)}
        >
          Дальше
        </Button>
      </div>
    </div>
  )

  return (
    <div className="flex min-w-0 flex-col gap-4 [overflow-wrap:anywhere]">
      <FieldSet>
        <FieldLegend>
          {answerMode ? "Ответ диалога" : "Сообщение диалога"}
        </FieldLegend>
        <FieldDescription>
          {answerMode
            ? "Ответ — отдельная запись dialog_answers, связанная с диалогом через dialog_id."
            : "Диалог хранит сообщение. Реплики игрока находятся в отдельных записях dialog_answers."}
        </FieldDescription>
        <FieldGroup className={groupLayout}>
          <ValueField
            label={answerMode ? "ID ответа" : "ID диалога"}
            value={value(answerMode ? "answer_id" : "dialog_id") ?? record.id}
            disabled
            onChange={() => {}}
            description="Идентификатор записи доступен только для чтения."
          />
          {answerMode &&
          ["TakeQuest", "TurninQuest", "NextDialog"].includes(
            String(classValue)
          ) ? (
            <Field>
              <FieldLabel htmlFor="dialog-answer-class">
                Класс записи
              </FieldLabel>
              <Select
                value={String(classValue)}
                disabled={blocked}
                onValueChange={(next) => change("class", next)}
              >
                <SelectTrigger id="dialog-answer-class">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>Действие ответа</SelectLabel>
                    <SelectItem value="TakeQuest">
                      Выдача квеста · TakeQuest
                    </SelectItem>
                    <SelectItem value="TurninQuest">
                      Сдача квеста · TurninQuest
                    </SelectItem>
                    <SelectItem value="NextDialog">
                      Переход к диалогу · NextDialog
                    </SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
              <FieldDescription>
                Смена типа сохраняет остальные поля. Для выдачи и сдачи нужен
                quest_id. Для перехода нужен params.next_dialog_id. Условия reqs
                остаются отдельными и сохраняются без изменений.
              </FieldDescription>
            </Field>
          ) : (
            <ValueField
              label="Класс записи"
              value={classValue}
              disabled
              onChange={() => {}}
              description={
                answerMode
                  ? `${classInfo.label}. Смена доступна только между выдачей квеста, сдачей квеста и переходом.`
                  : "class и schema доступны только для чтения."
              }
            />
          )}
        </FieldGroup>
      </FieldSet>

      {record.jsonError && (
        <Notice title="Атрибуты повреждены">
          Полноценная форма показана по доступным значениям, но редактирование
          заблокировано: {record.jsonError}
        </Notice>
      )}
      {unsupportedRoot && (
        <Notice title="Нестандартный корень attributes">
          Исходное значение не является JSON-объектом. Форма показана только для
          просмотра, оно не заменяется новым объектом.
        </Notice>
      )}
      {!!errors.length && (
        <Alert variant="destructive">
          <AlertTitle>Изменения пока нельзя сохранить</AlertTitle>
          <AlertDescription>
            <ul className="ml-4 flex list-disc flex-col gap-1">
              {errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      {answerMode && !classInfo.known && (
        <Notice title="Класс не поддержан специализированной формой">
          Значение class = {dialogJson(classValue)} сохранено без исправлений.
          Текст, привязки и условия доступны; params показан в технической
          области без преобразования структуры.
        </Notice>
      )}
      {answerMode && (
        <Notice title="Граница проверки действий">
          Поля сверены с Data::Schema::DialogAnswer и обработчиками
          FG::DialogAnswer из magic_world. Описания отражают исходники, но форма
          не выполняет действия, не проверяет состояние персонажа и не
          гарантирует переход, выдачу предметов или результат квеста.
        </Notice>
      )}

      <Tabs defaultValue="content">
        <TabsList
          className="h-auto max-w-full flex-wrap group-data-horizontal/tabs:h-auto"
          aria-label={answerMode ? "Разделы ответа" : "Разделы диалога"}
        >
          <TabsTrigger value="content">
            {answerMode ? "Текст и привязки" : "Текст"}
          </TabsTrigger>
          {!answerMode && (
            <TabsTrigger value="answers">
              Ответы {answerIndex.value ? `(${answers.length})` : ""}
            </TabsTrigger>
          )}
          {answerMode && <TabsTrigger value="conditions">Условия</TabsTrigger>}
          {answerMode && <TabsTrigger value="action">Параметры</TabsTrigger>}
          <TabsTrigger value="branches">Схема и связи</TabsTrigger>
          <TabsTrigger value="technical">Техническое</TabsTrigger>
        </TabsList>

        <TabsContent value="content" className="pt-3">
          <FieldGroup>
            {!answerMode && (
              <FieldSet>
                <FieldLegend variant="label">Подписи для редактора</FieldLegend>
                <FieldGroup className={groupLayout}>
                  <ValueField
                    label="Название диалога"
                    value={value("name")}
                    disabled={blocked}
                    onChange={(next) => change("name", next)}
                    textOnly
                  />
                  <ValueField
                    label="Группа диалога"
                    value={value("dialog_group")}
                    disabled={blocked}
                    onChange={(next) => change("dialog_group", next)}
                    textOnly
                  />
                  <ValueField
                    label="Подпись NPC"
                    value={value("npc_name")}
                    disabled={blocked}
                    onChange={(next) => change("npc_name", next)}
                    textOnly
                    description="npc_name — подпись для редактора, не ссылка на NPC или object_id, даже если здесь число."
                  />
                </FieldGroup>
              </FieldSet>
            )}
            <ValueField
              label={
                answerMode ? "Текст реплики игрока" : "Полный текст сообщения"
              }
              value={value(answerMode ? "text" : "message")}
              disabled={blocked}
              onChange={(next) => change(answerMode ? "text" : "message", next)}
              multiline
              textOnly
              description="Исходная разметка и переносы остаются в тексте. Предпросмотр не исполняет HTML и не открывает ссылки."
            />
            <TextPreview
              title={
                answerMode ? "Предпросмотр ответа" : "Предпросмотр сообщения"
              }
              value={value(answerMode ? "text" : "message")}
            />
            {answerMode ? (
              <>
                <FieldSet>
                  <FieldLegend variant="label">Привязки и порядок</FieldLegend>
                  <FieldGroup className={groupLayout}>
                    <ValueField
                      label="Родительский диалог · dialog_id"
                      value={value("dialog_id")}
                      preserveNumber={
                        typeof originalValue("dialog_id") === "number"
                      }
                      disabled={blocked}
                      onChange={(next) => change("dialog_id", next)}
                      error={fieldError("dialog_id")}
                      description="Внешняя привязка ответа. Список ответов других карточек обновляется только после сохранения и перечитывания; опубликованный граф черновики не учитывает."
                    >
                      {parentReference && (
                        <ReferenceView
                          reference={parentReference}
                          result={findReference(parentReference)}
                          busy={related.busy}
                          onNavigate={onNavigate}
                          compact
                        />
                      )}
                    </ValueField>
                    <ValueField
                      label="Квест · quest_id"
                      value={value("quest_id")}
                      preserveNumber={
                        typeof originalValue("quest_id") === "number"
                      }
                      disabled={blocked}
                      onChange={(next) => change("quest_id", next)}
                      error={fieldError("quest_id")}
                      description="Квест, приписанный к реплике по схеме DialogAnswer. Наличие ссылки не подтверждает, какое действие класс выполняет с квестом."
                    >
                      {references
                        .filter((item) => item.path === "quest_id")
                        .map((reference) => (
                          <ReferenceView
                            key={reference.path}
                            reference={reference}
                            result={findReference(reference)}
                            busy={related.busy}
                            onNavigate={onNavigate}
                            compact
                          />
                        ))}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          blocked ||
                          value("quest_id") === null ||
                          value("quest_id") === undefined
                        }
                        onClick={() => change("quest_id", null)}
                      >
                        Снять привязку к квесту
                      </Button>
                    </ValueField>
                    <ValueField
                      label="Порядок · sort_by"
                      value={value("sort_by")}
                      preserveNumber={
                        typeof originalValue("sort_by") === "number"
                      }
                      disabled={blocked}
                      onChange={(next) => change("sort_by", next)}
                      error={fieldError("sort_by")}
                      description="Как в FG::Dialog: числовой sort_by по убыванию, при равенстве answer_id по возрастанию. Пустое значение — 0; видимость и autosubmit зависят от персонажа."
                    />
                    <AutoSubmitField
                      value={value("autosubmit")}
                      disabled={blocked}
                      onChange={(next) => change("autosubmit", next)}
                    />
                  </FieldGroup>
                </FieldSet>
                <ValueField
                  label="Комментарий для редактора"
                  value={value("comment")}
                  disabled={blocked}
                  onChange={(next) => change("comment", next)}
                  multiline
                  textOnly
                />
                <ValueField
                  label="Событие квеста · quest_event"
                  value={value("quest_event")}
                  disabled={blocked}
                  onChange={(next) => change("quest_event", next)}
                  textOnly
                  description="FG::Dialog::answer передаёт quest_event в событие DIALOG вместе с ID собеседника перед process ответа. Это не назначение статуса квеста и не ссылка по имени."
                />
                {parent && (
                  <TextPreview
                    title={`Контекст: диалог ${parent.id}`}
                    value={dialogValue(
                      parent.attributes ?? {},
                      parent.effective,
                      "message"
                    )}
                  />
                )}
              </>
            ) : (
              <FieldDescription>
                Связанные ответы и разветвления доступны на соседних вкладках.
                Создание новых записей API каталога не поддерживает.
              </FieldDescription>
            )}
          </FieldGroup>
        </TabsContent>

        {!answerMode && (
          <TabsContent value="answers" className="pt-3">
            <FieldGroup>
              <AnswerScope
                index={answerIndex.value}
                busy={answerIndex.busy}
                error={answerIndex.error}
                working={working}
                onRetry={() => setReload((old) => old + 1)}
              />
              {visibleAnswers.length > 0 && (
                <ol
                  className="flex flex-col gap-3"
                  start={currentPage * DIALOG_ANSWER_PAGE_SIZE + 1}
                  aria-label="Связанные ответы по порядку"
                >
                  {visibleAnswers.map((answer, index) => {
                    const source = answer.attributes ?? {}
                    const get = (key: string) =>
                      dialogValue(source, answer.effective, key)
                    const info = dialogAnswerClass(get("class"))
                    const otherParent = dialogId(get("dialog_id")) !== record.id
                    return (
                      <li
                        key={answer.id}
                        className="flex min-w-0 flex-col gap-3 rounded-lg border p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline">
                              {currentPage * DIALOG_ANSWER_PAGE_SIZE +
                                index +
                                1}
                            </Badge>
                            <span className="text-sm font-medium">
                              Ответ {answer.id}
                            </span>
                            <Badge
                              variant={info.known ? "secondary" : "outline"}
                              className="max-w-full whitespace-normal"
                            >
                              {dialogText(get("class")) || "без класса"}
                            </Badge>
                            {answer.draft && (
                              <Badge variant="secondary">черновик</Badge>
                            )}
                            {dialogFlag(get("autosubmit")) && (
                              <Badge variant="outline">autosubmit</Badge>
                            )}
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              onNavigate({
                                table: "dialog_answers",
                                id: answer.id,
                              })
                            }
                          >
                            <ExternalLink data-icon="inline-start" />
                            {disabled ? "Открыть ответ" : "Редактировать ответ"}
                          </Button>
                        </div>
                        <p className="text-sm break-words whitespace-pre-wrap">
                          {dialogPreviewText(get("text")) ||
                            "Текст реплики не задан."}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {info.label} · sort_by: {dialogJson(get("sort_by"))} ·
                          условий:{" "}
                          {Array.isArray(get("reqs"))
                            ? (get("reqs") as unknown[]).length
                            : dialogType(get("reqs"))}
                        </p>
                        {(answer.jsonError || otherParent) && (
                          <Notice
                            title={
                              answer.jsonError
                                ? "Атрибуты ответа не разобраны"
                                : "Привязка изменена в прочитанных атрибутах"
                            }
                          >
                            {answer.jsonError ||
                              `Ссылка каталога опубликована для диалога ${record.id}, но текущий dialog_id ответа — ${dialogJson(get("dialog_id"))}. Карточка не представлена как ответ нового диалога до публикации графа.`}
                          </Notice>
                        )}
                      </li>
                    )
                  })}
                </ol>
              )}
              {answerIndex.value && answerPagination}
            </FieldGroup>
          </TabsContent>
        )}

        {answerMode && (
          <TabsContent value="conditions" className="pt-3">
            <FieldGroup>
              <FieldSet>
                <FieldLegend>Условия появления · reqs</FieldLegend>
                <FieldDescription>
                  Структура требований сохранена как в attributes: массив
                  кортежей [оператор, аргументы…]. Вложенные группы
                  редактируются отдельно. Выполнение проверок на персонаже и
                  логика неизвестных операторов не симулируются.
                </FieldDescription>
                <RequirementList
                  value={value("reqs")}
                  originalValue={requirementOriginal}
                  disabled={blocked}
                  onChange={(next, basis) => {
                    if (blocked) return
                    setRequirementBasis({
                      signature: JSON.stringify(next),
                      value: basis,
                    })
                    change("reqs", next)
                  }}
                />
              </FieldSet>
              <JsonValueDialog
                label="Техническое редактирование reqs"
                value={value("reqs")}
                originalValue={requirementOriginal}
                disabled={
                  blocked ||
                  (value("reqs") !== null &&
                    value("reqs") !== undefined &&
                    !Array.isArray(value("reqs")))
                }
                expected="array"
                onApply={(next) => change("reqs", next)}
              />
            </FieldGroup>
          </TabsContent>
        )}

        {answerMode && (
          <TabsContent value="action" className="pt-3">
            <ParamsEditor
              classValue={classValue}
              value={value("params")}
              originalValue={originalValue("params")}
              disabled={blocked}
              onFieldChange={changeParam}
              onChange={(next) => change("params", next)}
              references={references}
              findReference={findReference}
              busy={related.busy}
              onNavigate={onNavigate}
            />
          </TabsContent>
        )}

        <TabsContent value="branches" className="pt-3">
          <FieldGroup>
            <Notice title="Что показывает схема">
              Стрелки ниже соединяют поля со связанными записями; это не запуск
              сценария. next_dialog_id и reject_dialog_id сверяются через
              catalogRecord, поэтому ссылка открывается только после нахождения
              записи, без обещания серверного перехода. catalogLinks возвращает
              только одношаговые связи опубликованного world.db.
            </Notice>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-medium">
                <GitBranch className="size-4" />
                {answerMode
                  ? "Ссылки текущего ответа"
                  : "Диалог → ответы → указанные узлы"}
              </h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={answerIndex.busy || related.busy || published.busy}
                onClick={() => setReload((old) => old + 1)}
              >
                <RefreshCw data-icon="inline-start" />
                Перечитать связи
              </Button>
            </div>
            {answerMode ? (
              <>
                <BranchAnswer
                  id={record.id}
                  attributes={attributes}
                  effective={effective}
                  references={references}
                  findReference={findReference}
                  busy={related.busy}
                  onNavigate={onNavigate}
                />
                <PublishedEdges
                  graph={published.value}
                  busy={published.busy}
                  error={published.error}
                  working={working}
                  onNavigate={onNavigate}
                />
              </>
            ) : (
              <>
                <AnswerScope
                  index={answerIndex.value}
                  busy={answerIndex.busy}
                  error={answerIndex.error}
                  working={working}
                  onRetry={() => setReload((old) => old + 1)}
                />
                <section
                  className="flex min-w-0 flex-col gap-2 rounded-lg border p-4"
                  aria-label="Исходный узел диалога"
                >
                  <Badge variant="secondary">Диалог {record.id}</Badge>
                  <p className="text-sm font-medium">
                    {dialogText(value("name")) || record.name}
                  </p>
                  <p className="text-sm break-words whitespace-pre-wrap">
                    {dialogPreviewText(value("message")) ||
                      "Сообщение не задано."}
                  </p>
                </section>
                {!!visibleAnswers.length && (
                  <ol
                    className="ml-3 flex flex-col gap-4 border-l pl-4"
                    aria-label="Ветви диалога"
                  >
                    {visibleAnswers.map((answer) => (
                      <li key={answer.id}>
                        <BranchAnswer
                          id={answer.id}
                          attributes={answer.attributes ?? {}}
                          effective={answer.effective}
                          references={dialogAnswerReferences(
                            answer.attributes ?? {},
                            answer.effective,
                            false
                          )}
                          findReference={findReference}
                          busy={related.busy}
                          onNavigate={onNavigate}
                          openAnswer
                        />
                      </li>
                    ))}
                  </ol>
                )}
                {answerIndex.value && answerPagination}
              </>
            )}
            {related.error && (
              <Notice title="Не удалось проверить указанные узлы">
                {related.error}
              </Notice>
            )}
          </FieldGroup>
        </TabsContent>

        <TabsContent value="technical" className="pt-3">
          <FieldGroup>
            {unsupportedRoot && (
              <TechnicalValue
                label="Исходное значение attributes"
                value={record.attributes}
              />
            )}
            <Notice title="Совместимость attributes">
              Форма передаёт полный объект attributes через onChange; колонки
              effective используются только как запасное значение отдельного
              поля. Неизвестные поля, вложенные ключи, null и исходные типы не
              переписываются при открытии или правке соседнего поля.
            </Notice>
            <FieldSet>
              <FieldLegend variant="label">Служебные поля</FieldLegend>
              <FieldGroup className={groupLayout}>
                <ValueField
                  label="schema"
                  value={value("schema")}
                  disabled
                  onChange={() => {}}
                />
                <ValueField
                  label="Класс · исходный тип"
                  value={`${dialogType(classValue)}: ${dialogJson(classValue)}`}
                  disabled
                  onChange={() => {}}
                />
              </FieldGroup>
            </FieldSet>
            {extra.length > 0 && (
              <FieldSet>
                <FieldLegend variant="label">
                  Дополнительные атрибуты · только просмотр
                </FieldLegend>
                <FieldGroup>
                  {extra.map(([key, item]) => (
                    <DataField
                      key={key}
                      label={key}
                      value={item}
                      disabled
                      onChange={() => {}}
                    />
                  ))}
                </FieldGroup>
              </FieldSet>
            )}
            {answerMode && !classInfo.known && (
              <TechnicalValue
                label="params неподдерживаемого класса"
                value={value("params")}
              />
            )}
            <FieldDescription>
              Создание и удаление записей ответов не предусмотрены API.
              Сохранение, отмена и защита несохранённых правок принадлежат общей
              карточке. dialog_id и quest_id ответа — редактируемые привязки;
              answer_id, class и schema доступны только для чтения.
            </FieldDescription>
          </FieldGroup>
        </TabsContent>
      </Tabs>
    </div>
  )
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Alert>
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

function TechnicalValue({ label, value }: { label: string; value: unknown }) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <FieldDescription>
        Тип: {dialogType(value)}. Нестандартные данные сохраняются без
        преобразования.
      </FieldDescription>
      <pre className="max-h-72 overflow-auto rounded-lg border p-3 text-xs break-words whitespace-pre-wrap">
        {dialogJson(value)}
      </pre>
    </Field>
  )
}

function ValueField({
  label,
  value,
  disabled,
  onChange,
  description,
  multiline = false,
  textOnly = false,
  preserveNumber = false,
  error,
  children,
}: {
  label: string
  value: unknown
  disabled: boolean
  onChange: (value: unknown) => void
  description?: string
  multiline?: boolean
  textOnly?: boolean
  preserveNumber?: boolean
  error?: string
  children?: ReactNode
}) {
  const id = useId()
  const [lastEdit, setLastEdit] = useState<{
    value: unknown
    numeric: boolean
  } | null>(null)
  const numeric =
    preserveNumber ||
    typeof value === "number" ||
    (lastEdit?.numeric === true && Object.is(lastEdit.value, value))
  const supported =
    value === undefined ||
    value === null ||
    typeof value === "string" ||
    (!textOnly && typeof value === "number")
  const blocked = disabled || !supported
  const controlValue = supported ? dialogText(value) : dialogJson(value)
  const change = (text: string) => {
    if (blocked) return
    const next = textOnly ? text : dialogScalarEdit(numeric ? 0 : value, text)
    setLastEdit({ value: next, numeric })
    onChange(next)
  }
  return (
    <Field data-disabled={blocked} data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {multiline ? (
        <Textarea
          id={id}
          value={controlValue}
          rows={9}
          className="[field-sizing:fixed] min-h-48 resize-y"
          disabled={blocked}
          aria-invalid={!!error}
          onChange={(event) => change(event.target.value)}
        />
      ) : (
        <Input
          id={id}
          value={controlValue}
          disabled={blocked}
          aria-invalid={!!error}
          autoComplete="off"
          onChange={(event) => change(event.target.value)}
        />
      )}
      <FieldDescription>
        {description ? `${description} ` : ""}Исходный тип: {dialogType(value)}.
        {!supported && " Редактирование в обычном поле недоступно."}
      </FieldDescription>
      {error && <FieldError>{error}</FieldError>}
      {children}
    </Field>
  )
}

function AutoSubmitField({
  value,
  disabled,
  onChange,
}: {
  value: unknown
  disabled: boolean
  onChange: (next: unknown) => void
}) {
  const id = useId()
  const flag = dialogFlag(value)
  return (
    <Field orientation="horizontal" data-disabled={disabled || flag === null}>
      <FieldContent>
        <FieldLabel htmlFor={id}>
          Автоматическая реплика · autosubmit
        </FieldLabel>
        <FieldDescription>
          Флаг схемы: {dialogJson(value)}. Сервер выбирает первый видимый
          autosubmit-ответ после сортировки при взаимодействии с NPC и переходе
          NextDialog. Здесь автоподтверждение не выполняется.
        </FieldDescription>
      </FieldContent>
      <Switch
        id={id}
        checked={flag === true}
        disabled={disabled || flag === null}
        onCheckedChange={(checked) => {
          if (!disabled && flag !== null)
            onChange(dialogFlagEdit(value, checked))
        }}
      />
    </Field>
  )
}

function TextPreview({ title, value }: { title: string; value: unknown }) {
  const text = dialogPreviewText(value)
  return (
    <figure className="flex min-w-0 flex-col gap-3 rounded-lg border p-4">
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{title}</span>
        <Badge variant="outline">безопасный текст</Badge>
      </figcaption>
      <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
        {text ||
          (typeof value === "string" || value === null || value === undefined
            ? "Текст пока не задан."
            : `Предпросмотр недоступен для типа «${dialogType(value)}».`)}
      </p>
      <p className="text-xs text-muted-foreground">
        HTML-теги удалены только в предпросмотре. Скрипты, стили, картинки и
        ссылки не выполняются и не загружаются.
      </p>
    </figure>
  )
}

function DataField({
  label,
  value,
  originalValue,
  disabled,
  onChange,
  depth = 0,
}: {
  label: string
  value: unknown
  originalValue?: unknown
  disabled: boolean
  onChange: (next: unknown) => void
  depth?: number
}) {
  const id = useId()
  const object = dialogObject(value)
  if (
    depth >= 5 ||
    (Array.isArray(value) && value.length > 100) ||
    (object && Object.keys(object).length > 100)
  ) {
    return (
      <TechnicalValue
        label={`${label} · предел структурного просмотра`}
        value={value}
      />
    )
  }
  if (object || Array.isArray(value)) {
    const entries = object
      ? Object.entries(object)
      : (value as unknown[]).map((item, index) => [index, item] as const)
    return (
      <FieldSet className="min-w-0 rounded-lg border p-3">
        <FieldLegend variant="label">
          {label} · {dialogType(value)}
        </FieldLegend>
        <FieldGroup>
          {entries.map(([key, item]) => (
            <DataField
              key={key}
              label={String(key)}
              value={item}
              originalValue={dialogAt(originalValue, [key])}
              disabled={disabled}
              depth={depth + 1}
              onChange={(next) => {
                if (disabled) return
                onChange(dialogPatchAt(value, [key], next))
              }}
            />
          ))}
          {!entries.length && (
            <FieldDescription>
              Пустой {Array.isArray(value) ? "массив" : "объект"}; структура не
              меняется при просмотре.
            </FieldDescription>
          )}
        </FieldGroup>
      </FieldSet>
    )
  }
  if (typeof value === "boolean") {
    return (
      <Field orientation="horizontal" data-disabled={disabled}>
        <FieldLabel htmlFor={id} className="min-w-0 flex-1">
          {label}
        </FieldLabel>
        <Switch
          id={id}
          checked={value}
          disabled={disabled}
          onCheckedChange={(next) => {
            if (!disabled) onChange(next)
          }}
        />
      </Field>
    )
  }
  return (
    <ValueField
      label={label}
      value={value}
      preserveNumber={typeof originalValue === "number"}
      disabled={disabled}
      onChange={onChange}
    />
  )
}

function ParamsEditor({
  classValue,
  value,
  originalValue,
  disabled,
  onFieldChange,
  onChange,
  references,
  findReference,
  busy,
  onNavigate,
}: {
  classValue: unknown
  value: unknown
  originalValue: unknown
  disabled: boolean
  onFieldChange: (key: string, next: unknown) => void
  onChange: (next: unknown) => void
  references: DialogReference[]
  findReference: (
    reference: DialogReference
  ) => DialogReferenceResult | undefined
  busy: boolean
  onNavigate: (link: CatalogLink) => void
}) {
  const info = dialogAnswerClass(classValue)
  const params = dialogObject(value)
  const standard = !!params || value === null || value === undefined
  if (!info.known || !standard) {
    return (
      <FieldGroup>
        <Notice
          title={
            !info.known
              ? "Параметры неизвестного класса"
              : "Нестандартная структура params"
          }
        >
          Не выполняется преобразование в объект и не добавляются предполагаемые
          поля. Исходное значение остаётся в полном attributes.
        </Notice>
        <TechnicalValue label="params · только просмотр" value={value} />
      </FieldGroup>
    )
  }
  const mandatory = new Set(
    info.fields.filter((field) => !field.optional).map((field) => field.key)
  )
  const fields = info.fields.filter(
    (field) =>
      mandatory.has(field.key) || (params && dialogHas(params, field.key))
  )
  const extra = Object.entries(params ?? {}).filter(
    ([key]) => !fields.some((field) => field.key === key)
  )
  return (
    <FieldGroup>
      <FieldSet>
        <FieldLegend>
          Параметры класса · {dialogText(classValue) || "без класса"}
        </FieldLegend>
        <FieldDescription>
          Поля ниже сверены с обработчиком класса и реальными attributes. ID не
          превращаются из строк в числа при открытии; результат действия не
          симулируется. params = {params ? "объект" : dialogType(value)}.
        </FieldDescription>
        {info.description && (
          <FieldDescription>{info.description}</FieldDescription>
        )}
        {!params && (
          <FieldDescription>
            Объект params появится только после явной правки параметра или
            применения JSON. Исходный null сейчас сохранён.
          </FieldDescription>
        )}
        <FieldGroup className={groupLayout}>
          {fields.map((field) => {
            const reference = references.find(
              (item) => item.path === `params.${field.key}`
            )
            const item = params?.[field.key]
            return (
              <FieldSet key={field.key}>
                <FieldLegend variant="label">{field.label}</FieldLegend>
                <FieldGroup>
                  <DataField
                    label={`params.${field.key}`}
                    value={item}
                    originalValue={dialogAt(originalValue, [field.key])}
                    disabled={disabled}
                    onChange={(next) => onFieldChange(field.key, next)}
                  />
                  {reference && (
                    <ReferenceView
                      reference={reference}
                      result={findReference(reference)}
                      busy={busy}
                      onNavigate={onNavigate}
                    />
                  )}
                  {!field.table && (
                    <FieldDescription>
                      Здесь нет ссылки на комнату, предмет или объект: целевая
                      таблица для этого параметра не подтверждена серверными
                      исходниками или каталогом.
                    </FieldDescription>
                  )}
                </FieldGroup>
              </FieldSet>
            )
          })}
        </FieldGroup>
        {!fields.length && !extra.length && (
          <FieldDescription>
            Поля params для этой реплики не заданы. Для внесения дополнительных
            параметров доступен технический JSON, без смены class.
          </FieldDescription>
        )}
      </FieldSet>
      {!!extra.length && (
        <FieldSet>
          <FieldLegend variant="label">
            Остальные параметры · ключи и типы сохраняются
          </FieldLegend>
          <FieldGroup>
            {extra.map(([key, item]) => (
              <DataField
                key={key}
                label={`params.${key}`}
                value={item}
                originalValue={dialogAt(originalValue, [key])}
                disabled={disabled}
                onChange={(next) => onFieldChange(key, next)}
              />
            ))}
          </FieldGroup>
        </FieldSet>
      )}
      <JsonValueDialog
        label="Техническое редактирование params"
        value={value}
        originalValue={originalValue}
        disabled={disabled}
        expected="object"
        onApply={onChange}
      />
    </FieldGroup>
  )
}

function OperatorSelect({
  value,
  disabled,
  onChange,
  shape,
}: {
  value: string
  disabled: boolean
  onChange: (next: string) => void
  shape?: ReturnType<typeof dialogRequirementShape>
}) {
  const id = useId()
  return (
    <Field data-disabled={disabled}>
      <FieldLabel htmlFor={id}>Оператор проверки</FieldLabel>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (
            !disabled &&
            DIALOG_KNOWN_OPERATORS.has(next) &&
            (shape === undefined || dialogRequirementShape(next) === shape)
          )
            onChange(next)
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {!DIALOG_KNOWN_OPERATORS.has(value) && (
            <SelectGroup>
              <SelectLabel>Сохранённый неизвестный оператор</SelectLabel>
              <SelectItem value={value}>{value}</SelectItem>
            </SelectGroup>
          )}
          {DIALOG_REQUIREMENT_GROUPS.map((group) => (
            <SelectGroup key={group.label}>
              <SelectLabel>{group.label}</SelectLabel>
              {group.operators
                .filter(
                  (operator) =>
                    shape === undefined ||
                    dialogRequirementShape(operator) === shape
                )
                .map((operator) => (
                  <SelectItem key={operator} value={operator}>
                    {dialogOperatorTitle(operator)} · {operator}
                  </SelectItem>
                ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      <FieldDescription>
        {dialogRequirementLabel(value)}. Техническое имя хранится без
        переименования.
      </FieldDescription>
    </Field>
  )
}

function RequirementList({
  value,
  originalValue,
  disabled,
  onChange,
  depth = 0,
}: {
  value: unknown
  originalValue: unknown
  disabled: boolean
  onChange: (next: unknown, basis: unknown) => void
  depth?: number
}) {
  if (depth >= 5 || (Array.isArray(value) && value.length > 100)) {
    return (
      <TechnicalValue
        label="reqs · достигнут предел структурного просмотра"
        value={value}
      />
    )
  }
  if (value !== undefined && value !== null && !Array.isArray(value)) {
    return (
      <FieldGroup>
        <Notice title="Нестандартное значение условий">
          reqs имеет тип «{dialogType(value)}». Оно не заменяется пустым
          массивом и не редактируется как стандартные условия.
        </Notice>
        <TechnicalValue label="Исходный reqs" value={value} />
      </FieldGroup>
    )
  }
  const entries = Array.isArray(value) ? value : []
  const basis = entries.map((entry, index) =>
    Array.isArray(originalValue) && index < originalValue.length
      ? originalValue[index]
      : entry
  )
  const edit = (index: number, next: unknown, original = basis[index]) => {
    if (!disabled)
      onChange(
        entries.map((entry, position) => (index === position ? next : entry)),
        basis.map((entry, position) => (index === position ? original : entry))
      )
  }
  const move = (index: number, offset: number) => {
    if (disabled || index + offset < 0 || index + offset >= entries.length)
      return
    const copy = [...entries]
    const original = [...basis]
    ;[copy[index], copy[index + offset]] = [copy[index + offset], copy[index]]
    ;[original[index], original[index + offset]] = [
      original[index + offset],
      original[index],
    ]
    onChange(copy, original)
  }
  return (
    <FieldGroup>
      {!entries.length && (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Условия не заданы</EmptyTitle>
            <EmptyDescription>
              Исходное значение: {dialogType(value)}. Требования не создаются
              при открытии карточки.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {entries.map((entry, index) => {
        if (!dialogRequirement(entry))
          return (
            <TechnicalValue
              key={index}
              label={`Условие ${index + 1} · неизвестная структура`}
              value={entry}
            />
          )
        const operator = entry[0]
        const known = DIALOG_KNOWN_OPERATORS.has(operator)
        const grouped = DIALOG_GROUP_OPERATORS.has(operator)
        return (
          <FieldSet key={index} className="min-w-0 rounded-lg border p-3">
            <FieldLegend variant="label">
              Условие {index + 1} · {operator}
            </FieldLegend>
            <div className="flex flex-wrap justify-end gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Поднять условие ${index + 1}`}
                disabled={disabled || !known || index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Опустить условие ${index + 1}`}
                disabled={disabled || !known || index === entries.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Удалить условие ${index + 1}`}
                disabled={disabled || !known}
                onClick={() => {
                  if (!disabled && known)
                    onChange(
                      entries.filter((_, position) => index !== position),
                      basis.filter((_, position) => index !== position)
                    )
                }}
              >
                <Trash2 />
              </Button>
            </div>
            <FieldGroup>
              <OperatorSelect
                value={operator}
                disabled={disabled || !known}
                shape={dialogRequirementShape(operator)}
                onChange={(next) => edit(index, [next, ...entry.slice(1)])}
              />
              {!known && (
                <FieldDescription>
                  Неизвестный оператор не исправляется автоматически. Аргументы
                  показаны без преобразования.
                </FieldDescription>
              )}
              {!entry.slice(1).length && (
                <FieldDescription>
                  Кортеж без аргументов; этот формат сохранён.
                </FieldDescription>
              )}
              {entry
                .slice(1)
                .map((argument, position) =>
                  grouped && position === 0 && Array.isArray(argument) ? (
                    <RequirementList
                      key={position}
                      value={argument}
                      originalValue={dialogAt(basis[index], [position + 1])}
                      disabled={disabled || !known}
                      depth={depth + 1}
                      onChange={(next, original) =>
                        edit(
                          index,
                          dialogPatchAt(entry, [position + 1], next),
                          dialogPatchAt(basis[index], [position + 1], original)
                        )
                      }
                    />
                  ) : (
                    <DataField
                      key={position}
                      label={`Аргумент ${position + 1}`}
                      value={argument}
                      originalValue={dialogAt(basis[index], [position + 1])}
                      disabled={disabled || !known}
                      onChange={(next) =>
                        edit(index, dialogPatchAt(entry, [position + 1], next))
                      }
                    />
                  )
                )}
            </FieldGroup>
          </FieldSet>
        )
      })}
      <AddRequirement
        disabled={disabled}
        onAdd={(next) => {
          if (!disabled) onChange([...entries, next], [...basis, next])
        }}
      />
    </FieldGroup>
  )
}

function AddRequirement({
  disabled,
  onAdd,
}: {
  disabled: boolean
  onAdd: (next: unknown[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [operator, setOperator] = useState("level_gt")
  const [argument, setArgument] = useState<unknown>("0")
  const [jsonArgument, setJsonArgument] = useState("[]")
  const [argumentError, setArgumentError] = useState("")
  const shape = dialogRequirementShape(operator)
  const noArgument = shape === "none"
  const grouped = shape === "group"
  const structured = shape === "items" || shape === "rank"
  const jsonId = useId()
  const add = () => {
    if (
      disabled ||
      (!noArgument && !grouped && !structured && dialogText(argument) === "")
    )
      return
    let nextArgument = argument
    if (structured) {
      try {
        nextArgument = JSON.parse(jsonArgument)
        if (!Array.isArray(nextArgument) || !nextArgument.length) {
          setArgumentError("Нужен непустой JSON-массив аргументов.")
          return
        }
        const issue = dialogJsonEditError(undefined, nextArgument)
        if (issue) {
          setArgumentError(issue)
          return
        }
      } catch (error) {
        setArgumentError(`JSON не разобран: ${errorText(error)}`)
        return
      }
    }
    onAdd(noArgument ? [operator] : [operator, nextArgument])
    setOpen(false)
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled}>
          <Plus data-icon="inline-start" />
          Добавить условие
        </Button>
      </DialogTrigger>
      <DialogContent className="overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Добавить условие ответа</DialogTitle>
          <DialogDescription>
            Меняется только массив reqs этой существующей записи, без запроса на
            создание нового ответа.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <OperatorSelect
            value={operator}
            disabled={disabled}
            onChange={(next) => {
              setOperator(next)
              const template = dialogNewRequirement(next)[1]
              setArgument(template)
              setJsonArgument(dialogJson(template))
              setArgumentError("")
            }}
          />
          {!noArgument && !grouped && !structured && (
            <DataField
              label="Аргумент проверки"
              value={argument}
              disabled={disabled}
              onChange={setArgument}
            />
          )}
          {structured && (
            <Field data-disabled={disabled} data-invalid={!!argumentError}>
              <FieldLabel htmlFor={jsonId}>
                {shape === "items" ? "Массив ID предметов" : "Аргументы ранга"}
              </FieldLabel>
              <Textarea
                id={jsonId}
                value={jsonArgument}
                rows={5}
                disabled={disabled}
                spellCheck={false}
                aria-invalid={!!argumentError}
                onChange={(event) => {
                  setJsonArgument(event.target.value)
                  setArgumentError("")
                }}
              />
              <FieldDescription>
                {shape === "items"
                  ? "Наблюдаемый формат: [2052, 2059]. Числа и строковые ID можно сохранить в их исходном типе."
                  : 'FG::DialogAnswer::rank передаёт данные в check_rank_reqs: ["kaktusklan", ["exp_ge", 2000]]. Семантика проверки не запускается редактором.'}
              </FieldDescription>
              {argumentError && <FieldError>{argumentError}</FieldError>}
            </Field>
          )}
          {grouped && (
            <FieldDescription>
              Будет добавлена пустая вложенная группа. Проверки внутри неё можно
              добавить в форме условий.
            </FieldDescription>
          )}
        </FieldGroup>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Отмена
            </Button>
          </DialogClose>
          <Button
            type="button"
            disabled={
              disabled ||
              (!noArgument &&
                !grouped &&
                !structured &&
                dialogText(argument) === "")
            }
            onClick={add}
          >
            Добавить условие
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function JsonValueDialog({
  label,
  value,
  originalValue = value,
  disabled,
  expected,
  onApply,
}: {
  label: string
  value: unknown
  originalValue?: unknown
  disabled: boolean
  expected: "object" | "array"
  onApply: (next: unknown) => void
}) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [error, setError] = useState("")
  const id = useId()
  const apply = () => {
    if (disabled) return
    try {
      const next: unknown = JSON.parse(text)
      if (
        next !== null &&
        (expected === "object" ? !dialogObject(next) : !Array.isArray(next))
      ) {
        setError(
          `Ожидается ${expected === "object" ? "JSON-объект" : "JSON-массив"} или null.`
        )
        return
      }
      const baseline =
        originalValue === null || originalValue === undefined
          ? value
          : mergeDialogJson(value, originalValue)
      const issue = dialogJsonEditError(baseline, next)
      if (issue) {
        setError(issue)
        return
      }
      onApply(mergeDialogJson(value, next))
      setOpen(false)
    } catch (error) {
      setError(`JSON не разобран: ${errorText(error)}`)
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setText(value === undefined ? "null" : dialogJson(value))
          setError("")
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-auto max-w-full whitespace-normal"
        >
          {disabled ? "Посмотреть JSON" : label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>
            Применение меняет только форму, не сохраняет запись. Пропущенные
            существующие ключи и элементы сохраняются; изменение исходных типов
            не допускается.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field data-disabled={disabled} data-invalid={!!error}>
            <FieldLabel htmlFor={id}>
              JSON · {expected === "object" ? "объект" : "массив"}
            </FieldLabel>
            <Textarea
              id={id}
              rows={16}
              className="[field-sizing:fixed] min-h-64 resize-y"
              value={text}
              disabled={disabled}
              spellCheck={false}
              aria-invalid={!!error}
              onChange={(event) => {
                setText(event.target.value)
                setError("")
              }}
            />
            {error && <FieldError>{error}</FieldError>}
          </Field>
        </FieldGroup>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Закрыть
            </Button>
          </DialogClose>
          {!disabled && (
            <Button type="button" onClick={apply}>
              Применить к форме
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

type ReadState<T> = { key: object; value?: T; error?: string }

function useDialogAnswers(id: string | null, revision: string, reload: number) {
  const key = useMemo(() => ({ id, revision, reload }), [id, revision, reload])
  const [state, setState] = useState<ReadState<DialogAnswerIndex> | null>(null)
  useEffect(() => {
    if (id === null) return
    let active = true
    readDialogAnswerIndex(id, () => active)
      .then((value) => {
        if (active) setState({ key, value })
      })
      .catch((error) => {
        if (active) setState({ key, error: errorText(error) })
      })
    return () => {
      active = false
    }
  }, [id, key])
  const current = state?.key === key ? state : null
  return {
    value: current?.value,
    error: current?.error,
    busy: id !== null && !current,
  }
}

function usePublishedDialogGraph(
  link: CatalogLink | null,
  revision: string,
  reload: number
) {
  const table = link?.table
  const id = link?.id
  const key = useMemo(
    () => ({ table, id, revision, reload }),
    [table, id, revision, reload]
  )
  const [state, setState] = useState<ReadState<CatalogGraph> | null>(null)
  useEffect(() => {
    if (!table || id === undefined) return
    let active = true
    catalogLinks(table, id)
      .then((value) => {
        if (active) setState({ key, value })
      })
      .catch((error) => {
        if (active) setState({ key, error: errorText(error) })
      })
    return () => {
      active = false
    }
  }, [table, id, key])
  const current = state?.key === key ? state : null
  return {
    value: current?.value,
    error: current?.error,
    busy: !!link && !current,
  }
}

function useDialogReferences(
  references: DialogReference[],
  revision: string,
  reload: number
) {
  const signature = JSON.stringify(references)
  const key = useMemo(
    () => ({ signature, revision, reload }),
    [signature, revision, reload]
  )
  const [state, setState] = useState<ReadState<DialogReferenceResult[]> | null>(
    null
  )
  useEffect(() => {
    const targets = JSON.parse(signature) as DialogReference[]
    if (!targets.length) return
    let active = true
    readDialogReferences(targets, () => active)
      .then((value) => {
        if (active) setState({ key, value })
      })
      .catch((error) => {
        if (active) setState({ key, error: errorText(error) })
      })
    return () => {
      active = false
    }
  }, [signature, key])
  const current = state?.key === key ? state : null
  return {
    value: current?.value,
    error: current?.error,
    busy: references.length > 0 && !current,
  }
}

function ReadLoading({ label }: { label: string }) {
  return (
    <div role="status" className="flex flex-col gap-2">
      <span className="text-sm text-muted-foreground">{label}</span>
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-8 w-2/3" />
    </div>
  )
}

function AnswerScope({
  index,
  busy,
  error,
  working,
  onRetry,
}: {
  index?: DialogAnswerIndex
  busy: boolean
  error?: string
  working: boolean
  onRetry: () => void
}) {
  if (busy)
    return (
      <ReadLoading label="Читаем связанные ответы по опубликованным ссылкам…" />
    )
  if (error)
    return (
      <FieldGroup>
        <Notice title="Список ответов не прочитан">{error}</Notice>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Повторить чтение
        </Button>
      </FieldGroup>
    )
  if (!index) return null
  return (
    <FieldGroup>
      <Notice
        title={
          working
            ? "Связи опубликованного мира, не черновика"
            : "Область списка ответов"
        }
      >
        Список построен по catalogLinks(dialogs), а не по встроенному answers.
        Прочитано {index.answers.length} записей из {index.referencedCount}{" "}
        опубликованных ссылок; предел графа — {DIALOG_ANSWER_SCOPE} ответов.
        catalogRecord может вернуть сохранённые черновики ответов, но изменённые
        dialog_id не перестраивают опубликованный список. Порядок ниже — sort_by
        прочитанных атрибутов.
      </Notice>
      {index.capped && (
        <Notice title="Область ограничена графом">
          Достигнут предел одношагового графа. Этот список не заявлен как
          полный: весь каталог dialog_answers не сканируется, отсутствующие за
          пределом графа ответы не проверены.
        </Notice>
      )}
      {index.graph.warnings.map((warning, index) => (
        <Notice
          key={`${index}-${warning.message}`}
          title="Предупреждение опубликованного каталога"
        >
          {warning.message}
        </Notice>
      ))}
      {!!index.failures.length && (
        <Notice title="Часть ответов не прочитана">
          <ul className="ml-4 flex list-disc flex-col gap-1">
            {index.failures.map((failure) => (
              <li key={failure.link.id}>
                Ответ {failure.link.id}: {failure.error}
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {!index.answers.length && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <GitBranch />
            </EmptyMedia>
            <EmptyTitle>
              {index.failures.length
                ? "Нет прочитанных ответов"
                : "В опубликованном графе ответов нет"}
            </EmptyTitle>
            <EmptyDescription>
              API редактирует только существующие записи; кнопки создания ответа
              здесь нет.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </FieldGroup>
  )
}

function ReferenceView({
  reference,
  result,
  busy,
  onNavigate,
  compact = false,
}: {
  reference: DialogReference
  result?: DialogReferenceResult
  busy: boolean
  onNavigate: (link: CatalogLink) => void
  compact?: boolean
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {!compact && (
        <p className="text-xs text-muted-foreground">
          {reference.label} · {reference.path}
        </p>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <ArrowRight
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
        {result?.record ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-auto max-w-full justify-start whitespace-normal"
            onClick={() =>
              onNavigate({ table: reference.table, id: reference.id })
            }
          >
            <ExternalLink data-icon="inline-start" />
            {result.record.name || reference.id} · {reference.id}
          </Button>
        ) : (
          <Badge variant="outline" className="max-w-full whitespace-normal">
            {reference.table} / {reference.id} ·{" "}
            {busy ? "проверяем" : "не подтверждено"}
          </Badge>
        )}
        {result?.record?.draft && (
          <Badge variant="secondary">карточка-черновик</Badge>
        )}
      </div>
      {!compact && (
        <p className="text-xs text-muted-foreground">
          {reference.evidence === "parameter"
            ? "Целевая запись проверяется по ID; этот параметр не доказывает переход или отказ на сервере."
            : reference.evidence === "catalog"
              ? "Соответствие object_id → room_objects подтверждено реализацией каталога для InteractObject."
              : "Привязка подтверждена схемой DialogAnswer, не выполнением действия."}
        </p>
      )}
      {result?.error && (
        <p role="status" className="text-xs break-words text-muted-foreground">
          Проверка записи не удалась: {result.error}
        </p>
      )}
      {result?.rooms.map((room) => (
        <Button
          type="button"
          key={`${room.kind}-${room.link.id}`}
          variant="outline"
          size="sm"
          className="h-auto max-w-full justify-start whitespace-normal"
          onClick={() => onNavigate(room.link)}
        >
          {room.kind === "object-destination"
            ? "Указанная комната назначения"
            : "Комната объекта"}
          : {room.label} · {room.link.id}
        </Button>
      ))}
      {result?.roomWarnings.map((message, index) => (
        <p key={index} className="text-xs text-muted-foreground">
          {message}
        </p>
      ))}
    </div>
  )
}

function BranchAnswer({
  id,
  attributes,
  effective,
  references,
  findReference,
  busy,
  onNavigate,
  openAnswer = false,
}: {
  id: string
  attributes: EntityAttributes
  effective: EntityAttributes
  references: DialogReference[]
  findReference: (
    reference: DialogReference
  ) => DialogReferenceResult | undefined
  busy: boolean
  onNavigate: (link: CatalogLink) => void
  openAnswer?: boolean
}) {
  const value = (key: string) => dialogValue(attributes, effective, key)
  const info = dialogAnswerClass(value("class"))
  return (
    <section
      className="flex min-w-0 flex-col gap-3 rounded-lg border p-4"
      aria-label={`Ветвь ответа ${id}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">Ответ {id}</span>
        <Badge variant="secondary" className="max-w-full whitespace-normal">
          {dialogText(value("class")) || "без класса"}
        </Badge>
        {openAnswer && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onNavigate({ table: "dialog_answers", id })}
          >
            Открыть ответ
          </Button>
        )}
      </div>
      <p className="text-sm break-words whitespace-pre-wrap">
        {dialogPreviewText(value("text")) || "Текст ответа не задан."}
      </p>
      <p className="text-xs text-muted-foreground">
        {info.description ??
          `${info.label}. Обработчик этого класса не подтверждён.`}
      </p>
      {references.length ? (
        <ul className="flex flex-col gap-3">
          {references.map((reference) => (
            <li key={`${reference.path}-${reference.id}`}>
              <ReferenceView
                reference={reference}
                result={findReference(reference)}
                busy={busy}
                onNavigate={onNavigate}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">
          Подтверждённых привязок или проверяемых ID следующего узла в полях
          этой реплики нет. Это не доказательство окончания диалога.
        </p>
      )}
    </section>
  )
}

function PublishedEdges({
  graph,
  busy,
  error,
  working,
  onNavigate,
}: {
  graph?: CatalogGraph
  busy: boolean
  error?: string
  working: boolean
  onNavigate: (link: CatalogLink) => void
}) {
  if (busy)
    return (
      <ReadLoading label="Читаем одношаговый опубликованный граф ответа…" />
    )
  if (error)
    return <Notice title="Опубликованный граф не прочитан">{error}</Notice>
  if (!graph) return null
  return (
    <FieldSet>
      <FieldLegend variant="label">
        Связи опубликованного ответа · catalogLinks
      </FieldLegend>
      <FieldDescription>
        {working ? "Есть черновик или несохранённые правки. " : ""}Этот граф
        построен по world.db и не учитывает ни текущие правки, ни сохранённые
        черновики. Это связи данных, не последовательность серверных действий.
      </FieldDescription>
      {graph.warnings.map((warning, index) => (
        <Notice key={index} title="Предупреждение каталога">
          {warning.message}
        </Notice>
      ))}
      <ul className="flex flex-col gap-3">
        {graph.edges.map((edge, index) => {
          const node = graph.nodes.find(
            (node) => node.table === edge.to.table && node.id === edge.to.id
          )
          return (
            <li
              key={`${index}-${edge.path}`}
              className="flex min-w-0 flex-col gap-1"
            >
              <p className="text-xs text-muted-foreground">
                {edge.path} · {edge.kind}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!node || node.missing}
                className="h-auto max-w-full justify-start self-start whitespace-normal"
                onClick={() => {
                  if (node && !node.missing) onNavigate(edge.to)
                }}
              >
                {node?.label || `${edge.to.table} / ${edge.to.id}`}
                {node?.missing ? " · нет записи" : ""}
              </Button>
            </li>
          )
        })}
      </ul>
      {!graph.edges.length && (
        <FieldDescription>
          В пределах одношагового графа связи не найдены.
        </FieldDescription>
      )}
      <Separator />
    </FieldSet>
  )
}
