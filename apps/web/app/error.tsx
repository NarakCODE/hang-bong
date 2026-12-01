"use client"

import { ErrorBoundaryView } from "@/components/feedback/error-boundary-view"

export default function RootError({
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
      variant="full"
      backHref="/"
      backLabel="Back to home"
    />
  )
}
