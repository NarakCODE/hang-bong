"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import type {
  BroadcastAudienceMode,
  BroadcastDto,
  CustomerLabelDto,
} from "@hangbong/contracts"
import {
  ArrowLeftIcon,
  ExternalLinkIcon,
  SendIcon,
  Trash2Icon,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Input } from "@workspace/ui/components/ui/input"
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { RadioGroup, RadioGroupItem } from "@workspace/ui/components/ui/radio-group"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  AUDIENCE_LABELS,
  STATUS_BADGE,
  formatBroadcastDateTime,
  formatBroadcastNumber,
  formatCustomerCount,
  toDateTimeLocalInput,
  validateBroadcastForm,
  type BroadcastFormErrors,
} from "@/components/dashboard/broadcast-shared"
import {
  useCreateBroadcast,
  useDeleteBroadcast,
  usePreviewBroadcastAudience,
  useUpdateBroadcast,
  useUploadBroadcastMedia,
} from "@/hooks"
import { cn } from "@/lib/utils"

export interface BroadcastFormPageProps {
  mode: "create" | "edit"
  storeId: string
  botUsername: string
  labels: readonly CustomerLabelDto[]
  broadcast?: BroadcastDto | null
  impersonationSessionId?: string
  isKm?: boolean
}

export function BroadcastFormPage({
  mode,
  storeId,
  botUsername,
  labels,
  broadcast = null,
  impersonationSessionId,
  isKm = false,
}: BroadcastFormPageProps) {
  const router = useRouter()
  const isEditing = mode === "edit" && Boolean(broadcast)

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
  const deleteBroadcast = useDeleteBroadcast(storeId)
  const uploadMedia = useUploadBroadcastMedia(storeId)
  const isPending =
    createBroadcast.pending || updateBroadcast.pending || deleteBroadcast.pending

  const [title, setTitle] = React.useState(() => broadcast?.title ?? "")
  const [audienceMode, setAudienceMode] = React.useState<BroadcastAudienceMode>(
    () => broadcast?.audienceMode ?? "all_telegram"
  )
  const [includeLabelIds, setIncludeLabelIds] = React.useState<string[]>(() =>
    broadcast ? [...broadcast.includeLabelIds] : []
  )
  const [excludeLabelIds, setExcludeLabelIds] = React.useState<string[]>(() =>
    broadcast ? [...broadcast.excludeLabelIds] : []
  )
  const [messageText, setMessageText] = React.useState(
    () => broadcast?.messageText ?? ""
  )
  const [photoUrl, setPhotoUrl] = React.useState(
    () => broadcast?.photoUrl ?? ""
  )
  const [attachmentObjectKey, setAttachmentObjectKey] = React.useState<
    string | null
  >(() => broadcast?.attachmentObjectKey ?? null)
  const [scheduledLocal, setScheduledLocal] = React.useState(() =>
    broadcast ? toDateTimeLocalInput(broadcast.scheduledAt) : ""
  )
  const [ctaLabel, setCtaLabel] = React.useState(
    () => broadcast?.ctaLabel ?? ""
  )
  const [ctaUrl, setCtaUrl] = React.useState(() => broadcast?.ctaUrl ?? "")
  const [recipientCount, setRecipientCount] = React.useState<number | null>(
    () => (broadcast ? broadcast.totalRecipients : null)
  )
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false)
  const [fieldErrors, setFieldErrors] = React.useState<BroadcastFormErrors>({})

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
    if (!storeId) return
    if (audienceMode === "labels" && includeLabelIds.length === 0) return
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
    excludeLabelIds,
    impersonationSessionId,
    includeKey,
    includeLabelIds,
    storeId,
  ])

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
      toast.warning({
        heading: isKm
          ? "ជ្រើសរើសរូបភាពទំហំ 5 MB ឬតូចជាងនេះ"
          : "Choose an image 5 MB or smaller",
      })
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
    toast.success({
      heading: isKm ? "បានបញ្ចូលរូបភាព" : "Image uploaded",
    })
  }

  const focusFirstError = (nextErrors: BroadcastFormErrors) => {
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
  }

  const handleSaveEdit = async () => {
    if (!broadcast || isPending || !scheduledIso) return
    const res = await updateBroadcast.mutate({
      broadcastId: broadcast.id,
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
        heading: isKm ? "មិនបានរក្សាទុកការផ្លាស់ប្តូរ" : "Changes not saved",
        description: res.message,
      })
      return
    }
    toast.success({
      heading: isKm ? "បានរក្សាទុកការផ្លាស់ប្តូរ" : "Changes saved",
      description: isKm
        ? `កំណត់ផ្ញើ ${formatBroadcastDateTime(res.data.scheduledAt, true)} · ${formatCustomerCount(res.data.totalRecipients, true)}`
        : `Scheduled for ${formatBroadcastDateTime(res.data.scheduledAt)} · ${formatCustomerCount(res.data.totalRecipients)}`,
    })
    router.push("/dashboard/broadcasts")
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isPending) return
    const nextErrors = validateBroadcastForm({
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
      focusFirstError(nextErrors)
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
    const nextErrors = validateBroadcastForm({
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
      focusFirstError(nextErrors)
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
        heading: isKm ? "មិនបានផ្ញើសារជាក្រុម" : "Broadcast not sent",
        description: res.message,
      })
      return
    }
    toast.success({
      heading:
        res.data.status === "scheduled"
          ? isKm
            ? "បានកំណត់ពេលផ្ញើ"
            : "Broadcast scheduled"
          : isKm
            ? "បានដាក់ក្នុងជួរផ្ញើ"
            : "Broadcast queued",
      description:
        res.data.status === "scheduled"
          ? isKm
            ? `កំណត់ផ្ញើ ${formatBroadcastDateTime(res.data.scheduledAt, true)} · ${formatCustomerCount(res.data.totalRecipients, true)}`
            : `Scheduled for ${formatBroadcastDateTime(res.data.scheduledAt)} · ${formatCustomerCount(res.data.totalRecipients)}`
          : isKm
            ? `កំពុងផ្ញើទៅ ${formatCustomerCount(res.data.totalRecipients, true)} តាម Telegram`
            : `Sending to ${formatCustomerCount(res.data.totalRecipients)} on Telegram`,
    })
    router.push("/dashboard/broadcasts")
  }

  const handleConfirmDelete = async () => {
    if (!broadcast || deleteBroadcast.pending) return
    const res = await deleteBroadcast.mutate({
      broadcastId: broadcast.id,
      impersonationSessionId,
    })
    setDeleteConfirmOpen(false)
    if (!res.ok) {
      toast.error({
        heading: isKm ? "មិនបានលុបសារជាក្រុម" : "Broadcast not deleted",
        description: res.message,
      })
      return
    }
    toast.success({
      heading: isKm ? "បានលុបសារជាក្រុម" : "Broadcast deleted",
    })
    router.push("/dashboard/broadcasts")
  }

  const displayTitle = title.trim() || (isKm ? "សារជាក្រុមនេះ" : "this broadcast")
  const previewBubble = messageText.trim()
    ? messageText.trim().replaceAll("{{first_name}}", "Sokha")
    : isKm
      ? "សួស្តី Sokha ស្តុកថ្មីទើបមកដល់ក្នុងហាង Telegram របស់យើង។"
      : "Hi Sokha, fresh cold brew is back in stock today."

  const audienceMeta = AUDIENCE_LABELS[audienceMode]
  const recipientSummaryText =
    previewAudience.pending && effectiveRecipientCount === null
      ? isKm
        ? "កំពុងគណនា…"
        : "Counting…"
      : effectiveRecipientCount === null
        ? "—"
        : formatCustomerCount(effectiveRecipientCount, isKm)

  const confirmDescription = scheduledIso
    ? effectiveRecipientCount === null
      ? isKm
        ? `សារនឹងផ្ញើនៅ ${formatBroadcastDateTime(scheduledIso, true)}។ អ្នកអាចកែ ឬលុបបានមុនម៉ោងនោះ។`
        : `This sends on ${formatBroadcastDateTime(scheduledIso)}. You can edit or delete it before then.`
      : isKm
        ? `${formatCustomerCount(effectiveRecipientCount, true)} នឹងទទួលសារនៅ ${formatBroadcastDateTime(scheduledIso, true)}។ អ្នកអាចកែ ឬលុបបានមុនម៉ោងនោះ។`
        : `${formatCustomerCount(effectiveRecipientCount)} will receive this message on ${formatBroadcastDateTime(scheduledIso)}. You can edit or delete it before then.`
    : effectiveRecipientCount === null
      ? isKm
        ? "សារនឹងផ្ញើទៅអតិថិជន Telegram ដែលត្រូវគ្នាភ្លាមៗ។ សារដែលផ្ញើរួចមិនអាចដកវិញបានទេ។"
        : "Matching Telegram customers will receive this message right away. Sent messages cannot be undone."
      : isKm
        ? `${formatCustomerCount(effectiveRecipientCount, true)} នឹងទទួលសារនេះភ្លាមៗ។ សារដែលផ្ញើរួចមិនអាចដកវិញបានទេ។`
        : `${formatCustomerCount(effectiveRecipientCount)} will receive this message right away. Sent messages cannot be undone.`

  return (
    <>
      <form
        id={formId}
        noValidate
        onSubmit={handleSubmit}
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 scroll-pt-6 scroll-pb-28 p-4 pb-28 md:p-6 md:pb-24"
      >
        {/* Page header */}
        <header className="flex flex-col gap-2">
          <Button
            type="button"
            mode="ghost"
            href="/dashboard/broadcasts"
            disabled={isPending}
            iconStart={
              <ArrowLeftIcon aria-hidden="true" className="size-4 shrink-0" />
            }
            className="-ms-2 self-start text-text-secondary hover:text-text-primary"
          >
            {isKm ? "សារជាក្រុម" : "Broadcasts"}
          </Button>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1
              className={cn(
                "min-w-0 text-title-mini-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isEditing
                ? isKm
                  ? "កែសម្រួលសារដែលបានកំណត់ពេល"
                  : "Edit scheduled broadcast"
                : isKm
                  ? "បង្កើតសារជាក្រុមថ្មី"
                  : "New Telegram broadcast"}
            </h1>
            {isEditing ? (
              <Badge
                title={
                  isKm
                    ? STATUS_BADGE.scheduled.labelKm
                    : STATUS_BADGE.scheduled.label
                }
                type={STATUS_BADGE.scheduled.type}
                size="small"
              />
            ) : null}
          </div>
          <p
            className={cn(
              "max-w-2xl text-body-small-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {isEditing
              ? isKm
                ? "កែឈ្មោះ ខ្លឹមសារ អ្នកទទួល ឬម៉ោងផ្ញើ មុនពេលប្រព័ន្ធចាប់ផ្តើមផ្ញើ។"
                : "Update the message, audience, or send time before delivery starts."
              : isKm
                ? "ផ្ញើសារតាមបូត Telegram របស់ហាងអ្នក ដល់ 25 សារ/វិនាទី។"
                : "Send updates through the store Telegram bot at up to 25 messages/sec."}
          </p>
        </header>

        {/* Two-column content-driven layout: main form (leading) + preview/summary rail (trailing) */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]">
          {/* Primary form column */}
          <div className="flex min-w-0 flex-col gap-6">
            {/* Section 1: Name */}
            <section className="flex min-w-0 flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
              <div className="flex flex-col gap-1">
                <h2 className="text-body-regular-medium text-text-primary">
                  {isKm ? "ឈ្មោះ" : "Details"}
                </h2>
                <p className="text-body-micro-regular text-text-tertiary">
                  {isKm
                    ? "បង្ហាញសម្រាប់ក្រុមការងាររបស់អ្នកប៉ុណ្ណោះ។"
                    : "Only visible to your team."}
                </p>
              </div>
              <Input
                ref={titleInputRef}
                id={titleId}
                name="title"
                label={isKm ? "ឈ្មោះសារជាក្រុម" : "Broadcast name"}
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value)
                  if (fieldErrors.title) {
                    setFieldErrors((prev) => ({ ...prev, title: undefined }))
                  }
                }}
                placeholder={
                  isKm ? "ប្រូម៉ូសិនចុងសប្តាហ៍" : "Weekend flash restock"
                }
                maxLength={80}
                required
                error={Boolean(fieldErrors.title)}
                errorMessage={fieldErrors.title}
                reserveFeedbackSpace
              />
            </section>

            {/* Section 2: Message & photo */}
            <section className="flex min-w-0 flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
              <div className="flex flex-col gap-1">
                <h2 className="text-body-regular-medium text-text-primary">
                  {isKm ? "សារ និងរូបភាព" : "Message"}
                </h2>
                <p className="text-body-micro-regular text-text-tertiary">
                  {isKm
                    ? "ប្រើ {{first_name}} ដើម្បីហៅឈ្មោះអតិថិជន។ អតិបរមា 1,000 តួអក្សរជាមួយរូបភាព ឬ 2,000 សម្រាប់អត្ថបទ។"
                    : "Use {{first_name}} to personalize each message. Up to 1,000 characters with a photo, or 2,000 for text only."}
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={messageId}
                    className="text-body-small-medium text-text-primary select-none"
                  >
                    {isKm ? "ខ្លឹមសារសារ" : "Message text"}
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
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
                    <span className="min-w-16 text-end text-body-micro-regular text-text-tertiary tabular-nums">
                      {formatBroadcastNumber(messageText.length, isKm)}/
                      {formatBroadcastNumber(maxMessageChars, isKm)}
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
                      ? "សួស្តី {{first_name}} កាហ្វេត្រជាក់ថ្មីមានស្តុកវិញហើយថ្ងៃនេះ។"
                      : "Hi {{first_name}}, fresh cold brew is back in stock today."
                  }
                  rows={6}
                  maxLength={maxMessageChars}
                  required
                  error={Boolean(fieldErrors.messageText)}
                  errorMessage={fieldErrors.messageText}
                />
              </div>

              <div className="flex flex-col gap-2">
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
                      setFieldErrors((prev) => ({
                        ...prev,
                        photoUrl: undefined,
                      }))
                    }
                  }}
                  placeholder="https://example.com/promo.jpg"
                  hint={
                    isKm
                      ? "ស្រេចចិត្ត។ បញ្ចូលរូបភាព JPEG/PNG/WebP មិនលើស 5 MB ឬដាក់តំណ។ រូបភាពដែលបញ្ចូលត្រូវប្រើមុនតំណ។"
                      : "Optional. Upload a JPEG, PNG, or WebP up to 5 MB, or paste a link. Uploaded images override the link."
                  }
                  error={Boolean(fieldErrors.photoUrl)}
                  errorMessage={fieldErrors.photoUrl}
                  reserveFeedbackSpace
                />
                {attachmentObjectKey ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-bg-secondary px-3 py-2">
                    <span className="min-w-0 flex-1 break-all font-mono text-body-micro-regular text-text-secondary">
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

            {/* Section 3: Audience */}
            <section className="@container flex min-w-0 flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
              <div className="flex flex-col gap-1">
                <h2
                  id={audienceHeadingId}
                  className="text-body-regular-medium text-text-primary"
                >
                  {isKm ? "អ្នកទទួល" : "Audience"}
                </h2>
                <p className="text-body-micro-regular text-text-tertiary">
                  {isKm
                    ? "ជ្រើសរើសអតិថិជន Telegram ដែលត្រូវទទួលសារនេះ (អតិបរមា 5,000 នាក់)។"
                    : "Choose which Telegram customers receive this broadcast (up to 5,000)."}
                </p>
              </div>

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
                className="grid grid-cols-1 gap-3 @md:grid-cols-2"
              >
                {(Object.keys(AUDIENCE_LABELS) as BroadcastAudienceMode[]).map(
                  (modeKey) => {
                    const selected = audienceMode === modeKey
                    const info = AUDIENCE_LABELS[modeKey]
                    return (
                      <RadioGroupItem
                        key={modeKey}
                        value={modeKey}
                        disablePadding
                        disableHover
                        radioClassName="sr-only"
                        childrenWrapperClassName="flex-col items-start gap-1 w-full min-w-0"
                        className={cn(
                          "flex h-auto min-h-20 w-full min-w-0 cursor-pointer flex-col items-start rounded-lg border p-3.5 text-start transition-none",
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
                  }
                )}
              </RadioGroup>

              {labels.length > 0 ? (
                <div className="flex flex-col gap-4 rounded-lg bg-bg-secondary p-4">
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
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
                    <div className="flex flex-wrap gap-2">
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

                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-body-mini-medium text-text-secondary">
                        {isKm ? "ដកចេញស្លាក" : "Exclude labels"}
                      </span>
                      <span className="text-body-mini-regular text-text-tertiary">
                        {isKm ? "ស្រេចចិត្ត" : "Optional"}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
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

                  <Link
                    href="/settings/labels"
                    target="_blank"
                    className="self-start rounded-sm text-body-mini-medium text-text-secondary underline-offset-4 transition-colors duration-150 hover:text-text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {isKm ? "គ្រប់គ្រងស្លាក" : "Manage labels"}
                    <span className="sr-only">
                      {isKm ? " (បើកផ្ទាំងថ្មី)" : " (opens in a new tab)"}
                    </span>
                  </Link>
                </div>
              ) : null}

              {fieldErrors.audience ? (
                <span
                  role="alert"
                  className="text-body-small-medium text-red-emphasis"
                >
                  {fieldErrors.audience}
                </span>
              ) : null}
            </section>

            {/* Section 4: Schedule & button */}
            <section className="@container flex min-w-0 flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
              <div className="flex flex-col gap-1">
                <h2 className="text-body-regular-medium text-text-primary">
                  {isKm ? "កាលវិភាគ និងប៊ូតុង" : "Schedule and button"}
                </h2>
                <p className="text-body-micro-regular text-text-tertiary">
                  {isKm
                    ? "កំណត់ម៉ោងផ្ញើ និងបន្ថែមប៊ូតុងភ្ជាប់ក្រោមសារ។"
                    : "Choose when to send and add an optional link button below the message."}
                </p>
              </div>

              <div className="grid grid-cols-1 items-start gap-4 @md:grid-cols-2">
                <Input
                  ref={scheduledInputRef}
                  id={scheduledId}
                  name="scheduledAt"
                  type="datetime-local"
                  label={isKm ? "ម៉ោងផ្ញើ" : "Send time"}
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
                        ? "ជ្រើសរើសម៉ោងនៅពេលអនាគត។"
                        : "Pick a future date and time."
                      : isKm
                        ? "ទុកទទេដើម្បីផ្ញើភ្លាមៗ។"
                        : "Leave blank to send right away."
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
                  label={isKm ? "អក្សរលើប៊ូតុង" : "Button label"}
                  endLabel={isKm ? "ស្រេចចិត្ត" : "Optional"}
                  value={ctaLabel}
                  onChange={(event) => {
                    setCtaLabel(event.target.value)
                    if (fieldErrors.ctaLabel) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        ctaLabel: undefined,
                      }))
                    }
                  }}
                  placeholder={isKm ? "បើកហាង" : "Open shop"}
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
                  label={isKm ? "តំណប៊ូតុង" : "Button link"}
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
                    ) : isKm ? (
                      "ស្រេចចិត្ត"
                    ) : (
                      "Optional"
                    )
                  }
                  value={ctaUrl}
                  onChange={(event) => {
                    setCtaUrl(event.target.value)
                    if (fieldErrors.ctaUrl) {
                      setFieldErrors((prev) => ({ ...prev, ctaUrl: undefined }))
                    }
                  }}
                  placeholder="https://t.me/roastco_bot"
                  error={Boolean(fieldErrors.ctaUrl)}
                  errorMessage={fieldErrors.ctaUrl}
                  reserveFeedbackSpace
                />
              </div>
            </section>
          </div>

          {/* Trailing preview & summary rail */}
          <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-6">
            <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-border-gray bg-bg-primary p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-body-regular-medium text-text-primary">
                  {isKm ? "មើលជាមុន" : "Telegram preview"}
                </h2>
                {cleanBot ? (
                  <span className="min-w-0 truncate text-body-micro-regular text-text-tertiary">
                    @{cleanBot}
                  </span>
                ) : null}
              </div>
              <div className="flex min-w-0 flex-col gap-2.5 rounded-xl bg-bg-secondary p-4">
                {hasPhoto ? (
                  <span className="min-w-0 break-all font-mono text-body-micro-regular text-text-tertiary">
                    {isKm ? "រូបភាព៖" : "Photo:"}{" "}
                    {attachmentObjectKey || photoUrl.trim()}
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

            <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-border-gray bg-bg-primary p-5">
              <h2 className="text-body-regular-medium text-text-primary">
                {isKm ? "សង្ខេប" : "Summary"}
              </h2>
              <dl className="flex flex-col gap-2.5 text-body-small-regular">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-text-secondary">
                    {isKm ? "អ្នកទទួល" : "Recipients"}
                  </dt>
                  <dd className="min-w-0 text-end text-body-small-medium text-text-primary tabular-nums">
                    {recipientSummaryText}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-text-secondary">
                    {isKm ? "ក្រុម" : "Audience"}
                  </dt>
                  <dd className="min-w-0 text-end text-text-primary">
                    {isKm ? audienceMeta.titleKm : audienceMeta.title}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-text-secondary">
                    {isKm ? "ម៉ោងផ្ញើ" : "Send time"}
                  </dt>
                  <dd className="min-w-0 text-end text-text-primary tabular-nums">
                    {scheduledIso
                      ? formatBroadcastDateTime(scheduledIso, isKm)
                      : isEditing
                        ? "—"
                        : isKm
                          ? "ភ្លាមៗ"
                          : "Right away"}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-text-secondary">
                    {isKm ? "ប្រវែងអតិបរមា" : "Max length"}
                  </dt>
                  <dd className="min-w-0 text-end text-text-primary tabular-nums">
                    {formatBroadcastNumber(maxMessageChars, isKm)}
                  </dd>
                </div>
              </dl>
            </section>
          </aside>
        </div>

        {/* Single sticky action bar (clears mobile bottom nav bar at bottom-20) */}
        <div className="pointer-events-none sticky bottom-20 z-30 mt-2 flex w-full justify-center pb-[env(safe-area-inset-bottom)] md:bottom-4">
          <div
            role="region"
            aria-label={isKm ? "សកម្មភាពទម្រង់សារជាក្រុម" : "Broadcast form actions"}
            className="pointer-events-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-xl border border-border-gray bg-bg-primary/95 px-4 py-3 backdrop-blur-sm"
          >
            <div className="flex flex-wrap items-center gap-3">
              {isEditing ? (
                <Button
                  type="button"
                  mode="ghost"
                  disabled={isPending}
                  iconStart={
                    <Trash2Icon
                      aria-hidden="true"
                      className="size-4 shrink-0"
                    />
                  }
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  {isKm ? "លុបសារជាក្រុម" : "Delete broadcast"}
                </Button>
              ) : null}
              <Button
                type="button"
                mode="ghost"
                href="/dashboard/broadcasts"
                disabled={isPending}
              >
                {isKm ? "បោះបង់" : "Cancel"}
              </Button>
            </div>

            <Button
              type="submit"
              mode="primary"
              loading={{
                isLoading: createBroadcast.pending || updateBroadcast.pending,
              }}
              iconStart={
                isEditing ? undefined : (
                  <SendIcon aria-hidden="true" className="size-4 shrink-0" />
                )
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
                    ? "ផ្ញើសារជាក្រុម"
                    : "Send broadcast"}
            </Button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={
          scheduledIso
            ? isKm
              ? `កំណត់ពេលផ្ញើ «${displayTitle}»?`
              : `Schedule '${displayTitle}'?`
            : isKm
              ? `ផ្ញើ «${displayTitle}» ឥឡូវនេះ?`
              : `Send '${displayTitle}' now?`
        }
        description={confirmDescription}
        confirmText={
          scheduledIso
            ? isKm
              ? "កំណត់ពេលផ្ញើ"
              : "Schedule broadcast"
            : isKm
              ? "ផ្ញើសារជាក្រុម"
              : "Send broadcast"
        }
        cancelText={isKm ? "បោះបង់" : "Cancel"}
        isLoading={createBroadcast.pending}
        onConfirm={() => void handleConfirmSend()}
      />

      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        variant="destructive"
        title={
          broadcast
            ? isKm
              ? `លុប «${broadcast.title}»?`
              : `Delete '${broadcast.title}'?`
            : isKm
              ? "លុបសារជាក្រុមនេះ?"
              : "Delete this broadcast?"
        }
        description={
          broadcast
            ? isKm
              ? `គ្មានអ្នកទទួលណាម្នាក់ក្នុងចំណោម ${formatCustomerCount(broadcast.totalRecipients, true)} បានទទួលសារនេះទេ។ សកម្មភាពនេះមិនអាចដកវិញបានទេ។`
              : `None of the ${formatCustomerCount(broadcast.totalRecipients)} have received it yet. You cannot undo this.`
            : ""
        }
        confirmText={isKm ? "លុបសារជាក្រុម" : "Delete broadcast"}
        cancelText={isKm ? "បោះបង់" : "Cancel"}
        isLoading={deleteBroadcast.pending}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
  )
}
