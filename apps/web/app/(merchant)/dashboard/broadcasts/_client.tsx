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
  ExternalLinkIcon,
  MegaphoneIcon,
  PencilIcon,
  SendIcon,
  Trash2Icon,
} from "lucide-react"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Pagination } from "@workspace/ui/components/ui/pagination"
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { RadioGroup, RadioGroupItem } from "@workspace/ui/components/ui/radio-group"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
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
import { ConnectTelegramBotDialog } from "@/components/dashboard/connect-telegram-bot-dialog"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { formatTelegramHandle } from "@/components/inbox/inbox-utils"
import {
  useBroadcastDetail,
  useBroadcasts,
  useCreateBroadcast,
  useCustomerLabels,
  useDeleteBroadcast,
  usePreviewBroadcastAudience,
  useUpdateBroadcast,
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

interface CreateBroadcastFormErrors {
  title?: string
  audience?: string
  messageText?: string
  photoUrl?: string
  scheduledLocal?: string
  ctaLabel?: string
  ctaUrl?: string
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}

export function toDateTimeLocalInput(iso: string | null | undefined): string {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function validateCreateBroadcastForm(input: {
  title: string
  audienceMode: BroadcastAudienceMode
  includeLabelIds: readonly string[]
  recipientCount: number | null
  messageText: string
  maxMessageChars: number
  photoUrl: string
  scheduledLocal: string
  ctaLabel: string
  ctaUrl: string
  isKm?: boolean
  editing?: boolean
  nowMs?: number
}): CreateBroadcastFormErrors {
  const errors: CreateBroadcastFormErrors = {}
  const km = Boolean(input.isKm)
  const nowMs = input.nowMs ?? Date.now()

  if (!input.title.trim()) {
    errors.title = km ? "សូមបញ្ចូលឈ្មោះយុទ្ធនាការ។" : "Enter a campaign name."
  }

  if (input.audienceMode === "labels" && input.includeLabelIds.length === 0) {
    errors.audience = km
      ? "សូមជ្រើសរើសស្លាកអតិថិជនយ៉ាងតិច ១។"
      : "Select at least one customer label."
  } else if (input.recipientCount === 0) {
    errors.audience = km
      ? "គ្មានអតិថិជន Telegram ដែលអាចផ្ញើដល់សម្រាប់ក្រុមនេះទេ។"
      : "No reachable Telegram customers match this audience."
  }

  const trimmedMessage = input.messageText.trim()
  if (!trimmedMessage) {
    errors.messageText = km ? "សូមបញ្ចូលខ្លឹមសារសារ។" : "Enter a broadcast message."
  } else if (trimmedMessage.length > input.maxMessageChars) {
    errors.messageText = km
      ? `សារត្រូវតែមាន ${input.maxMessageChars} តួអក្សរ ឬតិចជាងនេះ។`
      : `Shorten your message to ${input.maxMessageChars} characters or fewer.`
  }

  const trimmedPhoto = input.photoUrl.trim()
  if (trimmedPhoto && !isValidHttpUrl(trimmedPhoto)) {
    errors.photoUrl = km
      ? "សូមបញ្ចូលតំណ http:// ឬ https:// ដែលត្រឹមត្រូវ។"
      : "Enter a valid http:// or https:// URL."
  }

  const trimmedScheduled = input.scheduledLocal.trim()
  if (!trimmedScheduled) {
    if (input.editing) {
      errors.scheduledLocal = km
        ? "សូមជ្រើសរើសកាលបរិច្ឆេទ និងម៉ោងផ្ញើនាពេលអនាគត។"
        : "Choose a future date and time for this scheduled broadcast."
    }
  } else {
    const parsed = new Date(trimmedScheduled)
    if (Number.isNaN(parsed.getTime())) {
      errors.scheduledLocal = km
        ? "សូមជ្រើសរើសកាលបរិច្ឆេទ និងម៉ោងដែលត្រឹមត្រូវ។"
        : "Enter a valid date and time."
    } else if (input.editing && parsed.getTime() <= nowMs + 10_000) {
      errors.scheduledLocal = km
        ? "ម៉ោងកំណត់ផ្ញើត្រូវតែនៅពេលអនាគត។"
        : "Scheduled time must be in the future."
    }
  }

  const trimmedCtaLabel = input.ctaLabel.trim()
  const trimmedCtaUrl = input.ctaUrl.trim()
  if (trimmedCtaUrl && !trimmedCtaLabel) {
    errors.ctaLabel = km
      ? "សូមបញ្ចូលអក្សរលើប៊ូតុង។"
      : "Enter a button label."
  }
  if (trimmedCtaLabel && !trimmedCtaUrl) {
    errors.ctaUrl = km ? "សូមបញ្ចូលតំណភ្ជាប់ប៊ូតុង។" : "Enter a button URL."
  } else if (trimmedCtaUrl && !isValidHttpUrl(trimmedCtaUrl)) {
    errors.ctaUrl = km
      ? "សូមបញ្ចូលតំណ http:// ឬ https:// ដែលត្រឹមត្រូវ។"
      : "Enter a valid http:// or https:// URL."
  }

  return errors
}

export function CreateBroadcastDialog({
  storeId,
  botUsername,
  labels,
  open,
  onOpenChange,
  onCreated,
  editingBroadcast = null,
  onUpdated,
  impersonationSessionId,
  isKm = false,
  disablePortal = false,
}: {
  storeId: string
  botUsername: string
  labels: readonly CustomerLabelDto[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (createdId: string) => void
  editingBroadcast?: BroadcastDto | null
  onUpdated?: (updated: BroadcastDto) => void
  impersonationSessionId?: string
  isKm?: boolean
  disablePortal?: boolean
}) {
  const isEditing = Boolean(editingBroadcast)
  const formId = React.useId()
  const titleId = React.useId()
  const audienceHeadingId = React.useId()
  const messageId = React.useId()
  const photoUrlId = React.useId()
  const scheduledId = React.useId()
  const ctaLabelId = React.useId()
  const ctaUrlId = React.useId()

  const previewAudience = usePreviewBroadcastAudience(storeId)
  const createBroadcast = useCreateBroadcast(storeId)
  const updateBroadcast = useUpdateBroadcast(storeId)
  const uploadMedia = useUploadBroadcastMedia(storeId)
  const isPending = createBroadcast.pending || updateBroadcast.pending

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
  const [fieldErrors, setFieldErrors] = React.useState<CreateBroadcastFormErrors>({})
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const titleInputRef = React.useRef<HTMLInputElement | null>(null)
  const messageInputRef = React.useRef<HTMLTextAreaElement | null>(null)
  const photoUrlInputRef = React.useRef<HTMLInputElement | null>(null)
  const scheduledInputRef = React.useRef<HTMLInputElement | null>(null)
  const ctaLabelInputRef = React.useRef<HTMLInputElement | null>(null)
  const ctaUrlInputRef = React.useRef<HTMLInputElement | null>(null)
  const audienceGroupRef = React.useRef<HTMLDivElement | null>(null)

  const previewRef = React.useRef(previewAudience.mutate)
  React.useEffect(() => {
    previewRef.current = previewAudience.mutate
  }, [previewAudience.mutate])

  const includeKey = includeLabelIds.join(",")
  const excludeKey = excludeLabelIds.join(",")
  const effectiveRecipientCount =
    audienceMode === "labels" && includeLabelIds.length === 0
      ? 0
      : recipientCount

  React.useEffect(() => {
    if (!open || !storeId) return
    if (audienceMode === "labels" && includeLabelIds.length === 0) {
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

  const resetForm = React.useCallback(() => {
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
    setFieldErrors({})
  }, [])

  React.useEffect(() => {
    if (!open) return
    if (editingBroadcast) {
      setTitle(editingBroadcast.title)
      setAudienceMode(editingBroadcast.audienceMode)
      setIncludeLabelIds([...editingBroadcast.includeLabelIds])
      setExcludeLabelIds([...editingBroadcast.excludeLabelIds])
      setMessageText(editingBroadcast.messageText)
      setPhotoUrl(editingBroadcast.photoUrl ?? "")
      setAttachmentObjectKey(editingBroadcast.attachmentObjectKey ?? null)
      setScheduledLocal(toDateTimeLocalInput(editingBroadcast.scheduledAt))
      setCtaLabel(editingBroadcast.ctaLabel ?? "")
      setCtaUrl(editingBroadcast.ctaUrl ?? "")
      setRecipientCount(editingBroadcast.totalRecipients)
      setFieldErrors({})
      setConfirmOpen(false)
    } else {
      resetForm()
      setConfirmOpen(false)
    }
  }, [open, editingBroadcast, resetForm])

  const toggleId = (list: string[], id: string): string[] =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id]

  const cleanBot = botUsername.trim().replace(/^@+/, "")
  const hasPhoto = Boolean(photoUrl.trim() || attachmentObjectKey)
  const maxMessageChars = hasPhoto ? 1000 : 2000
  const scheduledIso = React.useMemo(() => {
    if (!scheduledLocal.trim()) return null
    const d = new Date(scheduledLocal)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }, [scheduledLocal])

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

  const handleSaveEdit = async () => {
    if (!editingBroadcast || isPending || !scheduledIso) return
    const res = await updateBroadcast.mutate({
      broadcastId: editingBroadcast.id,
      body: {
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
      },
      impersonationSessionId,
    })
    if (!res.ok) {
      toast.error({
        heading: isKm
          ? "មិនអាចកែសម្រួលសារបានទេ"
          : "Could not update broadcast",
        description: res.message,
      })
      return
    }
    toast.success({
      heading: isKm ? "បានរក្សាទុកការផ្លាស់ប្តូរ" : "Broadcast updated",
      description: isKm
        ? `នឹងផ្ញើទៅអតិថិជន ${res.data.totalRecipients} នាក់ នៅថ្ងៃ ${formatDateTime(res.data.scheduledAt)}។`
        : `Scheduled for ${res.data.totalRecipients} customers at ${formatDateTime(res.data.scheduledAt)}.`,
    })
    onOpenChange(false)
    onUpdated?.(res.data)
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isPending) return
    const nextErrors = validateCreateBroadcastForm({
      title,
      audienceMode,
      includeLabelIds,
      recipientCount: effectiveRecipientCount,
      messageText,
      maxMessageChars,
      photoUrl,
      scheduledLocal,
      ctaLabel,
      ctaUrl,
      isKm,
      editing: isEditing,
    })
    setFieldErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.title) {
        titleInputRef.current?.focus()
      } else if (nextErrors.audience) {
        audienceGroupRef.current
          ?.querySelector<HTMLElement>('[role="radio"]')
          ?.focus()
      } else if (nextErrors.messageText) {
        messageInputRef.current?.focus()
      } else if (nextErrors.photoUrl) {
        photoUrlInputRef.current?.focus()
      } else if (nextErrors.scheduledLocal) {
        scheduledInputRef.current?.focus()
      } else if (nextErrors.ctaLabel) {
        ctaLabelInputRef.current?.focus()
      } else if (nextErrors.ctaUrl) {
        ctaUrlInputRef.current?.focus()
      }
      return
    }
    if (isEditing) {
      void handleSaveEdit()
      return
    }
    setConfirmOpen(true)
  }

  const handleConfirmSend = async () => {
    if (isPending || isEditing) return
    const nextErrors = validateCreateBroadcastForm({
      title,
      audienceMode,
      includeLabelIds,
      recipientCount: effectiveRecipientCount,
      messageText,
      maxMessageChars,
      photoUrl,
      scheduledLocal,
      ctaLabel,
      ctaUrl,
      isKm,
    })
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      setConfirmOpen(false)
      return
    }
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
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!isPending) onOpenChange(nextOpen)
        }}
      >
        <Dialog.Content
          variant="structured"
          size="lg"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
          disablePortal={disablePortal}
          onOpenAutoFocus={(event) => {
            if (titleInputRef.current) {
              event.preventDefault()
              titleInputRef.current.focus()
            }
          }}
          onEscapeKeyDown={(event) => {
            if (isPending) event.preventDefault()
          }}
          onInteractOutside={(event) => {
            if (isPending) event.preventDefault()
          }}
        >
          <Dialog.Header divider className="flex-row items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <Dialog.Title>
                <span className={isKm ? "leading-relaxed" : undefined}>
                  {isEditing
                    ? isKm
                      ? "កែសម្រួលសារដែលបានកំណត់ពេល"
                      : "Edit scheduled broadcast"
                    : isKm
                      ? "ផ្ញើសារជាក្រុមថ្មី"
                      : "New Telegram broadcast"}
                </span>
              </Dialog.Title>
              <Dialog.Description>
                <span className={isKm ? "leading-relaxed" : undefined}>
                  {isEditing
                    ? isKm
                      ? "កែសម្រួលខ្លឹមសារ ក្រុមអ្នកទទួល ឬម៉ោងផ្ញើ មុនពេលប្រព័ន្ធចាប់ផ្តើមផ្ញើ។"
                      : "Update message, audience, or schedule before delivery starts."
                    : isKm
                      ? "ផ្ញើតាមបូតហាងរបស់អ្នក (អតិបរមា 25 សារ/វិនាទី)។"
                      : "Sent through your store bot (up to 25 messages/sec)."}
                </span>
              </Dialog.Description>
            </div>
            <Dialog.CloseButton
              aria-label={isKm ? "បិទប្រអប់ផ្ញើសារ" : "Close broadcast dialog"}
              disabled={isPending}
            />
          </Dialog.Header>

          <form
            id={formId}
            noValidate
            onSubmit={handleSubmit}
            className="flex min-h-0 flex-1 flex-col"
          >
            <Dialog.Body>
              <div className="@container flex flex-col gap-6">
              {/* Group 1: Campaign identity & audience */}
              <section className="flex flex-col gap-4">
                <Input
                  ref={titleInputRef}
                  id={titleId}
                  name="title"
                  label={isKm ? "ឈ្មោះយុទ្ធនាការ" : "Campaign name"}
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value)
                    if (fieldErrors.title) {
                      setFieldErrors((prev) => ({ ...prev, title: undefined }))
                    }
                  }}
                  placeholder={
                    isKm
                      ? "ឧ. ប្រូម៉ូសិនចុងសប្តាហ៍"
                      : "e.g. Weekend flash restock"
                  }
                  maxLength={80}
                  required
                  error={Boolean(fieldErrors.title)}
                  errorMessage={fieldErrors.title}
                  reserveFeedbackSpace
                />

                <div className="flex flex-col gap-2">
                  <span
                    id={audienceHeadingId}
                    className="text-body-small-medium text-text-primary"
                  >
                    {isKm ? "ក្រុមអ្នកទទួលគោលដៅ" : "Target audience"}
                  </span>
                  <RadioGroup
                    ref={audienceGroupRef}
                    value={audienceMode}
                    onValueChange={(next) => {
                      setAudienceMode(next as BroadcastAudienceMode)
                      if (fieldErrors.audience) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          audience: undefined,
                        }))
                      }
                    }}
                    aria-labelledby={audienceHeadingId}
                    className="grid grid-cols-1 gap-2.5 @md:grid-cols-2"
                  >
                    {(
                      Object.keys(AUDIENCE_LABELS) as BroadcastAudienceMode[]
                    ).map((mode) => {
                      const selected = audienceMode === mode
                      const info = AUDIENCE_LABELS[mode]
                      return (
                        <RadioGroupItem
                          key={mode}
                          value={mode}
                          disablePadding
                          disableHover
                          radioClassName="sr-only"
                          childrenWrapperClassName="flex-col items-start gap-0.5 w-full"
                          className={cn(
                            "flex h-auto w-full min-w-0 cursor-pointer flex-col items-start rounded-lg border p-3 text-start transition-none",
                            selected
                              ? "border-fill-secondary bg-control-selected text-text-primary"
                              : "border-border-gray bg-bg-primary hover:bg-control-hover"
                          )}
                        >
                          <span
                            className={cn(
                              "text-body-small-medium text-text-primary",
                              isKm && "leading-relaxed"
                            )}
                          >
                            {isKm ? info.titleKm : info.title}
                          </span>
                          <span
                            className={cn(
                              "text-body-micro-regular text-text-tertiary",
                              isKm && "leading-relaxed"
                            )}
                          >
                            {isKm ? info.descriptionKm : info.description}
                          </span>
                        </RadioGroupItem>
                      )
                    })}
                  </RadioGroup>
                </div>

                {labels.length > 0 ? (
                  <div className="flex flex-col gap-3 rounded-xl bg-bg-secondary p-4">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-body-mini-medium text-text-secondary">
                          {isKm ? "រួមបញ្ចូលស្លាក" : "Include labels"}
                        </span>
                        <span className="text-body-mini-regular text-text-tertiary">
                          {audienceMode === "labels"
                            ? isKm
                              ? "ចាំបាច់"
                              : "Required"
                            : isKm
                              ? "ស្រេចចិត្ត"
                              : "Optional"}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {labels.map((label) => {
                          const active = includeLabelIds.includes(label.id)
                          return (
                            <button
                              key={label.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                setIncludeLabelIds((prev) =>
                                  toggleId(prev, label.id)
                                )
                                setExcludeLabelIds((prev) =>
                                  prev.filter((item) => item !== label.id)
                                )
                                if (fieldErrors.audience) {
                                  setFieldErrors((prev) => ({
                                    ...prev,
                                    audience: undefined,
                                  }))
                                }
                              }}
                              className="cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Tag
                                className={cn(
                                  "min-h-6 px-2.5 py-0.5 text-body-mini-medium transition-none",
                                  active
                                    ? "border border-transparent bg-fill-primary text-text-inverse hover:bg-fill-primary-hover"
                                    : "border border-border-gray bg-control-bg text-text-secondary hover:bg-control-hover hover:text-text-primary"
                                )}
                              >
                                {label.name}
                              </Tag>
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-body-mini-medium text-text-secondary">
                          {isKm ? "ដកចេញស្លាក" : "Exclude labels"}
                        </span>
                        <span className="text-body-mini-regular text-text-tertiary">
                          {isKm ? "ស្រេចចិត្ត" : "Optional"}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {labels.map((label) => {
                          const active = excludeLabelIds.includes(label.id)
                          return (
                            <button
                              key={label.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                setExcludeLabelIds((prev) =>
                                  toggleId(prev, label.id)
                                )
                                setIncludeLabelIds((prev) =>
                                  prev.filter((item) => item !== label.id)
                                )
                                if (fieldErrors.audience) {
                                  setFieldErrors((prev) => ({
                                    ...prev,
                                    audience: undefined,
                                  }))
                                }
                              }}
                              className="cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Tag
                                className={cn(
                                  "min-h-6 px-2.5 py-0.5 text-body-mini-medium transition-none",
                                  active
                                    ? "border border-transparent bg-fill-primary text-text-inverse hover:bg-fill-primary-hover"
                                    : "border border-border-gray bg-control-bg text-text-secondary hover:bg-control-hover hover:text-text-primary"
                                )}
                              >
                                {label.name}
                              </Tag>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-bg-secondary px-3.5 py-2.5">
                    <span className="min-w-0 text-body-small-regular text-text-secondary">
                      {isKm ? "អ្នកទទួល Telegram ដែលអាចផ្ញើដល់" : "Reachable Telegram audience"}
                    </span>
                    <span className="min-w-20 shrink-0 text-right text-body-small-medium text-text-primary tabular-nums">
                      {previewAudience.pending && effectiveRecipientCount === null
                        ? isKm
                          ? "កំពុងគណនា…"
                          : "Calculating…"
                        : effectiveRecipientCount === null
                          ? "—"
                          : isKm
                            ? `${effectiveRecipientCount} អតិថិជន`
                            : `${effectiveRecipientCount} ${effectiveRecipientCount === 1 ? "customer" : "customers"}`}
                    </span>
                  </div>
                  {fieldErrors.audience ? (
                    <span
                      role="alert"
                      className="text-body-small-medium text-red-emphasis"
                    >
                      {fieldErrors.audience}
                    </span>
                  ) : null}
                </div>
              </section>

              {/* Group 2: Message & media */}
              <section className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor={messageId}
                      className="text-body-small-medium text-text-primary select-none"
                    >
                      {isKm ? "ខ្លឹមសារសារ" : "Message"}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        mode="secondary"
                        size="micro"
                        iconStart="sparkles"
                        onClick={() => {
                          setMessageText((prev) =>
                            prev
                              ? `${prev} {{first_name}}`
                              : "Hi {{first_name}}, "
                          )
                          if (fieldErrors.messageText) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              messageText: undefined,
                            }))
                          }
                        }}
                      >
                        {isKm ? "បញ្ចូល" : "Insert"} {"{{first_name}}"}
                      </Button>
                      <span className="min-w-16 text-right text-body-micro-regular text-text-tertiary tabular-nums">
                        {messageText.length}/{maxMessageChars}
                      </span>
                    </div>
                  </div>
                  <Textarea
                    ref={messageInputRef}
                    id={messageId}
                    name="messageText"
                    value={messageText}
                    onChange={(event) => {
                      setMessageText(event.target.value)
                      if (fieldErrors.messageText) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          messageText: undefined,
                        }))
                      }
                    }}
                    placeholder={
                      isKm
                        ? "សរសេរសេចក្តីជូនដំណឹង ឬប្រូម៉ូសិនរបស់អ្នក…"
                        : "Write your announcement or promo…"
                    }
                    rows={4}
                    maxLength={maxMessageChars}
                    required
                    error={Boolean(fieldErrors.messageText)}
                    errorMessage={fieldErrors.messageText}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    tabIndex={-1}
                    aria-hidden="true"
                    className="hidden"
                    onChange={(e) => void handleImageSelected(e)}
                  />
                  <Input
                    ref={photoUrlInputRef}
                    id={photoUrlId}
                    name="photoUrl"
                    type="url"
                    label={isKm ? "រូបភាព" : "Photo"}
                    endLabel={
                      <Button
                        type="button"
                        mode="secondary"
                        size="micro"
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
                    }
                    value={photoUrl}
                    onChange={(event) => {
                      setPhotoUrl(event.target.value)
                      if (fieldErrors.photoUrl) {
                        setFieldErrors((prev) => ({ ...prev, photoUrl: undefined }))
                      }
                    }}
                    placeholder="https://example.com/promo.jpg"
                    hint={
                      isKm
                        ? "បញ្ចូលរូបភាព ឬដាក់តំណ HTTPS (ស្រេចចិត្ត)។"
                        : "Optional — upload an image or paste an HTTPS URL."
                    }
                    error={Boolean(fieldErrors.photoUrl)}
                    errorMessage={fieldErrors.photoUrl}
                    reserveFeedbackSpace
                  />
                  {attachmentObjectKey ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 break-all font-mono text-body-micro-regular text-text-secondary">
                        {isKm ? "បានបញ្ចូល៖" : "Uploaded:"} {attachmentObjectKey}
                      </span>
                      <Button
                        type="button"
                        mode="ghost"
                        size="micro"
                        onClick={() => setAttachmentObjectKey(null)}
                      >
                        {isKm ? "ដកចេញ" : "Remove"}
                      </Button>
                    </div>
                  ) : null}
                </div>
              </section>

              {/* Group 3: Schedule & CTA link */}
              <section className="grid grid-cols-1 items-start gap-3 @md:grid-cols-2">
                <Input
                  ref={scheduledInputRef}
                  id={scheduledId}
                  name="scheduledAt"
                  type="datetime-local"
                  label={isKm ? "កំណត់ពេលផ្ញើ" : "Schedule send"}
                  endLabel={
                    isEditing
                      ? isKm
                        ? "ចាំបាច់"
                        : "Required"
                      : isKm
                        ? "ស្រេចចិត្ត"
                        : "Optional"
                  }
                  required={isEditing}
                  hint={
                    isEditing
                      ? isKm
                        ? "ជ្រើសរើសម៉ោងនាពេលអនាគតសម្រាប់សារដែលបានកំណត់ពេលនេះ។"
                        : "Pick a future time for this scheduled broadcast."
                      : isKm
                        ? "ទុកទទេដើម្បីផ្ញើភ្លាមៗ។"
                        : "Leave empty to send immediately."
                  }
                  value={scheduledLocal}
                  onChange={(event) => {
                    setScheduledLocal(event.target.value)
                    if (fieldErrors.scheduledLocal) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        scheduledLocal: undefined,
                      }))
                    }
                  }}
                  error={Boolean(fieldErrors.scheduledLocal)}
                  errorMessage={fieldErrors.scheduledLocal}
                  reserveFeedbackSpace
                  className="@md:col-span-2"
                />

                <Input
                  ref={ctaLabelInputRef}
                  id={ctaLabelId}
                  name="ctaLabel"
                  label={isKm ? "អក្សរលើប៊ូតុង CTA" : "CTA button label"}
                  endLabel={isKm ? "ស្រេចចិត្ត" : "Optional"}
                  value={ctaLabel}
                  onChange={(event) => {
                    setCtaLabel(event.target.value)
                    if (fieldErrors.ctaLabel) {
                      setFieldErrors((prev) => ({ ...prev, ctaLabel: undefined }))
                    }
                  }}
                  placeholder={isKm ? "ឧ. បើកហាង" : "e.g. Open shop"}
                  maxLength={48}
                  error={Boolean(fieldErrors.ctaLabel)}
                  errorMessage={fieldErrors.ctaLabel}
                  reserveFeedbackSpace
                />

                <Input
                  ref={ctaUrlInputRef}
                  id={ctaUrlId}
                  name="ctaUrl"
                  type="url"
                  label={isKm ? "តំណភ្ជាប់ប៊ូតុង CTA" : "CTA button URL"}
                  endLabel={
                    cleanBot ? (
                      <Button
                        type="button"
                        mode="ghost"
                        size="micro"
                        onClick={() => {
                          if (!ctaLabel.trim()) {
                            setCtaLabel(isKm ? "បើកហាង" : "Open shop")
                          }
                          setCtaUrl(`https://t.me/${cleanBot}`)
                          setFieldErrors((prev) => ({
                            ...prev,
                            ctaLabel: undefined,
                            ctaUrl: undefined,
                          }))
                        }}
                      >
                        {isKm ? "ប្រើតំណបូត" : "Use bot link"}
                      </Button>
                    ) : (
                      isKm ? "ស្រេចចិត្ត" : "Optional"
                    )
                  }
                  value={ctaUrl}
                  onChange={(event) => {
                    setCtaUrl(event.target.value)
                    if (fieldErrors.ctaUrl) {
                      setFieldErrors((prev) => ({ ...prev, ctaUrl: undefined }))
                    }
                  }}
                  placeholder="https://t.me/your_bot"
                  error={Boolean(fieldErrors.ctaUrl)}
                  errorMessage={fieldErrors.ctaUrl}
                  reserveFeedbackSpace
                />
              </section>

              {/* Group 4: Preview */}
              <section className="flex flex-col gap-2">
                <span className="text-body-mini-medium text-text-secondary">
                  {isKm ? "មើលជាមុន" : "Preview"}
                </span>
                <div className="flex min-w-0 flex-col gap-2 rounded-xl bg-bg-secondary p-4">
                  {hasPhoto ? (
                    <span className="min-w-0 break-all font-mono text-body-micro-regular text-text-tertiary">
                      {isKm ? "រូបភាព៖" : "Photo:"}{" "}
                      {photoUrl.trim() || attachmentObjectKey}
                    </span>
                  ) : null}
                  <p className="min-w-0 wrap-break-word whitespace-pre-wrap text-body-small-regular text-text-primary">
                    {previewBubble}
                  </p>
                  {ctaLabel.trim() && ctaUrl.trim() ? (
                    <div className="inline-flex w-fit max-w-full min-w-0 items-center gap-1.5 rounded-md border border-border-gray bg-bg-primary px-2.5 py-1 text-body-mini-medium text-text-primary">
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
            </Dialog.Body>
          </form>

          <Dialog.Footer divider className="flex-wrap">
            <Button
              type="button"
              mode="ghost"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
            >
              {isKm ? "បោះបង់" : "Cancel"}
            </Button>
            <Button
              type="submit"
              form={formId}
              mode="primary"
              loading={{ isLoading: isPending }}
              iconStart={
                isEditing ? undefined : <SendIcon aria-hidden="true" />
              }
            >
              {isEditing
                ? isKm
                  ? "រក្សាទុកការផ្លាស់ប្តូរ"
                  : "Save changes"
                : scheduledIso
                  ? isKm
                    ? "កំណត់ពេលផ្ញើ"
                    : "Schedule broadcast"
                  : isKm
                    ? "ផ្ញើសារ"
                    : "Send broadcast"}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        overlayZIndex="drawer"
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
            ? effectiveRecipientCount === null
              ? isKm
                ? `សារនឹងត្រូវកំណត់ពេលផ្ញើនៅថ្ងៃ ${formatDateTime(scheduledIso)}។`
                : `This will schedule messages for ${formatDateTime(scheduledIso)}.`
              : isKm
                ? `សារនឹងត្រូវកំណត់ពេលផ្ញើទៅអតិថិជន ${effectiveRecipientCount} នាក់ នៅថ្ងៃ ${formatDateTime(scheduledIso)}។`
                : `This will schedule messages to ${effectiveRecipientCount} ${effectiveRecipientCount === 1 ? "customer" : "customers"} for ${formatDateTime(scheduledIso)}.`
            : effectiveRecipientCount === null
              ? isKm
                ? "សារនឹងត្រូវផ្ញើទៅអតិថិជន Telegram ដែលត្រូវគ្នា។"
                : "This will queue messages to matching active Telegram customers."
              : isKm
                ? `សារនឹងត្រូវផ្ញើទៅអតិថិជន Telegram សកម្មចំនួន ${effectiveRecipientCount} នាក់។`
                : `This will queue messages to ${effectiveRecipientCount} active Telegram ${effectiveRecipientCount === 1 ? "customer" : "customers"}.`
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
  canSend,
  onEdit,
  onDeleted,
  impersonationSessionId,
  isKm = false,
}: {
  storeId: string
  broadcastId: string | undefined
  initialBroadcast: BroadcastDto | null
  open: boolean
  onOpenChange: (open: boolean) => void
  canSend: boolean
  onEdit: (broadcast: BroadcastDto) => void
  onDeleted: (broadcastId: string) => void
  impersonationSessionId?: string
  isKm?: boolean
}) {
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false)
  const deleteBroadcast = useDeleteBroadcast(storeId)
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
  const canModifyScheduled = Boolean(
    canSend && broadcast?.status === "scheduled"
  )

  React.useEffect(() => {
    if (!open) setDeleteConfirmOpen(false)
  }, [open])

  const handleConfirmDelete = async () => {
    if (!broadcast || deleteBroadcast.pending) return
    const res = await deleteBroadcast.mutate({
      broadcastId: broadcast.id,
      impersonationSessionId,
    })
    setDeleteConfirmOpen(false)
    if (!res.ok) {
      toast.error({
        heading: isKm
          ? "មិនអាចលុបសារដែលបានកំណត់ពេលបានទេ"
          : "Could not delete broadcast",
        description: res.message,
      })
      return
    }
    toast.success({
      heading: isKm
        ? "បានលុបសារដែលបានកំណត់ពេល"
        : "Scheduled broadcast deleted",
    })
    onDeleted(broadcast.id)
  }

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(nextOpen) => {
          if (!deleteBroadcast.pending) onOpenChange(nextOpen)
        }}
      >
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
                ? broadcast.status === "scheduled" && broadcast.scheduledAt
                  ? isKm
                    ? `${AUDIENCE_LABELS[broadcast.audienceMode].titleKm} · កំណត់ផ្ញើ ${formatDateTime(broadcast.scheduledAt)}`
                    : `${AUDIENCE_LABELS[broadcast.audienceMode].title} · Scheduled for ${formatDateTime(broadcast.scheduledAt)}`
                  : isKm
                    ? `${AUDIENCE_LABELS[broadcast.audienceMode].titleKm} · បានបង្កើត ${formatDateTime(broadcast.createdAt)}`
                    : `${AUDIENCE_LABELS[broadcast.audienceMode].title} · Created ${formatDateTime(broadcast.createdAt)}`
                : ""}
            </SheetDescription>
            {canModifyScheduled && broadcast ? (
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <Button
                  type="button"
                  mode="secondary"
                  size="small"
                  iconStart={
                    <PencilIcon aria-hidden="true" className="size-4" />
                  }
                  disabled={deleteBroadcast.pending}
                  onClick={() => onEdit(broadcast)}
                >
                  {isKm ? "កែសម្រួល" : "Edit"}
                </Button>
                <Button
                  type="button"
                  mode="ghost"
                  size="small"
                  iconStart={
                    <Trash2Icon aria-hidden="true" className="size-4" />
                  }
                  disabled={deleteBroadcast.pending}
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  {isKm ? "លុប" : "Delete"}
                </Button>
              </div>
            ) : null}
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

      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        variant="destructive"
        overlayZIndex="drawer"
        title={
          isKm
            ? "លុបសារដែលបានកំណត់ពេល?"
            : "Delete scheduled broadcast?"
        }
        description={
          broadcast
            ? isKm
              ? `"${broadcast.title}" នឹងត្រូវលុបចោល មុនពេលប្រព័ន្ធផ្ញើទៅអតិថិជន ${broadcast.totalRecipients} នាក់។`
              : `"${broadcast.title}" will be canceled and removed before delivery starts.`
            : ""
        }
        confirmText={isKm ? "លុបសារ" : "Delete broadcast"}
        cancelText={isKm ? "ត្រឡប់ក្រោយ" : "Back"}
        isLoading={deleteBroadcast.pending}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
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
  const [editingBroadcast, setEditingBroadcast] =
    React.useState<BroadcastDto | null>(null)

  const createOpen =
    searchParams.get("create") === "1" && canSend && activeStore.botConnected
  const dialogOpen = Boolean(editingBroadcast) || createOpen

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
                    className="flex w-full flex-col gap-2 p-3.5 text-left transition-none hover:bg-brand-tint-subtle"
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
                        className="relative transition-none hover:bg-brand-tint-subtle"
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

      <CreateBroadcastDialog
        storeId={activeStore.id}
        botUsername={activeStore.botUsername}
        labels={storeLabels}
        open={dialogOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            if (editingBroadcast) {
              setEditingBroadcast(null)
            } else {
              setCreateOpen(false)
            }
          } else {
            setCreateOpen(true)
          }
        }}
        onCreated={(id) => setSelectedId(id)}
        editingBroadcast={editingBroadcast}
        onUpdated={(updated) => {
          setSelectedBroadcast(updated)
          setSelectedId(updated.id)
        }}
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
        canSend={canSend}
        onEdit={(broadcast) => {
          setSelectedId(null)
          setSelectedBroadcast(null)
          setEditingBroadcast(broadcast)
        }}
        onDeleted={(deletedId) => {
          if (selectedId === deletedId) {
            setSelectedId(null)
            setSelectedBroadcast(null)
          }
          if (editingBroadcast?.id === deletedId) {
            setEditingBroadcast(null)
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
