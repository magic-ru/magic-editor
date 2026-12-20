import type { EntityAttributes } from "@/components/world/entity-editor-types"
import {
  catalogLinks,
  catalogRecord,
  type CatalogGraph,
  type CatalogLink,
  type CatalogRecord,
} from "@/lib/catalog-api"
import {
  dialogId,
  dialogObject,
  dialogValue,
  sortDialogAnswers,
} from "./dialog-editor-model"

export const DIALOG_ANSWER_PAGE_SIZE = 20
export const DIALOG_ANSWER_SCOPE = 199
const READ_CONCURRENCY = 6

export type DialogReadApi = {
  record: (table: string, id: string) => Promise<CatalogRecord>
  links: (table: string, id: string) => Promise<CatalogGraph>
}

const api: DialogReadApi = { record: catalogRecord, links: catalogLinks }
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error)
export const dialogLinkKey = (link: CatalogLink) =>
  JSON.stringify([link.table, link.id])

export type DialogReference = CatalogLink & {
  path: string
  label: string
  evidence: "schema" | "catalog" | "parameter"
}

export type DialogReferenceResult = DialogReference & {
  record?: CatalogRecord
  error?: string
  rooms: { link: CatalogLink; label: string; kind: string }[]
  roomWarnings: string[]
}

export type DialogAnswerIndex = {
  graph: CatalogGraph
  answers: CatalogRecord[]
  referencedCount: number
  capped: boolean
  failures: { link: CatalogLink; error: string }[]
}

async function readBatch<T>(
  jobs: (() => Promise<T>)[],
  active: () => boolean
): Promise<PromiseSettledResult<T>[]> {
  const results: PromiseSettledResult<T>[] = []
  for (
    let index = 0;
    index < jobs.length && active();
    index += READ_CONCURRENCY
  ) {
    results.push(
      ...(await Promise.allSettled(
        jobs.slice(index, index + READ_CONCURRENCY).map((job) => job())
      ))
    )
  }
  return results
}

function missingNode(graph: CatalogGraph, link: CatalogLink): boolean {
  return graph.nodes.some(
    (node) => node.table === link.table && node.id === link.id && node.missing
  )
}

export async function readDialogAnswerIndex(
  id: string,
  active = () => true,
  source: DialogReadApi = api
): Promise<DialogAnswerIndex> {
  const graph = await source.links("dialogs", id)
  const seen = new Set<string>()
  const links = graph.edges
    .filter((edge) => {
      if (
        edge.kind !== "dialog-answer" ||
        edge.from.table !== "dialogs" ||
        edge.from.id !== id ||
        edge.to.table !== "dialog_answers"
      )
        return false
      const key = dialogLinkKey(edge.to)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .map((edge) => edge.to)
  const scoped = links.slice(0, DIALOG_ANSWER_SCOPE)
  const failures = scoped
    .filter((link) => missingNode(graph, link))
    .map((link) => ({
      link,
      error: "Каталог пометил запись как отсутствующую.",
    }))
  const readable = scoped.filter((link) => !missingNode(graph, link))
  const results = await readBatch(
    readable.map((link) => () => source.record(link.table, link.id)),
    active
  )
  const answers: CatalogRecord[] = []
  results.forEach((result, index) => {
    if (result.status === "fulfilled") answers.push(result.value)
    else
      failures.push({ link: readable[index], error: errorText(result.reason) })
  })
  return {
    graph,
    answers: sortDialogAnswers(answers),
    referencedCount: links.length,
    capped:
      links.length >= DIALOG_ANSWER_SCOPE ||
      graph.nodes.length >= DIALOG_ANSWER_SCOPE + 1 ||
      graph.warnings.some((warning) =>
        warning.message.startsWith("Граф обрезан")
      ),
    failures,
  }
}

export function dialogAnswerReferences(
  attributes: EntityAttributes,
  effective: EntityAttributes,
  includeParent = true
): DialogReference[] {
  const references: DialogReference[] = []
  const add = (
    table: string,
    value: unknown,
    path: string,
    label: string,
    evidence: DialogReference["evidence"]
  ) => {
    const id = dialogId(value)
    if (id !== null) references.push({ table, id, path, label, evidence })
  }
  if (includeParent)
    add(
      "dialogs",
      dialogValue(attributes, effective, "dialog_id"),
      "dialog_id",
      "Родительский диалог",
      "schema"
    )
  add(
    "quests",
    dialogValue(attributes, effective, "quest_id"),
    "quest_id",
    "Квест записи",
    "schema"
  )
  const params = dialogObject(dialogValue(attributes, effective, "params"))
  if (params) {
    // Эти параметры дают ссылки на найденные записи, но не доказательство серверного перехода.
    add(
      "dialogs",
      params.next_dialog_id,
      "params.next_dialog_id",
      "Указанный диалог",
      "parameter"
    )
    add(
      "dialogs",
      params.reject_dialog_id,
      "params.reject_dialog_id",
      "Дополнительный диалог",
      "parameter"
    )
    if (dialogValue(attributes, effective, "class") === "InteractObject") {
      add(
        "room_objects",
        params.object_id,
        "params.object_id",
        "Объект мира",
        "catalog"
      )
    }
  }
  return references
}

export async function readDialogReferences(
  references: DialogReference[],
  active = () => true,
  source: DialogReadApi = api
): Promise<DialogReferenceResult[]> {
  const unique = [
    ...new Map(
      references.map((reference) => [dialogLinkKey(reference), reference])
    ).values(),
  ]
  const records = await readBatch(
    unique.map(
      (reference) => () => source.record(reference.table, reference.id)
    ),
    active
  )
  const recordMap = new Map(
    unique
      .slice(0, records.length)
      .map((reference, index) => [dialogLinkKey(reference), records[index]])
  )
  const objects = unique.filter(
    (reference) =>
      reference.table === "room_objects" &&
      recordMap.get(dialogLinkKey(reference))?.status === "fulfilled"
  )
  const graphs = await readBatch(
    objects.map(
      (reference) => () => source.links(reference.table, reference.id)
    ),
    active
  )
  const graphMap = new Map(
    objects
      .slice(0, graphs.length)
      .map((reference, index) => [dialogLinkKey(reference), graphs[index]])
  )
  return references.map((reference) => {
    const loaded = recordMap.get(dialogLinkKey(reference))
    const graphResult = graphMap.get(dialogLinkKey(reference))
    const rooms: DialogReferenceResult["rooms"] = []
    const roomWarnings: string[] = []
    if (graphResult?.status === "fulfilled") {
      const graph = graphResult.value
      for (const edge of graph.edges) {
        if (
          edge.from.table !== reference.table ||
          edge.from.id !== reference.id ||
          edge.to.table !== "rooms" ||
          !["object-room", "object-destination"].includes(edge.kind)
        )
          continue
        const node = graph.nodes.find(
          (node) => node.table === edge.to.table && node.id === edge.to.id
        )
        if (node && !node.missing)
          rooms.push({ link: edge.to, label: node.label, kind: edge.kind })
      }
      roomWarnings.push(...graph.warnings.map((warning) => warning.message))
    } else if (graphResult?.status === "rejected") {
      roomWarnings.push(
        `Не удалось проверить комнаты объекта: ${errorText(graphResult.reason)}`
      )
    }
    return {
      ...reference,
      record: loaded?.status === "fulfilled" ? loaded.value : undefined,
      error:
        loaded?.status === "rejected"
          ? errorText(loaded.reason)
          : loaded
            ? undefined
            : "Проверка не завершена.",
      rooms,
      roomWarnings,
    }
  })
}
