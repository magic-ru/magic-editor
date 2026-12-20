import { invoke } from "@tauri-apps/api/core"
import { isTauri } from "@/lib/api"
import { browserCommand } from "@/lib/api-web"

export type CatalogTable = {
  name: string
  label: string
  primaryKey: string[]
  rows: number
  editable: boolean
}
export type CatalogRow = {
  id: string
  name: string
  columns: Record<string, unknown>
  attributes: Record<string, unknown> | null
  jsonError?: string
  effective: Record<string, unknown>
  mismatches: { field: string; column: unknown; json: unknown }[]
  revision: string
  draft: boolean
  sourceChanged?: boolean
}
export type CatalogRows = {
  table: string
  primaryKey: string[]
  total: number
  offset: number
  rows: CatalogRow[]
}
export type CatalogRecord = CatalogRow
export type CatalogSaveResult = CatalogRecord & {
  revision: string
  draft: boolean
}
export type CatalogFilters = Record<string, string>
export type CatalogFacet = {
  field: string
  values: { value: string; count: number }[]
}
export type CatalogLink = { table: string; id: string }
export type CatalogGraph = {
  nodes: {
    table: string
    id: string
    label: string
    kind: string
    missing: boolean
  }[]
  edges: { from: CatalogLink; to: CatalogLink; kind: string; path: string }[]
  warnings: { message: string }[]
}

export const command = <T>(name: string, args: Record<string, unknown> = {}) =>
  isTauri() ? invoke<T>(name, args) : browserCommand<T>(name, args)

export const catalogTables = () => command<CatalogTable[]>("catalog_tables")
export const catalogRows = (
  table: string,
  query = "",
  offset = 0,
  limit = 50,
  filters: CatalogFilters = {}
) =>
  command<CatalogRows>("catalog_rows", { table, query, offset, limit, filters })
export const catalogFacets = (
  table: string,
  fields: string[],
  filters: CatalogFilters = {}
) => command<CatalogFacet[]>("catalog_facets", { table, fields, filters })
export const catalogRecord = (table: string, id: string) =>
  command<CatalogRecord>("catalog_record", { table, id })
export const catalogLinks = (table: string, id: string) =>
  command<CatalogGraph>("catalog_links", { table, id })
export const catalogSave = (
  table: string,
  id: string,
  attributes: Record<string, unknown>,
  baseRevision: string
) =>
  command<CatalogSaveResult>("catalog_save", {
    table,
    id,
    attributes,
    baseRevision,
  })
export const catalogDiscard = (
  table: string,
  id: string,
  baseRevision: string
) => command<CatalogSaveResult>("catalog_discard", { table, id, baseRevision })

export type QuestRouteData = {
  paths: {
    kind: "give" | "turnin" | "condition"
    npc: string
    room: string
    steps: {
      dialogId: string
      message: string
      answerId: string
      text: string
      action: string
      requirements: string[]
    }[]
  }[]
  previous: { id: string; name: string }[]
  next: { id: string; name: string }[]
}
export const questRoute = (id: string) =>
  command<QuestRouteData>("quest_route", { id })

export type QuestPlan = {
  records: { table: string; id: string; label?: string | null }[]
  revision: string
}
export const questPlan = () => command<QuestPlan>("quest_plan")
export const exportQuests = (revision: string) =>
  command<{ path: string; count: number }>("quest_export", { revision })
