import { useState } from "react"
import { DEFAULT_TOOL } from "@/lib/tools"
import { beginPaletteDrag, usePaletteDragEvents } from "@/lib/paletteDrag"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { assetName, graficUrl, listAssets } from "@/lib/assets"

interface Props {
  layer: "tiles" | "subtiles"
  value: string
  onSelect: (tile: string) => void
}

const DIR = "tiles/bitmaps/"
const NOUN = { tiles: "тайлов", subtiles: "подтайлов" }

export function TilePalette({ layer, value, onSelect }: Props) {
  usePaletteDragEvents()
  const [query, setQuery] = useState("")
  const needle = query.trim().toLowerCase()
  const files = listAssets(DIR)
    .map((file) => ({ file, name: assetName(file).slice(DIR.length) }))
    .filter(({ name }) => name.toLowerCase().includes(needle))

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-2">
      <Input
        type="search"
        aria-label={`Поиск ${NOUN[layer]} по имени`}
        placeholder="Поиск по имени"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <ScrollArea className="min-h-0 flex-1 rounded-md border">
        {files.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>Ничего не найдено</EmptyTitle>
              <EmptyDescription>
                Измените запрос в поле поиска.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-1 p-1">
            {files.map(({ file, name }) => {
              const selected = name === value
              return (
                <Button
                  key={file}
                  variant={selected ? "secondary" : "ghost"}
                  aria-pressed={selected}
                  className="h-auto flex-col p-1.5"
                  onClick={() => onSelect(name)}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return
                    onSelect(name)
                    beginPaletteDrag(
                      { ...DEFAULT_TOOL, layer, tile: name },
                      event
                    )
                  }}
                  onDragStart={(event) => event.preventDefault()}
                >
                  <img
                    src={graficUrl(file)}
                    alt=""
                    loading="lazy"
                    draggable={false}
                    className="size-12 object-contain"
                  />
                  <span className="w-full truncate text-[0.625rem] font-normal text-muted-foreground">
                    {name}
                  </span>
                </Button>
              )
            })}
          </div>
        )}
      </ScrollArea>
    </div>
  )
}
