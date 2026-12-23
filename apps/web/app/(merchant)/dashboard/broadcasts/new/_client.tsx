"use client"

import * as React from "react"

import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { BroadcastFormPage } from "@/components/dashboard/broadcast-form-page"
import { ConnectTelegramBotDialog } from "@/components/dashboard/connect-telegram-bot-dialog"
import { DashboardRouteSkeleton } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { useCustomerLabels } from "@/hooks"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { ButtonNextLink } from "@/components/ui/links"

export default function NewBroadcastPageClient() {
  const impersonation = useImpersonationSession()
  const { activeStore, role, locale } = useHangBong()
  const isKm = locale === "km"
  const [connectBotOpen, setConnectBotOpen] = React.useState(false)

  const canSend = !impersonation && hasStorePermission(role, "broadcasts:send")
  const canManageBot =
    !impersonation && hasStorePermission(role, "settings:bot")

  const labelsQuery = useCustomerLabels(activeStore.id, {
    enabled: Boolean(activeStore.id) && canSend && activeStore.botConnected,
    impersonationSessionId: impersonation?.id,
  })

  if (!canSend) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="rounded-3xl border border-border-button-default bg-background-full p-6">
          <EmptyState
            figure="no-files"
            size="section"
            title={
              isKm
                ? "មិនអាចបង្កើតសារជាក្រុមបានទេ"
                : "Broadcast creation is restricted"
            }
            description={
              isKm
                ? "មានតែម្ចាស់ហាង និងអ្នកគ្រប់គ្រងប៉ុណ្ណោះដែលអាចផ្ញើសារជាក្រុមតាម Telegram បាន។"
                : "Only owners and managers can create or send Telegram broadcast campaigns."
            }
            actions={
              <ButtonNextLink
                variant="secondary"
                size="small"
                href="/dashboard/broadcasts"
              >
                {isKm ? "ត្រឡប់ទៅសារជាក្រុម" : "Back to broadcasts"}
              </ButtonNextLink>
            }
          />
        </div>
      </div>
    )
  }

  if (!activeStore.botConnected) {
    return (
      <>
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
          <div className="rounded-3xl border border-border-button-default bg-background-full p-6">
            <EmptyState
              figure="no-prompts"
              size="section"
              title={
                isKm
                  ? "សូមភ្ជាប់បូត Telegram ជាមុនសិន"
                  : "Connect your Telegram bot first"
              }
              description={
                canManageBot
                  ? isKm
                    ? "ភ្ជាប់បូត Telegram របស់អ្នកដើម្បីចាប់ផ្តើមបង្កើត និងផ្ញើសារជាក្រុម។"
                    : "Connect your store Telegram bot before creating and sending broadcast campaigns."
                  : isKm
                    ? "សុំឱ្យម្ចាស់ហាងភ្ជាប់បូត Telegram ជាមុនសិន។"
                    : "Ask a store owner to connect your Telegram bot before sending broadcasts."
              }
              actions={
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {canManageBot ? (
                    <Button
                      size="small"
                      type="button"
                      onClick={() => setConnectBotOpen(true)}
                    >
                      {isKm ? "ភ្ជាប់បូត Telegram" : "Connect Telegram bot"}
                    </Button>
                  ) : null}
                  <ButtonNextLink
                    variant="secondary"
                    size="small"
                    href="/dashboard/broadcasts"
                  >
                    {isKm ? "ត្រឡប់ទៅសារជាក្រុម" : "Back to broadcasts"}
                  </ButtonNextLink>
                </div>
              }
            />
          </div>
        </div>
        <ConnectTelegramBotDialog
          open={connectBotOpen}
          onOpenChange={setConnectBotOpen}
          isKm={isKm}
        />
      </>
    )
  }

  if (labelsQuery.loading && !labelsQuery.data) {
    return (
      <DashboardRouteSkeleton
        label={isKm ? "កំពុងផ្ទុកទម្រង់ផ្ញើសារ" : "Loading broadcast form"}
      />
    )
  }

  return (
    <BroadcastFormPage
      key={`${activeStore.id}:new`}
      mode="create"
      storeId={activeStore.id}
      botUsername={activeStore.botUsername}
      labels={labelsQuery.data ?? []}
      labelsFailed={Boolean(labelsQuery.error) && !labelsQuery.data}
      isKm={isKm}
    />
  )
}
