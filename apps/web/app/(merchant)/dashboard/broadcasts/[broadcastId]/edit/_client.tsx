"use client"

import { useParams } from "next/navigation"

import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { BroadcastFormPage } from "@/components/dashboard/broadcast-form-page"
import {
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { useBroadcastDetail, useCustomerLabels } from "@/hooks"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { ButtonNextLink } from "@/components/ui/links"

export default function EditBroadcastPageClient() {
  const params = useParams<{ broadcastId: string }>()
  const broadcastId = params?.broadcastId ?? ""
  const impersonation = useImpersonationSession()
  const { activeStore, role, locale } = useHangBong()
  const isKm = locale === "km"

  const canSend = !impersonation && hasStorePermission(role, "broadcasts:send")

  const detailQuery = useBroadcastDetail(activeStore.id, broadcastId, {
    enabled: Boolean(activeStore.id && broadcastId) && canSend,
    impersonationSessionId: impersonation?.id,
  })
  const labelsQuery = useCustomerLabels(activeStore.id, {
    enabled: Boolean(activeStore.id) && canSend,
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
                ? "មិនអាចកែសម្រួលសារជាក្រុមបានទេ"
                : "Broadcast editing is restricted"
            }
            description={
              isKm
                ? "មានតែម្ចាស់ហាង និងអ្នកគ្រប់គ្រងប៉ុណ្ណោះដែលអាចកែសម្រួលសារដែលបានកំណត់ពេលបាន។"
                : "Only owners and managers can edit scheduled Telegram broadcasts."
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

  if (detailQuery.loading || (labelsQuery.loading && !labelsQuery.data)) {
    return (
      <DashboardRouteSkeleton
        label={isKm ? "កំពុងផ្ទុកសារដែលបានកំណត់ពេល" : "Loading broadcast"}
      />
    )
  }

  const broadcast = detailQuery.data

  if (detailQuery.error && !broadcast) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        <DashboardQueryError
          title={isKm ? "មិនអាចផ្ទុកសារជាក្រុមបានទេ" : "Could not load broadcast"}
          message={detailQuery.error.message}
          onRetry={() => void detailQuery.refresh()}
          retrying={detailQuery.refreshing}
        />
      </div>
    )
  }

  if (!broadcast) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="rounded-3xl border border-border-button-default bg-background-full p-6">
          <EmptyState
            figure="no-results"
            size="section"
            title={isKm ? "រកមិនឃើញសារជាក្រុមទេ" : "Broadcast not found"}
            description={
              isKm
                ? "សារនេះអាចត្រូវបានលុប ឬជាកម្មសិទ្ធិរបស់ហាងផ្សេងទៀត។"
                : "This broadcast may have been deleted or belongs to another store."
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

  if (broadcast.status !== "scheduled") {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="rounded-3xl border border-border-button-default bg-background-full p-6">
          <EmptyState
            figure="no-files"
            size="section"
            title={
              isKm
                ? "មិនអាចកែសម្រួលសារនេះបានទេ"
                : "This broadcast can no longer be edited"
            }
            description={
              isKm
                ? "មានតែសារដែលកំពុងស្ថិតក្នុងស្ថានភាពកំណត់ពេលប៉ុណ្ណោះដែលអាចកែសម្រួលបាន។"
                : "Only scheduled broadcasts can be edited before delivery starts."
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

  return (
    <BroadcastFormPage
      key={`${activeStore.id}:${broadcast.id}:${broadcast.updatedAt}`}
      mode="edit"
      storeId={activeStore.id}
      botUsername={activeStore.botUsername}
      labels={labelsQuery.data ?? []}
      labelsFailed={Boolean(labelsQuery.error) && !labelsQuery.data}
      broadcast={broadcast}
      isKm={isKm}
    />
  )
}
