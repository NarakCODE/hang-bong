"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import { DashboardSettingsSkeleton } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { resolveOldWebhooksHref } from "@/lib/auto-replies"
import { hasStorePermission } from "@/lib/hangbong-types"

/** The old Automation & webhooks page. Forwards by role, so it needs the store. */
export default function OldWebhooksPage() {
  const router = useRouter()
  const { role } = useHangBong()
  const target = resolveOldWebhooksHref(
    hasStorePermission(role, "webhooks:manage")
  )

  React.useEffect(() => {
    router.replace(target)
  }, [router, target])

  return <DashboardSettingsSkeleton label="Opening settings" />
}
