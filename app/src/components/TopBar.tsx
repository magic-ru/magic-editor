import {
  ClipboardCheckIcon,
  CopyIcon,
  FlaskConicalIcon,
  KeyboardIcon,
  LayoutPanelLeftIcon,
  PlusIcon,
  Redo2Icon,
  SaveIcon,
  SettingsIcon,
  Trash2Icon,
  Undo2Icon,
} from "lucide-react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import { WorldSectionMenu } from "@/components/world/WorldSectionMenu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

interface Props {
  title: string | null
  dirty: boolean
  busy: boolean
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  onNew: () => void
  onCheck: () => void
  onCopyRoom: () => void
  onDryRun: () => void
  onSave: () => void
  /** Сколько объектов локации лежит в базе; `null` — локации там ещё нет. */
  deleteObjects: number | null
  panels: { id: string; title: string; open: boolean }[]
  onTogglePanel: (id: string) => void
  onResetLayout: () => void
  onDelete: () => void
  onSettings: () => void
  onHotkeys: () => void
  browser?: boolean
  readOnly?: boolean
  syncState?: "local" | "saving" | "saved" | "error"
}

function Hint({
  text,
  children,
}: {
  text: string
  children: React.ReactElement
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}

export function TopBar({
  title,
  dirty,
  busy,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onNew,
  onCheck,
  onCopyRoom,
  onDryRun,
  onSave,
  deleteObjects,
  onDelete,
  panels,
  onTogglePanel,
  onResetLayout,
  onSettings,
  onHotkeys,
  browser = false,
  readOnly = false,
  syncState = "local",
}: Props) {
  const hasRoom = title !== null
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 overflow-x-auto border-b px-3">
      <WorldSectionMenu />
      <Hint text="Новая локация">
        <Button variant="outline" size="sm" onClick={onNew} disabled={readOnly}>
          <PlusIcon data-icon="inline-start" />
          Новая
        </Button>
      </Hint>
      <Hint text="Создать копию локации со всеми объектами. Копируется текущее состояние карты, включая несохранённые правки">
        <Button
          variant="outline"
          size="sm"
          disabled={!hasRoom || busy || readOnly}
          onClick={onCopyRoom}
        >
          <CopyIcon data-icon="inline-start" />
          Копия
        </Button>
      </Hint>
      <Separator orientation="vertical" className="mx-1 h-6" />
      <Hint text="Отменить (Ctrl/⌘+Z)">
        <Button
          variant="ghost"
          size="icon"
          disabled={!canUndo || readOnly}
          onClick={onUndo}
          aria-label="Отменить"
        >
          <Undo2Icon />
        </Button>
      </Hint>
      <Hint text="Повторить (Ctrl/⌘+Y или Ctrl/⌘+Shift+Z)">
        <Button
          variant="ghost"
          size="icon"
          disabled={!canRedo || readOnly}
          onClick={onRedo}
          aria-label="Повторить"
        >
          <Redo2Icon />
        </Button>
      </Hint>
      <div className="flex min-w-0 flex-1 items-center gap-2 px-2">
        <span className="truncate text-sm font-medium">
          {title ?? "Локация не выбрана"}
        </span>
        {dirty && (
          <Badge variant="secondary">
            {browser && syncState === "saving" ? "сохраняется" : "не сохранено"}
          </Badge>
        )}
        {readOnly && <Badge variant="secondary">только просмотр</Badge>}
      </div>
      <Hint text="Проверить правила и показать замечания. В базу ничего не пишется">
        <Button
          variant="outline"
          size="sm"
          disabled={!hasRoom || busy}
          onClick={onCheck}
        >
          <ClipboardCheckIcon data-icon="inline-start" />
          Проверить
        </Button>
      </Hint>
      <Hint
        text={
          browser
            ? "Проверить черновик без публикации изменений в исходный мир"
            : "Пробное сохранение: выполнить всё и откатить транзакцию. База не меняется"
        }
      >
        <Button
          variant="outline"
          size="sm"
          disabled={!hasRoom || busy}
          onClick={onDryRun}
        >
          <FlaskConicalIcon data-icon="inline-start" />
          Проба
        </Button>
      </Hint>
      <Hint
        text={
          browser
            ? "Сохранить черновик на сервере (Ctrl/⌘+S). Исходная база мира не изменяется"
            : "Сохранить в базу (Ctrl/⌘+S). Перед первой записью создаётся копия базы"
        }
      >
        <Button
          size="sm"
          disabled={!hasRoom || busy || readOnly}
          onClick={onSave}
        >
          <SaveIcon data-icon="inline-start" />
          Сохранить
        </Button>
      </Hint>
      <Separator orientation="vertical" className="mx-1 h-6" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm">
            <LayoutPanelLeftIcon data-icon="inline-start" />
            Панели
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuGroup>
            {panels.map((panel) => (
              <DropdownMenuCheckboxItem
                key={panel.id}
                checked={panel.open}
                onCheckedChange={() => onTogglePanel(panel.id)}
              >
                {panel.title}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onResetLayout}>
            Сбросить раскладку
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Hint text="Горячие клавиши (F1)">
        <Button
          variant="ghost"
          size="icon"
          onClick={onHotkeys}
          aria-label="Горячие клавиши"
        >
          <KeyboardIcon />
        </Button>
      </Hint>
      <Hint text="Настройки (Ctrl/⌘+,)">
        <Button
          variant="ghost"
          size="icon"
          onClick={onSettings}
          aria-label="Настройки"
        >
          <SettingsIcon />
        </Button>
      </Hint>
      <Separator orientation="vertical" className="mx-1 h-6" />
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            disabled={!hasRoom || busy || browser}
            aria-label="Удалить локацию"
          >
            <Trash2Icon />
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить локацию?</AlertDialogTitle>
            <AlertDialogDescription>
              {browser
                ? "Удаление исходных локаций недоступно в браузере. Новый черновик можно закрыть без изменения мира."
                : deleteObjects === null
                  ? "Несохранённая новая локация просто закроется. База данных не изменится."
                  : `Локация и все её объекты будут удалены из базы. Объектов в базе: ${deleteObjects}. Перед удалением создаётся копия базы.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete}>Удалить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </header>
  )
}
