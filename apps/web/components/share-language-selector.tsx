"use client"

import { Globe02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import {
  Dropdown,
  type DropdownTriggerProps,
} from "@workspace/ui/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import { isSupportedLocale, type AppLocale } from "@/src/i18n/config"

const LANGUAGE_OPTIONS: ReadonlyArray<{
  value: AppLocale
  label: string
  shortLabel: string
}> = [
  { value: "en", label: "English", shortLabel: "EN" },
  { value: "km", label: "ខ្មែរ", shortLabel: "ខ្មែរ" },
]

export interface ShareLanguageSelectorProps {
  value: AppLocale
  onValueChange: (locale: AppLocale) => void
  mode?: DropdownTriggerProps["mode"]
  size?: DropdownTriggerProps["size"]
  align?: "start" | "center" | "end"
  className?: string
}

export function ShareLanguageSelector({
  value,
  onValueChange,
  mode = "ghost",
  size = "regular",
  align = "end",
  className,
}: ShareLanguageSelectorProps) {
  const activeOption =
    LANGUAGE_OPTIONS.find((option) => option.value === value) ??
    LANGUAGE_OPTIONS[0]!

  return (
    <Dropdown.Root>
      <Dropdown.Trigger
        buttonWithChevron
        mode={mode}
        size={size}
        aria-label={
          value === "km" ? "ខ្មែរ — ប្តូរភាសា" : "EN — Switch language"
        }
        iconStart={
          <HugeiconsIcon
            icon={Globe02Icon}
            strokeWidth={2}
            aria-hidden="true"
            className="size-4 shrink-0 text-text-secondary"
          />
        }
        className={cn("w-26 shrink-0", className)}
      >
        <span className={value === "km" ? "leading-relaxed" : undefined}>
          {activeOption.shortLabel}
        </span>
      </Dropdown.Trigger>

      <Dropdown.Content align={align} size={160} restoreTriggerFocus>
        <Dropdown.RadioGroup
          value={value}
          onValueChange={(next) => {
            if (isSupportedLocale(next)) {
              onValueChange(next)
            }
          }}
        >
          {LANGUAGE_OPTIONS.map((option) => (
            <Dropdown.RadioItem key={option.value} value={option.value}>
              <span
                className={
                  option.value === "km" ? "leading-relaxed" : undefined
                }
              >
                {option.label}
              </span>
            </Dropdown.RadioItem>
          ))}
        </Dropdown.RadioGroup>
      </Dropdown.Content>
    </Dropdown.Root>
  )
}
