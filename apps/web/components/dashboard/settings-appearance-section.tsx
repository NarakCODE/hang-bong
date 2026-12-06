"use client"

import * as React from "react"
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react"

import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Switch } from "@workspace/ui/components/ui/switch"
import { SettingsGroup, SettingsRow } from "@/components/dashboard/settings-group"
import { useTheme } from "@/components/theme-provider"
import type { AppearanceTheme } from "@/lib/appearance"
import type { Locale } from "@/lib/hangbong-types"

interface SettingsAppearanceSectionProps {
  locale?: Locale
}

const THEME_LABELS: Record<AppearanceTheme, { en: string; km: string }> = {
  system: { en: "System", km: "តាមប្រព័ន្ធ" },
  light: { en: "Light", km: "ភ្លឺ" },
  dark: { en: "Dark", km: "ងងឹត" },
}

export function SettingsAppearanceSection({
  locale = "en",
}: SettingsAppearanceSectionProps) {
  const {
    theme,
    setTheme,
    resolvedTheme,
    glassEffects,
    setGlassEffects,
  } = useTheme()
  const isKm = locale === "km"
  const currentTheme: AppearanceTheme =
    theme === "light" || theme === "dark" ? theme : "system"

  const resolvedLabel =
    resolvedTheme === "dark" ? THEME_LABELS.dark : THEME_LABELS.light
  const activeThemeLabel =
    currentTheme === "system"
      ? `${isKm ? THEME_LABELS.system.km : THEME_LABELS.system.en} (${isKm ? resolvedLabel.km : resolvedLabel.en})`
      : isKm
        ? THEME_LABELS[currentTheme].km
        : THEME_LABELS[currentTheme].en

  const ThemeIcon =
    currentTheme === "light"
      ? SunIcon
      : currentTheme === "dark"
        ? MoonIcon
        : MonitorIcon

  return (
    <div className="flex flex-col gap-6">
      <SettingsGroup
        title={isKm ? "រូបរាងប្រព័ន្ធ" : "System appearance"}
        footer={
          isKm
            ? "រក្សាទុកចំណូលចិត្តលើឧបករណ៍នេះ និងអនុវត្តទូទាំងផ្ទាំងគ្រប់គ្រង។"
            : "Saved for this browser and applied across navigation, cards, controls, and overlays."
        }
      >
        <SettingsRow
          title={isKm ? "ពណ៌ផ្ទៃ" : "Color theme"}
          description={
            isKm
              ? "ជ្រើសរើសផ្ទៃភ្លឺ ផ្ទៃងងឹត ឬធ្វើតាមការកំណត់ប្រព័ន្ធ។"
              : "Match your operating system or lock HangBong to light or dark mode."
          }
          action={
            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                size="small"
                aria-label="Color theme"
                className="w-full min-w-44 justify-between sm:w-52"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <ThemeIcon aria-hidden="true" className="size-3.5 shrink-0" />
                  <span className="truncate">{activeThemeLabel}</span>
                </span>
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={208}>
                <Dropdown.RadioGroup
                  value={currentTheme}
                  onValueChange={(next) => setTheme(next)}
                >
                  <Dropdown.RadioItem value="system">
                    {isKm ? THEME_LABELS.system.km : THEME_LABELS.system.en}
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem value="light">
                    {isKm ? THEME_LABELS.light.km : THEME_LABELS.light.en}
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem value="dark">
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
              : "Enable translucent frosted surfaces with subtle specular highlights and depth."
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
    </div>
  )
}
