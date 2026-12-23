"use client"

import "@workspace/ui/globals.css"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { ErrorBoundaryView } from "@/components/feedback/error-boundary-view"

export default function GlobalError({
  error,
  retry,
  reset,
}: {
  error: unknown
  retry?: () => void
  reset?: () => void
}) {
  return (
    <html lang="en" className="boardui font-sans antialiased">
      <body className="bg-background-full text-text-primary">
        <title>Unable to load this page | HangBong</title>
        <ErrorBoundaryView
          error={error}
          retry={retry}
          reset={reset}
          variant="full"
          secondaryAction={
            <Button
              variant="secondary"
              size="small"
              type="button"
              onClick={() => {
                window.location.replace("/")
              }}
            >
              Reload home
            </Button>
          }
        />
      </body>
    </html>
  )
}
