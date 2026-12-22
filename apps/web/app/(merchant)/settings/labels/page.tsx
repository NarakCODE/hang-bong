import * as React from "react"

import { DashboardSettingsSkeleton } from "@/components/dashboard/dashboard-skeletons"
import SettingsLabelsPageClient from "./_client"

export default function SettingsLabelsPage() {
  return (
    <React.Suspense
      fallback={<DashboardSettingsSkeleton label="Loading settings" />}
    >
      <SettingsLabelsPageClient />
    </React.Suspense>
  )
}
