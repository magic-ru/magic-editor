import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { DEFAULT_OPTIONS } from "@/lib/settings"
import type { ViewOptions } from "@/lib/view"
import { toast } from "sonner"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  options: ViewOptions
  onOptionsChange: (options: ViewOptions) => void
}

const THEMES = [
  { value: "system", title: "Системная" },
  { value: "light", title: "Светлая" },
  { value: "dark", title: "Тёмная" },
] as const

export function SettingsDialog({
  open,
  onOpenChange,
  options,
  onOptionsChange,
}: Props) {
  const { theme, setTheme } = useTheme()
  const set = (patch: Partial<ViewOptions>) =>
    onOptionsChange({ ...options, ...patch })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Настройки</DialogTitle>
          <DialogDescription>
            Отображение карты и оформление. Настройки запоминаются между
            запусками.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <FieldSet>
            <FieldLegend variant="label">Оформление</FieldLegend>
            <ToggleGroup
              type="single"
              size="sm"
              value={theme}
              onValueChange={(value) => {
                if (value) setTheme(value as typeof theme)
              }}
              aria-label="Тема"
            >
              {THEMES.map(({ value, title }) => (
                <ToggleGroupItem key={value} value={value}>
                  {title}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </FieldSet>

          <Separator />

          <FieldSet>
            <FieldLegend variant="label">Карта</FieldLegend>
            <FieldGroup className="gap-3">
              <Field orientation="horizontal">
                <FieldLabel htmlFor="setting-art">Графика игры</FieldLabel>
                <Switch
                  id="setting-art"
                  checked={options.art}
                  onCheckedChange={(art) => set({ art })}
                />
              </Field>
              <Field orientation="horizontal">
                <FieldLabel htmlFor="setting-zones">
                  Проходимость поверх графики
                </FieldLabel>
                <Switch
                  id="setting-zones"
                  checked={options.zones}
                  onCheckedChange={(zones) => set({ zones })}
                />
              </Field>
              <Field orientation="horizontal">
                <FieldLabel htmlFor="setting-grid">Сетка поверх графики</FieldLabel>
                <Switch
                  id="setting-grid"
                  checked={options.grid}
                  onCheckedChange={(grid) => set({ grid })}
                />
              </Field>
              <Field orientation="horizontal">
                <FieldLabel htmlFor="setting-coords">
                  Координаты клетки под курсором
                </FieldLabel>
                <Switch
                  id="setting-coords"
                  checked={options.coords}
                  onCheckedChange={(coords) => set({ coords })}
                />
              </Field>
            </FieldGroup>
          </FieldSet>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              // Тема остаётся выбранной: сбрасываем только вид карты.
              onOptionsChange({
                ...DEFAULT_OPTIONS,
                hiddenKinds: new Set(),
                hiddenClasses: new Set(),
              })
              toast.success("Отображение карты сброшено", {
                id: "view-options",
              })
            }}
          >
            Сбросить отображение
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
