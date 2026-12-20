import type { CatalogLink, CatalogRecord } from "@/lib/catalog-api"

export type EntityAttributes = Record<string, unknown>

export type EntityEditorProps = {
  table: string
  record: CatalogRecord
  attributes: EntityAttributes
  effective: EntityAttributes
  disabled: boolean
  onChange: (attributes: EntityAttributes) => void
  onNavigate: (link: CatalogLink) => void
  onValidationChange?: (errors: string[]) => void
}

export const entityText = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value) : ""

export const entityObject = (value: unknown): EntityAttributes | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as EntityAttributes)
    : null

export const withEntityField = (
  attributes: EntityAttributes,
  field: string,
  value: unknown
): EntityAttributes => ({ ...attributes, [field]: value })
