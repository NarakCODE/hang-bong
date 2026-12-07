"use client"

import { MoonIcon, Sun03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Button } from "@workspace/ui/components/ui/button"
import { useTheme } from "@/components/theme-provider"
import { cn } from "@/lib/utils"

function ThemeIcons() {
  return (
    <>
      <HugeiconsIcon
        icon={Sun03Icon}
        strokeWidth={2}
        aria-hidden="true"
        className="scale-100 rotate-0 opacity-100 transition-[transform,opacity] duration-150 ease-out motion-reduce:transition-none dark:scale-95 dark:-rotate-45 dark:opacity-0"
      />
      <HugeiconsIcon
        icon={MoonIcon}
        strokeWidth={2}
        aria-hidden="true"
        className="absolute scale-95 rotate-45 opacity-0 transition-[transform,opacity] duration-150 ease-out motion-reduce:transition-none dark:scale-100 dark:rotate-0 dark:opacity-100"
      />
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
      aria-pressed={isDark}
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

export function ThemeSwitcher({
  className,
}: {
  variant?: "dropdown" | "toggle"
  className?: string
}) {
  return <ThemeToggle className={className} />
}
