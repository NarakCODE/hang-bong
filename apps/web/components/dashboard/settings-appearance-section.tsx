"use client"

import * as React from "react"
import { MoonIcon, Sun03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Switch } from "@workspace/ui/components/ui/switch"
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
  const { setTheme, resolvedTheme, glassEffects, setGlassEffects } = useTheme()
  const isKm = locale === "km"
  const currentTheme: AppearanceTheme =
    resolvedTheme === "dark" ? "dark" : "light"
  const currentThemeLabel = isKm
    ? THEME_LABELS[currentTheme].km
    : THEME_LABELS[currentTheme].en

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
            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                size="small"
                aria-label="Color theme"
                className={SETTINGS_DROPDOWN_CLASS}
                iconStart={
                  <HugeiconsIcon
                    icon={currentTheme === "dark" ? MoonIcon : Sun03Icon}
                    strokeWidth={2}
                    aria-hidden="true"
                    className="size-4 shrink-0 text-text-secondary"
                  />
                }
              >
                {currentThemeLabel}
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={160}>
                <Dropdown.RadioGroup
                  value={currentTheme}
                  onValueChange={(next) => {
                    if (next === "light" || next === "dark") {
                      setTheme(next)
                    }
                  }}
                >
                  <Dropdown.RadioItem
                    value="light"
                    start={
                      <HugeiconsIcon
                        icon={Sun03Icon}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="size-4 shrink-0 text-text-secondary"
                      />
                    }
                  >
                    {isKm ? THEME_LABELS.light.km : THEME_LABELS.light.en}
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem
                    value="dark"
                    start={
                      <HugeiconsIcon
                        icon={MoonIcon}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="size-4 shrink-0 text-text-secondary"
                      />
                    }
                  >
                    {isKm ? THEME_LABELS.dark.km : THEME_LABELS.dark.en}
                  </Dropdown.RadioItem>
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>
          }
        />

        <SettingsRow
          title={isKm ? "បែបផែនកញ្ចក់" : "Glass effects"}
          htmlFor="settings-glass-effects"
          description={
            isKm
              ? "បើកផ្ទៃថ្លាស្រាល និងពន្លឺជុំវិញសម្រាប់ប៊ូតុង កាត និងរបាររុករក។"
              : "Translucent frosted surfaces with subtle highlights and depth."
          }
          action={
            <Switch
              id="settings-glass-effects"
              aria-label="Enable glass effects"
              checked={glassEffects}
              onCheckedChange={setGlassEffects}
            />
          }
        />
      </SettingsGroup>

      {onLocaleChange || onCurrencyChange ? (
        <SettingsGroup title={isKm ? "ភាសា និងរូបិយប័ណ្ណ" : "Language & display"}>
          {onLocaleChange ? (
            <SettingsRow
              title={isKm ? "ភាសា" : "Language"}
              action={
                <Dropdown.Root>
                  <Dropdown.Trigger
                    buttonWithChevron
                    size="small"
                    aria-label="Language"
                    className={SETTINGS_DROPDOWN_CLASS}
                  >
                    {locale === "km" ? (
                      <span className="leading-relaxed">ខ្មែរ</span>
                    ) : (
                      "English"
                    )}
                  </Dropdown.Trigger>
                  <Dropdown.Content align="end" size={160}>
                    <Dropdown.RadioGroup
                      value={locale}
                      onValueChange={(next) => {
                        if (next === "en" || next === "km") {
                          onLocaleChange(next)
                        }
                      }}
                    >
                      <Dropdown.RadioItem value="en">
                        English
                      </Dropdown.RadioItem>
                      <Dropdown.RadioItem value="km">
                        <span className="leading-relaxed">ខ្មែរ</span>
                      </Dropdown.RadioItem>
                    </Dropdown.RadioGroup>
                  </Dropdown.Content>
                </Dropdown.Root>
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
                <Dropdown.Root>
                  <Dropdown.Trigger
                    buttonWithChevron
                    size="small"
                    aria-label="Display currency"
                    className={SETTINGS_DROPDOWN_CLASS}
                  >
                    {currency === "KHR" ? "KHR (៛)" : "USD ($)"}
                  </Dropdown.Trigger>
                  <Dropdown.Content align="end" size={160}>
                    <Dropdown.RadioGroup
                      value={currency}
                      onValueChange={(next) => {
                        if (next === "USD" || next === "KHR") {
                          onCurrencyChange(next)
                        }
                      }}
                    >
                      <Dropdown.RadioItem value="USD">
                        USD ($)
                      </Dropdown.RadioItem>
                      <Dropdown.RadioItem value="KHR">
                        KHR (៛)
                      </Dropdown.RadioItem>
                    </Dropdown.RadioGroup>
                  </Dropdown.Content>
                </Dropdown.Root>
              }
            />
          ) : null}
        </SettingsGroup>
      ) : null}
    </div>
  )
}
