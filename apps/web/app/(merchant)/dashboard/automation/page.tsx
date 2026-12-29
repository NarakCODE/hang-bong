import * as React from "react"

import { AutoRepliesWorkspace } from "@/components/dashboard/auto-replies/auto-replies-workspace"
import { DashboardSettingsSkeleton } from "@/components/dashboard/dashboard-skeletons"

export default function AutomationPage() {
  return (
    <React.Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-204 flex-1 flex-col gap-5 p-4 md:p-6">
          <DashboardSettingsSkeleton label="Loading automation" />
        </div>
      }
    >
      <AutoRepliesWorkspace />
    </React.Suspense>
  )
}
