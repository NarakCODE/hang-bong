"use client"

import { ErrorBoundaryView } from "@/components/feedback/error-boundary-view"

export default function StorefrontError({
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
      showChrome={false}
      title="Storefront could not load"
      description="This storefront ran into an unexpected error. Try reloading or reopen it from Telegram."
      unavailableTitle="Storefront is unavailable"
      unavailableDescription="We could not connect to HangBong right now. Check your connection and try again."
      secondaryAction={null}
    />
  )
}
