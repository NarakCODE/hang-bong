import * as React from "react"

import { AutoRepliesWorkspace } from "@/components/dashboard/auto-replies/auto-replies-workspace"
import { AutoRepliesRouteSkeleton } from "@/components/ui/page-skeleton"

export default function AutoRepliesPage() {
  return (
    <React.Suspense
      fallback={<AutoRepliesRouteSkeleton label="Loading auto-replies" />}
    >
      <AutoRepliesWorkspace />
    </React.Suspense>
  )
}
