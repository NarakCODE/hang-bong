"use client"

import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react"
import { useTheme } from "next-themes"

import { Button } from "@workspace/ui/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/ui/dropdown-menu"

import { cn } from "@/lib/utils"

export function ModeToggle({ className }: { className?: string } = {}) {
  const { theme, setTheme } = useTheme()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          mode="ghost"
          size="icon-sm"
          aria-label="Toggle theme"
          className={cn("relative", className)}
        >
          <SunIcon
            aria-hidden="true"
            className="scale-100 rotate-0 transition-transform duration-150 ease-out motion-reduce:transition-none dark:scale-0 dark:-rotate-90"
          />
          <MoonIcon
            aria-hidden="true"
            className="absolute scale-0 rotate-90 transition-transform duration-150 ease-out motion-reduce:transition-none dark:scale-100 dark:rotate-0"
          />
          <span className="sr-only">Toggle theme</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-36">
        <DropdownMenuRadioGroup
          value={theme ?? "system"}
          onValueChange={setTheme}
        >
          <DropdownMenuRadioItem
            value="light"
            start={<SunIcon aria-hidden="true" />}
            className="transition-none"
          >
            Light
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem
            value="dark"
            start={<MoonIcon aria-hidden="true" />}
            className="transition-none"
          >
            Dark
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem
            value="system"
            start={<MonitorIcon aria-hidden="true" />}
            className="transition-none"
          >
            System
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
