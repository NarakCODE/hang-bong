"use client"

import { RiMoonLine, RiSunLine } from "@remixicon/react"

import { cx } from "@workspace/ui/utils/cx"
import { useTheme } from "@/components/theme-provider"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

function ThemeIcons() {
  return (
    <>
      <RiSunLine
        aria-hidden="true"
        className="scale-100 rotate-0 opacity-100 transition-[transform,opacity] duration-150 ease-out motion-reduce:transition-none dark:scale-95 dark:-rotate-45 dark:opacity-0"
      />
      <RiMoonLine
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
    <IconButton
      type="button"
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={cx("relative", className)}
    >
      <ThemeIcons />
    </IconButton>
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
