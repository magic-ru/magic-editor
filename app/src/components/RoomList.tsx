import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { SearchIcon, SearchXIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { RoomSummary } from "@/lib/types"
import { cn } from "@/lib/utils"

interface Props {
  rooms: RoomSummary[]
  selectedId: number | null
  /** Список ещё загружается: вместо пустого результата показываются заглушки. */
  loading?: boolean
  onSelect: (id: number) => void
}

const ALL_WORLDS = "all"

export function RoomList({ rooms, selectedId, loading, onSelect }: Props) {
  const [query, setQuery] = useState("")
  const [world, setWorld] = useState(ALL_WORLDS)
  const selectedRef = useRef<HTMLButtonElement>(null)

  const worlds = useMemo(
    () =>
      [...new Set(rooms.map((room) => room.world_id))].sort((a, b) =>
        a.localeCompare(b, "ru")
      ),
    [rooms]
  )

  const found = useMemo(() => {
    const q = query.trim().toLowerCase()
    // Номер ищется точно, остальное по подстроке.
    const id = /^\d+$/.test(q) ? Number(q) : null
    return rooms.filter((room) => {
      if (world !== ALL_WORLDS && room.world_id !== world) return false
      if (!q) return true
      return (
        room.id === id ||
        room.name.toLowerCase().includes(q) ||
        room.world_id.toLowerCase().includes(q) ||
        (room.zone_id ?? "").toLowerCase().includes(q)
      )
    })
  }, [rooms, query, world])

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" })
  }, [selectedId, found])

  // Фокус в табуляции стоит на самом списке, строки туда не входят; клавиши всплывают сюда же.
  function handleKeyDown(e: KeyboardEvent) {
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || !found.length) return
    e.preventDefault()
    const index = found.findIndex((room) => room.id === selectedId)
    const next = Math.min(
      Math.max(index + (e.key === "ArrowDown" ? 1 : -1), 0),
      found.length - 1
    )
    if (next !== index) onSelect(found[next].id)
  }

  return (
    <div className="flex h-full w-full flex-col gap-2 p-3">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-8"
          placeholder="Название, номер, мир или зона"
          aria-label="Поиск локаций"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <Select value={world} onValueChange={setWorld}>
        <SelectTrigger className="w-full" aria-label="Мир">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value={ALL_WORLDS}>Все миры</SelectItem>
            {worlds.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">
        Найдено локаций: {found.length}
      </p>

      {loading && rooms.length === 0 ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 10 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : found.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon />
            </EmptyMedia>
            <EmptyTitle>Ничего не найдено</EmptyTitle>
            <EmptyDescription>
              Измените запрос или выберите другой мир.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ScrollArea
          tabIndex={0}
          onKeyDown={handleKeyDown}
          className="min-h-0 flex-1 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ul className="flex flex-col gap-0.5">
            {found.map((room) => {
              const selected = room.id === selectedId
              return (
                <li key={room.id}>
                  <button
                    ref={selected ? selectedRef : undefined}
                    type="button"
                    data-room-id={room.id}
                    tabIndex={-1}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted",
                      selected &&
                        "bg-accent text-accent-foreground hover:bg-accent"
                    )}
                    onClick={() => onSelect(room.id)}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm">
                        {room.name || "(без названия)"}{" "}
                        <span className="text-muted-foreground">{room.id}</span>
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {room.world_id}, {room.zone_id ?? "без зоны"}
                      </span>
                    </span>
                    <Badge variant="outline">{room.objects}</Badge>
                  </button>
                </li>
              )
            })}
          </ul>
        </ScrollArea>
      )}
    </div>
  )
}
