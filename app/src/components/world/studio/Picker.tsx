import { useId, useState } from "react"
import { ChevronDown, Search, Check } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { EntityImage } from "../EntityImage"
import type { Option } from "./model"

function Row({ option }: { option: Option }) {
  return (
    <>
      {option.icon?.startsWith("grafic.") && (
        <EntityImage
          table="items"
          data={{ icon: option.icon }}
          className="size-8"
        />
      )}
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate">{option.name}</span>
        {option.detail && (
          <span className="block truncate text-xs text-muted-foreground">
            {option.detail}
          </span>
        )}
      </span>
    </>
  )
}
export function Picker({
  label,
  value,
  options,
  placeholder,
  onPick,
  optional = false,
}: {
  label: string
  value: string
  options: Option[]
  placeholder: string
  onPick: (v: string, name: string) => void
  optional?: boolean
}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState("")
  const id = useId()
  const selected = options.find((o) => o.id === value)
  const needle = query.trim().toLowerCase().replaceAll("ё", "е")
  const shown = options.filter((o) =>
    (o.name + " " + o.detail + " " + o.id)
      .toLowerCase()
      .replaceAll("ё", "е")
      .includes(needle)
  )
  const pick = (o: Option) => {
    onPick(o.id, o.name)
    setOpen(false)
  }
  return (
    <div className="grid min-w-0 gap-2">
      <label className="text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={label}
        id={id}
        onClick={() => {
          setOpen(true)
          setQuery("")
        }}
        className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-xl border bg-background px-3 py-2 text-sm hover:border-amber-500/60 focus-visible:ring-2"
      >
        {selected ? (
          <Row option={selected} />
        ) : (
          <span className="flex-1 text-left text-muted-foreground">
            {value ? "Нет в каталоге" : placeholder}
          </span>
        )}
        <ChevronDown className="size-4 text-muted-foreground" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="gap-3 sm:max-w-md">
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription className="sr-only">
            Поиск по названию или локации
          </DialogDescription>
          <div className="relative">
            <Search className="absolute top-3 left-3 size-4 text-muted-foreground" />
            <Input
              autoFocus
              className="h-10 pl-9"
              value={query}
              placeholder={placeholder}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && shown.length === 1) {
                  e.preventDefault()
                  pick(shown[0])
                }
              }}
            />
          </div>
          <div className="max-h-[52vh] space-y-0.5 overflow-auto">
            {optional && (
              <button
                type="button"
                onClick={() => pick({ id: "", name: "", detail: "" })}
                className="w-full rounded-lg p-2 text-left text-sm hover:bg-muted"
              >
                Без предыдущего задания
              </button>
            )}
            {shown.slice(0, 100).map((o) => (
              <button
                type="button"
                key={o.id}
                onClick={() => pick(o)}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-muted focus-visible:bg-muted"
              >
                <Row option={o} />
                {o.id === value && (
                  <Check className="size-4 text-emerald-500" />
                )}
                <span className="text-xs text-muted-foreground">№ {o.id}</span>
              </button>
            ))}
            {!shown.length && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Ничего не найдено
              </p>
            )}
            {shown.length > 100 && (
              <p className="py-3 text-center text-xs text-muted-foreground">
                Уточните поиск · показаны первые 100 из {shown.length}
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
