"use client"

import * as React from "react"
import {
  LIVE_COMMENT_PROVIDERS,
  LIVE_SESSION_PLATFORMS,
  type CreateLiveCaptureBody,
  type CreateLiveSessionBody,
  type LiveCommentCaptureDto,
  type LiveCommentProvider,
  type LiveSessionPlatform,
  type ReplyLiveCaptureBody,
} from "@hangbong/contracts"
import { RiChat3Line, RiLiveLine } from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTrigger,
} from "@workspace/ui/components/base/modal/modal"
import { NumberField } from "@workspace/ui/components/base/number-field/number-field"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { cx } from "@workspace/ui/utils/cx"
import { LIVE_PLATFORM_LABELS } from "@/lib/live-selling"

const PROVIDER_LABELS: Record<LiveCommentProvider, { en: string; km: string }> =
  {
    manual: { en: "Manual / Test", km: "បញ្ចូលដោយដៃ / សាកល្បង" },
    messenger: { en: "Facebook Messenger", km: "Facebook Messenger" },
    instagram: { en: "Instagram", km: "Instagram" },
    telegram: { en: "Telegram", km: "Telegram" },
  }

export function StartLiveSessionModal({
  isKm,
  disabled,
  pending,
  buttonLabel,
  buttonVariant = "primary",
  onSubmit,
}: {
  isKm: boolean
  disabled?: boolean
  pending: boolean
  buttonLabel?: string
  buttonVariant?: "primary" | "secondary"
  onSubmit: (body: CreateLiveSessionBody) => Promise<boolean>
}) {
  const [open, setOpen] = React.useState(false)
  const [title, setTitle] = React.useState("")
  const [platform, setPlatform] =
    React.useState<LiveSessionPlatform>("facebook")
  const [externalVideoId, setExternalVideoId] = React.useState("")
  const [ttlMinutes, setTtlMinutes] = React.useState(15)
  const [titleError, setTitleError] = React.useState<string | null>(null)
  const formId = React.useId()

  const handleSubmit = async (
    event: React.FormEvent,
    close: () => void
  ) => {
    event.preventDefault()
    if (pending) return
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setTitleError(
        isKm ? "សូមបញ្ចូលឈ្មោះវគ្គផ្សាយផ្ទាល់" : "Enter a live session title"
      )
      return
    }
    const ok = await onSubmit({
      title: trimmedTitle,
      platform,
      externalVideoId: externalVideoId.trim() || null,
      reservationTtlMinutes: Math.min(120, Math.max(1, Math.round(ttlMinutes))),
    })
    if (ok) {
      setTitle("")
      setExternalVideoId("")
      setTtlMinutes(15)
      setTitleError(null)
      close()
    }
  }

  return (
    <ModalTrigger isOpen={open} onOpenChange={setOpen}>
      <Button
        variant={buttonVariant}
        leadingIcon={RiLiveLine}
        isDisabled={disabled}
      >
        {buttonLabel ??
          (isKm ? "ចាប់ផ្តើមផ្សាយផ្ទាល់" : "Start live session")}
      </Button>
      <Modal size="md">
        {({ close }) => (
          <>
            <ModalHeader
              title={
                isKm
                  ? "ចាប់ផ្តើមវគ្គលក់ផ្ទាល់"
                  : "Start live selling session"
              }
              description={
                isKm
                  ? "កំណត់វគ្គផ្សាយផ្ទាល់ ដើម្បីចាប់យកមតិកម្មង់ និងរក្សាស្តុកដោយស្វ័យប្រវត្តិ។"
                  : "Capture live comments, reserve stock temporarily, and merge buyer carts."
              }
            />
            <ModalBody>
              <form
                id={formId}
                className="flex flex-col gap-4"
                onSubmit={(e) => void handleSubmit(e, close)}
                noValidate
              >
                <Input
                  label={isKm ? "ចំណងជើងវគ្គផ្សាយផ្ទាល់" : "Session title"}
                  placeholder={
                    isKm
                      ? "ឧ. លក់ផ្ទាល់យប់ថ្ងៃសុក្រ"
                      : "e.g. Friday Night Flash Live"
                  }
                  maxLength={160}
                  isRequired
                  value={title}
                  onChange={(next) => {
                    setTitle(next)
                    if (titleError) setTitleError(null)
                  }}
                  isInvalid={Boolean(titleError)}
                  errorMessage={titleError ?? undefined}
                  validationBehavior="aria"
                />
                <Select
                  label={isKm ? "បណ្តាញ" : "Platform"}
                  triggerClassName="w-full"
                  popoverClassName="w-(--trigger-width)"
                  selectedKey={platform}
                  onSelectionChange={(key) => {
                    const next = LIVE_SESSION_PLATFORMS.find((p) => p === key)
                    if (next) setPlatform(next)
                  }}
                >
                  {LIVE_SESSION_PLATFORMS.map((p) => {
                    const text = LIVE_PLATFORM_LABELS[p][isKm ? "km" : "en"]
                    return (
                      <SelectItem key={p} id={p} textValue={text}>
                        {text}
                      </SelectItem>
                    )
                  })}
                </Select>
                <Input
                  label={
                    isKm
                      ? "លេខសម្គាល់វីដេអូ ឬការផុស"
                      : "External video or post ID"
                  }
                  hint={
                    isKm
                      ? "មិនចាំបាច់ · ប្រើសម្រាប់ភ្ជាប់វីដេអូផ្សាយផ្ទាល់ FB / IG"
                      : "Optional · Links incoming FB / IG live comments to this session"
                  }
                  placeholder="e.g. 1234567890_9876543210"
                  maxLength={128}
                  value={externalVideoId}
                  onChange={setExternalVideoId}
                />
                <NumberField
                  label={
                    isKm
                      ? "រយៈពេលរក្សាស្តុក (នាទី)"
                      : "Stock hold duration (minutes)"
                  }
                  hint={
                    isKm
                      ? "ពី 1 ដល់ 120 នាទី (លំនាំដើម 15 នាទី)"
                      : "1 to 120 minutes before unpaid live holds expire"
                  }
                  minValue={1}
                  maxValue={120}
                  value={ttlMinutes}
                  onChange={(val) => {
                    if (Number.isFinite(val)) setTtlMinutes(val)
                  }}
                />
              </form>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>
                {isKm ? "បោះបង់" : "Cancel"}
              </Button>
              <LoadingButton type="submit" form={formId} isLoading={pending}>
                {isKm ? "ចាប់ផ្តើម" : "Start session"}
              </LoadingButton>
            </ModalFooter>
          </>
        )}
      </Modal>
    </ModalTrigger>
  )
}

export function RecordLiveCommentModal({
  isKm,
  disabled,
  pending,
  onSubmit,
}: {
  isKm: boolean
  disabled?: boolean
  pending: boolean
  onSubmit: (body: CreateLiveCaptureBody) => Promise<boolean>
}) {
  const [open, setOpen] = React.useState(false)
  const [buyerName, setBuyerName] = React.useState("")
  const [externalUserId, setExternalUserId] = React.useState("")
  const [provider, setProvider] =
    React.useState<LiveCommentProvider>("manual")
  const [commentText, setCommentText] = React.useState("")
  const [buyerError, setBuyerError] = React.useState<string | null>(null)
  const [commentError, setCommentError] = React.useState<string | null>(null)
  const formId = React.useId()

  const handleSubmit = async (
    event: React.FormEvent,
    close: () => void
  ) => {
    event.preventDefault()
    if (pending) return
    const cleanBuyer = buyerName.trim()
    const cleanComment = commentText.trim()
    const nextBuyerError = !cleanBuyer
      ? isKm
        ? "សូមបញ្ចូលឈ្មោះអ្នកទិញ"
        : "Enter the buyer name"
      : null
    const nextCommentError = !cleanComment
      ? isKm
        ? "សូមបញ្ចូលអត្ថបទមតិ"
        : "Enter the comment text"
      : null
    setBuyerError(nextBuyerError)
    setCommentError(nextCommentError)
    if (nextBuyerError || nextCommentError) return

    const ok = await onSubmit({
      buyerName: cleanBuyer,
      externalUserId: externalUserId.trim() || undefined,
      provider,
      commentText: cleanComment,
    })
    if (ok) {
      setCommentText("")
      setBuyerError(null)
      setCommentError(null)
      close()
    }
  }

  return (
    <ModalTrigger isOpen={open} onOpenChange={setOpen}>
      <Button
        variant="secondary"
        leadingIcon={RiChat3Line}
        isDisabled={disabled}
      >
        {isKm ? "កត់ត្រា / សាកល្បងមតិ" : "Record / Test comment"}
      </Button>
      <Modal size="md">
        {({ close }) => (
          <>
            <ModalHeader
              title={
                isKm
                  ? "កត់ត្រា ឬសាកល្បងមតិផ្សាយផ្ទាល់"
                  : "Record or test live comment"
              }
              description={
                isKm
                  ? "ដំណើរការកាត់កូដទំនិញ រក្សាស្តុក និងបញ្ចូលកន្ត្រកសម្រាប់អ្នកទិញដដែល។"
                  : "Runs live code parsing, stock hold, and buyer cart merging."
              }
            />
            <ModalBody>
              <form
                id={formId}
                className="flex flex-col gap-4"
                onSubmit={(e) => void handleSubmit(e, close)}
                noValidate
              >
                <Input
                  label={isKm ? "ឈ្មោះអ្នកទិញ" : "Buyer name"}
                  placeholder={isKm ? "ឧ. សុភា" : "e.g. Sophea"}
                  maxLength={120}
                  isRequired
                  value={buyerName}
                  onChange={(next) => {
                    setBuyerName(next)
                    if (buyerError) setBuyerError(null)
                  }}
                  isInvalid={Boolean(buyerError)}
                  errorMessage={buyerError ?? undefined}
                  validationBehavior="aria"
                />
                <Textarea
                  label={isKm ? "អត្ថបទមតិ" : "Comment text"}
                  placeholder={
                    isKm
                      ? "ឧ. A01 2 ឬ តម្លៃប៉ុន្មាន?"
                      : "e.g. A01 2 or How much is this?"
                  }
                  rows={3}
                  maxLength={2000}
                  isRequired
                  value={commentText}
                  onChange={(next) => {
                    setCommentText(next)
                    if (commentError) setCommentError(null)
                  }}
                  isInvalid={Boolean(commentError)}
                  hint={commentError ?? undefined}
                  validationBehavior="aria"
                />
                <Select
                  label={isKm ? "ប្រភព" : "Source"}
                  triggerClassName="w-full"
                  popoverClassName="w-(--trigger-width)"
                  selectedKey={provider}
                  onSelectionChange={(key) => {
                    const next = LIVE_COMMENT_PROVIDERS.find((p) => p === key)
                    if (next) setProvider(next)
                  }}
                >
                  {LIVE_COMMENT_PROVIDERS.map((p) => {
                    const text = PROVIDER_LABELS[p][isKm ? "km" : "en"]
                    return (
                      <SelectItem key={p} id={p} textValue={text}>
                        {text}
                      </SelectItem>
                    )
                  })}
                </Select>
                <Input
                  label={isKm ? "លេខសម្គាល់អ្នកទិញ" : "Buyer external ID"}
                  hint={
                    isKm
                      ? "មិនចាំបាច់ · ប្រើលេខដដែលដើម្បីសាកល្បងការបញ្ចូលកន្ត្រកពីមតិច្រើន"
                      : "Optional · Reuse the same ID to test multi-comment cart merging"
                  }
                  placeholder="e.g. fb-user-101"
                  maxLength={128}
                  value={externalUserId}
                  onChange={setExternalUserId}
                />
              </form>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" onClick={close}>
                {isKm ? "បោះបង់" : "Cancel"}
              </Button>
              <LoadingButton type="submit" form={formId} isLoading={pending}>
                {isKm ? "បញ្ជូនមតិ" : "Capture comment"}
              </LoadingButton>
            </ModalFooter>
          </>
        )}
      </Modal>
    </ModalTrigger>
  )
}

export function ReplyLiveCaptureModal({
  capture,
  isKm,
  pending,
  onClose,
  onSubmit,
}: {
  capture: LiveCommentCaptureDto | null
  isKm: boolean
  pending: boolean
  onClose: () => void
  onSubmit: (captureId: string, body: ReplyLiveCaptureBody) => Promise<boolean>
}) {
  const [replyText, setReplyText] = React.useState(() =>
    capture
      ? (capture.replyText ??
        (isKm
          ? `សួស្តី ${capture.buyerName}! សូមចុចតំណខាងក្រោមដើម្បីមើល និងកម្មង់ទំនិញនេះ។`
          : `Hi ${capture.buyerName}! Tap the link below to check stock and place your order.`))
      : ""
  )
  const [sendPublicReply, setSendPublicReply] = React.useState(false)
  const [sendPrivateDm, setSendPrivateDm] = React.useState(true)
  const [includeCheckoutLink, setIncludeCheckoutLink] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const formId = React.useId()

  if (!capture) return null

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (pending) return
    const trimmed = replyText.trim()
    if (!trimmed) {
      setError(isKm ? "សូមបញ្ចូលសារឆ្លើយតប" : "Enter a reply message")
      return
    }
    const ok = await onSubmit(capture.id, {
      replyText: trimmed,
      sendPublicReply,
      sendPrivateDm,
      includeCheckoutLink,
    })
    if (ok) onClose()
  }

  return (
    <Modal isOpen size="md" onOpenChange={(open) => !open && onClose()}>
      <ModalHeader
        title={
          isKm
            ? `ឆ្លើយតបទៅ ${capture.buyerName}`
            : `Reply to ${capture.buyerName}`
        }
        description={capture.commentText}
      />
      <ModalBody>
        <form
          id={formId}
          className="flex flex-col gap-4"
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
        >
          <Textarea
            label={isKm ? "សារឆ្លើយតប" : "Reply message"}
            rows={3}
            maxLength={1500}
            isRequired
            value={replyText}
            onChange={(next) => {
              setReplyText(next)
              if (error) setError(null)
            }}
            isInvalid={Boolean(error)}
            hint={error ?? undefined}
            validationBehavior="aria"
            className={cx(isKm && "leading-relaxed")}
          />
          <Switch isSelected={sendPrivateDm} onChange={setSendPrivateDm}>
            <span className={cx(isKm && "leading-relaxed")}>
              {isKm ? "ផ្ញើសារឯកជន (DM)" : "Send private DM"}
            </span>
          </Switch>
          <Switch isSelected={sendPublicReply} onChange={setSendPublicReply}>
            <span className={cx(isKm && "leading-relaxed")}>
              {isKm
                ? "ឆ្លើយជាសាធារណៈក្រោមមតិ"
                : "Post public comment reply"}
            </span>
          </Switch>
          <Switch
            isSelected={includeCheckoutLink}
            onChange={setIncludeCheckoutLink}
          >
            <span className={cx(isKm && "leading-relaxed")}>
              {isKm
                ? "ភ្ជាប់តំណហាង / តំណទូទាត់"
                : "Include shop / checkout link"}
            </span>
          </Switch>
        </form>
      </ModalBody>
      <ModalFooter>
        <Button variant="secondary" onClick={onClose}>
          {isKm ? "បោះបង់" : "Cancel"}
        </Button>
        <LoadingButton type="submit" form={formId} isLoading={pending}>
          {isKm ? "ផ្ញើការឆ្លើយតប" : "Send reply"}
        </LoadingButton>
      </ModalFooter>
    </Modal>
  )
}
