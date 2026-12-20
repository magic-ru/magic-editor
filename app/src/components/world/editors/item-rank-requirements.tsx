import { useId, useState } from "react"
import { ArrowUpRightIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { CatalogLink } from "@/lib/catalog-api"
import {
  ItemJsonField,
  ItemNumberField,
  type ItemFieldScope,
} from "./item-editor-fields"
import {
  itemKeyError,
  itemNumber,
  itemObject,
  itemScalar,
  withItemPath,
  withoutItemPath,
} from "./item-editor-model"

export function ItemRankRequirements({
  errors,
  onNavigate,
  ...scope
}: ItemFieldScope & {
  errors: Record<string, string>
  onNavigate: (link: CatalogLink) => void
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState("")
  const [level, setLevel] = useState("1")
  const [attempted, setAttempted] = useState(false)
  const ranks = itemObject(scope.value)
  if (!ranks && scope.value != null) {
    return (
      <ItemJsonField
        {...scope}
        label="Требования к рангам"
        description="Нестандартная структура сохранена без преобразования."
      />
    )
  }
  const codeError = itemKeyError(code, ranks)
  const levelNumber = itemNumber(level)
  const levelError =
    levelNumber === null ? "Укажите числовую ступень ранга." : null
  return (
    <FieldGroup>
      {ranks && Object.keys(ranks).length ? (
        Object.entries(ranks).map(([rank, value]) => {
          const rankScope: ItemFieldScope = {
            ...scope,
            path: [...scope.path, rank],
            value,
            error: errors[`req_rank.${rank}`],
            onValueChange: (next) =>
              scope.onValueChange(withItemPath(ranks, [rank], next)),
          }
          return (
            <FieldSet key={rank}>
              <FieldLegend variant="label">{rank}</FieldLegend>
              <FieldGroup>
                {itemScalar(value) ? (
                  <ItemNumberField
                    {...rankScope}
                    label="Требуемая ступень"
                    nullable={false}
                    action={
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={scope.disabled}
                        aria-label={`Удалить требование ранга ${rank}`}
                        onClick={() =>
                          scope.onValueChange(withoutItemPath(ranks, [rank]))
                        }
                      >
                        <Trash2Icon data-icon="inline-start" />
                      </Button>
                    }
                  />
                ) : (
                  <ItemJsonField
                    {...rankScope}
                    label="Развёрнутое требование"
                  />
                )}
                <Field orientation="horizontal">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onNavigate({ table: "ranks", id: rank })}
                  >
                    <ArrowUpRightIcon data-icon="inline-start" />
                    Открыть ранг
                  </Button>
                </Field>
              </FieldGroup>
            </FieldSet>
          )
        })
      ) : (
        <Empty className="py-4">
          <EmptyHeader>
            <EmptyTitle>Требований к рангам нет</EmptyTitle>
            <EmptyDescription>
              Можно добавить ступень репутации или другого ранга.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      <Field>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit"
          disabled={scope.disabled}
          aria-expanded={open}
          aria-controls={`${id}-form`}
          onClick={() => setOpen((previous) => !previous)}
        >
          <PlusIcon data-icon="inline-start" />
          {open ? "Закрыть добавление" : "Добавить требование"}
        </Button>
      </Field>
      {open && (
        <FieldSet id={`${id}-form`}>
          <FieldLegend variant="label">Новое требование</FieldLegend>
          <FieldGroup className="grid grid-cols-1 gap-3 @xl/item-editor:grid-cols-2">
            <Field
              data-disabled={scope.disabled}
              data-invalid={attempted && Boolean(codeError)}
            >
              <FieldLabel htmlFor={`${id}-rank`}>Код ранга</FieldLabel>
              <Input
                id={`${id}-rank`}
                value={code}
                placeholder="Например, kaktusklan"
                autoComplete="off"
                disabled={scope.disabled}
                aria-invalid={attempted && Boolean(codeError)}
                onChange={(event) => setCode(event.target.value)}
              />
              <FieldError>{attempted ? codeError : null}</FieldError>
            </Field>
            <Field
              data-disabled={scope.disabled}
              data-invalid={attempted && Boolean(levelError)}
            >
              <FieldLabel htmlFor={`${id}-level`}>Требуемая ступень</FieldLabel>
              <Input
                id={`${id}-level`}
                inputMode="decimal"
                value={level}
                disabled={scope.disabled}
                aria-invalid={attempted && Boolean(levelError)}
                onChange={(event) => setLevel(event.target.value)}
              />
              <FieldError>{attempted ? levelError : null}</FieldError>
            </Field>
          </FieldGroup>
          <Field>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-fit"
              disabled={scope.disabled}
              onClick={() => {
                setAttempted(true)
                if (codeError || levelError || scope.disabled) return
                scope.onValueChange(withItemPath(ranks, [code], levelNumber))
                setCode("")
                setAttempted(false)
                setOpen(false)
              }}
            >
              Добавить ранг
            </Button>
          </Field>
        </FieldSet>
      )}
    </FieldGroup>
  )
}
