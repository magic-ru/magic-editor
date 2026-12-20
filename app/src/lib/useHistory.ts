// История правок с отменой и повтором. Снимки черновика неизменяемы, поэтому хранятся как есть.

import { useCallback, useState } from "react"

interface History<T> {
  past: T[]
  present: T
  future: T[]
  group?: object
}

const LIMIT = 100

export function useHistory<T>() {
  const [history, setHistory] = useState<History<T> | null>(null)
  // Сохранённое состояние: по нему определяется, есть ли несохранённые правки.
  const [saved, setSaved] = useState<T | null>(null)

  /** Открывает новое состояние (загрузка комнаты) и сбрасывает историю. */
  const reset = useCallback((value: T, isSaved = true) => {
    setHistory({ past: [], present: value, future: [] })
    setSaved(isSaved ? value : null)
  }, [])

  /** Закрывает текущее состояние (комната удалена). */
  const clear = useCallback(() => {
    setHistory(null)
    setSaved(null)
  }, [])

  /**
   * Правка как функция от текущего состояния: быстрые мазки не теряют друг друга.
   * Одинаковая группа объединяет только соседние правки одного мазка, даже если его начало ничего не изменило.
   */
  const push = useCallback((edit: (current: T) => T, group?: object) => {
    setHistory((h) => {
      if (!h) return h
      const value = edit(h.present)
      if (value === h.present) return h
      const past =
        group && group === h.group
          ? h.past
          : [...h.past, h.present].slice(-LIMIT)
      return { past, present: value, future: [], group }
    })
  }, [])

  const undo = useCallback(() => {
    setHistory((h) => {
      if (!h || h.past.length === 0) return h
      return {
        past: h.past.slice(0, -1),
        present: h.past[h.past.length - 1],
        future: [h.present, ...h.future],
      }
    })
  }, [])

  const redo = useCallback(() => {
    setHistory((h) => {
      if (!h || h.future.length === 0) return h
      return {
        past: [...h.past, h.present],
        present: h.future[0],
        future: h.future.slice(1),
      }
    })
  }, [])

  const cancelGroup = useCallback((group: object) => {
    setHistory((h) => {
      if (!h || h.group !== group || !h.past.length) return h
      return {
        past: h.past.slice(0, -1),
        present: h.past[h.past.length - 1],
        future: [],
      }
    })
  }, [])

  const rebase = useCallback((merge: (draft: T) => T, savedValue: T) => {
    setHistory((h) => {
      if (!h) return h
      const present = merge(h.present)
      const prune = (values: T[], start: T) => {
        let previous = start
        return values.map(merge).filter((value) => {
          if (value === previous) return false
          previous = value
          return true
        })
      }
      return {
        past: prune([...h.past].reverse(), present).reverse(),
        present,
        future: prune(h.future, present),
      }
    })
    setSaved(savedValue)
  }, [])

  return {
    present: history?.present ?? null,
    dirty: history !== null && history.present !== saved,
    canUndo: (history?.past.length ?? 0) > 0,
    canRedo: (history?.future.length ?? 0) > 0,
    reset,
    clear,
    push,
    markSaved: setSaved,
    rebase,
    cancelGroup,
    undo,
    redo,
  }
}
