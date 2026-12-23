"use client"

import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { TelegramAppShell } from "@/components/storefront/telegram-app-shell"

export function StorefrontUnavailable({ message }: { message: string }) {
  return (
    <TelegramAppShell className="justify-center px-4">
      <main>
        <EmptyState
          size="page"
          figure="no-results"
          title={
            <span role="heading" aria-level={1}>
              Storefront unavailable
            </span>
          }
          description={message}
        />
      </main>
    </TelegramAppShell>
  )
}
