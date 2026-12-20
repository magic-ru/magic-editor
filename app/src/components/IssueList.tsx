import {
  CircleAlertIcon,
  CircleCheckIcon,
  TriangleAlertIcon,
} from "lucide-react"

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import type { Issue } from "@/lib/types"

interface Props {
  issues: Issue[]
  /** Показать проблемное место: клетку или объект. */
  onSelect: (issue: Issue) => void
}

export function IssueList({ issues, onSelect }: Props) {
  if (issues.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CircleCheckIcon />
          </EmptyMedia>
          <EmptyTitle>Замечаний нет</EmptyTitle>
          <EmptyDescription>
            Проверка идёт автоматически после правок.
            «Проверить» показывает замечания, ничего не записывая в базу.
            «Проба» дополнительно выполняет сохранение и откатывает его.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  return (
    <ul className="flex flex-col gap-1 p-2">
      {issues.map((issue, i) => (
        <li key={i}>
          <button
            type="button"
            className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
            onClick={() => onSelect(issue)}
          >
            {issue.severity === "Error" ? (
              <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
            ) : (
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            )}
            <span className="min-w-0 flex-1">{issue.message}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
