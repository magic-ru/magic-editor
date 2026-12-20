import { ChevronDown } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  WORLD_SECTIONS,
  useWorldNavigation,
} from "@/components/world/world-navigation"

export function WorldSectionMenu() {
  const navigation = useWorldNavigation()
  if (!navigation) return null
  const Icon = WORLD_SECTIONS.find(
    (item) => item.label === navigation.section
  )!.icon

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-label={`Раздел редактора: ${navigation.section}`}
        >
          <Icon data-icon="inline-start" />
          {navigation.section}
          <ChevronDown data-icon="inline-end" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Magic Editor</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={navigation.section}
            onValueChange={(value) => {
              const section = WORLD_SECTIONS.find(
                (item) => item.label === value
              )
              if (section) navigation.select(section.label)
            }}
          >
            {WORLD_SECTIONS.filter((item) => !item.secondary).map(
              ({ label, icon: SectionIcon }) => (
                <DropdownMenuRadioItem key={label} value={label}>
                  <SectionIcon />
                  {label}
                </DropdownMenuRadioItem>
              )
            )}
            <DropdownMenuSeparator />
            {WORLD_SECTIONS.filter((item) => item.secondary).map(
              ({ label, icon: SectionIcon }) => (
                <DropdownMenuRadioItem key={label} value={label}>
                  <SectionIcon />
                  {label}
                </DropdownMenuRadioItem>
              )
            )}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
