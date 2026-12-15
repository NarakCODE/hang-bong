"use client"

import { ErrorBoundaryView } from "@/components/feedback/error-boundary-view"

export default function SettingsError({
  error,
  retry,
  reset,
}: {
  error: unknown
  retry?: () => void
  reset?: () => void
}) {
  return (
    <ErrorBoundaryView
      error={error}
      retry={retry}
      reset={reset}
      variant="embedded"
      showChrome={false}
      backHref="/dashboard"
      backLabel="Back to app"
    />
  )
}
