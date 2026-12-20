import { useState } from "react"
import { PackageOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog"
import { exportQuests, questPlan, type QuestPlan } from "@/lib/catalog-api"
import { TABLE_LABELS } from "./world-navigation"
import { isTauri } from "@/lib/api"

export function QuestExport({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false)
  const [plan, setPlan] = useState<QuestPlan | null>(null)
  const [path, setPath] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function review() {
    setBusy(true)
    setOpen(true)
    setError("")
    setPath("")
    setPlan(null)
    try {
      setPlan(await questPlan())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  async function build() {
    if (!plan || busy) return
    setBusy(true)
    setError("")
    try {
      const result = await exportQuests(plan.revision)
      setPath(result.path)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setPlan(null)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || busy}
        onClick={() => void review()}
        title={
          disabled
            ? "Сохраните изменения перед экспортом"
            : "Собрать копию мира для Perl и Rust"
        }
      >
        <PackageOpen />
        Экспорт
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={(v) => {
          if (!busy) setOpen(v)
        }}
      >
        <AlertDialogContent className="max-h-[90vh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {path ? "Копия мира готова" : "Квесты и диалоги для Perl и Rust"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {path
                ? "Файл находится в рабочей папке редактора. Исходная база и работающие серверы не изменены."
                : "В новую копию world.db попадут все сохранённые черновики квестов, диалогов и ответов. Карты и остальные черновики в этот экспорт не входят."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {path ? (
            <div className="grid gap-3 text-sm">
              <code className="rounded bg-muted p-2 break-all">{path}</code>
              <p>
                {isTauri()
                  ? "По умолчанию рабочая папка — data/editor-workspace."
                  : "По умолчанию рабочая папка — workspace на компьютере, где запущен редактор."}
              </p>
              <p>
                Для Perl используйте эту копию мира. Для Rust импортируйте её в
                отдельную схему PostgreSQL по инструкции в README.
              </p>
            </div>
          ) : (
            plan && (
              <div>
                <p className="text-sm">
                  {plan.records.length
                    ? "Записей в сборке: " + plan.records.length
                    : "Пока нет сохранённых правок."}
                </p>
                <ul className="mt-2 max-h-52 divide-y overflow-auto text-sm">
                  {plan.records.map((r) => (
                    <li className="py-2" key={r.table + ":" + r.id}>
                      <div>
                        {r.table === "quest_projects"
                          ? "Новый квест"
                          : (TABLE_LABELS[r.table] ?? r.table) + " · " + r.id}
                      </div>
                      <div className="line-clamp-2 text-muted-foreground">
                        {r.label}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )
          )}
          {error && (
            <p role="alert" className="text-sm break-words text-destructive">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>
              {path ? "Готово" : "Закрыть"}
            </AlertDialogCancel>
            {!path &&
              (error ? (
                <Button onClick={() => void review()} disabled={busy}>
                  Обновить список
                </Button>
              ) : (
                <Button
                  disabled={busy || !plan?.records.length}
                  onClick={() => void build()}
                >
                  {busy ? "Проверяем…" : "Собрать world.db"}
                </Button>
              ))}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
