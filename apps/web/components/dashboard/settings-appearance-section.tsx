"use client"

import * as React from "react"
import { MoonIcon, Sun03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@workspace/ui/components/ui/button"
import { Switch } from "@workspace/ui/components/ui/switch"
import { SettingsGroup, SettingsRow } from "@/components/dashboard/settings-group"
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
            <div
              role="group"
              aria-label="Color theme"
              className="inline-flex items-center gap-1"
            >
              <Button
                type="button"
                size="small"
                mode={currentTheme === "light" ? "secondary" : "ghost"}
                aria-pressed={currentTheme === "light"}
                iconStart={
                  <HugeiconsIcon
                    icon={Sun03Icon}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                }
                onClick={() => setTheme("light")}
              >
                {isKm ? THEME_LABELS.light.km : THEME_LABELS.light.en}
              </Button>
              <Button
                type="button"
                size="small"
                mode={currentTheme === "dark" ? "secondary" : "ghost"}
                aria-pressed={currentTheme === "dark"}
                iconStart={
                  <HugeiconsIcon
                    icon={MoonIcon}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                }
                onClick={() => setTheme("dark")}
              >
                {isKm ? THEME_LABELS.dark.km : THEME_LABELS.dark.en}
              </Button>
            </div>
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
                <div
                  role="group"
                  aria-label="Language"
                  className="inline-flex items-center gap-1"
                >
                  <Button
                    type="button"
                    size="small"
                    mode={locale === "en" ? "secondary" : "ghost"}
                    aria-pressed={locale === "en"}
                    onClick={() => onLocaleChange("en")}
                  >
                    English
                  </Button>
                  <Button
                    type="button"
                    size="small"
                    mode={locale === "km" ? "secondary" : "ghost"}
                    aria-pressed={locale === "km"}
                    onClick={() => onLocaleChange("km")}
                  >
                    <span className="leading-relaxed">ខ្មែរ</span>
                  </Button>
                </div>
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
                <div
                  role="group"
                  aria-label="Display currency"
                  className="inline-flex items-center gap-1"
                >
                  <Button
                    type="button"
                    size="small"
                    mode={currency === "USD" ? "secondary" : "ghost"}
                    aria-pressed={currency === "USD"}
                    onClick={() => onCurrencyChange("USD")}
                  >
                    USD ($)
                  </Button>
                  <Button
                    type="button"
                    size="small"
                    mode={currency === "KHR" ? "secondary" : "ghost"}
                    aria-pressed={currency === "KHR"}
                    onClick={() => onCurrencyChange("KHR")}
                  >
                    KHR (៛)
                  </Button>
                </div>
              }
            />
          ) : null}
        </SettingsGroup>
      ) : null}
    </div>
  )
}
