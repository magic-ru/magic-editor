import { PANELS } from "@/components/dock/layout"
import { DockContext, type DockState } from "@/components/dock/dockContext"
import { Button } from "@/components/ui/button"

export function ResponsiveShell({ state }: { state: DockState }) {
  const panel = state.mobilePanel ?? null
  const setPanel = state.revealPanel ?? (() => {})
  const selected = PANELS.find((item) => item.id === panel && item.id !== "map")
  const Panel = selected?.component
  const Map = PANELS.find((item) => item.id === "map")!.component
  return (
    <DockContext.Provider
      value={{ ...state, mobile: true, revealPanel: setPanel }}
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="relative min-h-0 flex-1">
          <Map />
          {selected && (
            <section className="absolute inset-0 z-10 flex min-h-0 flex-col bg-background shadow-xl">
              <header className="flex min-h-12 items-center justify-between border-b px-3">
                <strong>{selected.title}</strong>
                <Button
                  className="min-h-11 min-w-11"
                  variant="ghost"
                  onClick={() => setPanel(null)}
                  aria-label="Закрыть панель"
                >
                  Закрыть
                </Button>
              </header>
              <div className="min-h-0 flex-1 overflow-auto">
                {Panel && <Panel />}
              </div>
            </section>
          )}
        </div>
        <nav
          className="flex shrink-0 overflow-x-auto border-t bg-background px-1 pb-[env(safe-area-inset-bottom)]"
          aria-label="Панели редактора"
        >
          {PANELS.filter(({ id }) => id !== "map").map(({ id, title }) => (
            <Button
              key={id}
              variant={panel === id ? "secondary" : "ghost"}
              className="min-h-12 min-w-16 flex-1 px-2"
              aria-pressed={panel === id}
              onClick={() => setPanel((open) => (open === id ? null : id))}
            >
              {title}
            </Button>
          ))}
        </nav>
      </div>
    </DockContext.Provider>
  )
}
