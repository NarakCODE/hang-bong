"use client"

import * as React from "react"
import { RiMoonLine, RiSunLine } from "@remixicon/react"

import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import {
  SETTINGS_DROPDOWN_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { useTheme } from "@/components/theme-provider"
import type { AppearanceTheme } from "@/lib/appearance"
import type { Currency, Locale } from "@/lib/hangbong-types"

interface SettingsAppearanceSectionProps {
  locale?: Locale
  onLocaleChange?: (next: Locale) => void
  currency?: Currency
  onCurrencyChange?: (next: Currency) => void
}

const THEME_LABELS: Record<AppearanceTheme, { en: string; km: string }> = {
  light: { en: "Light", km: "ភ្លឺ" },
  dark: { en: "Dark", km: "ងងឹត" },
}

export function SettingsAppearanceSection({
  locale = "en",
  onLocaleChange,
  currency,
  onCurrencyChange,
}: SettingsAppearanceSectionProps) {
  const { setTheme, resolvedTheme } = useTheme()
  const isKm = locale === "km"
  const currentTheme: AppearanceTheme =
    resolvedTheme === "dark" ? "dark" : "light"

  return (
    <div className="flex flex-col gap-8">
      <SettingsGroup
        footer={
          isKm
            ? "រក្សាទុកសម្រាប់កម្មវិធីរុករកនេះប៉ុណ្ណោះ។"
            : "Saved for this browser only."
        }
      >
        <SettingsRow
          title={isKm ? "ពណ៌ផ្ទៃ" : "Color theme"}
          action={
            <Select
              aria-label="Color theme"
              className={SETTINGS_DROPDOWN_CLASS}
              selectedKey={currentTheme}
              onSelectionChange={(key) => {
                const next = String(key)
                if (next === "light" || next === "dark") {
                  setTheme(next)
                }
              }}
            >
              <SelectItem
                id="light"
                textValue={isKm ? THEME_LABELS.light.km : THEME_LABELS.light.en}
              >
                <RiSunLine
                  aria-hidden="true"
                  className="size-4 shrink-0 text-text-secondary"
                />
                {isKm ? THEME_LABELS.light.km : THEME_LABELS.light.en}
              </SelectItem>
              <SelectItem
                id="dark"
                textValue={isKm ? THEME_LABELS.dark.km : THEME_LABELS.dark.en}
              >
                <RiMoonLine
                  aria-hidden="true"
                  className="size-4 shrink-0 text-text-secondary"
                />
                {isKm ? THEME_LABELS.dark.km : THEME_LABELS.dark.en}
              </SelectItem>
            </Select>
          }
        />
      </SettingsGroup>

      {onLocaleChange || onCurrencyChange ? (
        <SettingsGroup title={isKm ? "ភាសា និងរូបិយប័ណ្ណ" : "Language & display"}>
          {onLocaleChange ? (
            <SettingsRow
              title={isKm ? "ភាសា" : "Language"}
              action={
                <Select
                  aria-label="Language"
                  className={SETTINGS_DROPDOWN_CLASS}
                  selectedKey={locale}
                  onSelectionChange={(key) => {
                    const next = String(key)
                    if (next === "en" || next === "km") {
                      onLocaleChange(next)
                    }
                  }}
                >
                  <SelectItem id="en">English</SelectItem>
                  <SelectItem id="km">
                    <span className="leading-relaxed">ខ្មែរ</span>
                  </SelectItem>
                </Select>
              }
            />
          ) : null}

          {onCurrencyChange && currency ? (
            <SettingsRow
              title={isKm ? "រូបិយប័ណ្ណបង្ហាញ" : "Display currency"}
              description={
                isKm
                  ? "ប្ដូរទម្រង់តម្លៃបង្ហាញរវាងដុល្លារ និងរៀល។"
                  : "Preview amounts in USD ($) or Khmer Riel (៛)."
              }
              action={
                <Select
                  aria-label="Display currency"
                  className={SETTINGS_DROPDOWN_CLASS}
                  selectedKey={currency}
                  onSelectionChange={(key) => {
                    const next = String(key)
                    if (next === "USD" || next === "KHR") {
                      onCurrencyChange(next)
                    }
                  }}
                >
                  <SelectItem id="USD">USD ($)</SelectItem>
                  <SelectItem id="KHR">KHR (៛)</SelectItem>
                </Select>
              }
            />
          ) : null}
        </SettingsGroup>
      ) : null}
    </div>
  )
}
