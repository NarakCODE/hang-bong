import * as React from "react"

import { DashboardListSkeleton } from "@/components/dashboard/dashboard-skeletons"
import CustomerLabelsPageClient from "./_client"

export default function CustomerLabelsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex w-full flex-1 flex-col gap-5 p-4 md:p-6">
          <DashboardListSkeleton label="Loading labels" rows={4} />
        </div>
      }
    >
      <CustomerLabelsPageClient />
    </React.Suspense>
  )
}
