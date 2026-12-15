"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"

import { DashboardSettingsSkeleton } from "@/components/dashboard/dashboard-skeletons"
import { useSettingsWorkspace } from "@/components/dashboard/settings-workspace-provider"
import { buildSettingsRedirectHref } from "@/lib/settings-navigation"

function SettingsIndexRedirect() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { sectionAccess } = useSettingsWorkspace()

  React.useEffect(() => {
    const target = buildSettingsRedirectHref(searchParams, sectionAccess)
    router.replace(target)
  }, [router, searchParams, sectionAccess])

  return <DashboardSettingsSkeleton label="Loading settings" />
}

export default function SettingsPage() {
  return (
    <React.Suspense
      fallback={<DashboardSettingsSkeleton label="Loading settings" />}
    >
      <SettingsIndexRedirect />
    </React.Suspense>
  )
}
