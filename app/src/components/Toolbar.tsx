import {
  Brush,
  Eraser,
  PaintBucket,
  Pipette,
  type LucideIcon,
} from "lucide-react"
import { Separator } from "@/components/ui/separator"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { graficUrl, modelFile, tileFile } from "@/lib/assets"
import { CELL_KINDS } from "@/lib/grid"
import {
  type Action,
  BRUSH_MAX,
  BRUSH_MIN,
  type Layer,
  LIGHT_MAX,
  LIGHT_MIN,
  normalizeTool,
  type ToolState,
} from "@/lib/tools"

interface Props {
  tool: ToolState
  onToolChange: (tool: ToolState) => void
  /** Сбросить высоту всех тайлов комнаты. */
  onResetHeights: () => void
}

const LAYERS: { value: Layer; title: string }[] = [
  { value: "cells", title: "Клетки" },
  { value: "tiles", title: "Тайлы" },
  { value: "subtiles", title: "Подтайлы" },
  { value: "height", title: "Высота" },
  { value: "light", title: "Свет" },
  { value: "sublight", title: "Свет подтайлов" },
  { value: "objects", title: "Объекты" },
]

const ACTIONS: { value: Action; title: string; icon: LucideIcon }[] = [
  { value: "paint", title: "Кисть", icon: Brush },
  { value: "fill", title: "Заливка", icon: PaintBucket },
  { value: "erase", title: "Ластик", icon: Eraser },
  { value: "pick", title: "Пипетка", icon: Pipette },
]

const HEIGHT_PRESETS = [4, 8, 16, 32, 64]

// Две цифры после запятой, если дробная часть есть: 0,30; целое 0 без хвоста.
const formatLight = (light: number) =>
  Number.isInteger(light)
    ? String(light)
    : light.toLocaleString("ru-RU", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })

function Picked({ name, file }: { name: string; file: string | null }) {
  return (
    <div className="flex max-w-56 min-w-0 items-center gap-2">
      {file && (
        <img
          src={graficUrl(file)}
          alt=""
          className="size-8 shrink-0 rounded-md bg-muted object-contain"
        />
      )}
      <span className="truncate text-sm">{name || "не выбран"}</span>
    </div>
  )
}

export function Toolbar({ tool, onToolChange, onResetHeights }: Props) {
  const set = (patch: Partial<ToolState>) =>
    onToolChange(normalizeTool({ ...tool, ...patch }))
  const objects = tool.layer === "objects"
  const showSize = tool.action !== "fill" && tool.action !== "pick"

  return (
    <TooltipProvider>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b p-2">
        <ToggleGroup
          type="single"
          size="sm"
          aria-label="Слой"
          value={tool.layer}
          onValueChange={(layer) => {
            if (layer) set({ layer: layer as Layer })
          }}
        >
          {LAYERS.map(({ value, title }) => (
            <ToggleGroupItem key={value} value={value}>
              {title}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <Separator orientation="vertical" />

        <ToggleGroup
          type="single"
          size="sm"
          aria-label="Действие"
          value={tool.action}
          onValueChange={(action) => {
            if (action) set({ action: action as Action })
          }}
        >
          {ACTIONS.filter(({ value }) => !objects || value !== "pick").map(
            ({ value, title, icon: Icon }) => (
              <Tooltip key={value}>
                <TooltipTrigger asChild>
                  <ToggleGroupItem
                    value={value}
                    aria-label={title}
                    disabled={objects && value !== "paint"}
                  >
                    <Icon />
                  </ToggleGroupItem>
                </TooltipTrigger>
                <TooltipContent>{title}</TooltipContent>
              </Tooltip>
            )
          )}
        </ToggleGroup>

        {showSize && (
          <>
            <Separator orientation="vertical" />
            <div className="flex items-center gap-2 text-sm">
              <span className="w-24 tabular-nums">Кисть {tool.size}</span>
              <Slider
                className="w-24"
                aria-label="Размер кисти"
                min={BRUSH_MIN}
                max={BRUSH_MAX}
                step={1}
                value={[tool.size]}
                onValueChange={([size]) => set({ size })}
              />
            </div>
          </>
        )}

        <Separator orientation="vertical" />

        {tool.layer === "cells" && (
          <ToggleGroup
            type="single"
            size="sm"
            aria-label="Тип клетки"
            value={String(tool.cellKind)}
            onValueChange={(kind) => {
              if (kind) set({ cellKind: Number(kind) })
            }}
          >
            {CELL_KINDS.map((kind, index) => (
              <Tooltip key={kind.title}>
                <TooltipTrigger asChild>
                  <ToggleGroupItem
                    value={String(index)}
                    aria-label={kind.title}
                  >
                    <span
                      className="size-3 rounded-sm"
                      style={{ backgroundColor: kind.color }}
                    />
                  </ToggleGroupItem>
                </TooltipTrigger>
                <TooltipContent>{kind.title}</TooltipContent>
              </Tooltip>
            ))}
          </ToggleGroup>
        )}

        {tool.layer === "height" && (
          <div className="flex items-center gap-2 text-sm">
            <ToggleGroup
              type="single"
              size="sm"
              aria-label="Режим высоты"
              value={tool.heightMode}
              onValueChange={(mode) => {
                if (mode) set({ heightMode: mode as ToolState["heightMode"] })
              }}
            >
              <ToggleGroupItem value="raise">Поднять</ToggleGroupItem>
              <ToggleGroupItem value="lower">Опустить</ToggleGroupItem>
              <ToggleGroupItem value="set">Задать</ToggleGroupItem>
            </ToggleGroup>
            <Input
              type="number"
              step={4}
              className="h-8 w-20"
              aria-label="Высота в пикселях"
              value={tool.height}
              onChange={(e) =>
                set({ height: Math.round(Number(e.target.value)) || 0 })
              }
            />
            <span className="text-muted-foreground">px</span>
            {HEIGHT_PRESETS.map((step) => (
              <Button
                key={step}
                variant="outline"
                size="sm"
                onClick={() => set({ height: step })}
              >
                {step}
              </Button>
            ))}
            <Separator orientation="vertical" />
            <Button variant="outline" size="sm" onClick={onResetHeights}>
              Сбросить всё
            </Button>
          </div>
        )}

        {(tool.layer === "light" || tool.layer === "sublight") && (
          <div className="flex items-center gap-2 text-sm">
            <span>Яркость</span>
            <Slider
              className="w-40"
              min={LIGHT_MIN}
              max={LIGHT_MAX}
              step={0.05}
              value={[tool.light]}
              onValueChange={([light]) => set({ light })}
            />
            <span className="w-10 text-right tabular-nums">
              {formatLight(tool.light)}
            </span>
          </div>
        )}

        {(tool.layer === "tiles" || tool.layer === "subtiles") && (
          <Picked name={tool.tile} file={tileFile(tool.tile)} />
        )}

        {objects && <Picked name={tool.model} file={modelFile(tool.model)} />}
      </div>
    </TooltipProvider>
  )
}
