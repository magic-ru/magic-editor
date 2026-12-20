import { useEffect, useMemo, useState } from "react"
import { catalogRecord, type CatalogRecord } from "@/lib/catalog-api"
import type { EntityAttributes } from "@/components/world/entity-editor-types"
import {
  editedQuestReferences,
  questMissingRecord,
  type QuestIssue,
  type QuestReference,
} from "./quest-model"

export type QuestRecordLookup =
  | { status: "idle" | "loading"; record?: undefined }
  | { status: "loaded"; record: CatalogRecord }
  | { status: "missing" | "unavailable"; record?: undefined }

export function useQuestRecord(table: string, id: string): QuestRecordLookup {
  const request = useMemo(() => ({ table, id }), [table, id])
  const [result, setResult] = useState<{ request: typeof request; lookup: QuestRecordLookup } | null>(null)
  useEffect(() => {
    if (!request.id) return
    let live = true
    Promise.resolve().then(() => catalogRecord(request.table, request.id)).then(
      record => { if (live) setResult({ request, lookup: { status: "loaded", record } }) },
      error => { if (live) setResult({ request, lookup: { status: questMissingRecord(error) ? "missing" : "unavailable" } }) },
    )
    return () => { live = false }
  }, [request])
  return !id ? { status: "idle" } : result?.request === request ? result.lookup : { status: "loading" }
}

export type QuestReferenceValidation = { issues: QuestIssue[]; unavailable: boolean; pending: boolean }

export async function checkQuestReferences(
  references: readonly QuestReference[],
  load: (table: string, id: string) => Promise<unknown> = catalogRecord,
): Promise<Omit<QuestReferenceValidation, "pending">> {
  const unique = new Map<string, QuestReference>()
  for (const reference of references) unique.set(JSON.stringify([reference.table, reference.id]), reference)
  const values = [...unique.entries()]
  const settled = await Promise.allSettled(values.map(([, reference]) => Promise.resolve().then(() => load(reference.table, reference.id))))
  const missing = new Set<string>()
  let unavailable = false
  settled.forEach((result, index) => {
    if (result.status !== "rejected") return
    if (questMissingRecord(result.reason)) missing.add(values[index][0])
    else unavailable = true
  })
  return {
    issues: references.filter(reference => missing.has(JSON.stringify([reference.table, reference.id])))
      .map(reference => ({ path: reference.path, message: `Запись ${reference.table} #${reference.id} не найдена.` })),
    unavailable,
  }
}

export function useQuestReferenceValidation(attributes: EntityAttributes, touched: ReadonlySet<string>): QuestReferenceValidation {
  const referencesKey = JSON.stringify(editedQuestReferences(attributes, touched))
  const references = useMemo(() => JSON.parse(referencesKey) as QuestReference[], [referencesKey])
  const [result, setResult] = useState<{ references: QuestReference[]; value: Omit<QuestReferenceValidation, "pending"> } | null>(null)
  useEffect(() => {
    if (!references.length) return
    let live = true
    checkQuestReferences(references).then(value => { if (live) setResult({ references, value }) })
    return () => { live = false }
  }, [references])
  if (!references.length) return { issues: [], unavailable: false, pending: false }
  return result?.references === references
    ? { ...result.value, pending: false }
    : { issues: [], unavailable: false, pending: true }
}
