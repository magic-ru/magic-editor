export type EntityAttributes = Record<string, unknown>
export type EntityConflict = { path: string[]; local: unknown; remote: unknown }
export type EntityRecovery = {
  version: 1
  table: string
  id: string
  baseRevision: string
  baseAttributes: EntityAttributes
  text: string
  updatedAt: number
  conflicts?: EntityConflict[]
}

export const parseEntityAttributes = (
  text: string
): EntityAttributes | null => {
  try {
    const value: unknown = JSON.parse(text, (_key, value: unknown) => {
      if (typeof value === "number" && !Number.isFinite(value))
        throw new Error("Число вне допустимого диапазона")
      return value
    })
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as EntityAttributes)
      : null
  } catch {
    return null
  }
}

export function sameEntityValue(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((value, index) => sameEntityValue(value, right[index]))
    )
  }
  if (
    left &&
    right &&
    typeof left === "object" &&
    typeof right === "object" &&
    !Array.isArray(left) &&
    !Array.isArray(right)
  ) {
    const a = left as EntityAttributes,
      b = right as EntityAttributes
    return (
      Object.keys(a).length === Object.keys(b).length &&
      Object.keys(a).every(
        (key) => Object.hasOwn(b, key) && sameEntityValue(a[key], b[key])
      )
    )
  }
  return false
}

export function mergeEntityAttributes(
  base: EntityAttributes,
  local: EntityAttributes,
  remote: EntityAttributes
) {
  const conflicts: EntityConflict[] = []
  const merge = (
    before: unknown,
    mine: unknown,
    theirs: unknown,
    path: string[]
  ): unknown => {
    if (sameEntityValue(mine, before)) return theirs
    if (sameEntityValue(theirs, before) || sameEntityValue(mine, theirs))
      return mine
    if (
      before &&
      mine &&
      theirs &&
      typeof before === "object" &&
      typeof mine === "object" &&
      typeof theirs === "object" &&
      !Array.isArray(before) &&
      !Array.isArray(mine) &&
      !Array.isArray(theirs)
    ) {
      const b = before as EntityAttributes,
        l = mine as EntityAttributes,
        r = theirs as EntityAttributes
      return Object.fromEntries(
        [...new Set([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)])]
          .map((key) => [key, merge(b[key], l[key], r[key], [...path, key])])
          .filter(([, value]) => value !== undefined)
      )
    }
    conflicts.push({ path, local: mine, remote: theirs })
    return mine
  }
  return {
    attributes: merge(base, local, remote, []) as EntityAttributes,
    conflicts,
  }
}

export function setEntityPath(
  attributes: EntityAttributes,
  path: string[],
  value: unknown
): EntityAttributes {
  const [field, ...rest] = path
  if (field === undefined) return attributes
  if (rest.length) {
    const child = attributes[field]
    return {
      ...attributes,
      [field]: setEntityPath(
        child && typeof child === "object" && !Array.isArray(child)
          ? (child as EntityAttributes)
          : {},
        rest,
        value
      ),
    }
  }
  if (value === undefined) {
    return Object.fromEntries(
      Object.entries(attributes).filter(([key]) => key !== field)
    )
  }
  return { ...attributes, [field]: value }
}

export const entityRecoveryKey = (table: string, id: string) =>
  `magic-editor:entity-recovery:${encodeURIComponent(table)}:${encodeURIComponent(id)}`

export function readEntityRecovery(
  storage: Storage,
  table: string,
  id: string
): EntityRecovery | null {
  try {
    const value = JSON.parse(
      storage.getItem(entityRecoveryKey(table, id)) ?? "null"
    ) as EntityRecovery | null
    return value?.version === 1 &&
      value.table === table &&
      value.id === id &&
      typeof value.baseRevision === "string" &&
      typeof value.text === "string" &&
      value.baseAttributes !== null &&
      typeof value.baseAttributes === "object" &&
      !Array.isArray(value.baseAttributes) &&
      (value.conflicts === undefined ||
        (Array.isArray(value.conflicts) &&
          value.conflicts.every(
            (conflict) =>
              conflict &&
              Array.isArray(conflict.path) &&
              conflict.path.every((part) => typeof part === "string")
          )))
      ? value
      : null
  } catch {
    return null
  }
}

export function writeEntityRecovery(
  storage: Storage,
  recovery: EntityRecovery
): boolean {
  try {
    storage.setItem(
      entityRecoveryKey(recovery.table, recovery.id),
      JSON.stringify(recovery)
    )
    return true
  } catch {
    return false
  }
}

export function clearEntityRecovery(
  storage: Storage,
  table: string,
  id: string
): boolean {
  try {
    storage.removeItem(entityRecoveryKey(table, id))
    return true
  } catch {
    return false
  }
}

export function missingEntityFields(
  base: EntityAttributes,
  next: EntityAttributes
): string[] {
  return Object.keys(base).filter((key) => !Object.hasOwn(next, key))
}
