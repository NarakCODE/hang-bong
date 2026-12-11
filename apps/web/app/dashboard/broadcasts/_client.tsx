"use client"

import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import type {
  BroadcastAudienceMode,
  BroadcastDto,
  BroadcastStatus,
  CustomerLabelDto,
} from "@hangbong/contracts"
import {
  CheckIcon,
  ExternalLinkIcon,
  MegaphoneIcon,
  SendIcon,
  SparklesIcon,
} from "lucide-react"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Pagination } from "@workspace/ui/components/ui/pagination"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/ui/sheet"
import { Skeleton, SkeletonText } from "@workspace/ui/components/ui/skeleton"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  DashboardInlineError,
  DashboardListSkeleton,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { formatTelegramHandle } from "@/components/inbox/inbox-utils"
import {
  useBroadcastDetail,
  useBroadcasts,
  useCreateBroadcast,
  useCustomerLabels,
  usePreviewBroadcastAudience,
  useUploadBroadcastMedia,
} from "@/hooks"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { cn } from "@/lib/utils"

type StatusFilter = "all" | BroadcastStatus

const STATUS_BADGE: Record<BroadcastStatus, { label: string; type: BadgeType }> =
  {
    scheduled: { label: "Scheduled", type: "amber" },
    queued: { label: "Queued", type: "amber" },
    sending: { label: "Sending", type: "blue" },
    completed: { label: "Completed", type: "green" },
    failed: { label: "Failed", type: "red" },
  }

const RECIPIENT_BADGE: Record<string, { label: string; type: BadgeType }> = {
  pending: { label: "Pending", type: "amber" },
  sent: { label: "Sent", type: "green" },
  failed: { label: "Failed", type: "red" },
}

const AUDIENCE_LABELS: Record<
  BroadcastAudienceMode,
  { title: string; description: string }
> = {
  all_telegram: {
    title: "All Telegram contacts",
    description: "Every active customer reachable via your Telegram bot.",
  },
  labels: {
    title: "Specific customer labels",
    description: "Customers tagged with any of the included labels below.",
  },
  leads_no_orders: {
    title: "Telegram /start leads (0 orders)",
    description: "Buyers who woke your bot but have not ordered yet.",
  },
  repeat_buyers: {
    title: "Repeat buyers (2+ paid orders)",
    description: "Loyal customers with at least 2 paid orders.",
  },
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—"
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return "—"
  return new Date(ts).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function CreateBroadcastSheet({
  storeId,
  botUsername,
  labels,
  open,
  onOpenChange,
  onCreated,
  impersonationSessionId,
}: {
  storeId: string
  botUsername: string
  labels: readonly CustomerLabelDto[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (createdId: string) => void
  impersonationSessionId?: string
}) {
  const previewAudience = usePreviewBroadcastAudience(storeId)
  const createBroadcast = useCreateBroadcast(storeId)
  const uploadMedia = useUploadBroadcastMedia(storeId)

  const [title, setTitle] = React.useState("")
  const [audienceMode, setAudienceMode] =
    React.useState<BroadcastAudienceMode>("all_telegram")
  const [includeLabelIds, setIncludeLabelIds] = React.useState<string[]>([])
  const [excludeLabelIds, setExcludeLabelIds] = React.useState<string[]>([])
  const [messageText, setMessageText] = React.useState("")
  const [photoUrl, setPhotoUrl] = React.useState("")
  const [attachmentObjectKey, setAttachmentObjectKey] = React.useState<
    string | null
  >(null)
  const [scheduledLocal, setScheduledLocal] = React.useState("")
  const [ctaLabel, setCtaLabel] = React.useState("")
  const [ctaUrl, setCtaUrl] = React.useState("")
  const [recipientCount, setRecipientCount] = React.useState<number | null>(null)
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)

  const previewRef = React.useRef(previewAudience.mutate)
  previewRef.current = previewAudience.mutate

  const includeKey = includeLabelIds.join(",")
  const excludeKey = excludeLabelIds.join(",")

  React.useEffect(() => {
    if (!open || !storeId) return
    if (audienceMode === "labels" && includeLabelIds.length === 0) {
      setRecipientCount(0)
      return
    }
    const timer = window.setTimeout(() => {
      void previewRef
        .current({
          audienceMode,
          includeLabelIds,
          excludeLabelIds,
          impersonationSessionId,
        })
        .then((res) => {
          if (res.ok) setRecipientCount(res.data.recipientCount)
        })
    }, 180)
    return () => window.clearTimeout(timer)
  }, [
    audienceMode,
    excludeKey,
    impersonationSessionId,
    includeKey,
    open,
    storeId,
    excludeLabelIds,
    includeLabelIds,
  ])

  const resetForm = () => {
    setTitle("")
    setAudienceMode("all_telegram")
    setIncludeLabelIds([])
    setExcludeLabelIds([])
    setMessageText("")
    setPhotoUrl("")
    setAttachmentObjectKey(null)
    setScheduledLocal("")
    setCtaLabel("")
    setCtaUrl("")
    setRecipientCount(null)
  }

  const toggleId = (list: string[], id: string): string[] =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id]

  const cleanBot = botUsername.trim().replace(/^@+/, "")
  const hasPhoto = Boolean(photoUrl.trim() || attachmentObjectKey)
  const maxMessageChars = hasPhoto ? 1000 : 2000
  const hasCtaPair =
    (!ctaLabel.trim() && !ctaUrl.trim()) ||
    Boolean(ctaLabel.trim() && ctaUrl.trim())
  const scheduledIso = React.useMemo(() => {
    if (!scheduledLocal.trim()) return null
    const d = new Date(scheduledLocal)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }, [scheduledLocal])
  const canSubmit =
    Boolean(title.trim()) &&
    Boolean(messageText.trim()) &&
    messageText.trim().length <= maxMessageChars &&
    hasCtaPair &&
    (audienceMode !== "labels" || includeLabelIds.length > 0) &&
    recipientCount !== 0

  const handleImageSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    if (file.size > 5_000_000) {
      toast.warning({ heading: "Image must be 5 MB or smaller" })
      return
    }
    const base64 = await new Promise<string | null>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => {
        const result = typeof reader.result === "string" ? reader.result : ""
        const comma = result.indexOf(",")
        resolve(comma >= 0 ? result.slice(comma + 1) : null)
      }
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(file)
    })
    if (!base64) return
    const allowedType =
      file.type === "image/png" ||
      file.type === "image/webp" ||
      file.type === "image/jpeg"
        ? file.type
        : "image/jpeg"
    const res = await uploadMedia.mutate({
      imageBase64: base64,
      contentType: allowedType,
    })
    if (!res.ok) {
      toast.warning({ heading: res.message })
      return
    }
    setAttachmentObjectKey(res.data.objectKey)
    toast.success({ heading: "Broadcast image uploaded" })
  }

  const handleConfirmSend = async () => {
    if (!canSubmit || createBroadcast.pending) return
    const res = await createBroadcast.mutate({
      title: title.trim(),
      messageText: messageText.trim(),
      photoUrl: photoUrl.trim() || null,
      attachmentObjectKey,
      scheduledAt: scheduledIso,
      ctaLabel: ctaLabel.trim() || null,
      ctaUrl: ctaUrl.trim() || null,
      audienceMode,
      includeLabelIds,
      excludeLabelIds,
      impersonationSessionId,
    })
    setConfirmOpen(false)
    if (!res.ok) {
      toast.error({
        heading: "Could not send broadcast",
        description: res.message,
      })
      return
    }
    toast.success({
      heading: res.data.status === "scheduled" ? "Broadcast scheduled" : "Broadcast queued",
      description:
        res.data.status === "scheduled"
          ? `Will deliver to ${res.data.totalRecipients} customers at ${formatDateTime(res.data.scheduledAt)}.`
          : `Sending to ${res.data.totalRecipients} customers via Telegram.`,
    })
    resetForm()
    onOpenChange(false)
    onCreated(res.data.id)
  }

  const previewBubble = messageText.trim()
    ? messageText.trim().replaceAll("{{first_name}}", "Sokha")
    : "Hi Sokha, fresh stock just arrived in our Telegram shop."

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="w-full gap-0 p-0 sm:max-w-xl">
          <SheetHeader className="border-b border-border-gray px-5 py-4 pr-12">
            <SheetTitle>New Telegram broadcast</SheetTitle>
            <SheetDescription>
              Delivered cleanly at 25 messages/sec through your store bot.
            </SheetDescription>
          </SheetHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5">
            <label
              htmlFor="broadcast-title"
              className="flex flex-col gap-1.5 text-body-mini-medium text-text-secondary"
            >
              Campaign name
              <Input
                id="broadcast-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Weekend flash restock"
                maxLength={80}
              />
            </label>

            <div className="flex flex-col gap-2">
              <span className="text-body-mini-medium text-text-secondary">
                Target audience
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(
                  Object.keys(AUDIENCE_LABELS) as BroadcastAudienceMode[]
                ).map((mode) => {
                  const selected = audienceMode === mode
                  const info = AUDIENCE_LABELS[mode]
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setAudienceMode(mode)}
                      aria-pressed={selected}
                      className={cn(
                        "flex cursor-pointer flex-col gap-0.5 rounded-lg border p-3 text-left transition-none",
                        selected
                          ? "border-text-primary bg-control-selected"
                          : "border-border-gray bg-bg-primary hover:bg-control-hover/60"
                      )}
                    >
                      <span className="text-body-small-medium text-text-primary">
                        {info.title}
                      </span>
                      <span className="text-body-micro-regular text-text-tertiary">
                        {info.description}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            {labels.length > 0 ? (
              <div className="flex flex-col gap-3 rounded-xl border border-border-gray bg-bg-secondary/50 p-3.5">
                <div className="flex flex-col gap-1.5">
                  <span className="text-body-mini-medium text-text-secondary">
                    {audienceMode === "labels"
                      ? "Include labels (required)"
                      : "Filter to labels (optional)"}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {labels.map((label) => {
                      const active = includeLabelIds.includes(label.id)
                      return (
                        <button
                          key={label.id}
                          type="button"
                          onClick={() => {
                            setIncludeLabelIds((prev) => toggleId(prev, label.id))
                            setExcludeLabelIds((prev) =>
                              prev.filter((item) => item !== label.id)
                            )
                          }}
                          className={cn(
                            "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 transition-none",
                            active
                              ? "border-text-primary bg-control-selected"
                              : "border-border-gray bg-bg-primary hover:bg-control-hover/60"
                          )}
                        >
                          {active ? (
                            <CheckIcon
                              aria-hidden="true"
                              className="size-3 text-text-primary"
                            />
                          ) : null}
                          <Badge
                            title={label.name}
                            type={label.color}
                            size="micro"
                          />
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-body-mini-medium text-text-secondary">
                    Exclude labels (optional)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {labels.map((label) => {
                      const active = excludeLabelIds.includes(label.id)
                      return (
                        <button
                          key={label.id}
                          type="button"
                          onClick={() => {
                            setExcludeLabelIds((prev) => toggleId(prev, label.id))
                            setIncludeLabelIds((prev) =>
                              prev.filter((item) => item !== label.id)
                            )
                          }}
                          className={cn(
                            "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 transition-none",
                            active
                              ? "border-text-primary bg-control-selected"
                              : "border-border-gray bg-bg-primary hover:bg-control-hover/60"
                          )}
                        >
                          {active ? (
                            <CheckIcon
                              aria-hidden="true"
                              className="size-3 text-text-primary"
                            />
                          ) : null}
                          <Badge
                            title={label.name}
                            type={label.color}
                            size="micro"
                          />
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-2 rounded-lg bg-bg-secondary px-3.5 py-2.5">
              <span className="text-body-small-regular text-text-secondary">
                Reachable Telegram audience
              </span>
              <span className="text-body-small-medium text-text-primary tabular-nums">
                {previewAudience.pending && recipientCount === null
                  ? "Calculating..."
                  : recipientCount === null
                    ? "—"
                    : `${recipientCount} ${recipientCount === 1 ? "customer" : "customers"}`}
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="broadcast-message"
                  className="text-body-mini-medium text-text-secondary"
                >
                  Message
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setMessageText((prev) =>
                        prev ? `${prev} {{first_name}}` : "Hi {{first_name}}, "
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border-gray bg-bg-primary px-2 py-0.5 text-body-micro-medium text-text-secondary hover:bg-control-hover/60"
                  >
                    <SparklesIcon aria-hidden="true" className="size-3" />
                    Insert {"{{first_name}}"}
                  </button>
                  <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                    {messageText.length}/{maxMessageChars}
                  </span>
                </div>
              </div>
              <Textarea
                id="broadcast-message"
                value={messageText}
                onChange={(event) => setMessageText(event.target.value)}
                placeholder="Write your announcement or promo..."
                rows={4}
                maxLength={maxMessageChars}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="broadcast-photo-url"
                    className="text-body-mini-medium text-text-secondary"
                  >
                    Optional photo (upload image or paste HTTPS URL)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(e) => void handleImageSelected(e)}
                    />
                    <Button
                      type="button"
                      mode="secondary"
                      loading={{ isLoading: uploadMedia.pending }}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {attachmentObjectKey ? "Replace image" : "Upload image"}
                    </Button>
                  </div>
                </div>
                <Input
                  id="broadcast-photo-url"
                  value={photoUrl}
                  onChange={(event) => setPhotoUrl(event.target.value)}
                  placeholder="https://... (optional if uploaded above)"
                />
                {attachmentObjectKey ? (
                  <span className="font-mono text-body-micro-regular text-text-secondary">
                    Uploaded: {attachmentObjectKey}
                  </span>
                ) : null}
              </div>

              <label
                htmlFor="broadcast-scheduled-at"
                className="flex flex-col gap-1.5 text-body-mini-medium text-text-secondary sm:col-span-2"
              >
                Schedule send (optional — leave empty to send immediately)
                <Input
                  id="broadcast-scheduled-at"
                  type="datetime-local"
                  value={scheduledLocal}
                  onChange={(event) => setScheduledLocal(event.target.value)}
                />
              </label>

              <label
                htmlFor="broadcast-cta-label"
                className="flex flex-col gap-1.5 text-body-mini-medium text-text-secondary"
              >
                CTA button label
                <Input
                  id="broadcast-cta-label"
                  value={ctaLabel}
                  onChange={(event) => setCtaLabel(event.target.value)}
                  placeholder="e.g. Open shop"
                  maxLength={48}
                />
              </label>

              <label
                htmlFor="broadcast-cta-url"
                className="flex flex-col gap-1.5 text-body-mini-medium text-text-secondary"
              >
                <span className="flex items-center justify-between gap-2">
                  <span>CTA button URL</span>
                  {cleanBot ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (!ctaLabel.trim()) setCtaLabel("Open shop")
                        setCtaUrl(`https://t.me/${cleanBot}`)
                      }}
                      className="cursor-pointer text-body-micro-medium text-text-link hover:underline"
                    >
                      Use bot link
                    </button>
                  ) : null}
                </span>
                <Input
                  id="broadcast-cta-url"
                  value={ctaUrl}
                  onChange={(event) => setCtaUrl(event.target.value)}
                  placeholder="https://t.me/..."
                />
              </label>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-body-mini-medium text-text-secondary">
                Preview
              </span>
              <div className="flex flex-col gap-2 rounded-xl border border-border-gray bg-bg-secondary p-3.5">
                {photoUrl.trim() ? (
                  <span className="truncate font-mono text-body-micro-regular text-text-tertiary">
                    Photo: {photoUrl.trim()}
                  </span>
                ) : null}
                <p className="whitespace-pre-wrap text-body-small-regular text-text-primary">
                  {previewBubble}
                </p>
                {ctaLabel.trim() && ctaUrl.trim() ? (
                  <div className="inline-flex w-fit items-center gap-1 rounded-md border border-border-gray bg-bg-primary px-2.5 py-1 text-body-mini-medium text-text-primary">
                    <span>{ctaLabel.trim()}</span>
                    <ExternalLinkIcon
                      aria-hidden="true"
                      className="size-3 text-text-tertiary"
                    />
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                mode="secondary"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                mode="primary"
                disabled={!canSubmit}
                iconStart={<SendIcon aria-hidden="true" />}
                onClick={() => setConfirmOpen(true)}
              >
                Review & send
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={scheduledIso ? "Schedule Telegram broadcast?" : "Send Telegram broadcast?"}
        description={
          scheduledIso
            ? `This will schedule messages to ${recipientCount ?? 0} customers for ${formatDateTime(scheduledIso)}.`
            : `This will queue messages to ${recipientCount ?? 0} active Telegram ${(recipientCount ?? 0) === 1 ? "customer" : "customers"}.`
        }
        confirmText={scheduledIso ? "Schedule broadcast" : "Send broadcast"}
        cancelText="Back"
        isLoading={createBroadcast.pending}
        onConfirm={() => void handleConfirmSend()}
      />
    </>
  )
}

function BroadcastDetailSheet({
  storeId,
  broadcastId,
  initialBroadcast,
  open,
  onOpenChange,
  impersonationSessionId,
}: {
  storeId: string
  broadcastId: string | undefined
  initialBroadcast: BroadcastDto | null
  open: boolean
  onOpenChange: (open: boolean) => void
  impersonationSessionId?: string
}) {
  const detailQuery = useBroadcastDetail(
    storeId,
    open ? broadcastId : undefined,
    {
      enabled: open && Boolean(storeId && broadcastId),
      impersonationSessionId,
    }
  )

  const broadcast = detailQuery.data ?? initialBroadcast
  const recipients = detailQuery.data?.recipients ?? []
  const statusMeta = broadcast
    ? STATUS_BADGE[broadcast.status]
    : STATUS_BADGE.queued

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border-gray px-5 py-4 pr-12">
          <div className="flex flex-wrap items-center gap-2">
            <SheetTitle>{broadcast?.title ?? "Broadcast"}</SheetTitle>
            <Badge title={statusMeta.label} type={statusMeta.type} size="micro" />
          </div>
          <SheetDescription className="tabular-nums">
            {broadcast
              ? `${AUDIENCE_LABELS[broadcast.audienceMode].title} · Created ${formatDateTime(broadcast.createdAt)}`
              : ""}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5">
          {broadcast ? (
            <>
              <div className="grid grid-cols-3 divide-x divide-border-gray rounded-xl bg-bg-secondary py-3.5">
                <div className="flex flex-col gap-1 px-3">
                  <span className="text-body-micro-regular text-text-tertiary">
                    Recipients
                  </span>
                  <span className="text-body-regular-medium text-text-primary tabular-nums">
                    {broadcast.totalRecipients}
                  </span>
                </div>
                <div className="flex flex-col gap-1 px-3">
                  <span className="text-body-micro-regular text-text-tertiary">
                    Sent
                  </span>
                  <span className="text-body-regular-medium text-text-primary tabular-nums">
                    {broadcast.sentCount}
                  </span>
                </div>
                <div className="flex flex-col gap-1 px-3">
                  <span className="text-body-micro-regular text-text-tertiary">
                    Failed
                  </span>
                  <span className="text-body-regular-medium text-text-primary tabular-nums">
                    {broadcast.failedCount}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2 rounded-xl border border-border-gray bg-bg-secondary/50 p-3.5">
                <span className="text-body-micro-medium text-text-tertiary">
                  Message content
                </span>
                <p className="whitespace-pre-wrap text-body-small-regular text-text-primary">
                  {broadcast.messageText}
                </p>
                {broadcast.ctaLabel && broadcast.ctaUrl ? (
                  <span className="text-body-mini-medium text-text-secondary">
                    Button: {broadcast.ctaLabel} ({broadcast.ctaUrl})
                  </span>
                ) : null}
              </div>

              <Separator />

              <div className="flex flex-col gap-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-body-small-medium text-text-primary">
                    Recipients
                  </h2>
                  <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                    {detailQuery.loading && recipients.length === 0
                      ? "…"
                      : recipients.length}
                  </span>
                </div>
                {detailQuery.loading && recipients.length === 0 ? (
                  <div className="flex flex-col gap-2">
                    <Skeleton height="44px" />
                    <SkeletonText variant="text-body-small-regular" width="75%" />
                  </div>
                ) : recipients.length === 0 ? (
                  <p className="text-body-mini-regular text-text-tertiary">
                    No recipients recorded.
                  </p>
                ) : (
                  <div className="flex flex-col divide-y divide-border-gray rounded-xl border border-border-gray">
                    {recipients.map((recipient) => {
                      const badge = RECIPIENT_BADGE[recipient.status] ?? {
                        label: recipient.status,
                        type: "gray" as const,
                      }
                      const fullName = [recipient.firstName, recipient.lastName]
                        .filter(Boolean)
                        .join(" ")
                      const handle = formatTelegramHandle(recipient.username)
                      return (
                        <div
                          key={recipient.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                        >
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate text-body-small-medium text-text-primary">
                              {fullName || handle || `ID ${recipient.externalUserId}`}
                            </span>
                            <span className="truncate font-mono text-body-micro-regular text-text-tertiary tabular-nums">
                              {recipient.errorMessage
                                ? recipient.errorMessage
                                : handle
                                  ? `${handle} · ID ${recipient.externalUserId}`
                                  : `ID ${recipient.externalUserId}`}
                            </span>
                          </div>
                          <Badge
                            title={badge.label}
                            type={badge.type}
                            size="micro"
                          />
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-3">
              <Skeleton height="64px" />
              <SkeletonText variant="text-body-small-regular" width="80%" />
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function BroadcastsWorkspaceInner() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const impersonation = useImpersonationSession()
  const { activeStore, role } = useHangBong()

  const canView =
    Boolean(impersonation) || hasStorePermission(role, "broadcasts:view")
  const canSend =
    !impersonation && hasStorePermission(role, "broadcasts:send")

  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all")
  const [searchInput, setSearchInput] = React.useState("")
  const [debouncedQuery, setDebouncedQuery] = React.useState("")
  const [page, setPage] = React.useState(1)
  const [selectedBroadcast, setSelectedBroadcast] =
    React.useState<BroadcastDto | null>(null)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)

  const createOpen = searchParams.get("create") === "1" && canSend

  const setCreateOpen = React.useCallback(
    (nextOpen: boolean) => {
      const params = new URLSearchParams(searchParams.toString())
      if (nextOpen) {
        params.set("create", "1")
      } else {
        params.delete("create")
      }
      const next = params.toString()
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false })
    },
    [pathname, router, searchParams]
  )

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim()
      setDebouncedQuery((prev) => {
        if (prev !== next) setPage(1)
        return next
      })
    }, 220)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const labelsQuery = useCustomerLabels(activeStore.id, {
    enabled: Boolean(activeStore.id) && canView,
    impersonationSessionId: impersonation?.id,
  })
  const storeLabels = labelsQuery.data ?? []

  const broadcastsQuery = useBroadcasts(
    activeStore.id,
    {
      page,
      limit: 20,
      q: debouncedQuery,
      status: statusFilter === "all" ? undefined : statusFilter,
    },
    {
      enabled: Boolean(activeStore.id) && canView,
      impersonationSessionId: impersonation?.id,
    }
  )

  const broadcasts = broadcastsQuery.data?.data ?? []
  const meta = broadcastsQuery.data?.meta
  const totalItems = meta?.total ?? broadcasts.length

  if (!canView) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          icon="lock"
          title="Broadcasts are restricted"
          description="Only owners and managers can view or send Telegram broadcast campaigns."
          action={
            <Button mode="primary" href="/dashboard/customers">
              Back to customers
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1 className="text-title-mini-medium text-text-primary">
              Telegram broadcasts
            </h1>
            <p className="text-body-small-regular text-text-secondary">
              Send promotional drops, restock alerts, or lead follow-ups to
              segmented Telegram customers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {canSend && activeStore.botConnected ? (
              <Button
                type="button"
                mode="primary"
                iconStart={<MegaphoneIcon aria-hidden="true" />}
                onClick={() => setCreateOpen(true)}
              >
                New broadcast
              </Button>
            ) : null}
            <Button
              type="button"
              mode="secondary"
              iconStart="refresh"
              loading={{ isLoading: broadcastsQuery.refreshing }}
              disabled={broadcastsQuery.loading}
              onClick={() => void broadcastsQuery.refresh()}
            >
              Refresh
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="w-full sm:max-w-sm">
            <SearchField
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search campaign title or message"
              clearLabel="Clear broadcast search"
            />
          </div>

          <SegmentedToggleGroup.Root
            size="regular"
            value={statusFilter}
            onValueChange={(next) => {
              setStatusFilter(next as StatusFilter)
              setPage(1)
            }}
            aria-label="Broadcast status filters"
            className="w-full border-b border-border-gray pb-2"
          >
            <SegmentedToggleGroup.Item value="all">All</SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="scheduled">
              Scheduled
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="queued">
              Queued
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="sending">
              Sending
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="completed">
              Completed
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="failed">
              Failed
            </SegmentedToggleGroup.Item>
          </SegmentedToggleGroup.Root>
        </div>

        {broadcastsQuery.error && broadcasts.length > 0 ? (
          <DashboardInlineError
            message={broadcastsQuery.error.message}
            onRetry={() => void broadcastsQuery.refresh()}
            retrying={broadcastsQuery.refreshing}
          />
        ) : null}

        {broadcastsQuery.loading ? (
          <DashboardListSkeleton label="Loading broadcasts" rows={5} />
        ) : broadcastsQuery.error && broadcasts.length === 0 ? (
          <DashboardQueryError
            title="Could not load broadcasts"
            message={broadcastsQuery.error.message}
            onRetry={() => void broadcastsQuery.refresh()}
            retrying={broadcastsQuery.refreshing}
          />
        ) : broadcasts.length === 0 ? (
          <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
            {debouncedQuery || statusFilter !== "all" ? (
              <EmptyState
                size="section"
                icon="search"
                title="No matching broadcasts"
                description="Try clearing your search or switching the status tab."
                action={
                  <Button
                    mode="secondary"
                    onClick={() => {
                      setSearchInput("")
                      setDebouncedQuery("")
                      setStatusFilter("all")
                      setPage(1)
                    }}
                  >
                    Reset filters
                  </Button>
                }
              />
            ) : !activeStore.botConnected ? (
              <EmptyState
                size="section"
                icon="share"
                title="Connect your Telegram bot first"
                description="Once your Telegram bot is connected and customers tap /start, you can send targeted broadcasts here."
                action={
                  <Button mode="primary" href="/settings/channels">
                    Connect Telegram bot
                  </Button>
                }
              />
            ) : (
              <EmptyState
                size="section"
                icon="share"
                title="No broadcasts sent yet"
                description="Reach customers who tapped /start, repeat buyers, or specific CRM label segments."
                action={
                  canSend ? (
                    <Button
                      mode="primary"
                      iconStart={<MegaphoneIcon aria-hidden="true" />}
                      onClick={() => setCreateOpen(true)}
                    >
                      Create first broadcast
                    </Button>
                  ) : undefined
                }
              />
            )}
          </div>
        ) : (
          <>
            <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary md:hidden">
              {broadcasts.map((item) => {
                const statusMeta = STATUS_BADGE[item.status]
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedBroadcast(item)
                      setSelectedId(item.id)
                    }}
                    className="flex w-full flex-col gap-2 p-3.5 text-left transition-none hover:bg-control-hover/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-body-small-medium text-text-primary">
                        {item.title}
                      </span>
                      <Badge
                        title={statusMeta.label}
                        type={statusMeta.type}
                        size="micro"
                      />
                    </div>
                    <p className="line-clamp-2 text-body-mini-regular text-text-secondary">
                      {item.messageText}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-body-micro-regular text-text-tertiary tabular-nums">
                      <span>{AUDIENCE_LABELS[item.audienceMode].title}</span>
                      <span>
                        {item.sentCount}/{item.totalRecipients} sent
                        {item.failedCount > 0
                          ? ` · ${item.failedCount} failed`
                          : ""}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary md:block">
              <table className="w-full table-fixed border-collapse text-left">
                <colgroup>
                  <col className="w-[34%]" />
                  <col className="w-[22%]" />
                  <col className="w-[16%]" />
                  <col className="w-[12%]" />
                  <col className="w-[16%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                    <th className="px-4 py-2.5 font-medium">Campaign</th>
                    <th className="px-4 py-2.5 font-medium">Audience</th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Delivery
                    </th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      Created
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-gray">
                  {broadcasts.map((item) => {
                    const statusMeta = STATUS_BADGE[item.status]
                    return (
                      <tr
                        key={item.id}
                        className="relative transition-none hover:bg-control-hover/60"
                      >
                        <td className="px-4 py-3">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBroadcast(item)
                                setSelectedId(item.id)
                              }}
                              className="w-fit cursor-pointer truncate rounded-sm text-left text-body-small-medium text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring after:absolute after:inset-0"
                            >
                              {item.title}
                            </button>
                            <span className="truncate text-body-mini-regular text-text-tertiary">
                              {item.messageText}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="block truncate text-body-small-regular text-text-secondary">
                            {AUDIENCE_LABELS[item.audienceMode].title}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                          {item.sentCount}/{item.totalRecipients}
                          {item.failedCount > 0 ? (
                            <span className="ml-1 text-body-micro-regular text-text-tertiary">
                              ({item.failedCount} failed)
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge
                            title={statusMeta.label}
                            type={statusMeta.type}
                            size="small"
                          />
                        </td>
                        <td className="px-4 py-3 text-right text-body-mini-regular whitespace-nowrap text-text-tertiary tabular-nums">
                          {formatDateTime(item.createdAt)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <Pagination
              page={page}
              limit={20}
              offset={(page - 1) * 20}
              totalItems={totalItems}
              onPageChange={setPage}
              isLoading={broadcastsQuery.isPlaceholderData}
              showPageIndicatorBetweenArrows
              aria-label="Broadcasts pagination"
            />
          </>
        )}
      </div>

      <CreateBroadcastSheet
        storeId={activeStore.id}
        botUsername={activeStore.botUsername}
        labels={storeLabels}
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(id) => setSelectedId(id)}
        impersonationSessionId={impersonation?.id}
      />

      <BroadcastDetailSheet
        storeId={activeStore.id}
        broadcastId={selectedId ?? undefined}
        initialBroadcast={selectedBroadcast}
        open={Boolean(selectedId)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setSelectedId(null)
            setSelectedBroadcast(null)
          }
        }}
        impersonationSessionId={impersonation?.id}
      />
    </>
  )
}

export default function BroadcastsPageClient() {
  return (
    <React.Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
          <DashboardListSkeleton label="Loading broadcasts" rows={5} />
        </div>
      }
    >
      <BroadcastsWorkspaceInner />
    </React.Suspense>
  )
}
