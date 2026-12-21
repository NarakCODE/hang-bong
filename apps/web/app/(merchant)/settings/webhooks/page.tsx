"use client"

import * as React from "react"
import Link from "next/link"
import { Copy01Icon, Delete02Icon, SentIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  STORE_WEBHOOK_EVENTS,
  type StoreWebhookCreatedDto,
  type StoreWebhookEvent,
} from "@hangbong/contracts"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Input } from "@workspace/ui/components/ui/input"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { DashboardSettingsSkeleton } from "@/components/dashboard/dashboard-skeletons"
import {
  SETTINGS_CONTROL_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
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
  const [autoReplyComment, setAutoReplyComment] = React.useState(true)
  const [publicReplyTemplate, setPublicReplyTemplate] = React.useState("")
  const [sendPrivateDm, setSendPrivateDm] = React.useState(true)
  const [liveReplyTemplate, setLiveReplyTemplate] = React.useState("")
  const [replyKeywordComments, setReplyKeywordComments] = React.useState(true)
  const [replyAllComments, setReplyAllComments] = React.useState(false)
  const [defaultReplyTemplate, setDefaultReplyTemplate] = React.useState("")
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
  const [copiedLink, setCopiedLink] = React.useState(false)
  const [copyStatus, setCopyStatus] = React.useState("")
  const [deleteId, setDeleteId] = React.useState<string | null>(null)
  const copyAnnounceTimer = React.useRef<number | null>(null)
  const copyResetTimer = React.useRef<number | null>(null)

  React.useEffect(() => {
    return () => {
      if (copyAnnounceTimer.current != null) {
        window.clearTimeout(copyAnnounceTimer.current)
      }
      if (copyResetTimer.current != null) {
        window.clearTimeout(copyResetTimer.current)
      }
    }
  }, [])

  const [prevGrowthData, setPrevGrowthData] = React.useState<
    typeof growthQuery.data
  >(undefined)
  if (growthQuery.data && growthQuery.data !== prevGrowthData) {
    const cfg = growthQuery.data
    setPrevGrowthData(cfg)
    setAutoPrint80mm(cfg.autoPrint80mmOnPaid)
    setUnpaidEnabled(cfg.unpaidReminder.enabled)
    setUnpaidDelayMinutes(String(cfg.unpaidReminder.delayMinutes))
    setUnpaidTemplate(cfg.unpaidReminder.messageTemplate)
    setLiveCaptureEnabled(cfg.liveCommentCapture.enabled)
    setAutoHidePhone(cfg.liveCommentCapture.autoHidePhoneComments)
    setAutoReplyComment(cfg.liveCommentCapture.autoReplyOnComment)
    setPublicReplyTemplate(cfg.liveCommentCapture.publicReplyTemplate)
    setSendPrivateDm(cfg.liveCommentCapture.sendPrivateDm)
    setLiveReplyTemplate(cfg.liveCommentCapture.replyTemplate)
    setReplyKeywordComments(cfg.liveCommentCapture.replyToKeywordComments)
    setReplyAllComments(cfg.liveCommentCapture.replyToAllComments)
    setDefaultReplyTemplate(cfg.liveCommentCapture.defaultReplyTemplate)
    setNotifyLogin(cfg.securityAlerts.notifyOnLogin)
  }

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
        autoReplyOnComment: autoReplyComment,
        publicReplyTemplate: publicReplyTemplate.trim() || undefined,
        sendPrivateDm,
        replyTemplate: liveReplyTemplate.trim() || undefined,
        replyToKeywordComments: replyKeywordComments,
        replyToAllComments: replyAllComments,
        defaultReplyTemplate: defaultReplyTemplate.trim() || undefined,
      },
      securityAlerts: {
        notifyOnLogin: notifyLogin,
      },
    })
    if (!res.ok) {
      toast.warning({ heading: res.message })
      return
    }
    toast.success({ heading: "Automation saved" })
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
    toast.success({ heading: "Webhook added" })
  }

  const toggleHookEvent = (event: StoreWebhookEvent) => {
    setHookEvents((prev) =>
      prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event]
    )
  }

  const announceCopyStatus = (message: string) => {
    if (copyAnnounceTimer.current != null) {
      window.clearTimeout(copyAnnounceTimer.current)
    }
    // Clear first so a repeat of the same message still updates the live region.
    setCopyStatus("")
    copyAnnounceTimer.current = window.setTimeout(() => {
      setCopyStatus(message)
    }, 50)
  }

  const copyMiniAppLink = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("clipboard unavailable")
      }
      await navigator.clipboard.writeText(tmaAdminUrl)
      setCopiedLink(true)
      announceCopyStatus("Mini App link copied")
      if (copyResetTimer.current != null) {
        window.clearTimeout(copyResetTimer.current)
      }
      copyResetTimer.current = window.setTimeout(() => {
        setCopiedLink(false)
      }, 2000)
    } catch {
      setCopiedLink(false)
      if (copyResetTimer.current != null) {
        window.clearTimeout(copyResetTimer.current)
      }
      announceCopyStatus("Could not copy the Mini App link")
    }
  }

  const hooks = webhooksQuery.data ?? []
  const pendingWebhook = hooks.find((hook) => hook.id === deleteId)

  if (
    (canEditGrowth && growthQuery.loading && !growthQuery.data) ||
    (canManageWebhooks && webhooksQuery.loading && !webhooksQuery.data)
  ) {
    return <DashboardSettingsSkeleton label="Loading automation and webhooks" />
  }

  return (
    <div id="settings-webhooks" className="flex flex-col gap-8">
      <div role="status" className="sr-only">
        {copyStatus}
      </div>
      <SettingsGroup title="Staff Mini App">
        <SettingsRow
          title="Mini App link"
          description={
            <span className="block min-w-0 font-mono break-all">{tmaAdminUrl}</span>
          }
          align="start"
          action={
            <Button
              type="button"
              mode="secondary"
              size="small"
              className="shrink-0"
              onClick={() => {
                void copyMiniAppLink()
              }}
              iconStart={
                <HugeiconsIcon
                  icon={copiedLink ? Tick02Icon : Copy01Icon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
            >
              {copiedLink ? "Copied" : "Copy link"}
            </Button>
          }
        />
      </SettingsGroup>

      <form onSubmit={(e) => void handleSaveAutomation(e)}>
        <SettingsGroup
          title="Automation"
          action={
            canEditGrowth ? (
              <Button
                type="submit"
                mode="primary"
                size="small"
                loading={{ isLoading: updateGrowth.pending }}
              >
                Save
              </Button>
            ) : null
          }
        >
          <SettingsRow
            title="Open the 80mm receipt when an order is paid"
            description={
              <>
                Opens the receipt preview when an order becomes paid. Configure
                paper sizes and labels in{" "}
                <Link
                  href="/settings/printing"
                  className="text-blue-emphasis underline underline-offset-2"
                >
                  Printing &amp; labels
                </Link>
                .
              </>
            }
            action={
              <Switch
                className="shrink-0"
                checked={autoPrint80mm}
                disabled={!canEditGrowth}
                onCheckedChange={setAutoPrint80mm}
                aria-label="Open the 80mm receipt when an order is paid"
              />
            }
          />
          <SettingsRow
            title="Send a Telegram alert on sign-in"
            description="Linked staff get a Telegram message each time someone signs in."
            action={
              <Switch
                className="shrink-0"
                checked={notifyLogin}
                disabled={!canEditGrowth}
                onCheckedChange={setNotifyLogin}
                aria-label="Send a Telegram alert on sign-in"
              />
            }
          />
          <SettingsRow
            title="Send an unpaid-order reminder"
            description="One Telegram message with the payment link, after the delay below."
            action={
              <Switch
                className="shrink-0"
                checked={unpaidEnabled}
                disabled={!canEditGrowth}
                onCheckedChange={setUnpaidEnabled}
                aria-label="Send an unpaid-order reminder"
              />
            }
          />
          {unpaidEnabled ? (
            <SettingsRow
              title="Delay"
              htmlFor="unpaid-reminder-delay"
              description="Minutes after checkout. Use 5 to 1,440."
              action={
                <Input
                  id="unpaid-reminder-delay"
                  aria-label="Reminder delay in minutes"
                  type="number"
                  min={5}
                  max={1440}
                  value={unpaidDelayMinutes}
                  disabled={!canEditGrowth}
                  onChange={(e) => setUnpaidDelayMinutes(e.target.value)}
                  className={SETTINGS_CONTROL_CLASS}
                />
              }
            />
          ) : null}
          {unpaidEnabled ? (
            <SettingsRow
              title="Reminder message"
              htmlFor="unpaid-reminder-template"
              description="Use {{name}}, {{orderNumber}}, {{total}}, and {{storeName}}."
              align="start"
              action={
                <Input
                  id="unpaid-reminder-template"
                  aria-label="Reminder message"
                  placeholder="Hi {{name}}, order {{orderNumber}} is waiting for payment."
                  value={unpaidTemplate}
                  disabled={!canEditGrowth}
                  onChange={(e) => setUnpaidTemplate(e.target.value)}
                  className={SETTINGS_CONTROL_CLASS}
                />
              }
            />
          ) : null}
          <SettingsRow
            title="Auto-reply to comments"
            description="Hide phone numbers, reply publicly on Facebook and Instagram posts, and send a private message."
            action={
              <Switch
                className="shrink-0"
                checked={liveCaptureEnabled}
                disabled={!canEditGrowth}
                onCheckedChange={setLiveCaptureEnabled}
                aria-label="Auto-reply to comments"
              />
            }
          />
          {liveCaptureEnabled ? (
            <SettingsRow
              title="Hide comments that include a phone number"
              description="Removes those comments from the post or live video."
              action={
                <Switch
                  className="shrink-0"
                  checked={autoHidePhone}
                  disabled={!canEditGrowth}
                  onCheckedChange={setAutoHidePhone}
                  aria-label="Hide comments that include a phone number"
                />
              }
            />
          ) : null}
          {liveCaptureEnabled ? (
            <SettingsRow
              title="Reply publicly under the comment"
              description="Posts a visible reply beneath matching comments."
              action={
                <Switch
                  className="shrink-0"
                  checked={autoReplyComment}
                  disabled={!canEditGrowth}
                  onCheckedChange={setAutoReplyComment}
                  aria-label="Reply publicly under the comment"
                />
              }
            />
          ) : null}
          {liveCaptureEnabled && autoReplyComment ? (
            <SettingsRow
              title="Order public reply"
              htmlFor="public-reply-template"
              description="Use {{itemsSummary}} to insert matched items."
              align="start"
              action={
                <Textarea
                  id="public-reply-template"
                  aria-label="Order public reply"
                  placeholder="Thanks! We sent your checkout link in Messenger."
                  rows={2}
                  value={publicReplyTemplate}
                  disabled={!canEditGrowth}
                  onChange={(e) => setPublicReplyTemplate(e.target.value)}
                  className={SETTINGS_CONTROL_CLASS}
                />
              }
            />
          ) : null}
          {liveCaptureEnabled ? (
            <SettingsRow
              title="Send a checkout link in a private message"
              description="The buyer gets a direct message with the payment link."
              action={
                <Switch
                  className="shrink-0"
                  checked={sendPrivateDm}
                  disabled={!canEditGrowth}
                  onCheckedChange={setSendPrivateDm}
                  aria-label="Send a checkout link in a private message"
                />
              }
            />
          ) : null}
          {liveCaptureEnabled && sendPrivateDm ? (
            <SettingsRow
              title="Private message"
              htmlFor="live-reply-template"
              description="Use {{itemsSummary}}. The checkout link is added after this message."
              align="start"
              action={
                <Textarea
                  id="live-reply-template"
                  aria-label="Private message"
                  placeholder="Got your order {{itemsSummary}}."
                  rows={2}
                  value={liveReplyTemplate}
                  disabled={!canEditGrowth}
                  onChange={(e) => setLiveReplyTemplate(e.target.value)}
                  className={SETTINGS_CONTROL_CLASS}
                />
              }
            />
          ) : null}
          {liveCaptureEnabled ? (
            <SettingsRow
              title="Use keyword rules on comments"
              description="Replies with matching rules from Bot builder."
              action={
                <Switch
                  className="shrink-0"
                  checked={replyKeywordComments}
                  disabled={!canEditGrowth}
                  onCheckedChange={setReplyKeywordComments}
                  aria-label="Use keyword rules on comments"
                />
              }
            />
          ) : null}
          {liveCaptureEnabled ? (
            <SettingsRow
              title="Reply to all other comments"
              description="Sends a fallback reply on top-level comments that do not match an order code or keyword."
              action={
                <Switch
                  className="shrink-0"
                  checked={replyAllComments}
                  disabled={!canEditGrowth}
                  onCheckedChange={setReplyAllComments}
                  aria-label="Reply to all other comments"
                />
              }
            />
          ) : null}
          {liveCaptureEnabled && replyAllComments ? (
            <SettingsRow
              title="Fallback reply"
              htmlFor="default-reply-template"
              description="Sent when no order code or keyword rule matches."
              align="start"
              action={
                <Textarea
                  id="default-reply-template"
                  aria-label="Fallback reply"
                  placeholder="Thanks for commenting! Please check your inbox for details."
                  rows={2}
                  value={defaultReplyTemplate}
                  disabled={!canEditGrowth}
                  onChange={(e) => setDefaultReplyTemplate(e.target.value)}
                  className={SETTINGS_CONTROL_CLASS}
                />
              }
            />
          ) : null}
        </SettingsGroup>
      </form>

      <SettingsGroup title="Webhooks">
        {revealedSecret ? (
          <SettingsRow
            title="Signing secret"
            description={
              <span className="block min-w-0 font-mono break-all">
                Copy this secret now. It is not shown again. {revealedSecret.signingSecret}
              </span>
            }
            align="start"
            action={
              <Button
                type="button"
                mode="secondary"
                size="small"
                className="shrink-0"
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
            }
          />
        ) : null}

        {canManageWebhooks ? (
          <form
            onSubmit={(e) => void handleCreateWebhook(e)}
            className="flex flex-col gap-3 px-4 py-3.5 sm:px-5 sm:py-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <Input
                label="Name"
                placeholder="n8n order sync"
                value={hookName}
                onChange={(e) => setHookName(e.target.value)}
                className="min-w-0"
              />
              <Input
                label="HTTPS URL"
                placeholder="https://hooks.example.com/hangbong"
                value={hookUrl}
                onChange={(e) => setHookUrl(e.target.value)}
                className="min-w-0"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {STORE_WEBHOOK_EVENTS.map((ev) => {
                const selected = hookEvents.includes(ev)
                return (
                  <Button
                    key={ev}
                    type="button"
                    size="small"
                    mode={selected ? "secondary" : "ghost"}
                    aria-pressed={selected}
                    onClick={() => toggleHookEvent(ev)}
                  >
                    {ev}
                  </Button>
                )
              })}
            </div>
            <Button
              type="submit"
              mode="primary"
              size="small"
              className="ms-auto"
              loading={{ isLoading: createWebhook.pending }}
              disabled={!hookName.trim() || !hookUrl.trim() || hookEvents.length === 0}
            >
              Add webhook
            </Button>
          </form>
        ) : null}

        {hooks.length === 0 ? (
          <p className="px-4 py-3.5 text-body-small-regular text-text-secondary sm:px-5 sm:py-4">
            {canManageWebhooks
              ? "No webhooks yet. Add an HTTPS URL above to receive order events."
              : "No webhooks yet."}
          </p>
        ) : (
          hooks.map((hook) => (
            <SettingsRow
              key={hook.id}
              title={hook.name}
              align="start"
              description={
                <span className="flex min-w-0 flex-col gap-1.5">
                  <span className="block min-w-0 font-mono break-all">
                    {hook.url} · {hook.secretHint}
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {hook.events.map((ev) => (
                      <Badge key={ev} title={ev} type="blue" size="micro" />
                    ))}
                  </span>
                </span>
              }
              action={
                <>
                  <Badge
                    title={
                      hook.lastStatusCode ? `HTTP ${hook.lastStatusCode}` : "Ready"
                    }
                    type={
                      hook.lastStatusCode && hook.lastStatusCode >= 400
                        ? "red"
                        : "gray"
                    }
                    size="small"
                  />
                  <Switch
                    className="shrink-0"
                    checked={hook.enabled}
                    disabled={!canManageWebhooks}
                    aria-label={`Send events to ${hook.name}`}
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
                    size="small"
                    className="shrink-0"
                    loading={{ isLoading: testWebhook.pending }}
                    onClick={() =>
                      void testWebhook
                        .mutate({ webhookId: hook.id })
                        .then((res) => {
                          if (res.ok) {
                            toast.success({
                              heading: "Test event queued. Check the endpoint logs.",
                            })
                          } else {
                            toast.warning({ heading: res.message })
                          }
                        })
                    }
                    iconStart={
                      <HugeiconsIcon icon={SentIcon} strokeWidth={2} aria-hidden="true" />
                    }
                  >
                    Send test
                  </Button>
                  {canManageWebhooks ? (
                    <Button
                      type="button"
                      mode="ghost"
                      size="icon-xs"
                      className="shrink-0"
                      aria-label={`Delete webhook ${hook.name}`}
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
                </>
              }
            />
          ))
        )}
      </SettingsGroup>

      <ConfirmDialog
        variant="destructive"
        open={Boolean(deleteId)}
        onOpenChange={(open) => {
          if (!open) setDeleteId(null)
        }}
        title={
          pendingWebhook
            ? `Delete webhook ${pendingWebhook.name}?`
            : "Delete webhook?"
        }
        description="Delivery history and pending retries for this webhook are removed. This cannot be undone."
        confirmText="Delete webhook"
        cancelText="Cancel"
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
