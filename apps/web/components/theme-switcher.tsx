"use client"
import { useTheme } from "@/components/theme-provider"

import { Button } from "@workspace/ui/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/ui/dropdown-menu"

import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ComputerIcon, MoonIcon, Sun03Icon } from "@hugeicons/core-free-icons";

function ThemeIcons() {
  return (
    <>
      <HugeiconsIcon icon={Sun03Icon} strokeWidth={2} aria-hidden="true" className="scale-100 rotate-0 opacity-100 transition-[transform,opacity] duration-150 ease-out motion-reduce:transition-none dark:scale-95 dark:-rotate-45 dark:opacity-0" />
      <HugeiconsIcon icon={MoonIcon} strokeWidth={2} aria-hidden="true" className="absolute scale-95 rotate-45 opacity-0 transition-[transform,opacity] duration-150 ease-out motion-reduce:transition-none dark:scale-100 dark:rotate-0 dark:opacity-100" />
    </>
  )
}

export function ThemeToggle({ className }: { className?: string } = {}) {
  const { resolvedTheme, setTheme } = useTheme()
  const isDark = resolvedTheme === "dark"

  return (
    <Button
      type="button"
      mode="ghost"
      size="icon-sm"
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={cn("relative", className)}
    >
      <ThemeIcons />
      <span className="sr-only">
        {isDark ? "Switch to light mode" : "Switch to dark mode"}
      </span>
    </Button>
  )
}

export function ThemeDropdown({ className }: { className?: string } = {}) {
  const { theme, setTheme } = useTheme()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          mode="ghost"
          size="icon"
          aria-label="Select theme"
          className={cn("relative size-7", className)}
        >
          <ThemeIcons />
          <span className="sr-only">Select theme</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-36">
        <DropdownMenuRadioGroup
          value={theme ?? "system"}
          onValueChange={setTheme}
        >
          <DropdownMenuRadioItem
            value="light"
            start={<HugeiconsIcon icon={Sun03Icon} strokeWidth={2} aria-hidden="true" className="size-4" />}
            className="transition-none"
          >
            Light
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem
            value="dark"
            start={<HugeiconsIcon icon={MoonIcon} strokeWidth={2} aria-hidden="true" className="size-4" />}
            className="transition-none"
          >
            Dark
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem
            value="system"
            start={<HugeiconsIcon icon={ComputerIcon} strokeWidth={2} aria-hidden="true" className="size-4" />}
            className="transition-none"
          >
            System
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function ThemeSwitcher({
  variant = "dropdown",
  className,
}: {
  variant?: "dropdown" | "toggle"
  className?: string
}) {
  if (variant === "toggle") {
    return <ThemeToggle className={className} />
  }
  return <ThemeDropdown className={className} />
}
