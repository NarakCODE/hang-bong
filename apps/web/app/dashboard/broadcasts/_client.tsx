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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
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
import { ConnectTelegramBotDialog } from "@/components/dashboard/connect-telegram-bot-dialog"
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

const STATUS_BADGE: Record<
  BroadcastStatus,
  { label: string; labelKm: string; type: BadgeType }
> = {
  scheduled: { label: "Scheduled", labelKm: "បានកំណត់ពេល", type: "amber" },
  queued: { label: "Queued", labelKm: "ក្នុងជួររង់ចាំ", type: "amber" },
  sending: { label: "Sending", labelKm: "កំពុងផ្ញើ", type: "blue" },
  completed: { label: "Completed", labelKm: "បានបញ្ចប់", type: "green" },
  failed: { label: "Failed", labelKm: "បរាជ័យ", type: "red" },
}

const RECIPIENT_BADGE: Record<
  string,
  { label: string; labelKm: string; type: BadgeType }
> = {
  pending: { label: "Pending", labelKm: "កំពុងរង់ចាំ", type: "amber" },
  sent: { label: "Sent", labelKm: "បានផ្ញើ", type: "green" },
  failed: { label: "Failed", labelKm: "បរាជ័យ", type: "red" },
}

const AUDIENCE_LABELS: Record<
  BroadcastAudienceMode,
  { title: string; titleKm: string; description: string; descriptionKm: string }
> = {
  all_telegram: {
    title: "All Telegram contacts",
    titleKm: "ទំនាក់ទំនង Telegram ទាំងអស់",
    description: "Every active customer reachable via your Telegram bot.",
    descriptionKm: "អតិថិជនសកម្មទាំងអស់ដែលអាចទាក់ទងបានតាមបូត Telegram របស់អ្នក។",
  },
  labels: {
    title: "Specific customer labels",
    titleKm: "ស្លាកអតិថិជនជាក់លាក់",
    description: "Customers tagged with any of the included labels below.",
    descriptionKm: "អតិថិជនដែលមានស្លាកណាមួយក្នុងបញ្ជីខាងក្រោម។",
  },
  leads_no_orders: {
    title: "Telegram /start leads (0 orders)",
    titleKm: "អ្នកចុច /start (មិនទាន់បញ្ជាទិញ)",
    description: "Buyers who woke your bot but have not ordered yet.",
    descriptionKm: "អ្នកដែលបានបើកបូតរបស់អ្នក ប៉ុន្តែមិនទាន់បានបញ្ជាទិញ។",
  },
  repeat_buyers: {
    title: "Repeat buyers (2+ paid orders)",
    titleKm: "អតិថិជនទិញម្តងទៀត (បង់ប្រាក់ 2+ ដង)",
    description: "Loyal customers with at least 2 paid orders.",
    descriptionKm: "អតិថិជនដែលបានបញ្ជាទិញ និងទូទាត់ប្រាក់យ៉ាងតិច 2 ដង។",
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
  isKm = false,
}: {
  storeId: string
  botUsername: string
  labels: readonly CustomerLabelDto[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (createdId: string) => void
  impersonationSessionId?: string
  isKm?: boolean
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
        <SheetContent className="w-full gap-0 border-border-gray bg-bg-primary p-0 text-text-primary shadow-high sm:max-w-xl">
          <SheetHeader className="border-b border-border-gray px-5 py-4 pe-12">
            <SheetTitle>
              {isKm ? "ផ្ញើសារជាក្រុមថ្មី" : "New Telegram broadcast"}
            </SheetTitle>
            <SheetDescription>
              {isKm
                ? "ផ្ញើចេញតាមបូតហាងរបស់អ្នកក្នុងល្បឿន 25 សារ/វិនាទី។"
                : "Delivered cleanly at 25 messages/sec through your store bot."}
            </SheetDescription>
          </SheetHeader>

          <form
            id="create-broadcast-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (canSubmit) setConfirmOpen(true)
            }}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="@container flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-5 py-5">
              {/* Group 1: Campaign identity & audience */}
              <section className="flex flex-col gap-4">
                <label
                  htmlFor="broadcast-title"
                  className="flex flex-col gap-1.5 text-body-mini-medium text-text-secondary"
                >
                  {isKm ? "ឈ្មោះយុទ្ធនាការ" : "Campaign name"}
                  <Input
                    id="broadcast-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder={
                      isKm
                        ? "ឧ. ប្រូម៉ូសិនចុងសប្តាហ៍"
                        : "e.g. Weekend flash restock"
                    }
                    maxLength={80}
                  />
                </label>

                <div className="flex flex-col gap-2">
                  <span className="text-body-mini-medium text-text-secondary">
                    {isKm ? "ក្រុមអ្នកទទួលគោលដៅ" : "Target audience"}
                  </span>
                  <div className="grid grid-cols-1 gap-2.5 @md:grid-cols-2">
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
                            "flex min-w-0 cursor-pointer flex-col gap-0.5 rounded-lg border p-3 text-start transition-none",
                            selected
                              ? "border-text-primary bg-control-selected"
                              : "border-border-gray bg-bg-primary hover:bg-control-hover/60"
                          )}
                        >
                          <span className="text-body-small-medium text-text-primary">
                            {isKm ? info.titleKm : info.title}
                          </span>
                          <span className="text-body-micro-regular text-text-tertiary">
                            {isKm ? info.descriptionKm : info.description}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {labels.length > 0 ? (
                  <div className="flex flex-col gap-3 rounded-xl bg-bg-secondary p-4">
                    <div className="flex flex-col gap-1.5">
                      <span className="text-body-mini-medium text-text-secondary">
                        {audienceMode === "labels"
                          ? isKm
                            ? "រួមបញ្ចូលស្លាក (ចាំបាច់)"
                            : "Include labels (required)"
                          : isKm
                            ? "ច្រោះតាមស្លាក (ស្រេចចិត្ត)"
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
                                setIncludeLabelIds((prev) =>
                                  toggleId(prev, label.id)
                                )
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
                                  className="size-3 shrink-0 text-text-primary"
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
                        {isKm
                          ? "ដកចេញស្លាក (ស្រេចចិត្ត)"
                          : "Exclude labels (optional)"}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {labels.map((label) => {
                          const active = excludeLabelIds.includes(label.id)
                          return (
                            <button
                              key={label.id}
                              type="button"
                              onClick={() => {
                                setExcludeLabelIds((prev) =>
                                  toggleId(prev, label.id)
                                )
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
                                  className="size-3 shrink-0 text-text-primary"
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

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-bg-secondary px-3.5 py-2.5">
                  <span className="min-w-0 text-body-small-regular text-text-secondary">
                    {isKm ? "អ្នកទទួល Telegram ដែលអាចផ្ញើដល់" : "Reachable Telegram audience"}
                  </span>
                  <span className="shrink-0 text-body-small-medium text-text-primary tabular-nums">
                    {previewAudience.pending && recipientCount === null
                      ? isKm
                        ? "កំពុងគណនា..."
                        : "Calculating..."
                      : recipientCount === null
                        ? "—"
                        : isKm
                          ? `${recipientCount} អតិថិជន`
                          : `${recipientCount} ${recipientCount === 1 ? "customer" : "customers"}`}
                  </span>
                </div>
              </section>

              {/* Group 2: Message & media */}
              <section className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="broadcast-message"
                      className="text-body-mini-medium text-text-secondary"
                    >
                      {isKm ? "ខ្លឹមសារសារ" : "Message"}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setMessageText((prev) =>
                            prev
                              ? `${prev} {{first_name}}`
                              : "Hi {{first_name}}, "
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border-gray bg-bg-primary px-2 py-0.5 text-body-micro-medium text-text-secondary hover:bg-control-hover/60"
                      >
                        <SparklesIcon
                          aria-hidden="true"
                          className="size-3 shrink-0"
                        />
                        {isKm ? "បញ្ចូល" : "Insert"} {"{{first_name}}"}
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
                    placeholder={
                      isKm
                        ? "សរសេរសេចក្តីជូនដំណឹង ឬប្រូម៉ូសិនរបស់អ្នក..."
                        : "Write your announcement or promo..."
                    }
                    rows={4}
                    maxLength={maxMessageChars}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="broadcast-photo-url"
                      className="min-w-0 text-body-mini-medium text-text-secondary"
                    >
                      {isKm
                        ? "រូបភាពស្រេចចិត្ត (បញ្ចូលរូបភាព ឬដាក់តំណ HTTPS)"
                        : "Optional photo (upload image or paste HTTPS URL)"}
                    </label>
                    <div className="flex shrink-0 items-center gap-2">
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
                        {attachmentObjectKey
                          ? isKm
                            ? "ប្តូររូបភាព"
                            : "Replace image"
                          : isKm
                            ? "បញ្ចូលរូបភាព"
                            : "Upload image"}
                      </Button>
                    </div>
                  </div>
                  <Input
                    id="broadcast-photo-url"
                    value={photoUrl}
                    onChange={(event) => setPhotoUrl(event.target.value)}
                    placeholder={
                      isKm
                        ? "https://... (ស្រេចចិត្តបើបានបញ្ចូលរួច)"
                        : "https://... (optional if uploaded above)"
                    }
                  />
                  {attachmentObjectKey ? (
                    <span className="min-w-0 break-all font-mono text-body-micro-regular text-text-secondary">
                      {isKm ? "បានបញ្ចូល៖" : "Uploaded:"} {attachmentObjectKey}
                    </span>
                  ) : null}
                </div>
              </section>

              {/* Group 3: Schedule & CTA link */}
              <section className="grid grid-cols-1 gap-3 @md:grid-cols-2">
                <label
                  htmlFor="broadcast-scheduled-at"
                  className="flex min-w-0 flex-col gap-1.5 text-body-mini-medium text-text-secondary @md:col-span-2"
                >
                  {isKm
                    ? "កំណត់ពេលផ្ញើ (ស្រេចចិត្ត — ទុកទទេដើម្បីផ្ញើភ្លាមៗ)"
                    : "Schedule send (optional — leave empty to send immediately)"}
                  <Input
                    id="broadcast-scheduled-at"
                    type="datetime-local"
                    value={scheduledLocal}
                    onChange={(event) => setScheduledLocal(event.target.value)}
                  />
                </label>

                <label
                  htmlFor="broadcast-cta-label"
                  className="flex min-w-0 flex-col gap-1.5 text-body-mini-medium text-text-secondary"
                >
                  {isKm ? "អក្សរលើប៊ូតុង CTA" : "CTA button label"}
                  <Input
                    id="broadcast-cta-label"
                    value={ctaLabel}
                    onChange={(event) => setCtaLabel(event.target.value)}
                    placeholder={isKm ? "ឧ. បើកហាង" : "e.g. Open shop"}
                    maxLength={48}
                  />
                </label>

                <label
                  htmlFor="broadcast-cta-url"
                  className="flex min-w-0 flex-col gap-1.5 text-body-mini-medium text-text-secondary"
                >
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span>{isKm ? "តំណភ្ជាប់ប៊ូតុង CTA" : "CTA button URL"}</span>
                    {cleanBot ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (!ctaLabel.trim()) {
                            setCtaLabel(isKm ? "បើកហាង" : "Open shop")
                          }
                          setCtaUrl(`https://t.me/${cleanBot}`)
                        }}
                        className="cursor-pointer text-body-micro-medium text-text-link hover:underline"
                      >
                        {isKm ? "ប្រើតំណបូត" : "Use bot link"}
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
              </section>

              {/* Group 4: Preview */}
              <section className="flex flex-col gap-2">
                <span className="text-body-mini-medium text-text-secondary">
                  {isKm ? "មើលជាមុន" : "Preview"}
                </span>
                <div className="flex min-w-0 flex-col gap-2 rounded-xl bg-bg-secondary p-4">
                  {photoUrl.trim() ? (
                    <span className="min-w-0 break-all font-mono text-body-micro-regular text-text-tertiary">
                      {isKm ? "រូបភាព៖" : "Photo:"} {photoUrl.trim()}
                    </span>
                  ) : null}
                  <p className="min-w-0 wrap-break-word whitespace-pre-wrap text-body-small-regular text-text-primary">
                    {previewBubble}
                  </p>
                  {ctaLabel.trim() && ctaUrl.trim() ? (
                    <div className="inline-flex max-w-full min-w-0 w-fit items-center gap-1.5 rounded-md border border-border-gray bg-bg-primary px-2.5 py-1 text-body-mini-medium text-text-primary">
                      <span className="min-w-0 truncate">{ctaLabel.trim()}</span>
                      <ExternalLinkIcon
                        aria-hidden="true"
                        className="size-3 shrink-0 text-text-tertiary"
                      />
                    </div>
                  ) : null}
                </div>
              </section>
            </div>

            <SheetFooter className="sticky bottom-0 z-10 shrink-0 flex-row flex-wrap items-center justify-end gap-3 border-t border-border-gray bg-bg-primary px-5 py-3.5 md:static">
              <Button
                type="button"
                mode="secondary"
                onClick={() => onOpenChange(false)}
              >
                {isKm ? "បោះបង់" : "Cancel"}
              </Button>
              <Button
                type="submit"
                mode="primary"
                disabled={!canSubmit}
                iconStart={<SendIcon aria-hidden="true" />}
              >
                {isKm ? "ពិនិត្យ និងផ្ញើ" : "Review & send"}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={
          scheduledIso
            ? isKm
              ? "កំណត់ពេលផ្ញើសារ Telegram?"
              : "Schedule Telegram broadcast?"
            : isKm
              ? "ផ្ញើសារ Telegram ឥឡូវនេះ?"
              : "Send Telegram broadcast?"
        }
        description={
          scheduledIso
            ? isKm
              ? `សារនឹងត្រូវកំណត់ពេលផ្ញើទៅអតិថិជន ${recipientCount ?? 0} នាក់ នៅថ្ងៃ ${formatDateTime(scheduledIso)}។`
              : `This will schedule messages to ${recipientCount ?? 0} customers for ${formatDateTime(scheduledIso)}.`
            : isKm
              ? `សារនឹងត្រូវផ្ញើទៅអតិថិជន Telegram សកម្មចំនួន ${recipientCount ?? 0} នាក់។`
              : `This will queue messages to ${recipientCount ?? 0} active Telegram ${(recipientCount ?? 0) === 1 ? "customer" : "customers"}.`
        }
        confirmText={
          scheduledIso
            ? isKm
              ? "កំណត់ពេលផ្ញើ"
              : "Schedule broadcast"
            : isKm
              ? "ផ្ញើសារឥឡូវនេះ"
              : "Send broadcast"
        }
        cancelText={isKm ? "ត្រឡប់ក្រោយ" : "Back"}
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
  isKm = false,
}: {
  storeId: string
  broadcastId: string | undefined
  initialBroadcast: BroadcastDto | null
  open: boolean
  onOpenChange: (open: boolean) => void
  impersonationSessionId?: string
  isKm?: boolean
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
      <SheetContent className="w-full gap-0 border-border-gray bg-bg-primary p-0 text-text-primary shadow-high sm:max-w-lg">
        <SheetHeader className="border-b border-border-gray px-5 py-4 pe-12">
          <div className="flex flex-wrap items-center gap-2">
            <SheetTitle>
              {broadcast?.title ?? (isKm ? "ផ្ញើសារជាក្រុម" : "Broadcast")}
            </SheetTitle>
            <Badge
              title={isKm ? statusMeta.labelKm : statusMeta.label}
              type={statusMeta.type}
              size="micro"
            />
          </div>
          <SheetDescription className="tabular-nums">
            {broadcast
              ? isKm
                ? `${AUDIENCE_LABELS[broadcast.audienceMode].titleKm} · បានបង្កើត ${formatDateTime(broadcast.createdAt)}`
                : `${AUDIENCE_LABELS[broadcast.audienceMode].title} · Created ${formatDateTime(broadcast.createdAt)}`
              : ""}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-5 py-5">
          {broadcast ? (
            <>
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-3 divide-x divide-border-gray rounded-xl bg-bg-secondary py-3.5">
                  <div className="flex min-w-0 flex-col gap-1 px-3">
                    <span className="text-body-micro-regular text-text-tertiary">
                      {isKm ? "អ្នកទទួល" : "Recipients"}
                    </span>
                    <span className="text-body-regular-medium text-text-primary tabular-nums">
                      {broadcast.totalRecipients}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 px-3">
                    <span className="text-body-micro-regular text-text-tertiary">
                      {isKm ? "បានផ្ញើ" : "Sent"}
                    </span>
                    <span className="text-body-regular-medium text-text-primary tabular-nums">
                      {broadcast.sentCount}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 px-3">
                    <span className="text-body-micro-regular text-text-tertiary">
                      {isKm ? "បរាជ័យ" : "Failed"}
                    </span>
                    <span className="text-body-regular-medium text-text-primary tabular-nums">
                      {broadcast.failedCount}
                    </span>
                  </div>
                </div>

                <div className="flex min-w-0 flex-col gap-2 rounded-xl bg-bg-secondary p-4">
                  <span className="text-body-micro-medium text-text-tertiary">
                    {isKm ? "ខ្លឹមសារសារ" : "Message content"}
                  </span>
                  <p className="min-w-0 wrap-break-word whitespace-pre-wrap text-body-small-regular text-text-primary">
                    {broadcast.messageText}
                  </p>
                  {broadcast.ctaLabel && broadcast.ctaUrl ? (
                    <span className="min-w-0 break-all text-body-mini-medium text-text-secondary">
                      {isKm ? "ប៊ូតុង៖" : "Button:"} {broadcast.ctaLabel} ({broadcast.ctaUrl})
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-body-small-medium text-text-primary">
                    {isKm ? "អ្នកទទួល" : "Recipients"}
                  </h2>
                  <span className="shrink-0 text-body-mini-regular text-text-tertiary tabular-nums">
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
                    {isKm ? "មិនទាន់មានកំណត់ត្រាអ្នកទទួលទេ។" : "No recipients recorded."}
                  </p>
                ) : (
                  <div className="flex flex-col divide-y divide-border-gray rounded-xl border border-border-gray">
                    {recipients.map((recipient) => {
                      const badge = RECIPIENT_BADGE[recipient.status] ?? {
                        label: recipient.status,
                        labelKm: recipient.status,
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
                          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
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
                            title={isKm ? badge.labelKm : badge.label}
                            type={badge.type}
                            size="micro"
                            className="shrink-0"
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
  const { activeStore, role, locale } = useHangBong()
  const isKm = locale === "km"

  const canView =
    Boolean(impersonation) || hasStorePermission(role, "broadcasts:view")
  const canSend =
    !impersonation && hasStorePermission(role, "broadcasts:send")
  const canManageBot =
    !impersonation && hasStorePermission(role, "settings:bot")

  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all")
  const [connectBotOpen, setConnectBotOpen] = React.useState(false)
  const [searchInput, setSearchInput] = React.useState("")
  const [debouncedQuery, setDebouncedQuery] = React.useState("")
  const [page, setPage] = React.useState(1)
  const [selectedBroadcast, setSelectedBroadcast] =
    React.useState<BroadcastDto | null>(null)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)

  const createOpen =
    searchParams.get("create") === "1" && canSend && activeStore.botConnected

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
          title={
            isKm
              ? "ការផ្ញើសារជាក្រុមត្រូវបានដាក់កម្រិត"
              : "Broadcasts are restricted"
          }
          description={
            isKm
              ? "មានតែម្ចាស់ហាង និងអ្នកគ្រប់គ្រងប៉ុណ្ណោះដែលអាចមើល ឬផ្ញើសារជាក្រុមតាម Telegram បាន។"
              : "Only owners and managers can view or send Telegram broadcast campaigns."
          }
          action={
            <Button mode="primary" href="/dashboard/customers">
              {isKm ? "ត្រឡប់ទៅអតិថិជន" : "Back to customers"}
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
            <h1
              className={cn(
                "text-title-mini-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "ផ្ញើសារជាក្រុម Telegram" : "Telegram broadcasts"}
            </h1>
            <p className="text-body-small-regular text-text-secondary">
              {isKm
                ? "ផ្ញើប្រូម៉ូសិន ការជូនដំណឹងស្តុកថ្មី ឬតាមដានអតិថិជនតាមក្រុមគោលដៅលើ Telegram។"
                : "Send promotional drops, restock alerts, or lead follow-ups to segmented Telegram customers."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {canSend ? (
              <Button
                type="button"
                mode="primary"
                disabled={!activeStore.botConnected}
                iconStart={<MegaphoneIcon aria-hidden="true" />}
                onClick={() => setCreateOpen(true)}
              >
                {isKm ? "បង្កើតសារថ្មី" : "New broadcast"}
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="w-full sm:max-w-sm">
            <SearchField
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={
                isKm
                  ? "ស្វែងរកឈ្មោះយុទ្ធនាការ ឬខ្លឹមសារសារ"
                  : "Search campaign title or message"
              }
              clearLabel={isKm ? "សម្អាតការស្វែងរក" : "Clear broadcast search"}
            />
          </div>

          <SegmentedToggleGroup.Root
            size="regular"
            value={statusFilter}
            onValueChange={(next) => {
              setStatusFilter(next as StatusFilter)
              setPage(1)
            }}
            aria-label={isKm ? "តម្រងស្ថានភាពផ្ញើសារ" : "Broadcast status filters"}
            className="w-full border-b border-border-gray pb-2"
          >
            <SegmentedToggleGroup.Item value="all">
              {isKm ? "ទាំងអស់" : "All"}
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="scheduled">
              {isKm ? "បានកំណត់ពេល" : "Scheduled"}
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="queued">
              {isKm ? "ក្នុងជួររង់ចាំ" : "Queued"}
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="sending">
              {isKm ? "កំពុងផ្ញើ" : "Sending"}
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="completed">
              {isKm ? "បានបញ្ចប់" : "Completed"}
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="failed">
              {isKm ? "បរាជ័យ" : "Failed"}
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
          <DashboardListSkeleton
            label={isKm ? "កំពុងផ្ទុកសារជាក្រុម" : "Loading broadcasts"}
            rows={5}
          />
        ) : broadcastsQuery.error && broadcasts.length === 0 ? (
          <DashboardQueryError
            title={
              isKm ? "មិនអាចផ្ទុកសារជាក្រុមបានទេ" : "Could not load broadcasts"
            }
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
                title={
                  isKm ? "រកមិនឃើញសារជាក្រុមដែលត្រូវគ្នាទេ" : "No matching broadcasts"
                }
                description={
                  isKm
                    ? "សូមសម្អាតពាក្យស្វែងរក ឬប្តូរតម្រងស្ថានភាព។"
                    : "Try clearing your search or switching the status tab."
                }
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
                    {isKm ? "កំណត់តម្រងឡើងវិញ" : "Reset filters"}
                  </Button>
                }
              />
            ) : !activeStore.botConnected ? (
              <EmptyState
                size="section"
                icon="share"
                title={
                  isKm ? "សូមភ្ជាប់បូត Telegram ជាមុនសិន" : "Connect your Telegram bot first"
                }
                description={
                  canManageBot
                    ? isKm
                      ? "បន្ទាប់ពីភ្ជាប់បូត Telegram ហើយអតិថិជនចុច /start អ្នកអាចផ្ញើសារតាមក្រុមគោលដៅនៅទីនេះបាន។"
                      : "Once your Telegram bot is connected and customers tap /start, you can send targeted broadcasts here."
                    : isKm
                      ? "សុំឱ្យម្ចាស់ហាងភ្ជាប់បូត Telegram ជាមុនសិន។ បន្ទាប់ពីអតិថិជនចុច /start អ្នកអាចផ្ញើសារតាមក្រុមគោលដៅនៅទីនេះបាន។"
                      : "Ask a store owner to connect your Telegram bot first. Once connected and customers tap /start, you can send targeted broadcasts here."
                }
                action={
                  canManageBot ? (
                    <Button
                      type="button"
                      mode="primary"
                      onClick={() => setConnectBotOpen(true)}
                    >
                      {isKm ? "ភ្ជាប់បូត Telegram" : "Connect Telegram bot"}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <EmptyState
                size="section"
                icon="share"
                title={isKm ? "មិនទាន់មានសារជាក្រុមទេ" : "No broadcasts sent yet"}
                description={
                  isKm
                    ? "ផ្ញើទៅកាន់អតិថិជនដែលបានចុច /start អតិថិជនទិញម្តងទៀត ឬតាមស្លាក CRM ជាក់លាក់។"
                    : "Reach customers who tapped /start, repeat buyers, or specific CRM label segments."
                }
                action={
                  canSend ? (
                    <Button
                      mode="primary"
                      iconStart={<MegaphoneIcon aria-hidden="true" />}
                      onClick={() => setCreateOpen(true)}
                    >
                      {isKm ? "បង្កើតសារជាក្រុមដំបូង" : "Create first broadcast"}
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
                        title={isKm ? statusMeta.labelKm : statusMeta.label}
                        type={statusMeta.type}
                        size="micro"
                      />
                    </div>
                    <p className="line-clamp-2 text-body-mini-regular text-text-secondary">
                      {item.messageText}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-body-micro-regular text-text-tertiary tabular-nums">
                      <span>
                        {isKm
                          ? AUDIENCE_LABELS[item.audienceMode].titleKm
                          : AUDIENCE_LABELS[item.audienceMode].title}
                      </span>
                      <span>
                        {item.sentCount}/{item.totalRecipients}{" "}
                        {isKm ? "បានផ្ញើ" : "sent"}
                        {item.failedCount > 0
                          ? ` · ${item.failedCount} ${isKm ? "បរាជ័យ" : "failed"}`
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
                    <th className="px-4 py-2.5 font-medium">
                      {isKm ? "យុទ្ធនាការ" : "Campaign"}
                    </th>
                    <th className="px-4 py-2.5 font-medium">
                      {isKm ? "អ្នកទទួល" : "Audience"}
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      {isKm ? "ការដឹកជញ្ជូន" : "Delivery"}
                    </th>
                    <th className="px-4 py-2.5 font-medium">
                      {isKm ? "ស្ថានភាព" : "Status"}
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      {isKm ? "បានបង្កើត" : "Created"}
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
                            {isKm
                              ? AUDIENCE_LABELS[item.audienceMode].titleKm
                              : AUDIENCE_LABELS[item.audienceMode].title}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                          {item.sentCount}/{item.totalRecipients}
                          {item.failedCount > 0 ? (
                            <span className="ml-1 text-body-micro-regular text-text-tertiary">
                              ({item.failedCount} {isKm ? "បរាជ័យ" : "failed"})
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge
                            title={isKm ? statusMeta.labelKm : statusMeta.label}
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
              aria-label={isKm ? "ទំព័រសារជាក្រុម" : "Broadcasts pagination"}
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
        isKm={isKm}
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
        isKm={isKm}
      />

      <ConnectTelegramBotDialog
        open={connectBotOpen}
        onOpenChange={setConnectBotOpen}
        isKm={isKm}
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
