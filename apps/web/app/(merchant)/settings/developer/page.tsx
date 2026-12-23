"use client"

import * as React from "react"
import {
  STORE_WEBHOOK_EVENTS,
  type StoreWebhookCreatedDto,
  type StoreWebhookEvent,
} from "@hangbong/contracts"
import {
  RiCheckLine,
  RiDeleteBinLine,
  RiFileCopyLine,
  RiSendPlane2Line,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { Input } from "@workspace/ui/components/base/input/input"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { cx } from "@workspace/ui/utils/cx"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { toast } from "@/lib/toast"
import {
  DashboardQueryError,
  DashboardSettingsSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import {
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import {
  useCreateStoreWebhook,
  useDeleteStoreWebhook,
  useSendTestWebhook,
  useStoreWebhooks,
  useUpdateStoreWebhook,
} from "@/hooks"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { hasStorePermission } from "@/lib/hangbong-types"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

export default function DeveloperSettingsPage() {
  const { activeStore, role, locale } = useHangBong()
  const isKm = locale === "km"
  const canManageWebhooks = hasStorePermission(role, "webhooks:manage")

  const webhooksQuery = useStoreWebhooks(activeStore.id)
  const createWebhook = useCreateStoreWebhook(activeStore.id)
  const updateWebhook = useUpdateStoreWebhook(activeStore.id)
  const deleteWebhook = useDeleteStoreWebhook(activeStore.id)
  const testWebhook = useSendTestWebhook(activeStore.id)

  const [hookName, setHookName] = React.useState("")
  const [hookUrl, setHookUrl] = React.useState("")
  const [hookEvents, setHookEvents] = React.useState<StoreWebhookEvent[]>([
    "order.created",
    "order.paid",
  ])
  const [revealedSecret, setRevealedSecret] =
    React.useState<StoreWebhookCreatedDto | null>(null)
  const [copiedSecret, setCopiedSecret] = React.useState(false)
  const [deleteId, setDeleteId] = React.useState<string | null>(null)

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!hookName.trim() || !hookUrl.trim() || hookEvents.length === 0) return
    const res = await createWebhook.mutate({
      name: hookName.trim(),
      url: hookUrl.trim(),
      events: hookEvents,
      enabled: true,
    })
    if (!res.ok) {
      toast.warning(res.message)
      return
    }
    setRevealedSecret(res.data)
    setHookName("")
    setHookUrl("")
    toast.success("Webhook added")
  }

  const toggleHookEvent = (event: StoreWebhookEvent) => {
    setHookEvents((prev) =>
      prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event]
    )
  }

  const hooks = webhooksQuery.data ?? []
  const pendingWebhook = hooks.find((hook) => hook.id === deleteId)

  if (webhooksQuery.error && !webhooksQuery.data) {
    return (
      <DashboardQueryError
        title={isKm ? "មិនអាចផ្ទុក Webhooks បានទេ" : "Could not load webhooks"}
        message={webhooksQuery.error.message}
        onRetry={() => void webhooksQuery.refresh()}
        retrying={webhooksQuery.refreshing}
      />
    )
  }
  if (webhooksQuery.loading && !webhooksQuery.data) {
    return (
      <DashboardSettingsSkeleton
        label={isKm ? "កំពុងផ្ទុក Webhooks" : "Loading webhooks"}
      />
    )
  }

  return (
    <div id="settings-developer" className="flex flex-col gap-6">
      <SettingsGroup
        title="Webhooks"
        description={
          isKm
            ? "ផ្ញើព្រឹត្តិការណ៍ពីហាងរបស់អ្នកទៅប្រព័ន្ធផ្សេង។"
            : "Send events from your store to another system."
        }
      >
        {revealedSecret ? (
          <SettingsRow
            title="Signing secret"
            description={
              <span className="block min-w-0 font-mono break-all">
                Copy this secret now. It is not shown again.{" "}
                {revealedSecret.signingSecret}
              </span>
            }
            align="start"
            action={
              <Button
                variant="secondary"
                size="small"
                leadingIcon={copiedSecret ? RiCheckLine : RiFileCopyLine}
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(
                    revealedSecret.signingSecret
                  )
                  setCopiedSecret(true)
                }}
                className="shrink-0"
              >
                {copiedSecret ? "Copied" : "Copy secret"}
              </Button>
            }
          />
        ) : null}

        {canManageWebhooks ? (
          <form
            onSubmit={(e) => void handleCreateWebhook(e)}
            className="flex flex-col gap-3 py-3 pe-3"
          >
            <div className="grid grid-cols-1 gap-x-3 gap-y-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <Input
                label="Name"
                placeholder="n8n order sync"
                value={hookName}
                className="min-w-0"
                onChange={(value) => setHookName(value)}
              />
              <Input
                label="HTTPS URL"
                placeholder="https://hooks.example.com/hangbong"
                value={hookUrl}
                className="min-w-0"
                onChange={(value) => setHookUrl(value)}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {STORE_WEBHOOK_EVENTS.map((ev) => {
                const selected = hookEvents.includes(ev)
                return (
                  <Button
                    variant="secondary"
                    size="small"
                    leadingIcon={selected ? RiCheckLine : undefined}
                    className={cx(
                      selected &&
                        "border-transparent bg-status-blue-background text-accent-600"
                    )}
                    key={ev}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleHookEvent(ev)}
                  >
                    {ev}
                  </Button>
                )
              })}
            </div>
            <LoadingButton
              size="small"
              isLoading={createWebhook.pending}
              type="submit"
              disabled={
                !hookName.trim() || !hookUrl.trim() || hookEvents.length === 0
              }
              className="ms-auto"
            >
              Add webhook
            </LoadingButton>
          </form>
        ) : null}

        {hooks.length === 0 ? (
          <p className="py-3 pe-3 text-body-regular text-text-secondary">
            {canManageWebhooks
              ? "No webhooks yet. Add an HTTPS URL above to receive order events."
              : "No webhooks yet."}
          </p>
        ) : (
          hooks.map((hook) => (
            <SettingsRow
              key={hook.id}
              title={hook.name}
              isRecord
              align="start"
              description={
                <span className="flex min-w-0 flex-col gap-1.5">
                  <span className="block min-w-0 font-mono break-all">
                    {hook.url} · {hook.secretHint}
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {hook.events.map((ev) => (
                      <Chip variant="caption" color="blue" key={ev}>
                        {ev}
                      </Chip>
                    ))}
                  </span>
                </span>
              }
              action={
                <>
                  <Chip
                    variant="caption"
                    color={
                      hook.lastStatusCode && hook.lastStatusCode >= 400
                        ? "rose"
                        : "neutral"
                    }
                  >
                    {hook.lastStatusCode
                      ? `HTTP ${hook.lastStatusCode}`
                      : "Ready"}
                  </Chip>
                  <Switch
                    aria-label={`Send events to ${hook.name}`}
                    isSelected={hook.enabled}
                    onChange={(enabled) =>
                      void updateWebhook.mutate({
                        webhookId: hook.id,
                        patch: { enabled },
                      })
                    }
                    isDisabled={!canManageWebhooks}
                  />
                  <LoadingButton
                    variant="secondary"
                    size="small"
                    leadingIcon={RiSendPlane2Line}
                    isLoading={testWebhook.pending}
                    type="button"
                    onClick={() =>
                      void testWebhook
                        .mutate({ webhookId: hook.id })
                        .then((res) => {
                          if (res.ok) {
                            toast.success(
                              "Test event queued. Check the endpoint logs."
                            )
                          } else {
                            toast.warning(res.message)
                          }
                        })
                    }
                    className="shrink-0"
                  >
                    Send test
                  </LoadingButton>
                  {canManageWebhooks ? (
                    <IconButton
                      size="xs"
                      icon={RiDeleteBinLine}
                      type="button"
                      aria-label={`Delete webhook ${hook.name}`}
                      onClick={() => setDeleteId(hook.id)}
                      className="shrink-0"
                    />
                  ) : null}
                </>
              }
            />
          ))
        )}
      </SettingsGroup>

      <ConfirmModal
        variant="danger"
        isOpen={Boolean(deleteId)}
        onOpenChange={(open) => {
          if (!open) setDeleteId(null)
        }}
        title={
          pendingWebhook
            ? `Delete webhook ${pendingWebhook.name}?`
            : "Delete webhook?"
        }
        description="Delivery history and pending retries for this webhook are removed. This cannot be undone."
        confirmLabel="Delete webhook"
        cancelLabel="Cancel"
        isLoading={deleteWebhook.pending}
        onConfirm={() => {
          if (!deleteId) return
          const target = deleteId
          setDeleteId(null)
          void deleteWebhook.mutate({ webhookId: target })
        }}
      />
    </div>
  )
}
