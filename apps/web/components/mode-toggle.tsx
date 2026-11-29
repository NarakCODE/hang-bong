"use client"

import { ThemeDropdown } from "@/components/theme-switcher"

export function ModeToggle({ className }: { className?: string } = {}) {
  return <ThemeDropdown className={className} />
}
