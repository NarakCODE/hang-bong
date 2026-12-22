import * as React from "react"

import { DashboardListSkeleton } from "@/components/dashboard/dashboard-skeletons"
import NotificationsPageClient from "./_client"

export default function NotificationsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="mx-auto w-full max-w-3xl p-4 md:p-6">
          <DashboardListSkeleton label="Loading notifications" rows={6} />
        </div>
      }
    >
      <NotificationsPageClient />
    </React.Suspense>
  )
}
