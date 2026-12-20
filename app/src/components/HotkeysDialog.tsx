import { useMemo, useState } from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

interface Shortcut {
  keys: string[]
  title: string
  note?: string
}

interface Group {
  title: string
  items: Shortcut[]
}

// Список повторяет обработчики из App.tsx и RoomCanvas.tsx: добавляешь клавишу — добавляешь строку сюда.
const GROUPS: Group[] = [
  {
    title: "Локация",
    items: [
      { keys: ["Ctrl/⌘", "S"], title: "Сохранить" },
      { keys: ["Ctrl/⌘", "Z"], title: "Отменить" },
      { keys: ["Ctrl/⌘", "Y"], title: "Повторить" },
      { keys: ["Ctrl/⌘", "Shift", "Z"], title: "Повторить" },
    ],
  },
  {
    title: "Инструменты",
    items: [
      { keys: ["1"], title: "Слой «Клетки»" },
      { keys: ["2"], title: "Слой «Тайлы»" },
      { keys: ["3"], title: "Слой «Подтайлы»" },
      { keys: ["4"], title: "Слой «Высота»" },
      { keys: ["5"], title: "Слой «Свет»" },
      { keys: ["6"], title: "Слой «Объекты»" },
      { keys: ["7"], title: "Слой «Свет подтайлов»" },
      { keys: ["B"], title: "Кисть" },
      { keys: ["G"], title: "Заливка" },
      { keys: ["E"], title: "Ластик" },
      { keys: ["I"], title: "Пипетка" },
      { keys: ["["], title: "Уменьшить кисть" },
      { keys: ["]"], title: "Увеличить кисть" },
      { keys: ["Delete/⌫"], title: "Удалить выбранный объект" },
      { keys: ["Ctrl/⌘", "C"], title: "Копировать выбранный объект" },
      {
        keys: ["Ctrl/⌘", "V"],
        title: "Вставить объект",
        note: "в клетку под курсором",
      },
      { keys: ["Esc"], title: "Снять выделение" },
    ],
  },
  {
    title: "Карта",
    items: [
      {
        keys: ["Пробел", "ЛКМ"],
        title: "Сдвинуть карту",
        note: "Пробел удерживается",
      },
      { keys: ["СКМ"], title: "Сдвинуть карту" },
      { keys: ["ПКМ"], title: "Сдвинуть карту" },
      { keys: ["Колесо"], title: "Масштаб" },
      {
        keys: ["ЛКМ/перо"],
        title: "Перенести объект",
        note: "на слое «Объекты» за видимую картинку",
      },
      {
        keys: ["Shift", "ЛКМ/перо"],
        title: "Ставить поверх объектов",
        note: "не захватывая их для переноса",
      },
    ],
  },
  {
    title: "Окно",
    items: [
      { keys: ["Ctrl/⌘", "B"], title: "Панель «Локации»" },
      { keys: ["Ctrl/⌘", "J"], title: "Панель «Палитра»" },
      { keys: ["Ctrl/⌘", ","], title: "Настройки" },
      { keys: ["D"], title: "Переключить светлую и тёмную тему" },
      { keys: ["F1"], title: "Горячие клавиши" },
      { keys: ["?"], title: "Горячие клавиши" },
    ],
  },
]

const matches = ({ keys, title }: Shortcut, query: string) => {
  const text = `${keys.join(" ")} ${title}`.toLowerCase()
  return text.includes(query)
}

export function HotkeysDialog({ open, onOpenChange }: Props) {
  const [query, setQuery] = useState("")
  // Окно открывают повторно — поиск лучше начинать с чистого листа.
  const handleOpenChange = (next: boolean) => {
    if (!next) setQuery("")
    onOpenChange(next)
  }
  const needle = query.trim().toLowerCase()
  const groups = useMemo(
    () =>
      GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => matches(item, needle)),
      })).filter((group) => group.items.length > 0),
    [needle]
  )

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Горячие клавиши</DialogTitle>
          <DialogDescription>
            Комбинации привязаны к расположению клавиш и работают при любой
            раскладке, когда фокус не в поле ввода.
          </DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Поиск по действию или клавише"
          aria-label="Поиск по горячим клавишам"
        />
        <div className="max-h-[60svh] overflow-x-hidden overflow-y-auto pr-1">
          {groups.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Ничего не найдено
            </p>
          ) : (
            <div className="flex flex-col gap-5">
              {groups.map((group) => (
                <section key={group.title} className="flex flex-col gap-1.5">
                  <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    {group.title}
                  </h3>
                  <dl className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 text-sm">
                    {group.items.map((item) => (
                      <div
                        key={`${item.keys.join("+")}-${item.title}`}
                        className="col-span-2 grid grid-cols-subgrid items-center gap-x-4"
                      >
                        <dt className="min-w-0">
                          {item.title}
                          {item.note && (
                            <span className="ml-2 text-xs text-muted-foreground">
                              {item.note}
                            </span>
                          )}
                        </dt>
                        <dd className="flex justify-end gap-1">
                          {item.keys.map((key) => (
                            <kbd
                              key={key}
                              className="rounded-md border bg-muted px-1.5 py-0.5 font-mono text-xs whitespace-nowrap"
                            >
                              {key}
                            </kbd>
                          ))}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
