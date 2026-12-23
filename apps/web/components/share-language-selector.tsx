"use client"

import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { isSupportedLocale, type AppLocale } from "@/src/i18n/config"

const LANGUAGE_OPTIONS: ReadonlyArray<{
  value: AppLocale
  label: string
  shortLabel: string
}> = [
  { value: "en", label: "English", shortLabel: "EN" },
  { value: "km", label: "ខ្មែរ", shortLabel: "ខ្មែរ" },
]

export function ShareLanguageSelector({
  value,
  onValueChange,
  className,
}: {
  value: AppLocale
  onValueChange: (locale: AppLocale) => void
  className?: string
}) {
  const active =
    LANGUAGE_OPTIONS.find((option) => option.value === value) ??
    LANGUAGE_OPTIONS[0]!

  return (
    <Select
      size="sm"
      aria-label={value === "km" ? "ប្តូរភាសា" : "Switch language"}
      className={className}
      selectedKey={value}
      renderValue={active.shortLabel}
      onSelectionChange={(key) => {
        const next = String(key)
        if (isSupportedLocale(next)) onValueChange(next)
      }}
    >
      {LANGUAGE_OPTIONS.map((option) => (
        <SelectItem key={option.value} id={option.value}>
          {option.label}
        </SelectItem>
      ))}
    </Select>
  )
}
