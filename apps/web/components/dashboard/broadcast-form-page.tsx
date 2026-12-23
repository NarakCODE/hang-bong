"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import type {
  BroadcastAudienceMode,
  BroadcastDto,
  CustomerLabelDto,
} from "@hangbong/contracts"
import {
  RiArrowLeftLine,
  RiDeleteBinLine,
  RiFilter3Line,
  RiLink,
  RiSendPlane2Line,
  RiUserLine,
} from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { FileUpload } from "@workspace/ui/components/base/file-upload/file-upload"
import { Input } from "@workspace/ui/components/base/input/input"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { Radio, RadioGroup } from "@workspace/ui/components/base/radio/radio"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { cx } from "@workspace/ui/utils/cx"
import { LabeledField } from "@workspace/ui/components/base/input/labeled-field"
import { toast } from "@/lib/toast"
import { BroadcastLabelPicker } from "@/components/dashboard/broadcast-label-picker"
import {
  BroadcastPhoto,
  BroadcastPreview,
} from "@/components/dashboard/broadcast-preview"
import {
  AUDIENCE_LABELS,
  STATUS_BADGE,
  formatBroadcastDateTime,
  formatBroadcastNumber,
  formatCustomerCount,
  insertAtSelection,
  toDateTimeLocalInput,
  validateBroadcastForm,
  type BroadcastFormErrors,
} from "@/components/dashboard/broadcast-shared"
import { toSafeMediaUrl } from "@/lib/media-url"
import {
  useCreateBroadcast,
  useDeleteBroadcast,
  useUpdateBroadcast,
  useUploadBroadcastMedia,
} from "@/hooks"
import { useBroadcastAudienceCount } from "@/hooks/use-broadcast-audience-count"
import { useLeaveGuard } from "@/hooks/use-leave-guard"
import { ButtonNextLink, TextNextLink } from "@/components/ui/links"
import { chipColor } from "@/lib/chip-color"

const FIRST_NAME_TOKEN = "{{first_name}}"
const MAX_RECIPIENTS = 5_000

type SendMode = "now" | "schedule"

/** Such as "GMT+7": send times are typed in the time zone of this device. */
function deviceTimeZone(): string {
  return (
    new Intl.DateTimeFormat("en-US", { timeZoneName: "shortOffset" })
      .formatToParts(new Date())
      .find((part) => part.type === "timeZoneName")?.value ?? ""
  )
}

function readFileAsBase64(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : ""
      const comma = result.indexOf(",")
      resolve(comma >= 0 ? result.slice(comma + 1) : null)
    }
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(file)
  })
}

function FormSection({
  id,
  title,
  description,
  isKm,
  children,
}: {
  id?: string
  title: string
  description?: string
  isKm: boolean
  children: React.ReactNode
}) {
  return (
    <section className="@container flex min-w-0 flex-col gap-4 rounded-3xl border border-border-button-default bg-background-full p-5">
      <div className="flex flex-col gap-0.5">
        <h2
          id={id}
          className={cx(
            "text-headline-medium text-text-primary",
            isKm && "leading-relaxed"
          )}
        >
          {title}
        </h2>
        {description ? (
          <p
            className={cx(
              "text-body-2-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {description}
          </p>
        ) : null}
      </div>
      {children}
    </section>
  )
}

const CHOICE_CARD_CLASS =
  "w-full min-w-0 items-start rounded-2xl border p-3.5 text-start transition-[background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"

/** One option in a RadioGroup, as a card with a title and a short explanation. */
function ChoiceCard({
  value,
  selected,
  title,
  description,
  isKm,
}: {
  value: string
  selected: boolean
  title: string
  description: string
  isKm: boolean
}) {
  return (
    <Radio
      value={value}
      className={cx(
        CHOICE_CARD_CLASS,
        selected
          ? "border-accent-500 bg-background-secondary-default"
          : "border-border-button-default bg-background-full [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-secondary-default"
      )}
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <span
          className={cx(
            "text-body-medium text-text-primary",
            isKm && "leading-relaxed"
          )}
        >
          {title}
        </span>
        <span
          className={cx(
            "text-body-2-regular text-text-secondary",
            isKm && "leading-relaxed"
          )}
        >
          {description}
        </span>
      </span>
    </Radio>
  )
}

export interface BroadcastFormPageProps {
  mode: "create" | "edit"
  storeId: string
  botUsername: string
  labels: readonly CustomerLabelDto[]
  /** The labels could not load, so an empty list does not mean there are none. */
  labelsFailed?: boolean
  broadcast?: BroadcastDto | null
  impersonationSessionId?: string
  isKm?: boolean
}

export function BroadcastFormPage({
  mode,
  storeId,
  botUsername,
  labels,
  labelsFailed = false,
  broadcast = null,
  impersonationSessionId,
  isKm = false,
}: BroadcastFormPageProps) {
  const router = useRouter()
  const isEditing = mode === "edit" && Boolean(broadcast)

  const formId = React.useId()
  const titleId = React.useId()
  const audienceHeadingId = React.useId()
  const scheduleHeadingId = React.useId()
  const messageId = React.useId()
  const photoUrlId = React.useId()
  const scheduledId = React.useId()
  const ctaLabelId = React.useId()
  const ctaUrlId = React.useId()

  const createBroadcast = useCreateBroadcast(storeId)
  const updateBroadcast = useUpdateBroadcast(storeId)
  const deleteBroadcast = useDeleteBroadcast(storeId)
  const uploadMedia = useUploadBroadcastMedia(storeId)
  const isPending =
    createBroadcast.pending ||
    updateBroadcast.pending ||
    deleteBroadcast.pending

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
  const [uploadedPhoto, setUploadedPhoto] = React.useState<{
    url: string
    name: string
  } | null>(null)
  const [showPhotoLink, setShowPhotoLink] = React.useState(() =>
    Boolean(broadcast?.photoUrl && !broadcast.attachmentObjectKey)
  )
  const [sendMode, setSendMode] = React.useState<SendMode>(
    isEditing ? "schedule" : "now"
  )
  const [scheduledLocal, setScheduledLocal] = React.useState(() =>
    broadcast ? toDateTimeLocalInput(broadcast.scheduledAt) : ""
  )
  const [buttonOn, setButtonOn] = React.useState(() =>
    Boolean(broadcast?.ctaLabel || broadcast?.ctaUrl)
  )
  const [ctaLabel, setCtaLabel] = React.useState(
    () => broadcast?.ctaLabel ?? ""
  )
  const [ctaUrl, setCtaUrl] = React.useState(() => broadcast?.ctaUrl ?? "")
  const [labelFilterOpen, setLabelFilterOpen] = React.useState(false)
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false)
  const [fieldErrors, setFieldErrors] = React.useState<BroadcastFormErrors>({})

  const titleInputRef = React.useRef<HTMLInputElement | null>(null)
  const messageInputRef = React.useRef<HTMLTextAreaElement | null>(null)
  const photoUrlInputRef = React.useRef<HTMLInputElement | null>(null)
  const scheduledInputRef = React.useRef<HTMLInputElement | null>(null)
  const ctaLabelInputRef = React.useRef<HTMLInputElement | null>(null)
  const ctaUrlInputRef = React.useRef<HTMLInputElement | null>(null)
  const audienceGroupRef = React.useRef<HTMLDivElement | null>(null)

  const audience = useBroadcastAudienceCount(
    storeId,
    { audienceMode, includeLabelIds, excludeLabelIds },
    {
      impersonationSessionId,
      saved: broadcast
        ? { audience: broadcast, count: broadcast.totalRecipients }
        : null,
    }
  )
  const recipientCount = audience.count

  // Everything the user can change, to know if leaving would lose work.
  const formSnapshot = JSON.stringify([
    title,
    messageText,
    photoUrl,
    attachmentObjectKey,
    audienceMode,
    includeLabelIds,
    excludeLabelIds,
    sendMode,
    scheduledLocal,
    buttonOn,
    ctaLabel,
    ctaUrl,
  ])
  const [initialSnapshot] = React.useState(formSnapshot)
  const isDirty = formSnapshot !== initialSnapshot
  const leaveGuard = useLeaveGuard(isDirty || uploadMedia.pending)

  const toggleId = (list: string[], id: string): string[] =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id]

  const cleanBot = botUsername.trim().replace(/^@+/, "")
  const photoSrc = attachmentObjectKey
    ? toSafeMediaUrl(uploadedPhoto?.url ?? `/media/${attachmentObjectKey}`)
    : toSafeMediaUrl(photoUrl.trim())
  const hasPhoto = Boolean(photoUrl.trim() || attachmentObjectKey)
  const maxMessageChars = hasPhoto ? 1000 : 2000
  const scheduledIso = React.useMemo(() => {
    if (sendMode === "now" || !scheduledLocal.trim()) return null
    const d = new Date(scheduledLocal)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }, [scheduledLocal, sendMode])

  const clearError = (...keys: (keyof BroadcastFormErrors)[]) => {
    setFieldErrors((prev) => {
      if (!keys.some((key) => prev[key])) return prev
      const next = { ...prev }
      for (const key of keys) delete next[key]
      return next
    })
  }

  const validate = () =>
    validateBroadcastForm({
      title,
      audienceMode,
      includeLabelIds,
      recipientCount,
      messageText,
      maxMessageChars,
      photoUrl,
      scheduledLocal: sendMode === "schedule" ? scheduledLocal : "",
      scheduleRequired: sendMode === "schedule",
      ctaLabel: buttonOn ? ctaLabel : "",
      ctaUrl: buttonOn ? ctaUrl : "",
      buttonRequired: buttonOn,
      isKm,
    })

  const buildContent = () => ({
    title: title.trim(),
    messageText: messageText.trim(),
    photoUrl: photoUrl.trim() || null,
    attachmentObjectKey,
    ctaLabel: buttonOn ? ctaLabel.trim() : null,
    ctaUrl: buttonOn ? ctaUrl.trim() : null,
    audienceMode,
    includeLabelIds,
    excludeLabelIds,
  })

  // The cursor can only be placed once the new text is in the field.
  const pendingCaretRef = React.useRef<number | null>(null)
  React.useLayoutEffect(() => {
    const caret = pendingCaretRef.current
    if (caret === null) return
    pendingCaretRef.current = null
    messageInputRef.current?.focus()
    messageInputRef.current?.setSelectionRange(caret, caret)
  }, [messageText])

  const handleInsertFirstName = () => {
    const field = messageInputRef.current
    const next = messageText
      ? insertAtSelection(
          messageText,
          FIRST_NAME_TOKEN,
          field?.selectionStart,
          field?.selectionEnd
        )
      : insertAtSelection(
          "",
          isKm ? `សួស្តី ${FIRST_NAME_TOKEN} ` : `Hi ${FIRST_NAME_TOKEN}, `
        )
    setMessageText(next.text)
    clearError("messageText")
    pendingCaretRef.current = next.caret
  }

  const handleToggleButton = (on: boolean) => {
    setButtonOn(on)
    clearError("ctaLabel", "ctaUrl")
    if (on && !ctaLabel.trim() && !ctaUrl.trim() && cleanBot) {
      setCtaLabel(isKm ? "បើកហាង" : "Open shop")
      setCtaUrl(`https://t.me/${cleanBot}`)
    }
  }

  const handleUploadPhoto = async (
    files: File[],
    onProgress: (percent: number) => void
  ): Promise<boolean> => {
    const file = files[0]
    if (!file) return false
    onProgress(15)
    const base64 = await readFileAsBase64(file)
    if (!base64) {
      toast.warning(isKm ? "មិនអាចអានរូបភាពបានទេ" : "Could not read image")
      return false
    }
    onProgress(45)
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
      toast.warning(res.message)
      return false
    }
    onProgress(100)
    setAttachmentObjectKey(res.data.objectKey)
    setUploadedPhoto({ url: res.data.url, name: file.name })
    // The upload is the photo now, so a link typed earlier must not come back.
    setPhotoUrl("")
    setShowPhotoLink(false)
    clearError("photoUrl")
    toast.success(isKm ? "បានបញ្ចូលរូបភាព" : "Image uploaded")
    return true
  }

  const focusFirstError = (nextErrors: BroadcastFormErrors) => {
    if (nextErrors.title) {
      titleInputRef.current?.focus()
    } else if (nextErrors.messageText) {
      messageInputRef.current?.focus()
    } else if (nextErrors.photoUrl) {
      photoUrlInputRef.current?.focus()
    } else if (nextErrors.ctaLabel) {
      ctaLabelInputRef.current?.focus()
    } else if (nextErrors.ctaUrl) {
      ctaUrlInputRef.current?.focus()
    } else if (nextErrors.audience) {
      audienceGroupRef.current
        ?.querySelector<HTMLElement>('input[type="radio"]:checked')
        ?.focus()
    } else if (nextErrors.scheduledLocal) {
      scheduledInputRef.current?.focus()
    }
  }

  const handleSaveEdit = async () => {
    if (!broadcast || isPending || !scheduledIso) return
    const res = await updateBroadcast.mutate({
      broadcastId: broadcast.id,
      body: {
        ...buildContent(),
        scheduledAt: scheduledIso,
      },
      impersonationSessionId,
    })
    if (!res.ok) {
      toast.error(isKm ? "មិនបានរក្សាទុកការផ្លាស់ប្តូរ" : "Changes not saved", {
        description: res.message,
      })
      return
    }
    toast.success(isKm ? "បានរក្សាទុកការផ្លាស់ប្តូរ" : "Changes saved", {
      description: isKm
        ? `កំណត់ផ្ញើ ${formatBroadcastDateTime(res.data.scheduledAt, true)} · ${formatCustomerCount(res.data.totalRecipients, true)}`
        : `Scheduled for ${formatBroadcastDateTime(res.data.scheduledAt)} · ${formatCustomerCount(res.data.totalRecipients)}`,
    })
    leaveGuard.bypass()
    router.push("/dashboard/broadcasts")
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isPending || uploadMedia.pending) return
    const nextErrors = validate()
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
    // Checked again: the send time may have passed while this was open.
    const nextErrors = validate()
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      setConfirmOpen(false)
      focusFirstError(nextErrors)
      return
    }
    const res = await createBroadcast.mutate({
      ...buildContent(),
      scheduledAt: scheduledIso,
      impersonationSessionId,
    })
    setConfirmOpen(false)
    if (!res.ok) {
      toast.error(isKm ? "មិនបានផ្ញើសារជាក្រុម" : "Broadcast not sent", {
        description: res.message,
      })
      return
    }
    toast.success(
      res.data.status === "scheduled"
        ? isKm
          ? "បានកំណត់ពេលផ្ញើ"
          : "Broadcast scheduled"
        : isKm
          ? "បានដាក់ក្នុងជួរផ្ញើ"
          : "Broadcast queued",
      {
        description:
          res.data.status === "scheduled"
            ? isKm
              ? `កំណត់ផ្ញើ ${formatBroadcastDateTime(res.data.scheduledAt, true)} · ${formatCustomerCount(res.data.totalRecipients, true)}`
              : `Scheduled for ${formatBroadcastDateTime(res.data.scheduledAt)} · ${formatCustomerCount(res.data.totalRecipients)}`
            : isKm
              ? `កំពុងផ្ញើទៅ ${formatCustomerCount(res.data.totalRecipients, true)} តាម Telegram`
              : `Sending to ${formatCustomerCount(res.data.totalRecipients)} on Telegram`,
      }
    )
    leaveGuard.bypass()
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
      toast.error(isKm ? "មិនបានលុបសារជាក្រុម" : "Broadcast not deleted", {
        description: res.message,
      })
      return
    }
    toast.success(isKm ? "បានលុបសារជាក្រុម" : "Broadcast deleted")
    leaveGuard.bypass()
    router.push("/dashboard/broadcasts")
  }

  const displayTitle = title.trim() || (isKm ? "សារជាក្រុមនេះ" : "this broadcast")
  const audienceMeta = AUDIENCE_LABELS[audienceMode]
  const labelNames = (ids: readonly string[]) =>
    labels
      .filter((label) => ids.includes(label.id))
      .map((label) => label.name)
      .join(", ")
  const includedNames = labelNames(includeLabelIds)
  const excludedNames = labelNames(excludeLabelIds)
  const showLabelFilters =
    audienceMode === "labels" ||
    labelFilterOpen ||
    includeLabelIds.length > 0 ||
    excludeLabelIds.length > 0
  const isOverLimit = messageText.length > maxMessageChars

  const recipientText =
    audience.status === "ready" && recipientCount !== null
      ? formatCustomerCount(recipientCount, isKm)
      : audience.status === "counting"
        ? isKm
          ? "កំពុងគណនា…"
          : "Counting…"
        : audience.status === "needs-labels"
          ? isKm
            ? "ជ្រើសរើសស្លាក"
            : "Choose a label"
          : isKm
            ? "មិនអាចរាប់បានទេ"
            : "Couldn't count"
  const sendTimeText =
    sendMode === "now"
      ? isKm
        ? "ភ្លាមៗ"
        : "Right away"
      : scheduledIso
        ? formatBroadcastDateTime(scheduledIso, isKm)
        : isKm
          ? "ជ្រើសរើសម៉ោង"
          : "Choose a time"

  const confirmDescription = scheduledIso
    ? recipientCount === null
      ? isKm
        ? `សារនឹងផ្ញើនៅ ${formatBroadcastDateTime(scheduledIso, true)}។ អ្នកអាចកែ ឬលុបបានមុនម៉ោងនោះ។`
        : `This sends on ${formatBroadcastDateTime(scheduledIso)}. You can edit or delete it before then.`
      : isKm
        ? `${formatCustomerCount(recipientCount, true)} នឹងទទួលសារនៅ ${formatBroadcastDateTime(scheduledIso, true)}។ អ្នកអាចកែ ឬលុបបានមុនម៉ោងនោះ។`
        : `${formatCustomerCount(recipientCount)} will receive this message on ${formatBroadcastDateTime(scheduledIso)}. You can edit or delete it before then.`
    : recipientCount === null
      ? isKm
        ? "សារនឹងផ្ញើទៅអតិថិជន Telegram ដែលត្រូវគ្នាភ្លាមៗ។ សារដែលផ្ញើរួចមិនអាចដកវិញបានទេ។"
        : "Matching Telegram customers will receive this message right away. Sent messages cannot be undone."
      : isKm
        ? `${formatCustomerCount(recipientCount, true)} នឹងទទួលសារនេះភ្លាមៗ។ សារដែលផ្ញើរួចមិនអាចដកវិញបានទេ។`
        : `${formatCustomerCount(recipientCount)} will receive this message right away. Sent messages cannot be undone.`

  return (
    <>
      <form
        id={formId}
        noValidate
        onSubmit={handleSubmit}
        className="mx-auto flex w-full max-w-6xl flex-1 scroll-pt-6 scroll-pb-28 flex-col gap-6 p-4 pb-28 md:p-6 md:pb-24"
      >
        {/* Page header */}
        <header className="flex flex-col gap-2">
          <ButtonNextLink
            variant="ghost"
            size="small"
            leadingIcon={RiArrowLeftLine}
            href="/dashboard/broadcasts"
            disabled={isPending}
            className="-ms-2 self-start"
          >
            {isKm ? "សារជាក្រុម" : "Broadcasts"}
          </ButtonNextLink>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1
              className={cx(
                "min-w-0 text-title-1-medium text-text-primary",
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
              <Chip
                variant="caption"
                color={chipColor(STATUS_BADGE.scheduled.type)}
              >
                {isKm
                  ? STATUS_BADGE.scheduled.labelKm
                  : STATUS_BADGE.scheduled.label}
              </Chip>
            ) : null}
          </div>
          <p
            className={cx(
              "max-w-2xl text-body-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {isEditing
              ? isKm
                ? "កែឈ្មោះ ខ្លឹមសារ អ្នកទទួល ឬម៉ោងផ្ញើ មុនពេលប្រព័ន្ធចាប់ផ្តើមផ្ញើ។"
                : "Update the message, audience, or send time before delivery starts."
              : isKm
                ? "ផ្ញើសារមួយទៅអតិថិជនច្រើននាក់ តាមបូត Telegram របស់ហាងអ្នក។"
                : "Send one message to many customers through your Telegram bot."}
          </p>
        </header>

        {/* Form on the leading side; preview and summary stay in view beside it */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]">
          <div className="flex min-w-0 flex-col gap-6">
            <FormSection isKm={isKm} title={isKm ? "សារ" : "Message"}>
              <Input
                ref={titleInputRef}
                id={titleId}
                name="title"
                label={isKm ? "ឈ្មោះសារជាក្រុម" : "Broadcast name"}
                value={title}
                placeholder={isKm ? "ប្រូម៉ូសិនចុងសប្តាហ៍" : "Weekend flash restock"}
                hint={
                  isKm
                    ? "បង្ហាញសម្រាប់ក្រុមការងាររបស់អ្នកប៉ុណ្ណោះ។"
                    : "Only visible to your team."
                }
                maxLength={80}
                isRequired
                errorMessage={fieldErrors.title}
                onChange={(value) => {
                  setTitle(value)
                  clearError("title")
                }}
                isInvalid={Boolean(fieldErrors.title)}
                validationBehavior="aria"
              />

              <LabeledField
                label={isKm ? "ខ្លឹមសារសារ" : "Message text"}
                htmlFor={messageId}
                action={
                  <Button
                    variant="secondary"
                    size="xs"
                    leadingIcon={RiUserLine}
                    type="button"
                    onClick={handleInsertFirstName}
                  >
                    {isKm ? "បញ្ចូលឈ្មោះអតិថិជន" : "Add customer's name"}
                  </Button>
                }
              >
                {(labelId) => (
                  <>
                    <Textarea
                      aria-labelledby={labelId}
                      ref={messageInputRef}
                      id={messageId}
                      name="messageText"
                      value={messageText}
                      placeholder={
                        isKm
                          ? "សួស្តី {{first_name}} កាហ្វេត្រជាក់ថ្មីមានស្តុកវិញហើយថ្ងៃនេះ។"
                          : "Hi {{first_name}}, fresh cold brew is back in stock today."
                      }
                      rows={6}
                      autoResize
                      maxRows={16}
                      isRequired
                      onChange={(value) => {
                        setMessageText(value)
                        clearError("messageText")
                      }}
                      isInvalid={
                        isOverLimit || Boolean(fieldErrors.messageText)
                      }
                      validationBehavior="aria"
                      hint={fieldErrors.messageText}
                    />
                    <span
                      className={cx(
                        "self-end text-caption-1-regular tabular-nums",
                        isOverLimit
                          ? "text-text-error-primary"
                          : "text-text-secondary"
                      )}
                    >
                      {formatBroadcastNumber(messageText.length, isKm)}/
                      {formatBroadcastNumber(maxMessageChars, isKm)}
                      {hasPhoto
                        ? isKm
                          ? " ជាមួយរូបភាព"
                          : " with a photo"
                        : null}
                    </span>
                  </>
                )}
              </LabeledField>

              <LabeledField
                label={isKm ? "រូបភាព" : "Photo"}
                action={
                  <span className="text-body-2-regular text-text-tertiary">
                    {isKm ? "ស្រេចចិត្ត" : "Optional"}
                  </span>
                }
              >
                {() =>
                  attachmentObjectKey ? (
                    <div className="flex min-w-0 items-center gap-3 rounded-2xl bg-background-secondary-default p-2.5">
                      <BroadcastPhoto
                        compact
                        src={photoSrc}
                        className="size-14 shrink-0 rounded-xl"
                      />
                      <span
                        className={cx(
                          "min-w-0 flex-1 truncate text-body-medium text-text-primary",
                          isKm && "leading-relaxed"
                        )}
                      >
                        {uploadedPhoto?.name ??
                          (isKm ? "រូបភាពដែលបានបញ្ចូល" : "Uploaded photo")}
                      </span>
                      <Button
                        variant="secondary"
                        size="small"
                        type="button"
                        onClick={() => {
                          setAttachmentObjectKey(null)
                          setUploadedPhoto(null)
                          setShowPhotoLink(Boolean(photoUrl.trim()))
                        }}
                      >
                        {isKm ? "ដកចេញ" : "Remove"}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex min-w-0 flex-col gap-3">
                      <FileUpload
                        allowedExtensions={["jpg", "jpeg", "png", "webp"]}
                        maxBytes={5_000_000}
                        disabled={uploadMedia.pending}
                        onUpload={(files, { onProgress }) =>
                          handleUploadPhoto(files, onProgress)
                        }
                      />
                      {showPhotoLink ? (
                        <Input
                          ref={photoUrlInputRef}
                          id={photoUrlId}
                          name="photoUrl"
                          type="url"
                          label={isKm ? "តំណរូបភាព" : "Photo link"}
                          value={photoUrl}
                          placeholder="https://example.com/promo.jpg"
                          errorMessage={fieldErrors.photoUrl}
                          onChange={(value) => {
                            setPhotoUrl(value)
                            clearError("photoUrl")
                          }}
                          isInvalid={Boolean(fieldErrors.photoUrl)}
                          validationBehavior="aria"
                        />
                      ) : (
                        <Button
                          variant="ghost"
                          size="small"
                          leadingIcon={RiLink}
                          type="button"
                          className="-ms-2 self-start"
                          onClick={() => setShowPhotoLink(true)}
                        >
                          {isKm ? "ប្រើតំណរូបភាពជំនួស" : "Use a photo link instead"}
                        </Button>
                      )}
                    </div>
                  )
                }
              </LabeledField>

              <div className="flex flex-col gap-4 border-t border-separator-border pt-4">
                <Switch isSelected={buttonOn} onChange={handleToggleButton}>
                  {isKm
                    ? "បន្ថែមប៊ូតុងនៅក្រោមសារ"
                    : "Add a button under the message"}
                </Switch>
                {buttonOn ? (
                  <div className="grid grid-cols-1 items-start gap-x-3 gap-y-4 @md:grid-cols-2">
                    <Input
                      ref={ctaLabelInputRef}
                      id={ctaLabelId}
                      name="ctaLabel"
                      label={isKm ? "អក្សរលើប៊ូតុង" : "Button label"}
                      value={ctaLabel}
                      placeholder={isKm ? "បើកហាង" : "Open shop"}
                      maxLength={48}
                      isRequired
                      errorMessage={fieldErrors.ctaLabel}
                      onChange={(value) => {
                        setCtaLabel(value)
                        clearError("ctaLabel")
                      }}
                      isInvalid={Boolean(fieldErrors.ctaLabel)}
                      validationBehavior="aria"
                    />
                    <Input
                      ref={ctaUrlInputRef}
                      id={ctaUrlId}
                      name="ctaUrl"
                      type="url"
                      label={isKm ? "តំណប៊ូតុង" : "Button link"}
                      value={ctaUrl}
                      placeholder={`https://t.me/${cleanBot || "your_bot"}`}
                      isRequired
                      errorMessage={fieldErrors.ctaUrl}
                      onChange={(value) => {
                        setCtaUrl(value)
                        clearError("ctaUrl")
                      }}
                      isInvalid={Boolean(fieldErrors.ctaUrl)}
                      validationBehavior="aria"
                    />
                  </div>
                ) : null}
              </div>
            </FormSection>

            <FormSection
              isKm={isKm}
              id={audienceHeadingId}
              title={isKm ? "អ្នកទទួល" : "Audience"}
            >
              <RadioGroup
                ref={audienceGroupRef}
                value={audienceMode}
                aria-labelledby={audienceHeadingId}
                className="grid grid-cols-1 gap-3 @md:grid-cols-2"
                onChange={(next) => {
                  setAudienceMode(next as BroadcastAudienceMode)
                  clearError("audience")
                }}
              >
                {(Object.keys(AUDIENCE_LABELS) as BroadcastAudienceMode[]).map(
                  (modeKey) => {
                    const info = AUDIENCE_LABELS[modeKey]
                    return (
                      <ChoiceCard
                        key={modeKey}
                        value={modeKey}
                        selected={audienceMode === modeKey}
                        title={isKm ? info.titleKm : info.title}
                        description={
                          isKm ? info.descriptionKm : info.description
                        }
                        isKm={isKm}
                      />
                    )
                  }
                )}
              </RadioGroup>

              {labels.length === 0 ? (
                audienceMode === "labels" ? (
                  <p
                    className={cx(
                      "text-body-regular text-text-secondary",
                      isKm && "leading-relaxed"
                    )}
                  >
                    {labelsFailed
                      ? isKm
                        ? "មិនអាចផ្ទុកស្លាកបានទេ។ សូមផ្ទុកទំព័រនេះឡើងវិញ។"
                        : "Labels couldn't load. Reload the page to try again."
                      : isKm
                        ? "ហាងរបស់អ្នកមិនទាន់មានស្លាកទេ។ "
                        : "Your store has no labels yet. "}
                    {labelsFailed ? null : (
                      <TextNextLink
                        href="/dashboard/customers/labels"
                        target="_blank"
                      >
                        {isKm ? "បង្កើតស្លាក" : "Create a label"}
                      </TextNextLink>
                    )}
                  </p>
                ) : null
              ) : showLabelFilters ? (
                <div className="flex flex-col gap-4 rounded-2xl bg-background-secondary-default p-4">
                  <BroadcastLabelPicker
                    isKm={isKm}
                    label={
                      isKm
                        ? "ផ្ញើតែទៅអតិថិជនដែលមានស្លាក"
                        : "Only customers with these labels"
                    }
                    note={
                      audienceMode === "labels"
                        ? isKm
                          ? "ចាំបាច់"
                          : "Required"
                        : isKm
                          ? "ស្រេចចិត្ត"
                          : "Optional"
                    }
                    labels={labels}
                    selectedIds={includeLabelIds}
                    onToggle={(id) => {
                      setIncludeLabelIds((prev) => toggleId(prev, id))
                      setExcludeLabelIds((prev) =>
                        prev.filter((item) => item !== id)
                      )
                      clearError("audience")
                    }}
                  />
                  <BroadcastLabelPicker
                    isKm={isKm}
                    label={
                      isKm
                        ? "រំលងអតិថិជនដែលមានស្លាក"
                        : "Skip customers with these labels"
                    }
                    note={isKm ? "ស្រេចចិត្ត" : "Optional"}
                    labels={labels}
                    selectedIds={excludeLabelIds}
                    onToggle={(id) => {
                      setExcludeLabelIds((prev) => toggleId(prev, id))
                      setIncludeLabelIds((prev) =>
                        prev.filter((item) => item !== id)
                      )
                      clearError("audience")
                    }}
                  />
                  <TextNextLink
                    href="/dashboard/customers/labels"
                    target="_blank"
                    variant="secondary"
                    className="self-start"
                  >
                    {isKm ? "គ្រប់គ្រងស្លាក" : "Manage labels"}
                    <span className="sr-only">
                      {isKm ? " (បើកផ្ទាំងថ្មី)" : " (opens in a new tab)"}
                    </span>
                  </TextNextLink>
                </div>
              ) : (
                <Button
                  variant="ghost"
                  size="small"
                  leadingIcon={RiFilter3Line}
                  type="button"
                  className="-ms-2 self-start"
                  onClick={() => setLabelFilterOpen(true)}
                >
                  {isKm ? "ត្រងតាមស្លាក" : "Filter by label"}
                </Button>
              )}

              {fieldErrors.audience ? (
                <span
                  role="alert"
                  className={cx(
                    "text-body-medium text-text-error-primary",
                    isKm && "leading-relaxed"
                  )}
                >
                  {fieldErrors.audience}
                </span>
              ) : null}
            </FormSection>

            <FormSection
              isKm={isKm}
              id={scheduleHeadingId}
              title={isKm ? "ម៉ោងផ្ញើ" : "Send time"}
            >
              {isEditing ? null : (
                <RadioGroup
                  value={sendMode}
                  aria-labelledby={scheduleHeadingId}
                  className="grid grid-cols-1 gap-3 @md:grid-cols-2"
                  onChange={(next) => {
                    setSendMode(next as SendMode)
                    clearError("scheduledLocal")
                  }}
                >
                  <ChoiceCard
                    value="now"
                    selected={sendMode === "now"}
                    title={isKm ? "ផ្ញើឥឡូវនេះ" : "Send now"}
                    description={
                      isKm
                        ? "ចាប់ផ្តើមផ្ញើភ្លាមៗ បន្ទាប់ពីអ្នកបញ្ជាក់។"
                        : "Starts as soon as you confirm."
                    }
                    isKm={isKm}
                  />
                  <ChoiceCard
                    value="schedule"
                    selected={sendMode === "schedule"}
                    title={isKm ? "កំណត់ពេលផ្ញើ" : "Schedule for later"}
                    description={
                      isKm
                        ? "អ្នកអាចកែ ឬលុបវាបាន មុនម៉ោងផ្ញើ។"
                        : "You can edit or delete it until then."
                    }
                    isKm={isKm}
                  />
                </RadioGroup>
              )}
              {sendMode === "schedule" ? (
                <Input
                  ref={scheduledInputRef}
                  id={scheduledId}
                  name="scheduledAt"
                  type="datetime-local"
                  label={isKm ? "កាលបរិច្ឆេទ និងម៉ោង" : "Date and time"}
                  isRequired
                  hint={
                    isKm
                      ? `ម៉ោងតាមឧបករណ៍នេះ (${deviceTimeZone()})។`
                      : `In this device's time zone (${deviceTimeZone()}).`
                  }
                  value={scheduledLocal}
                  errorMessage={fieldErrors.scheduledLocal}
                  className="@md:max-w-72"
                  onChange={(value) => {
                    setScheduledLocal(value)
                    clearError("scheduledLocal")
                  }}
                  isInvalid={Boolean(fieldErrors.scheduledLocal)}
                  validationBehavior="aria"
                />
              ) : null}
            </FormSection>
          </div>

          <aside className="flex min-w-0 flex-col gap-5 rounded-3xl border border-border-button-default bg-background-full p-5 lg:sticky lg:top-6">
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2
                  className={cx(
                    "text-headline-medium text-text-primary",
                    isKm && "leading-relaxed"
                  )}
                >
                  {isKm ? "មើលជាមុន" : "Telegram preview"}
                </h2>
                {cleanBot ? (
                  <span className="min-w-0 truncate text-caption-1-regular text-text-secondary">
                    @{cleanBot}
                  </span>
                ) : null}
              </div>
              <BroadcastPreview
                message={messageText}
                hasPhoto={hasPhoto}
                photoSrc={photoSrc}
                buttonLabel={buttonOn ? ctaLabel.trim() || null : null}
                isKm={isKm}
              />
            </div>

            <dl className="flex flex-col gap-2.5 border-t border-separator-border pt-4 text-body-regular">
              {[
                {
                  term: isKm ? "អ្នកទទួល" : "Recipients",
                  value: (
                    <span
                      aria-live="polite"
                      className="text-body-medium tabular-nums"
                    >
                      {recipientText}
                    </span>
                  ),
                },
                {
                  term: isKm ? "ក្រុម" : "Audience",
                  value: isKm ? audienceMeta.titleKm : audienceMeta.title,
                },
                ...(includedNames
                  ? [
                      {
                        term: isKm ? "តែស្លាក" : "Only labels",
                        value: includedNames,
                      },
                    ]
                  : []),
                ...(excludedNames
                  ? [
                      {
                        term: isKm ? "រំលងស្លាក" : "Skipped labels",
                        value: excludedNames,
                      },
                    ]
                  : []),
                {
                  term: isKm ? "ម៉ោងផ្ញើ" : "Send time",
                  value: <span className="tabular-nums">{sendTimeText}</span>,
                },
              ].map((row) => (
                <div
                  key={row.term}
                  className={cx(
                    "flex items-baseline justify-between gap-3",
                    isKm && "leading-relaxed"
                  )}
                >
                  <dt className="shrink-0 text-text-secondary">{row.term}</dt>
                  <dd className="min-w-0 text-end wrap-break-word text-text-primary">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
            {audience.status === "failed" ? (
              <Button
                variant="secondary"
                size="small"
                type="button"
                className="self-start"
                onClick={audience.retry}
              >
                {isKm ? "រាប់ម្តងទៀត" : "Count again"}
              </Button>
            ) : null}
            {recipientCount === MAX_RECIPIENTS ? (
              <p
                className={cx(
                  "text-body-2-regular text-text-secondary",
                  isKm && "leading-relaxed"
                )}
              >
                {isKm
                  ? "សារជាក្រុមមួយទៅដល់អតិថិជនសកម្មថ្មីៗបំផុតរហូតដល់ 5,000 នាក់។"
                  : "One broadcast reaches at most 5,000 customers, the most recently active first."}
              </p>
            ) : null}
          </aside>
        </div>

        {/* Single sticky action bar (clears mobile bottom nav bar at bottom-20) */}
        <div className="pointer-events-none sticky bottom-20 z-30 mt-2 flex w-full justify-center pb-[env(safe-area-inset-bottom)] md:bottom-4">
          <div
            role="region"
            aria-label={isKm ? "សកម្មភាពទម្រង់សារជាក្រុម" : "Broadcast form actions"}
            className="pointer-events-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-3xl border border-border-button-default bg-background-full/95 px-4 py-3 shadow-md backdrop-blur-sm"
          >
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              {isEditing ? (
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiDeleteBinLine}
                  type="button"
                  disabled={isPending}
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  {isKm ? "លុបសារជាក្រុម" : "Delete broadcast"}
                </Button>
              ) : null}
              <ButtonNextLink
                variant="secondary"
                size="small"
                href="/dashboard/broadcasts"
                disabled={isPending}
              >
                {isKm ? "បោះបង់" : "Cancel"}
              </ButtonNextLink>
              <span
                className={cx(
                  "min-w-0 text-body-regular text-text-secondary tabular-nums max-sm:hidden",
                  isKm && "leading-relaxed"
                )}
              >
                {uploadMedia.pending
                  ? isKm
                    ? "កំពុងបញ្ចូលរូបភាព…"
                    : "Uploading photo…"
                  : `${recipientText} · ${sendTimeText}`}
              </span>
            </div>

            <LoadingButton
              size="small"
              leadingIcon={isEditing ? undefined : RiSendPlane2Line}
              isLoading={createBroadcast.pending || updateBroadcast.pending}
              type="submit"
              disabled={uploadMedia.pending}
            >
              {isEditing
                ? isKm
                  ? "រក្សាទុកការផ្លាស់ប្តូរ"
                  : "Save changes"
                : sendMode === "schedule"
                  ? isKm
                    ? "កំណត់ពេលផ្ញើ"
                    : "Schedule broadcast"
                  : isKm
                    ? "ផ្ញើសារជាក្រុម"
                    : "Send broadcast"}
            </LoadingButton>
          </div>
        </div>
      </form>

      <ConfirmModal
        isOpen={confirmOpen}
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
        confirmLabel={
          scheduledIso
            ? isKm
              ? "កំណត់ពេលផ្ញើ"
              : "Schedule broadcast"
            : isKm
              ? "ផ្ញើសារជាក្រុម"
              : "Send broadcast"
        }
        cancelLabel={isKm ? "បោះបង់" : "Cancel"}
        isLoading={createBroadcast.pending}
        onConfirm={() => void handleConfirmSend()}
      />

      <ConfirmModal
        isOpen={leaveGuard.isPrompting}
        onOpenChange={(open) => {
          if (!open) leaveGuard.stay()
        }}
        title={
          isEditing
            ? isKm
              ? "ចាកចេញដោយមិនរក្សាទុក?"
              : "Leave without saving?"
            : isKm
              ? "បោះបង់សារជាក្រុមនេះ?"
              : "Discard this broadcast?"
        }
        description={
          isEditing
            ? isKm
              ? "ការផ្លាស់ប្តូររបស់អ្នកនឹងបាត់បង់។"
              : "Your changes will be lost."
            : isKm
              ? "វាមិនទាន់បានផ្ញើទេ ហើយអ្វីដែលអ្នកបានសរសេរនឹងបាត់បង់។"
              : "It hasn't been sent, and what you wrote will be lost."
        }
        confirmLabel={isKm ? "ចាកចេញ" : "Leave"}
        cancelLabel={isKm ? "បន្តកែ" : "Keep editing"}
        onConfirm={leaveGuard.leave}
      />

      <ConfirmModal
        variant="danger"
        isOpen={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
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
        confirmLabel={isKm ? "លុបសារជាក្រុម" : "Delete broadcast"}
        cancelLabel={isKm ? "បោះបង់" : "Cancel"}
        isLoading={deleteBroadcast.pending}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
  )
}
