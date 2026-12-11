"use client"

import * as React from "react"
import { Copy01Icon, Delete02Icon, SentIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  STORE_WEBHOOK_EVENTS,
  type StoreWebhookCreatedDto,
  type StoreWebhookEvent,
} from "@hangbong/contracts"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/ui/card"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Input } from "@workspace/ui/components/ui/input"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { useSettingsWorkspace } from "@/components/dashboard/settings-workspace-provider"
import {
  useCreateStoreWebhook,
  useDeleteStoreWebhook,
  useGrowthSettings,
  useSendTestWebhook,
  useStoreWebhooks,
  useUpdateGrowthSettings,
  useUpdateStoreWebhook,
} from "@/hooks"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { hasStorePermission } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

export default function WebhooksAndAutomationSettingsPage() {
  const { activeStore } = useSettingsWorkspace()
  const { role } = useHangBong()
  const canManageWebhooks = hasStorePermission(role, "webhooks:manage")
  const canEditGrowth = hasStorePermission(role, "builder:edit")

  const growthQuery = useGrowthSettings(activeStore.id)
  const updateGrowth = useUpdateGrowthSettings(activeStore.id)
  const webhooksQuery = useStoreWebhooks(activeStore.id)
  const createWebhook = useCreateStoreWebhook(activeStore.id)
  const updateWebhook = useUpdateStoreWebhook(activeStore.id)
  const deleteWebhook = useDeleteStoreWebhook(activeStore.id)
  const testWebhook = useSendTestWebhook(activeStore.id)

  const [autoPrint80mm, setAutoPrint80mm] = React.useState(false)
  const [unpaidEnabled, setUnpaidEnabled] = React.useState(false)
  const [unpaidDelayMinutes, setUnpaidDelayMinutes] = React.useState("30")
  const [unpaidTemplate, setUnpaidTemplate] = React.useState("")
  const [liveCaptureEnabled, setLiveCaptureEnabled] = React.useState(false)
  const [autoHidePhone, setAutoHidePhone] = React.useState(true)
  const [sendPrivateDm, setSendPrivateDm] = React.useState(true)
  const [liveReplyTemplate, setLiveReplyTemplate] = React.useState("")
  const [notifyLogin, setNotifyLogin] = React.useState(false)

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

  React.useEffect(() => {
    const cfg = growthQuery.data
    if (!cfg) return
    setAutoPrint80mm(cfg.autoPrint80mmOnPaid)
    setUnpaidEnabled(cfg.unpaidReminder.enabled)
    setUnpaidDelayMinutes(String(cfg.unpaidReminder.delayMinutes))
    setUnpaidTemplate(cfg.unpaidReminder.messageTemplate)
    setLiveCaptureEnabled(cfg.liveCommentCapture.enabled)
    setAutoHidePhone(cfg.liveCommentCapture.autoHidePhoneComments)
    setSendPrivateDm(cfg.liveCommentCapture.sendPrivateDm)
    setLiveReplyTemplate(cfg.liveCommentCapture.replyTemplate)
    setNotifyLogin(cfg.securityAlerts.notifyOnLogin)
  }, [growthQuery.data])

  const tmaAdminUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/tg-admin/${encodeURIComponent(activeStore.slug)}`
      : `/tg-admin/${encodeURIComponent(activeStore.slug)}`

  const handleSaveAutomation = async (e: React.FormEvent) => {
    e.preventDefault()
    const delay = Math.min(
      1440,
      Math.max(5, Number.parseInt(unpaidDelayMinutes, 10) || 30)
    )
    const res = await updateGrowth.mutate({
      autoPrint80mmOnPaid: autoPrint80mm,
      unpaidReminder: {
        enabled: unpaidEnabled,
        delayMinutes: delay,
        messageTemplate: unpaidTemplate.trim() || undefined,
      },
      liveCommentCapture: {
        enabled: liveCaptureEnabled,
        autoHidePhoneComments: autoHidePhone,
        sendPrivateDm,
        replyTemplate: liveReplyTemplate.trim() || undefined,
      },
      securityAlerts: {
        notifyOnLogin: notifyLogin,
      },
    })
    if (!res.ok) {
      toast.warning({ heading: res.message })
      return
    }
    toast.success({ heading: "Automation preferences saved" })
  }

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
      toast.warning({ heading: res.message })
      return
    }
    setRevealedSecret(res.data)
    setHookName("")
    setHookUrl("")
    toast.success({ heading: "Outbound webhook created" })
  }

  const toggleHookEvent = (event: StoreWebhookEvent) => {
    setHookEvents((prev) =>
      prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event]
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-title-mini-medium text-text-primary">
          Automation & webhooks
        </h1>
        <p className="mt-1 text-body-small-regular text-text-secondary">
          Configure automated customer follow-ups, live comment order capture, security alerts, and signed webhooks for Google Sheets or n8n.
        </p>
      </div>

      <Card padding="md" className="border border-border-gray bg-bg-primary shadow-none">
        <CardHeader>
          <CardTitle className="text-body-regular-medium text-text-primary">
            Staff Telegram Mini App
          </CardTitle>
          <CardDescription>
            Pin this URL as a bot menu button or staff shortcut so cashiers can approve KHQR slips inside Telegram.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 pt-3 sm:flex-row sm:items-center">
          <Input value={tmaAdminUrl} readOnly className="font-mono" />
          <Button
            type="button"
            mode="secondary"
            onClick={() => {
              void navigator.clipboard?.writeText(tmaAdminUrl)
              toast.success({ heading: "Copied Mini App console URL" })
            }}
            iconStart={
              <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" />
            }
          >
            Copy URL
          </Button>
        </CardContent>
      </Card>

      <Card padding="md" className="border border-border-gray bg-bg-primary shadow-none">
        <CardHeader>
          <CardTitle className="text-body-regular-medium text-text-primary">
            Growth & operations automation
          </CardTitle>
          <CardDescription>
            Automate payment reminders, receipt printing, live-sale comment capture, and login notifications.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-3">
          <form onSubmit={(e) => void handleSaveAutomation(e)} className="space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-body-small-medium text-text-primary">
                  Auto-open 80mm receipt on paid
                </p>
                <p className="text-body-mini-regular text-text-secondary">
                  Automatically open the 80mm thermal receipt dialog immediately after approving an order slip.
                </p>
              </div>
              <Switch
                checked={autoPrint80mm}
                disabled={!canEditGrowth}
                onCheckedChange={setAutoPrint80mm}
              />
            </div>

            <div className="flex items-start justify-between gap-4 border-t border-border-gray pt-4">
              <div>
                <p className="text-body-small-medium text-text-primary">
                  Telegram login security alerts
                </p>
                <p className="text-body-mini-regular text-text-secondary">
                  Notify linked store staff via Telegram whenever someone signs in to the merchant dashboard.
                </p>
              </div>
              <Switch
                checked={notifyLogin}
                disabled={!canEditGrowth}
                onCheckedChange={setNotifyLogin}
              />
            </div>

            <div className="space-y-3 border-t border-border-gray pt-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-body-small-medium text-text-primary">
                    Unpaid order Telegram reminder
                  </p>
                  <p className="text-body-mini-regular text-text-secondary">
                    Send one automatic Telegram reminder with a direct tracking/payment link after checkout delay.
                  </p>
                </div>
                <Switch
                  checked={unpaidEnabled}
                  disabled={!canEditGrowth}
                  onCheckedChange={setUnpaidEnabled}
                />
              </div>
              {unpaidEnabled ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <Input
                    label="Delay (minutes)"
                    type="number"
                    min={5}
                    max={1440}
                    value={unpaidDelayMinutes}
                    disabled={!canEditGrowth}
                    onChange={(e) => setUnpaidDelayMinutes(e.target.value)}
                  />
                  <div className="sm:col-span-3">
                    <Input
                      label="Reminder template"
                      value={unpaidTemplate}
                      disabled={!canEditGrowth}
                      onChange={(e) => setUnpaidTemplate(e.target.value)}
                    />
                  </div>
                </div>
              ) : null}
            </div>

            <div className="space-y-3 border-t border-border-gray pt-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-body-small-medium text-text-primary">
                    Meta Live comment-to-DM & anti-poaching
                  </p>
                  <p className="text-body-mini-regular text-text-secondary">
                    Parse Khmer/Latin live codes (e.g. A01, 111 ២ដប) on Facebook/Instagram comments, auto-hide buyer phone numbers, and DM a checkout link.
                  </p>
                </div>
                <Switch
                  checked={liveCaptureEnabled}
                  disabled={!canEditGrowth}
                  onCheckedChange={setLiveCaptureEnabled}
                />
              </div>
              {liveCaptureEnabled ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-6">
                    <label className="flex items-center gap-2 text-body-small-regular text-text-secondary">
                      <Switch
                        checked={autoHidePhone}
                        disabled={!canEditGrowth}
                        onCheckedChange={setAutoHidePhone}
                      />
                      <span>Auto-hide phone numbers</span>
                    </label>
                    <label className="flex items-center gap-2 text-body-small-regular text-text-secondary">
                      <Switch
                        checked={sendPrivateDm}
                        disabled={!canEditGrowth}
                        onCheckedChange={setSendPrivateDm}
                      />
                      <span>Send private DM checkout link</span>
                    </label>
                  </div>
                  <Textarea
                    label="Private DM template"
                    rows={2}
                    value={liveReplyTemplate}
                    disabled={!canEditGrowth}
                    onChange={(e) => setLiveReplyTemplate(e.target.value)}
                  />
                </div>
              ) : null}
            </div>

            {canEditGrowth ? (
              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  mode="primary"
                  loading={{ isLoading: updateGrowth.pending }}
                >
                  Save automation settings
                </Button>
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>

      <Card padding="md" className="border border-border-gray bg-bg-primary shadow-none">
        <CardHeader>
          <CardTitle className="text-body-regular-medium text-text-primary">
            Outbound webhooks (Google Sheets / n8n / Make)
          </CardTitle>
          <CardDescription>
            Receive signed HMAC-SHA256 JSON events on `order.created`, `order.paid`, `order.fulfilled`, and CRM updates.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-3">
          {revealedSecret ? (
            <div className="space-y-2 rounded-lg border border-border-gray bg-bg-secondary p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-body-small-medium text-text-primary">
                  Signing secret (shown once)
                </p>
                <Button
                  type="button"
                  mode="secondary"
                  onClick={() => {
                    void navigator.clipboard?.writeText(revealedSecret.signingSecret)
                    setCopiedSecret(true)
                  }}
                  iconStart={
                    <HugeiconsIcon
                      icon={copiedSecret ? Tick02Icon : Copy01Icon}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  }
                >
                  {copiedSecret ? "Copied" : "Copy secret"}
                </Button>
              </div>
              <p className="break-all font-mono text-body-mini-regular text-text-secondary">
                {revealedSecret.signingSecret}
              </p>
            </div>
          ) : null}

          {canManageWebhooks ? (
            <form
              onSubmit={(e) => void handleCreateWebhook(e)}
              className="space-y-3 rounded-lg border border-border-gray bg-bg-secondary/40 p-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Endpoint label"
                  placeholder="n8n Order Sync"
                  value={hookName}
                  onChange={(e) => setHookName(e.target.value)}
                />
                <Input
                  label="Webhook URL (HTTPS)"
                  placeholder="https://hooks.example.com/hangbong"
                  value={hookUrl}
                  onChange={(e) => setHookUrl(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {STORE_WEBHOOK_EVENTS.map((ev) => {
                  const selected = hookEvents.includes(ev)
                  return (
                    <button
                      key={ev}
                      type="button"
                      onClick={() => toggleHookEvent(ev)}
                      className={cn(
                        "cursor-pointer rounded-full border px-2.5 py-1 text-body-micro-medium transition-none",
                        selected
                          ? "border-text-primary bg-control-selected text-text-primary"
                          : "border-border-gray bg-bg-primary text-text-secondary"
                      )}
                    >
                      {ev}
                    </button>
                  )
                })}
              </div>
              <div className="flex justify-end">
                <Button
                  type="submit"
                  mode="primary"
                  loading={{ isLoading: createWebhook.pending }}
                  disabled={!hookName.trim() || !hookUrl.trim() || hookEvents.length === 0}
                >
                  Add webhook endpoint
                </Button>
              </div>
            </form>
          ) : null}

          {(webhooksQuery.data ?? []).length === 0 ? (
            <p className="text-body-small-regular text-text-secondary">
              No outbound webhooks configured yet.
            </p>
          ) : (
            <div className="divide-y divide-border-gray rounded-lg border border-border-gray">
              {(webhooksQuery.data ?? []).map((hook) => (
                <div
                  key={hook.id}
                  className="flex flex-col justify-between gap-3 p-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-body-small-medium text-text-primary">
                        {hook.name}
                      </span>
                      <Badge
                        title={
                          hook.lastStatusCode
                            ? `HTTP ${hook.lastStatusCode}`
                            : "Ready"
                        }
                        type={
                          hook.lastStatusCode && hook.lastStatusCode >= 400
                            ? "red"
                            : "gray"
                        }
                        size="micro"
                      />
                    </div>
                    <p className="truncate font-mono text-body-micro-regular text-text-secondary">
                      {hook.url} · {hook.secretHint}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {hook.events.map((ev) => (
                        <Badge key={ev} title={ev} type="blue" size="micro" />
                      ))}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Switch
                      checked={hook.enabled}
                      disabled={!canManageWebhooks}
                      onCheckedChange={(enabled) =>
                        void updateWebhook.mutate({
                          webhookId: hook.id,
                          patch: { enabled },
                        })
                      }
                    />
                    <Button
                      type="button"
                      mode="secondary"
                      loading={{ isLoading: testWebhook.pending }}
                      onClick={() =>
                        void testWebhook
                          .mutate({ webhookId: hook.id })
                          .then((res) => {
                            if (res.ok) {
                              toast.success({ heading: "Test event queued" })
                            } else {
                              toast.warning({ heading: res.message })
                            }
                          })
                      }
                      iconStart={
                        <HugeiconsIcon icon={SentIcon} strokeWidth={2} aria-hidden="true" />
                      }
                    >
                      Test
                    </Button>
                    {canManageWebhooks ? (
                      <Button
                        type="button"
                        mode="ghost"
                        aria-label="Delete webhook"
                        onClick={() => setDeleteId(hook.id)}
                        iconStart={
                          <HugeiconsIcon
                            icon={Delete02Icon}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        }
                      />
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(deleteId)}
        onOpenChange={(open) => {
          if (!open) setDeleteId(null)
        }}
        title="Delete outbound webhook?"
        description="Pending retries and delivery history for this endpoint will be removed."
        confirmText="Delete endpoint"
        cancelText="Keep"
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
