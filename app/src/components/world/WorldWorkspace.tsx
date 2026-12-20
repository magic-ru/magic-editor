import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Keyboard,
  Moon,
  RefreshCw,
  Sun,
} from "lucide-react"
import { toast } from "sonner"
import { useTheme } from "@/components/theme-provider"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import {
  EntityDetail,
  type EntityDetailHandle,
} from "@/components/world/EntityDetail"
import { QuestStudio } from "./studio/QuestStudio"
import { listProjects, type Saved } from "./studio/model"
import { EntityImage } from "@/components/world/EntityImage"
import { CatalogFilters, FACET_FIELDS } from "@/components/world/CatalogFilters"
import { WorldSectionMenu } from "@/components/world/WorldSectionMenu"
import {
  SECTION_SLUGS,
  TABLE_LABELS,
  WorldNavigationContext,
  sectionForRecord,
  sectionFromHash,
  sectionTables,
  type MapRequest,
  type WorldSection,
} from "@/components/world/world-navigation"
import { isTauri } from "@/lib/api"
import { getWebRole, subscribeEntityEvents } from "@/lib/api-web"
import { loadManifest } from "@/lib/assets"
import {
  catalogFacets,
  catalogRecord,
  catalogRows,
  catalogTables,
  type CatalogFacet,
  type CatalogFilters as Filters,
  type CatalogLink,
  type CatalogRecord,
  type CatalogRow,
  type CatalogTable,
} from "@/lib/catalog-api"
import { entityText } from "@/components/world/entity-editor-types"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 50
const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error)
const recordKey = (table: string, id: string) => JSON.stringify([table, id])

export function WorldWorkspace({ children }: { children: ReactNode }) {
  const [section, setSection] = useState<WorldSection>(() =>
    sectionFromHash(location.hash)
  )
  const [tableName, setTableName] = useState("")
  const [tables, setTables] = useState<CatalogTable[]>([])
  const [tablesError, setTablesError] = useState("")
  const [tablesBusy, setTablesBusy] = useState(true)
  const [selected, setSelected] = useState<CatalogLink | null>(null)
  const [projects, setProjects] = useState<Saved[]>([])
  const [studio, setStudio] = useState<Saved | "new" | null>(null)
  useEffect(() => {
    if (section !== "Квесты" || studio) return
    let current = true
    void listProjects().then(
      (rows) => {
        if (current) setProjects(rows)
      },
      () => {
        if (current) toast.error("Не удалось загрузить новые квесты")
      }
    )
    return () => {
      current = false
    }
  }, [section, studio])
  const [query, setQuery] = useState("")
  const [filters, setFilters] = useState<Filters>({})
  const [rankClass, setRankClass] = useState("Rank::Reputation")
  const [facetResult, setFacetResult] = useState<{
    key: string
    values: CatalogFacet[]
    error: string
  } | null>(null)
  const [rows, setRows] = useState<CatalogRow[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [listLoadedKey, setListLoadedKey] = useState("")
  const [listError, setListError] = useState("")
  const [refresh, setRefresh] = useState(0)
  const [assetsReady, setAssetsReady] = useState(false)
  const [assetsError, setAssetsError] = useState("")
  const [entityDirty, setEntityDirty] = useState(false)
  const [pendingNavigation, setPendingNavigation] = useState<
    (() => void) | null
  >(null)
  const [navigationBusy, setNavigationBusy] = useState(false)
  const [revisions, setRevisions] = useState<Record<string, string>>({})
  const [mapRequest, setMapRequest] = useState<MapRequest>()
  const [hotkeysOpen, setHotkeysOpen] = useState(false)
  const detail = useRef<EntityDetailHandle | null>(null)
  const navigationSequence = useRef(0)
  const listContainer = useRef<HTMLDivElement | null>(null)
  const detailContainer = useRef<HTMLElement | null>(null)
  const dirtyRef = useRef(entityDirty)
  const { theme, setTheme } = useTheme()
  const editable = isTauri() || getWebRole() === "editor"
  const activeTables = useMemo(
    () =>
      sectionTables(section).flatMap((name) =>
        tables.filter((table) => table.name === name)
      ),
    [tables, section]
  )
  const activeTable =
    activeTables.find((table) => table.name === tableName) ?? activeTables[0]
  const activeTableName = activeTable?.name ?? ""
  const catalogHidden = section === "Карты"
  const baseFilters = useMemo(
    (): Filters =>
      activeTable?.name === "ranks"
        ? { class: section === "Достижения" ? "Rank::Achivement" : rankClass }
        : {},
    [activeTable?.name, section, rankClass]
  )
  const filtersKey = JSON.stringify({ ...baseFilters, ...filters })
  const baseFiltersKey = JSON.stringify(baseFilters)
  const fieldsKey = JSON.stringify(FACET_FIELDS[activeTable?.name ?? ""] ?? [])
  const listRequestKey = JSON.stringify([
    activeTableName,
    query,
    offset,
    filtersKey,
    refresh,
  ])
  const facetRequestKey = JSON.stringify([
    activeTableName,
    fieldsKey,
    baseFiltersKey,
    refresh,
  ])
  const listBusy =
    !!activeTableName && !catalogHidden && listLoadedKey !== listRequestKey
  const facets = facetResult?.key === facetRequestKey ? facetResult.values : []
  const facetsError =
    facetResult?.key === facetRequestKey ? facetResult.error : ""
  useLayoutEffect(() => {
    dirtyRef.current = entityDirty
  }, [entityDirty])

  const refreshTables = useCallback(async () => {
    setTablesBusy(true)
    try {
      setTables(await catalogTables())
      setTablesError("")
    } catch (error) {
      setTablesError(message(error))
    } finally {
      setTablesBusy(false)
    }
  }, [])
  useEffect(() => {
    let live = true
    void catalogTables()
      .then((value) => {
        if (live) {
          setTables(value)
          setTablesError("")
        }
      })
      .catch((error) => {
        if (live) setTablesError(message(error))
      })
      .finally(() => {
        if (live) setTablesBusy(false)
      })
    return () => {
      live = false
    }
  }, [])
  useEffect(() => {
    let live = true
    void loadManifest()
      .then(() => {
        if (live) {
          setAssetsReady(true)
          setAssetsError("")
        }
      })
      .catch((error) => {
        if (live) setAssetsError(message(error))
      })
    return () => {
      live = false
    }
  }, [])
  useEffect(() => {
    history.replaceState(null, "", `#${SECTION_SLUGS[section]}`)
  }, [section])
  useEffect(() => {
    if (catalogHidden) return
    let live = true
    const fields: string[] = JSON.parse(fieldsKey)
    if (!activeTableName || !fields.length) return
    void catalogFacets(activeTableName, fields, JSON.parse(baseFiltersKey))
      .then((value) => {
        if (live)
          setFacetResult({ key: facetRequestKey, values: value, error: "" })
      })
      .catch((error) => {
        if (live)
          setFacetResult({
            key: facetRequestKey,
            values: [],
            error: message(error),
          })
      })
    return () => {
      live = false
    }
  }, [
    activeTableName,
    fieldsKey,
    baseFiltersKey,
    catalogHidden,
    facetRequestKey,
  ])
  useEffect(() => {
    if (catalogHidden || !activeTableName) return
    let live = true
    const timer = setTimeout(
      () => {
        void catalogRows(
          activeTableName,
          query,
          offset,
          PAGE_SIZE,
          JSON.parse(filtersKey)
        )
          .then((result) => {
            if (!live) return
            if (result.total && offset >= result.total) {
              setOffset(Math.floor((result.total - 1) / PAGE_SIZE) * PAGE_SIZE)
              return
            }
            setRows(result.rows)
            setTotal(result.total)
            setListError("")
          })
          .catch((error) => {
            if (live) {
              setRows([])
              setTotal(0)
              setListError(message(error))
            }
          })
          .finally(() => {
            if (live) setListLoadedKey(listRequestKey)
          })
      },
      query ? 160 : 0
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [
    activeTableName,
    query,
    offset,
    filtersKey,
    catalogHidden,
    listRequestKey,
  ])
  useEffect(() => {
    if (isTauri()) return
    return subscribeEntityEvents((event) => {
      setRevisions((current) => ({
        ...current,
        [recordKey(event.table, event.id)]: event.revision,
      }))
      void catalogRecord(event.table, event.id)
        .then((value) => {
          setRows((current) =>
            activeTableName === event.table
              ? current.map((row) => (row.id === event.id ? value : row))
              : current
          )
        })
        .catch(() => {})
    })
  }, [activeTableName])
  useEffect(() => {
    detailContainer.current?.scrollTo(0, 0)
  }, [selected?.table, selected?.id])
  useEffect(() => {
    listContainer.current?.scrollTo(0, 0)
  }, [activeTable?.name, query, offset, filtersKey])

  const runNavigation = (action: () => void) => {
    navigationSequence.current += 1
    if (detail.current?.busy) {
      toast.info("Дождитесь завершения сохранения.")
      return
    }
    if (detail.current?.dirty || dirtyRef.current)
      setPendingNavigation(() => action)
    else action()
  }
  const selectSection = (next: WorldSection) => {
    if (next === section) return
    runNavigation(() => {
      setEntityDirty(false)
      setStudio(null)
      setSection(next)
      setTableName("")
      setSelected(null)
      setQuery("")
      setFilters({})
      setOffset(0)
      setRows([])
    })
  }
  const selectRecord = (row: CatalogRow) => {
    if (
      !activeTable ||
      (selected?.table === activeTable.name && selected.id === row.id)
    )
      return
    runNavigation(() => {
      setEntityDirty(false)
      setSelected({ table: activeTable.name, id: row.id })
    })
  }
  const navigate = (link: CatalogLink) => {
    const sequence = ++navigationSequence.current
    if (link.table === "room_objects") {
      void catalogRecord(link.table, link.id)
        .then((value) => {
          if (sequence !== navigationSequence.current) return
          return runNavigation(() => {
            const roomId = Number(value.columns.room_id)
            const objectId = Number(link.id)
            if (
              !Number.isSafeInteger(roomId) ||
              !Number.isSafeInteger(objectId)
            ) {
              toast.error("Некорректная ссылка на объект локации.")
              return
            }
            setEntityDirty(false)
            setSection("Карты")
            setSelected(null)
            setMapRequest((current) => ({
              roomId,
              objectId,
              sequence: (current?.sequence ?? 0) + 1,
            }))
          })
        })
        .catch((error) => toast.error(message(error)))
      return
    }
    if (link.table === "ranks") {
      void catalogRecord(link.table, link.id)
        .then((value) => {
          if (sequence !== navigationSequence.current) return
          return runNavigation(() => {
            const next = sectionForRecord(link.table, value.effective)
            setRankClass(
              entityText(value.effective.class) || "Rank::Reputation"
            )
            setEntityDirty(false)
            setSection(next)
            setTableName(link.table)
            setSelected(link)
            setQuery("")
            setFilters({})
            setOffset(0)
            setRows([])
          })
        })
        .catch((error) => toast.error(message(error)))
      return
    }
    runNavigation(() => {
      if (link.table === "rooms") {
        const roomId = Number(link.id)
        if (!Number.isSafeInteger(roomId)) {
          toast.error("Некорректный ID локации.")
          return
        }
        setEntityDirty(false)
        setSection("Карты")
        setSelected(null)
        setMapRequest((current) => ({
          roomId,
          sequence: (current?.sequence ?? 0) + 1,
        }))
        return
      }
      const next = sectionForRecord(link.table)
      setEntityDirty(false)
      setSection(next)
      setTableName(link.table)
      setSelected(link)
      setQuery("")
      setFilters({})
      setOffset(0)
      setRows([])
    })
  }
  const recordChanged = useCallback((value: CatalogRecord) => {
    setRows((current) =>
      current.map((row) => (row.id === value.id ? value : row))
    )
  }, [])
  const onHashChange = useEffectEvent(() => {
    const next = sectionFromHash(location.hash)
    if (next !== section) {
      history.replaceState(null, "", `#${SECTION_SLUGS[section]}`)
      selectSection(next)
    }
  })

  useEffect(() => {
    const protect = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return
      detail.current?.keepLocal()
      event.preventDefault()
      event.returnValue = ""
    }
    const onKey = (event: KeyboardEvent) => {
      if (section === "Карты" || event.defaultPrevented || event.isComposing)
        return
      if ((event.ctrlKey || event.metaKey) && event.code === "KeyS") {
        event.preventDefault()
        if (
          !document.querySelector(
            '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
          )
        )
          void detail.current?.save()
      } else if (event.code === "F1") {
        event.preventDefault()
        setHotkeysOpen(true)
      }
    }
    const onHash = () => onHashChange()
    window.addEventListener("beforeunload", protect)
    window.addEventListener("keydown", onKey)
    window.addEventListener("hashchange", onHash)
    return () => {
      window.removeEventListener("beforeunload", protect)
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("hashchange", onHash)
    }
  }, [section])

  const finishNavigation = (keep: boolean) => {
    if (keep && detail.current && !detail.current.keepLocal()) {
      toast.error("Локальные правки не удалось сохранить. Переход отменён.")
      return
    }
    if (!keep) detail.current?.forgetLocal()
    const action = pendingNavigation
    setPendingNavigation(null)
    setEntityDirty(false)
    action?.()
  }

  return (
    <WorldNavigationContext.Provider
      value={{ section, select: selectSection, mapRequest }}
    >
      <div className="flex h-dvh min-h-0 flex-col bg-background text-foreground">
        <main
          hidden={section === "Карты"}
          className="flex min-h-0 flex-1 flex-col"
        >
          {section !== "Карты" && (
            <>
              <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
                <WorldSectionMenu />
                <Separator orientation="vertical" className="mx-1 h-6" />
                <h1 className="min-w-0 flex-1 truncate text-sm font-medium">
                  Magic Editor
                </h1>
                {editable && section === "Квесты" && !studio && (
                  <Button
                    size="sm"
                    onClick={() =>
                      runNavigation(() => {
                        setEntityDirty(false)
                        setSelected(null)
                        setStudio("new")
                      })
                    }
                  >
                    <Plus />
                    Новый квест
                  </Button>
                )}
                {!isTauri() && getWebRole() === "viewer" && (
                  <Badge variant="secondary">только просмотр</Badge>
                )}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Горячие клавиши каталога"
                  onClick={() => setHotkeysOpen(true)}
                >
                  <Keyboard />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Переключить тему"
                  onClick={() => setTheme(theme === "light" ? "dark" : "light")}
                >
                  {theme === "light" ? <Moon /> : <Sun />}
                </Button>
              </header>
              {studio && editable && section === "Квесты" ? (
                <QuestStudio
                  ref={detail}
                  saved={studio === "new" ? undefined : studio}
                  projects={projects}
                  onDirtyChange={setEntityDirty}
                  onBack={() =>
                    runNavigation(() => {
                      setStudio(null)
                      setEntityDirty(false)
                    })
                  }
                  onSaved={(item) => {
                    setProjects((rows) => [
                      item,
                      ...rows.filter((q) => q.id !== item.id),
                    ])
                    setStudio(item)
                  }}
                  onDelete={(id) => {
                    setProjects((rows) => rows.filter((q) => q.id !== id))
                    setStudio(null)
                    setEntityDirty(false)
                  }}
                />
              ) : (
                <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(18rem,23rem)_minmax(0,1fr)] xl:grid-cols-[25rem_minmax(0,1fr)]">
                  <section
                    aria-label="Список записей"
                    className={cn(
                      "flex min-h-0 min-w-0 flex-col md:border-r",
                      selected && "hidden md:flex"
                    )}
                  >
                    <div className="flex shrink-0 flex-col gap-3 p-3">
                      <FieldGroup className="gap-3">
                        <Field>
                          <FieldLabel htmlFor="catalog-table">
                            Каталог
                          </FieldLabel>
                          <Select
                            value={activeTable?.name ?? ""}
                            disabled={!activeTables.length}
                            onValueChange={(value) =>
                              runNavigation(() => {
                                setTableName(value)
                                setSelected(null)
                                setEntityDirty(false)
                                setOffset(0)
                                setQuery("")
                                setFilters({})
                                setRows([])
                              })
                            }
                          >
                            <SelectTrigger
                              id="catalog-table"
                              className="w-full"
                            >
                              <SelectValue placeholder="Нет таблиц" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectGroup>
                                {activeTables.map((table) => (
                                  <SelectItem
                                    key={table.name}
                                    value={table.name}
                                  >
                                    {table.name === "ranks"
                                      ? section
                                      : (TABLE_LABELS[table.name] ??
                                        table.label)}
                                  </SelectItem>
                                ))}
                              </SelectGroup>
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field>
                          <FieldLabel htmlFor="catalog-query">Поиск</FieldLabel>
                          <Input
                            id="catalog-query"
                            type="search"
                            value={query}
                            placeholder="Название или номер…"
                            onChange={(event) => {
                              setQuery(event.target.value)
                              setOffset(0)
                            }}
                          />
                        </Field>
                        {activeTable?.name === "ranks" &&
                          section === "Репутации" && (
                            <Field>
                              <FieldLabel htmlFor="rank-class">
                                Вид ранга
                              </FieldLabel>
                              <Select
                                value={rankClass}
                                onValueChange={(value) => {
                                  setRankClass(value)
                                  setOffset(0)
                                  setFilters({})
                                }}
                              >
                                <SelectTrigger
                                  id="rank-class"
                                  className="w-full"
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    <SelectItem value="Rank::Reputation">
                                      Репутации
                                    </SelectItem>
                                    <SelectItem value="Rank::PvP">
                                      PvP-ранг · просмотр
                                    </SelectItem>
                                    {![
                                      "Rank::Reputation",
                                      "Rank::PvP",
                                    ].includes(rankClass) && (
                                      <SelectItem value={rankClass}>
                                        {rankClass}
                                      </SelectItem>
                                    )}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                            </Field>
                          )}
                      </FieldGroup>
                      <CatalogFilters
                        facets={facets}
                        values={filters}
                        onChange={(value) => {
                          setFilters(value)
                          setOffset(0)
                        }}
                      />
                      {facetsError && (
                        <p className="text-xs text-muted-foreground">
                          Фильтры недоступны: {facetsError}
                        </p>
                      )}
                      {assetsError && (
                        <p className="text-xs text-muted-foreground">
                          Графика недоступна: {assetsError}
                        </p>
                      )}
                    </div>
                    {section === "Квесты" &&
                      editable &&
                      projects.length > 0 && (
                        <div className="max-h-44 overflow-y-auto border-t p-3">
                          <h2 className="mb-1 text-xs font-medium text-muted-foreground">
                            Мои квесты · {projects.length}
                          </h2>
                          {projects
                            .filter((o) =>
                              o.project.title
                                .toLowerCase()
                                .includes(query.trim().toLowerCase())
                            )
                            .map((o) => (
                              <button
                                key={o.id}
                                onClick={() =>
                                  runNavigation(() => {
                                    setEntityDirty(false)
                                    setSelected(null)
                                    setStudio(o)
                                  })
                                }
                                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-muted"
                              >
                                <span className="truncate">
                                  {o.project.title}
                                </span>
                                <Badge variant="outline" className="ml-auto">
                                  Черновик
                                </Badge>
                              </button>
                            ))}
                        </div>
                      )}
                    <div className="flex shrink-0 items-center justify-between gap-2 border-y px-3 py-2">
                      <span className="text-xs text-muted-foreground">
                        {total.toLocaleString("ru-RU")} записей
                      </span>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Обновить список"
                        disabled={listBusy}
                        onClick={() => setRefresh((value) => value + 1)}
                      >
                        <RefreshCw />
                      </Button>
                    </div>
                    <div
                      ref={listContainer}
                      className="min-h-0 flex-1 overflow-y-auto"
                      aria-busy={listBusy}
                    >
                      {tablesError ? (
                        <CatalogEmpty
                          title="Каталог недоступен"
                          message={tablesError}
                          retry={() => void refreshTables()}
                        />
                      ) : tablesBusy || listBusy ? (
                        <div
                          role="status"
                          aria-label="Загружаем список"
                          className="flex flex-col gap-3 p-3"
                        >
                          {Array.from({ length: 8 }, (_, index) => (
                            <div
                              key={index}
                              className="flex items-center gap-3"
                            >
                              <Skeleton className="size-10 shrink-0" />
                              <div className="flex flex-1 flex-col gap-2">
                                <Skeleton className="h-3 w-4/5" />
                                <Skeleton className="h-3 w-2/5" />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : listError ? (
                        <CatalogEmpty
                          title="Не удалось загрузить записи"
                          message={listError}
                          retry={() => setRefresh((value) => value + 1)}
                        />
                      ) : !activeTable ? (
                        <CatalogEmpty
                          title="Нет данных раздела"
                          message="Подходящие таблицы не найдены в исходной базе."
                        />
                      ) : rows.length ? (
                        <ul className="divide-y" aria-label="Записи каталога">
                          {rows.map((row) => (
                            <li key={row.id}>
                              <button
                                type="button"
                                data-record-id={row.id}
                                aria-current={
                                  selected?.table === activeTable.name &&
                                  selected.id === row.id
                                    ? "true"
                                    : undefined
                                }
                                className={cn(
                                  "flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent focus-visible:outline-ring",
                                  selected?.table === activeTable.name &&
                                    selected.id === row.id &&
                                    "bg-accent"
                                )}
                                onClick={() => selectRecord(row)}
                              >
                                {assetsReady &&
                                  [
                                    "items",
                                    "ranks",
                                    "abilities",
                                    "monsters",
                                  ].includes(activeTable.name) && (
                                    <EntityImage
                                      table={activeTable.name}
                                      data={row.effective}
                                    />
                                  )}
                                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                  <span className="truncate text-sm">
                                    {row.name || row.id}
                                  </span>
                                  <span className="truncate text-xs text-muted-foreground">
                                    № {row.id}
                                    {entityText(row.effective.req_level) &&
                                      ` · ур. ${entityText(row.effective.req_level)}`}
                                    {entityText(row.effective.tier) &&
                                      ` · ${entityText(row.effective.tier)}`}
                                  </span>
                                </span>
                                {row.draft && (
                                  <Badge variant="secondary">черновик</Badge>
                                )}
                                <ChevronRight className="size-3 shrink-0 text-muted-foreground" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <CatalogEmpty
                          title="Ничего не найдено"
                          message={
                            query || Object.keys(filters).length
                              ? "Измените поиск или фильтры."
                              : "В этом каталоге нет записей."
                          }
                        />
                      )}
                    </div>
                    <footer className="flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2">
                      <span className="text-xs text-muted-foreground">
                        {rows.length && total ? offset + 1 : 0}–
                        {Math.min(offset + rows.length, total)} / {total}
                      </span>
                      <div className="flex gap-1">
                        <Button
                          variant="outline"
                          size="icon-sm"
                          aria-label="Предыдущая страница"
                          disabled={!offset || listBusy}
                          onClick={() =>
                            setOffset(Math.max(0, offset - PAGE_SIZE))
                          }
                        >
                          <ChevronLeft />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon-sm"
                          aria-label="Следующая страница"
                          disabled={offset + PAGE_SIZE >= total || listBusy}
                          onClick={() => setOffset(offset + PAGE_SIZE)}
                        >
                          <ChevronRight />
                        </Button>
                      </div>
                    </footer>
                  </section>
                  <section
                    ref={detailContainer}
                    aria-label="Карточка записи"
                    className={cn(
                      "min-h-0 min-w-0 overflow-y-auto p-3 sm:p-4",
                      !selected && "hidden md:block"
                    )}
                  >
                    {selected ? (
                      <EntityDetail
                        key={recordKey(selected.table, selected.id)}
                        ref={detail}
                        table={selected.table}
                        id={selected.id}
                        editable={editable}
                        remoteRevision={
                          revisions[recordKey(selected.table, selected.id)]
                        }
                        onNavigate={navigate}
                        onBack={() =>
                          runNavigation(() => {
                            setSelected(null)
                            setEntityDirty(false)
                          })
                        }
                        onDirtyChange={setEntityDirty}
                        onRecordChange={recordChanged}
                      />
                    ) : section === "Квесты" && editable ? (
                      <div className="flex min-h-full flex-col items-center justify-center gap-4 text-center">
                        <div className="grid size-14 place-items-center rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-300">
                          <Plus className="size-7" />
                        </div>
                        <h2 className="text-xl font-semibold">
                          Создайте задание для игрока
                        </h2>
                        <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
                          Выберите NPC, напишите диалог и укажите цели. Разговор
                          можно проверить до экспорта в игру.
                        </p>
                        <Button
                          size="lg"
                          onClick={() => runNavigation(() => setStudio("new"))}
                        >
                          Создать квест
                          <ChevronRight />
                        </Button>
                      </div>
                    ) : (
                      <CatalogEmpty
                        title="Выберите запись"
                        message="Свойства и связи откроются здесь. На широком экране список остаётся слева."
                      />
                    )}
                  </section>
                </div>
              )}
            </>
          )}
        </main>
        <div hidden={section !== "Карты"} className="min-h-0 flex-1">
          {children}
        </div>
        <AlertDialog
          open={pendingNavigation !== null}
          onOpenChange={(open) => {
            if (!open && !navigationBusy) setPendingNavigation(null)
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Есть локальные правки</AlertDialogTitle>
              <AlertDialogDescription>
                Можно сохранить черновик на сервере или оставить локальную копию
                в этом браузере и вернуться к ней позже.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-wrap">
              <AlertDialogCancel disabled={navigationBusy}>
                Остаться
              </AlertDialogCancel>
              <AlertDialogAction
                variant="outline"
                disabled={navigationBusy}
                onClick={(event) => {
                  event.preventDefault()
                  finishNavigation(true)
                }}
              >
                Оставить локально
              </AlertDialogAction>
              <AlertDialogAction
                variant="destructive"
                disabled={navigationBusy}
                onClick={(event) => {
                  event.preventDefault()
                  finishNavigation(false)
                }}
              >
                Сбросить и перейти
              </AlertDialogAction>
              <AlertDialogAction
                disabled={navigationBusy}
                onClick={(event) => {
                  event.preventDefault()
                  if (!detail.current?.canSave) {
                    toast.error(
                      "Сначала исправьте отмеченные поля или конфликт версии."
                    )
                    return
                  }
                  setNavigationBusy(true)
                  void detail.current
                    ?.save()
                    .then((ok) => {
                      if (ok) finishNavigation(false)
                    })
                    .finally(() => setNavigationBusy(false))
                }}
              >
                {navigationBusy ? "Сохраняем…" : "Сохранить и перейти"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <Dialog open={hotkeysOpen} onOpenChange={setHotkeysOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Горячие клавиши каталога</DialogTitle>
              <DialogDescription>
                Клавиши карты отключены, пока открыт другой раздел.
              </DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <dt>Ctrl / ⌘ + S</dt>
              <dd>Сохранить черновик</dd>
              <dt>D</dt>
              <dd>Светлая / тёмная тема</dd>
              <dt>F1</dt>
              <dd>Открыть эту справку</dd>
              <dt>Tab / Shift + Tab</dt>
              <dd>Переход по полям</dd>
            </dl>
          </DialogContent>
        </Dialog>
      </div>
    </WorldNavigationContext.Provider>
  )
}

function CatalogEmpty({
  title,
  message,
  retry,
}: {
  title: string
  message: string
  retry?: () => void
}) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{message}</EmptyDescription>
      </EmptyHeader>
      {retry && (
        <Button variant="outline" size="sm" onClick={retry}>
          <RefreshCw data-icon="inline-start" />
          Повторить
        </Button>
      )}
    </Empty>
  )
}
