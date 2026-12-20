import { useState } from "react"
import { Box, ImageOff, Trophy } from "lucide-react"
import { cn } from "@/lib/utils"
import { entityIconUrl } from "@/lib/entity-assets"

export function EntityImage({
  table,
  data,
  className,
}: {
  table: string
  data: Record<string, unknown>
  className?: string
}) {
  const url = entityIconUrl(table, data)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const Icon = data.icon ? ImageOff : table === "ranks" ? Trophy : Box
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-md border bg-muted/30 p-1",
        className
      )}
    >
      {url && failedUrl !== url ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          className="size-full object-contain"
          onError={() => setFailedUrl(url)}
        />
      ) : (
        <Icon
          className="size-5 text-muted-foreground"
          aria-label={data.icon ? "Изображение недоступно" : "Без изображения"}
        />
      )}
    </span>
  )
}
