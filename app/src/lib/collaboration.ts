import type { Draft } from "@/lib/view"

import { sameEntityValue as same } from "@/lib/entity-drafts"

/** Накладывает локальную историю на принятую сервером карту, сохраняя чужие правки. */
export function rebaseDraft(base: Draft, local: Draft, remote: Draft): Draft {
  if (local.room.id !== base.room.id) return local
  if (same(local, base)) return remote
  const merge = (b: unknown, l: unknown, r: unknown, path: string): unknown => {
    if (same(l, b)) return r
    if (same(r, b) || same(l, r)) return l
    if (
      ["cells", "tiles", "subtiles", "light", "sublight"].includes(path) &&
      Array.isArray(b) &&
      Array.isArray(l) &&
      Array.isArray(r)
    )
      return r.map((value, i) => merge(b[i], l[i], value, `${path}[${i}]`))
    if (
      path !== "coords" &&
      b &&
      l &&
      r &&
      typeof b === "object" &&
      typeof l === "object" &&
      typeof r === "object" &&
      !Array.isArray(b) &&
      !Array.isArray(l) &&
      !Array.isArray(r)
    ) {
      const before = b as Record<string, unknown>,
        mine = l as Record<string, unknown>,
        theirs = r as Record<string, unknown>
      return Object.fromEntries(
        [
          ...new Set([
            ...Object.keys(before),
            ...Object.keys(mine),
            ...Object.keys(theirs),
          ]),
        ]
          .map((key) => [key, merge(before[key], mine[key], theirs[key], key)])
          .filter(([, value]) => value !== undefined)
      )
    }
    // При совпавших изменённых полях undo не должен отменять чужую версию.
    return r
  }
  const keyed = (draft: Draft) =>
    new Map(draft.objects.map((object) => [object.id ?? object, object]))
  const before = keyed(base),
    mine = keyed(local),
    theirs = keyed(remote)
  const objects = [
    ...new Set([...theirs.keys(), ...mine.keys(), ...before.keys()]),
  ].flatMap((id) => {
    const value = merge(before.get(id), mine.get(id), theirs.get(id), "object")
    return value === undefined ? [] : [value as Draft["objects"][number]]
  })
  const result = {
    room: merge(base.room, local.room, remote.room, "room") as Draft["room"],
    objects,
  }
  return same(result, remote) ? remote : result
}

export function mergeLocalDraft(
  base: Draft,
  local: Draft,
  remote: Draft
): { draft: Draft; conflicts: string[] } {
  const conflicts: string[] = []
  const object = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === "object" && !Array.isArray(value)
  const merge = (
    before: unknown,
    mine: unknown,
    theirs: unknown,
    path: string
  ): unknown => {
    if (same(mine, before)) return theirs
    if (same(theirs, before) || same(mine, theirs)) return mine
    if (
      [
        "room.cells",
        "room.tiles",
        "room.subtiles",
        "room.light",
        "room.sublight",
      ].includes(path) &&
      Array.isArray(before) &&
      Array.isArray(mine) &&
      Array.isArray(theirs) &&
      before.length === mine.length &&
      before.length === theirs.length
    ) {
      return mine.map((value, index) =>
        merge(before[index], value, theirs[index], `${path}[${index}]`)
      )
    }
    if (
      !path.endsWith(".coords") &&
      object(before) &&
      object(mine) &&
      object(theirs)
    ) {
      return Object.fromEntries(
        [
          ...new Set([
            ...Object.keys(before),
            ...Object.keys(mine),
            ...Object.keys(theirs),
          ]),
        ]
          .map((key) => [
            key,
            merge(before[key], mine[key], theirs[key], `${path}.${key}`),
          ])
          .filter(([, value]) => value !== undefined)
      )
    }
    conflicts.push(path)
    return mine
  }
  const keyed = (value: Draft) =>
    new Map(value.objects.map((entry) => [entry.id ?? entry, entry]))
  const b = keyed(base),
    l = keyed(local),
    r = keyed(remote)
  const objects = [...new Set([...r.keys(), ...l.keys(), ...b.keys()])].flatMap(
    (id) => {
      const value = merge(
        b.get(id),
        l.get(id),
        r.get(id),
        `objects[${typeof id === "number" ? id : "new"}]`
      )
      return value === undefined ? [] : [value as Draft["objects"][number]]
    }
  )
  const draft = {
    room: merge(base.room, local.room, remote.room, "room") as Draft["room"],
    objects,
  }
  return { draft: same(draft, remote) ? remote : draft, conflicts }
}
