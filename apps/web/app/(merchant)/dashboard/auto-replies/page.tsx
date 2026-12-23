import * as React from "react"

import { AutoRepliesWorkspace } from "@/components/dashboard/auto-replies/auto-replies-workspace"
import { DashboardSettingsSkeleton } from "@/components/dashboard/dashboard-skeletons"

export default function AutoRepliesPage() {
  return (
    <React.Suspense
      fallback={
        <div className="p-4 md:p-6">
          <DashboardSettingsSkeleton label="Loading auto-replies" />
        </div>
      }
    >
      <AutoRepliesWorkspace />
    </React.Suspense>
  )
}
