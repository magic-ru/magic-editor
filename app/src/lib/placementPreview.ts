import { placementError } from "@/lib/objects"
import type { Draft } from "@/lib/view"

/** Подсветка использует те же правила, что постановка и перенос. */
export function placementAvailable(
  draft: Draft,
  cls: string,
  x: number,
  y: number,
  skip: number | null = null
): boolean {
  return placementError(draft, cls, x, y, skip) === null
}
