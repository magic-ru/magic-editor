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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { assetName, graficUrl, listAssets, modelFile } from "@/lib/assets"

/** Что получит инструмент при выборе: модель, класс и схема нового объекта. */
export interface PaletteChoice {
  model: string
  objectClass: string
  objectSchema: string
}

interface Props {
  model: string
  objectClass: string
  onSelect: (choice: PaletteChoice) => void
}

interface Choice {
  model: string
  title: string
  /** Файл графики для превью; null, если картинки нет. */
  file: string | null
}

interface Source {
  value: string
  title: string
  objectClass: string
  objectSchema: string
  /** Классы, при выборе которых открывается эта вкладка. */
  classes: readonly string[]
  /** Подсказка о том, как ставится объект. */
  hint: string
  choices: () => Choice[]
}

const baseName = (file: string) =>
  assetName(file).slice(file.lastIndexOf("/") + 1)

/** Модель ландшафта: `grafic.landscape.a.b` для файла `landscape/a/b.png`. */
const graficModel = (file: string) =>
  `grafic.${assetName(file).replaceAll("/", ".")}`

/** Варианты из выгруженной графики. */
const fromAssets =
  (prefix: string, modelOf: (file: string) => string) => (): Choice[] =>
    listAssets(prefix).map((file) => ({
      model: modelOf(file),
      title: baseName(file),
      file,
    }))

/** Варианты без готовой графики: модели из рабочей базы, подпись короткая. */
const fixed =
  (models: readonly (readonly [string, string])[]) => (): Choice[] =>
    models.map(([model, title]) => ({ model, title, file: modelFile(model) }))

// NPC в оригинале всегда создавался моделью guitarman; остальные взяты из рабочей базы.
const NPC_MODELS = [
  ["guitarman", "guitarman"],
  ["grafic.units.plot.guard.guard", "guard"],
  ["grafic.units.fashar.guards1.guards1Movie", "guards1"],
  ["grafic.units.fashar.guards2.guards2Movie", "guards2"],
  ["grafic.units.event.perevoz4ik.perevoz4ikAnim", "perevoz4ik"],
] as const

const INCUBATOR_MODELS = [
  ["grafic.mobs.plot.mobs.mob", "mob"],
  ["grafic.mobs.fashar_vodohranilishe.matat.matat", "matat"],
] as const

// Сундуки-хранилища из рабочей базы: schema RoomObject::ActiveObject.
const LOOT_MODELS = [
  ["grafic.landscape.boxes.noob_zone_boxes.chest_low_plot", "chest_low_plot"],
  ["grafic.landscape.boxes.noob_zone_boxes.chest_mid_plot", "chest_mid_plot"],
  ["grafic.landscape.boxes.noob_zone_boxes.chest_high_plot", "chest_high_plot"],
  [
    "grafic.landscape.boxes.noob_zone_boxes.chest_low_fashar",
    "chest_low_fashar",
  ],
  [
    "grafic.landscape.boxes.noob_zone_boxes.chest_mid_fashar",
    "chest_mid_fashar",
  ],
  [
    "grafic.landscape.boxes.noob_zone_boxes.chest_high_fashar",
    "chest_high_fashar",
  ],
  [
    "grafic.landscape.boxes.noob_zone_boxes.chest_low_kastrum",
    "chest_low_kastrum",
  ],
  [
    "grafic.landscape.boxes.noob_zone_boxes.chest_mid_kastrum",
    "chest_mid_kastrum",
  ],
] as const

const SOURCES: Source[] = [
  {
    value: "tilesprite",
    title: "Тайлспрайты",
    objectClass: "Room::Tilesprite",
    objectSchema: "RoomObject",
    classes: ["Room::Tilesprite"],
    hint: "Тайлспрайт ложится в клетку поверх тайла; в одной клетке их может быть несколько.",
    choices: fromAssets("tilesprite/bitmaps/", baseName),
  },
  {
    value: "landscape",
    title: "Ландшафт",
    objectClass: "Room::Landscape",
    objectSchema: "RoomObject",
    classes: ["Room::Landscape"],
    hint: "Ландшафт не занимает клетку: его можно совмещать с другими объектами.",
    choices: fromAssets("landscape/", graficModel),
  },
  {
    value: "npc",
    title: "NPC",
    objectClass: "Room::NPC",
    objectSchema: "RoomObject::NPC",
    classes: ["Room::NPC"],
    hint: "NPC ставится только на проходимую клетку, по одному в клетке.",
    choices: fixed(NPC_MODELS),
  },
  {
    value: "exit",
    title: "Выходы",
    objectClass: "Room::Exit",
    objectSchema: "RoomObject::Exit",
    classes: ["Room::Exit", "Room::InstanceExit"],
    hint: "Выход ставится в свободную клетку; локацию назначения выберите в свойствах объекта.",
    choices: fromAssets("utils/utils/", graficModel),
  },
  {
    value: "incubator",
    title: "Инкубаторы",
    objectClass: "Room::Incubator",
    objectSchema: "RoomObject::Incubator",
    classes: [
      "Room::Incubator",
      "Room::HiddenIncubator",
      "Room::DungeonIncubator",
      "Room::DungeonBossIncubator",
    ],
    hint: "Инкубатор ставится только на проходимую клетку.",
    choices: fixed(INCUBATOR_MODELS),
  },
  {
    value: "loot",
    title: "Лут",
    objectClass: "Room::LootObject",
    objectSchema: "RoomObject::ActiveObject",
    classes: ["Room::LootObject"],
    hint: "Сундук ставится в свободную клетку; интервал задаётся в свойствах.",
    choices: fixed(LOOT_MODELS),
  },
  {
    value: "active",
    title: "Активные",
    objectClass: "Room::ActiveObject",
    objectSchema: "RoomObject::ActiveObject",
    classes: ["Room::ActiveObject", "Room::ActiveObjectLandscape"],
    hint: "Активный объект ставится в свободную клетку; интервал задаётся в свойствах.",
    choices: fromAssets("landscape/", graficModel),
  },
]

const sourceOf = (objectClass: string) =>
  SOURCES.find((source) => source.classes.includes(objectClass)) ?? SOURCES[0]

function Catalog({
  source,
  model,
  onSelect,
}: {
  source: Source
  model: string
  onSelect: Props["onSelect"]
}) {
  usePaletteDragEvents()
  const [query, setQuery] = useState("")
  const needle = query.trim().toLowerCase()
  const choices = source
    .choices()
    .filter(
      (choice) =>
        choice.title.toLowerCase().includes(needle) ||
        choice.model.toLowerCase().includes(needle)
    )

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <p className="text-xs text-muted-foreground">
        {source.hint} Shift+перетаскивание на карте — поставить сквозь
        существующий спрайт.
      </p>
      <Input
        type="search"
        aria-label="Поиск по имени"
        placeholder="Поиск по имени"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <ScrollArea className="min-h-0 flex-1 rounded-md border">
        {choices.length === 0 ? (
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
            {choices.map((choice) => {
              const selected = choice.model === model
              return (
                <Button
                  key={choice.model}
                  variant={selected ? "secondary" : "ghost"}
                  aria-pressed={selected}
                  title={choice.model}
                  className="h-auto flex-col p-1.5"
                  onClick={() =>
                    onSelect({
                      model: choice.model,
                      objectClass: source.objectClass,
                      objectSchema: source.objectSchema,
                    })
                  }
                  onPointerDown={(event) => {
                    if (event.button !== 0) return
                    const selected = {
                      model: choice.model,
                      objectClass: source.objectClass,
                      objectSchema: source.objectSchema,
                    }
                    onSelect(selected)
                    beginPaletteDrag(
                      { ...DEFAULT_TOOL, ...selected, layer: "objects" },
                      event
                    )
                  }}
                  onDragStart={(event) => event.preventDefault()}
                >
                  {choice.file ? (
                    <img
                      src={graficUrl(choice.file)}
                      alt=""
                      loading="lazy"
                      draggable={false}
                      className="size-12 object-contain"
                    />
                  ) : (
                    <span className="grid size-12 place-items-center rounded-sm bg-muted text-[0.625rem] text-muted-foreground">
                      без графики
                    </span>
                  )}
                  <span className="w-full truncate text-[0.625rem] font-normal text-muted-foreground">
                    {choice.title}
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

export function ObjectPalette({ model, objectClass, onSelect }: Props) {
  return (
    <Tabs
      defaultValue={sourceOf(objectClass).value}
      className="flex h-full min-h-0 flex-col gap-2 p-2"
    >
      <TabsList className="max-w-full overflow-x-auto overflow-y-hidden">
        {SOURCES.map((source) => (
          <TabsTrigger key={source.value} value={source.value}>
            {source.title}
          </TabsTrigger>
        ))}
      </TabsList>
      {SOURCES.map((source) => (
        <TabsContent
          key={source.value}
          value={source.value}
          className="min-h-0"
        >
          <Catalog source={source} model={model} onSelect={onSelect} />
        </TabsContent>
      ))}
    </Tabs>
  )
}
