"use client"

import * as React from "react"
import Link from "next/link"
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
import { NumberInput } from "@workspace/ui/components/base/input/number-input"
import { Input } from "@workspace/ui/components/base/input/input"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { toast } from "@/lib/toast"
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
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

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

  const [prevGrowthData, setPrevGrowthData] =
    React.useState<typeof growthQuery.data>(undefined)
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
      toast.warning(res.message)
      return
    }
    toast.success("Automation saved")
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
            <span className="block min-w-0 font-mono break-all">
              {tmaAdminUrl}
            </span>
          }
          align="start"
          action={
            <Button
              variant="secondary"
              size="small"
              leadingIcon={copiedLink ? RiCheckLine : RiFileCopyLine}
              type="button"
              onClick={() => {
                void copyMiniAppLink()
              }}
              className="shrink-0"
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
              <LoadingButton
                size="small"
                isLoading={updateGrowth.pending}
                type="submit"
              >
                Save
              </LoadingButton>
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
                  className="text-accent-600 underline underline-offset-2"
                >
                  Printing &amp; labels
                </Link>
                .
              </>
            }
            action={
              <Switch
                aria-label="Open the 80mm receipt when an order is paid"
                isSelected={autoPrint80mm}
                onChange={setAutoPrint80mm}
                isDisabled={!canEditGrowth}
              />
            }
          />
          <SettingsRow
            title="Send a Telegram alert on sign-in"
            description="Linked staff get a Telegram message each time someone signs in."
            action={
              <Switch
                aria-label="Send a Telegram alert on sign-in"
                isSelected={notifyLogin}
                onChange={setNotifyLogin}
                isDisabled={!canEditGrowth}
              />
            }
          />
          <SettingsRow
            title="Send an unpaid-order reminder"
            description="One Telegram message with the payment link, after the delay below."
            action={
              <Switch
                aria-label="Send an unpaid-order reminder"
                isSelected={unpaidEnabled}
                onChange={setUnpaidEnabled}
                isDisabled={!canEditGrowth}
              />
            }
          />
          {unpaidEnabled ? (
            <SettingsRow
              title="Delay"
              htmlFor="unpaid-reminder-delay"
              description="Minutes after checkout. Use 5 to 1,440."
              action={
                <NumberInput
                  id="unpaid-reminder-delay"
                  aria-label="Reminder delay in minutes"
                  min={5}
                  max={1440}
                  value={unpaidDelayMinutes}
                  isDisabled={!canEditGrowth}
                  className={SETTINGS_CONTROL_CLASS}
                  onChange={(value) => setUnpaidDelayMinutes(value)}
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
                  isDisabled={!canEditGrowth}
                  className={SETTINGS_CONTROL_CLASS}
                  onChange={(value) => setUnpaidTemplate(value)}
                />
              }
            />
          ) : null}
          <SettingsRow
            title="Auto-reply to comments"
            description="Hide phone numbers, reply publicly on Facebook and Instagram posts, and send a private message."
            action={
              <Switch
                aria-label="Auto-reply to comments"
                isSelected={liveCaptureEnabled}
                onChange={setLiveCaptureEnabled}
                isDisabled={!canEditGrowth}
              />
            }
          />
          {liveCaptureEnabled ? (
            <SettingsRow
              title="Hide comments that include a phone number"
              description="Removes those comments from the post or live video."
              action={
                <Switch
                  aria-label="Hide comments that include a phone number"
                  isSelected={autoHidePhone}
                  onChange={setAutoHidePhone}
                  isDisabled={!canEditGrowth}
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
                  aria-label="Reply publicly under the comment"
                  isSelected={autoReplyComment}
                  onChange={setAutoReplyComment}
                  isDisabled={!canEditGrowth}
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
                  isDisabled={!canEditGrowth}
                  className={SETTINGS_CONTROL_CLASS}
                  onChange={(value) => setPublicReplyTemplate(value)}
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
                  aria-label="Send a checkout link in a private message"
                  isSelected={sendPrivateDm}
                  onChange={setSendPrivateDm}
                  isDisabled={!canEditGrowth}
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
                  isDisabled={!canEditGrowth}
                  className={SETTINGS_CONTROL_CLASS}
                  onChange={(value) => setLiveReplyTemplate(value)}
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
                  aria-label="Use keyword rules on comments"
                  isSelected={replyKeywordComments}
                  onChange={setReplyKeywordComments}
                  isDisabled={!canEditGrowth}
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
                  aria-label="Reply to all other comments"
                  isSelected={replyAllComments}
                  onChange={setReplyAllComments}
                  isDisabled={!canEditGrowth}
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
                  isDisabled={!canEditGrowth}
                  className={SETTINGS_CONTROL_CLASS}
                  onChange={(value) => setDefaultReplyTemplate(value)}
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
            className="flex flex-col gap-3 px-4 py-3.5 sm:px-5 sm:py-4"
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
                    variant={selected ? "ghost" : "secondary"}
                    size="small"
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
          <p className="px-4 py-3.5 text-body-regular text-text-secondary sm:px-5 sm:py-4">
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
                        : "soft"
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
