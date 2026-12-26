"use client"

import { RiContrast2Line, RiMoonLine, RiSunLine } from "@remixicon/react"

import { cx } from "@workspace/ui/utils/cx"
import { useTheme } from "@/components/theme-provider"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"

function ThemeIcons() {
  return (
    <>
      <RiSunLine
        aria-hidden="true"
        className="scale-100 rotate-0 opacity-100 transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity dark:scale-95 dark:-rotate-45 dark:opacity-0 motion-reduce:dark:scale-100 motion-reduce:dark:rotate-0"
      />
      <RiMoonLine
        aria-hidden="true"
        className="absolute scale-95 rotate-45 opacity-0 transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:scale-100 motion-reduce:rotate-0 motion-reduce:transition-opacity dark:scale-100 dark:rotate-0 dark:opacity-100"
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

/** The theme row in an account menu. Choosing a theme keeps the menu open. */
export function ThemeMenuRow({ isKm = false }: { isKm?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme()

  return (
    <div className="flex items-center gap-2 px-2">
      <RiContrast2Line
        aria-hidden="true"
        className="size-5 shrink-0 text-foreground-icon-secondary"
      />
      <span
        className={cx(
          "min-w-0 flex-1 truncate text-body-medium text-text-primary",
          isKm && "leading-relaxed"
        )}
      >
        {isKm ? "ពណ៌ផ្ទៃ" : "Theme"}
      </span>
      <SegmentedControl
        aria-label={isKm ? "ពណ៌ផ្ទៃ" : "Theme"}
        selectedKeys={[resolvedTheme]}
        onSelectionChange={(keys) => {
          const [next] = keys
          if (next) setTheme(String(next))
        }}
      >
        <SegmentedControlItem id="light" aria-label={isKm ? "ភ្លឺ" : "Light"}>
          <RiSunLine aria-hidden="true" className="size-4" />
        </SegmentedControlItem>
        <SegmentedControlItem id="dark" aria-label={isKm ? "ងងឹត" : "Dark"}>
          <RiMoonLine aria-hidden="true" className="size-4" />
        </SegmentedControlItem>
      </SegmentedControl>
    </div>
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
