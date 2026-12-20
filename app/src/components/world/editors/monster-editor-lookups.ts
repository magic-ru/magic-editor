import { useEffect, useMemo, useState } from "react"
import {
  catalogRecord,
  catalogRows,
  type CatalogLink,
  type CatalogRecord,
  type CatalogRow,
} from "@/lib/catalog-api"

export const monsterLinkKey = (link: CatalogLink) => `${link.table}/${link.id}`

export function useMonsterRecords(links: CatalogLink[], context: string) {
  const request = JSON.stringify([
    context,
    [...new Set(links.map(monsterLinkKey))].sort(),
  ])
  const [result, setResult] = useState<{
    request: { key: string } | null
    records: Record<string, CatalogRecord>
    errors: Record<string, string>
  }>({ request: null, records: {}, errors: {} })
  const token = useMemo(() => ({ key: request }), [request])
  useEffect(() => {
    let live = true
    const [, keys] = JSON.parse(token.key) as [string, string[]]
    Promise.allSettled(
      keys.map((key) => {
        const slash = key.indexOf("/")
        return catalogRecord(key.slice(0, slash), key.slice(slash + 1))
      })
    ).then((responses) => {
      if (!live) return
      const records: Record<string, CatalogRecord> = {}
      const errors: Record<string, string> = {}
      responses.forEach((response, index) => {
        if (response.status === "fulfilled")
          records[keys[index]] = response.value
        else
          errors[keys[index]] =
            response.reason instanceof Error
              ? response.reason.message
              : String(response.reason)
      })
      setResult({ request: token, records, errors })
    })
    return () => {
      live = false
    }
  }, [token])
  return useMemo(
    () =>
      result.request === token
        ? { records: result.records, errors: result.errors, busy: false }
        : {
            records: {} as Record<string, CatalogRecord>,
            errors: {} as Record<string, string>,
            busy: true,
          },
    [token, result]
  )
}

export function useMonsterSearch(
  table: string,
  query: string,
  enabled: boolean
) {
  const request = JSON.stringify([table, query, enabled])
  const [result, setResult] = useState<{
    request: { key: string } | null
    rows: CatalogRow[]
    error: string
    total: number
  }>({ request: null, rows: [], error: "", total: 0 })
  const token = useMemo(() => ({ key: request }), [request])
  useEffect(() => {
    const [target, text, active] = JSON.parse(token.key) as [
      string,
      string,
      boolean,
    ]
    if (!active) return
    let live = true
    const timer = setTimeout(() => {
      catalogRows(target, text, 0, 30)
        .then((response) => {
          if (live)
            setResult({
              request: token,
              rows: response.rows,
              error: "",
              total: response.total,
            })
        })
        .catch((error: unknown) => {
          if (live)
            setResult({
              request: token,
              rows: [],
              error: error instanceof Error ? error.message : String(error),
              total: 0,
            })
        })
    }, 180)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [token])
  return result.request === token
    ? {
        rows: result.rows,
        error: result.error,
        total: result.total,
        busy: false,
      }
    : { rows: [], error: "", total: 0, busy: enabled }
}
