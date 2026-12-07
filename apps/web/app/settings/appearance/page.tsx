"use client"

import { SettingsAppearanceSection } from "@/components/dashboard/settings-appearance-section"
import { useHangBong } from "@/components/dashboard/hangbong-provider"

export default function SettingsAppearancePage() {
  const { locale, setLocale, currency, setCurrency } = useHangBong()

  return (
    <div id="settings-appearance">
      <SettingsAppearanceSection
        locale={locale}
        onLocaleChange={setLocale}
        currency={currency}
        onCurrencyChange={setCurrency}
      />
    </div>
  )
}
