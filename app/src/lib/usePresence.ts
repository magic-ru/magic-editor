import { useEffect, useRef, useState } from "react"
import { isBrowserEditor } from "@/lib/api"
import { browserCommand, subscribeEditorEvent } from "@/lib/api-web"
import type { Hover } from "@/lib/view"

export interface PeerCursor {
  id: string
  name: string
  roomId: number
  x: number
  y: number
  seen: number
}
export interface WorldParticipant {
  id: string
  name: string
  role: "editor" | "viewer"
  roomId: number
  cursor: Hover | null
  seen: number
}

export function usePresence(roomId: number | null, hover: Hover | null) {
  const [peers, setPeers] = useState<PeerCursor[]>([])
  const [participants, setParticipants] = useState<WorldParticipant[]>([])
  const latest = useRef(hover)
  const me = useRef<string | null>(null)
  useEffect(() => {
    latest.current = hover
  }, [hover])
  useEffect(() => {
    if (!isBrowserEditor() || roomId === null) return
    let active = true
    const receive = (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data)
        if (
          !active ||
          data.roomId !== roomId ||
          data.clientId === me.current ||
          typeof data.clientId !== "string" ||
          (data.role !== "editor" && data.role !== "viewer")
        )
          return
        const now = Date.now()
        const cursor = data.cursor
        const validCursor =
          cursor &&
          Number.isInteger(cursor.x) &&
          Number.isInteger(cursor.y) &&
          cursor.x >= 0 &&
          cursor.x < 37 &&
          cursor.y >= 0 &&
          cursor.y < 37
            ? { x: cursor.x, y: cursor.y }
            : null
        setParticipants((old) => [
          ...old.filter(
            (peer) => peer.id !== data.clientId && now - peer.seen < 7000
          ),
          {
            id: data.clientId,
            name: String(data.name ?? "Участник"),
            role: data.role,
            roomId,
            cursor: validCursor,
            seen: now,
          },
        ])
        setPeers((old) => {
          const rest = old.filter(
            (peer) => peer.id !== data.clientId && now - peer.seen < 7000
          )
          return validCursor
            ? [
                ...rest,
                {
                  id: data.clientId,
                  name: String(data.name ?? "Участник"),
                  roomId,
                  ...validCursor,
                  seen: now,
                },
              ]
            : rest
        })
      } catch {
        /* Неполное сообщение не меняет состояние карты. */
      }
    }
    const unsubscribe = subscribeEditorEvent("presence", receive)
    let pending = false
    let last = ""
    let heartbeat = 0
    const timer = setInterval(() => {
      const cursor =
        document.visibilityState === "hidden" ? null : latest.current
      const value = JSON.stringify(cursor)
      if (pending || (value === last && Date.now() - heartbeat < 2000)) return
      pending = true
      last = value
      heartbeat = Date.now()
      void browserCommand<{ clientId: string }>("presence", { roomId, cursor })
        .then((result) => {
          if (!active) return
          me.current = result.clientId
          setPeers((old) => old.filter((peer) => peer.id !== result.clientId))
          setParticipants((old) =>
            old.filter((peer) => peer.id !== result.clientId)
          )
        })
        .catch(() => {})
        .finally(() => {
          pending = false
        })
      setPeers((old) => old.filter((peer) => Date.now() - peer.seen < 7000))
      setParticipants((old) =>
        old.filter((peer) => Date.now() - peer.seen < 7000)
      )
    }, 150)
    return () => {
      active = false
      clearInterval(timer)
      unsubscribe()
      void browserCommand("presence", { roomId, cursor: null }).catch(() => {})
    }
  }, [roomId])
  return {
    cursors: peers.filter((peer) => peer.roomId === roomId),
    participants: participants.filter((peer) => peer.roomId === roomId),
  }
}
