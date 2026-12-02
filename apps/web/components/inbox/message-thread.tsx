"use client"

import * as React from "react"
import {
  formatMinor,
  type ConversationStatus,
  type Currency,
  type InboxConversationItem,
  type InboxMessage,
  type InboxQuickReply,
  type OrderDraft,
  type PaymentRequest,
  type PaymentRequestStatus,
  type PaymentVerificationSource,
} from "@hangbong/contracts"
import {
  AlertCircleIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  BotIcon,
  CheckIcon,
  ClipboardListIcon,
  CopyIcon,
  ExternalLinkIcon,
  ImagePlusIcon,
  Maximize2Icon,
  PackageIcon,
  PauseIcon,
  PlayIcon,
  QrCodeIcon,
  RefreshCwIcon,
  SlashIcon,
  UserIcon,
  XIcon,
} from "lucide-react"

import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from "@workspace/ui/components/ui/attachment"
import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Bubble, BubbleContent, BubbleGroup } from "@workspace/ui/components/ui/bubble"
import { Button } from "@workspace/ui/components/ui/button"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@workspace/ui/components/ui/context-menu"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@workspace/ui/components/ui/drawer"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Marker, MarkerContent } from "@workspace/ui/components/ui/marker"
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
} from "@workspace/ui/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@workspace/ui/components/ui/message-scroller"
import { Skeleton } from "@workspace/ui/components/ui/skeleton"
import { Spinner } from "@workspace/ui/components/ui/spinner"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { Tooltip, TooltipProvider } from "@workspace/ui/components/ui/tooltip"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import {
  CONVERSATION_STATUS_META,
  containsKhmer,
  formatCustomerName,
  formatMessageTimestamp,
  formatTelegramHandle,
  prepareInboxAttachmentPayload,
  safeCustomerAvatar,
  type InboxImageMime,
} from "@/components/inbox/inbox-utils"
import {
  buildPublicPayUrl,
  formatRemainingCountdown,
  formatVerificationSourceLabel,
  isPaymentVerificationSourceProvider,
} from "@/lib/chat-commerce-state"
import type { Locale, ProductRecord } from "@/lib/hangbong-types"
import { filterQuickReplies, privateAttachmentUrl } from "@/lib/inbox-state"
import { buildThreadRenderItems } from "@/lib/inbox-thread-items"
import { toSafeMediaUrl } from "@/lib/media-url"
import { generateQrMatrix } from "@/lib/qr-svg"
import { cn } from "@/lib/utils"

export type PendingAttachmentPreview = {
  id: string
  previewUrl: string
  mimeType: InboxImageMime
}

type AttachmentPreviewState = {
  url: string
  label: string
  subtitle?: string
}

type ActiveQrModalState = {
  paymentRequestId: string | null
  publicToken: string | null
  title: string
  amountLabel: string | null
  status: PaymentRequestStatus
  statusMeta: { label: string; labelKm: string; type: BadgeType }
  expiresAt: string | null
  khqrString: string | null
  khqrImageUrl: string | null
  recipientName: string | null
}

interface MessageThreadProps {
  storeId: string
  impersonationSessionId?: string
  conversation: InboxConversationItem | null
  messages: readonly InboxMessage[]
  activeDrafts?: readonly OrderDraft[]
  paymentRequests?: readonly PaymentRequest[]
  storeProducts?: readonly ProductRecord[]
  unreadAfterSeq?: number | null
  messagesLoading: boolean
  loadingOlder: boolean
  hasMoreOlder: boolean
  sending: boolean
  togglingHandover: boolean
  updatingStatus: boolean
  uploadingAttachment: boolean
  retryingMessageId: string | null
  cancellingDraftId?: string | null
  checkingPaymentRequestId?: string | null
  canReply: boolean
  canCheckPayment?: boolean
  locale: Locale
  quickReplies: readonly InboxQuickReply[]
  draftText: string
  pendingAttachment: PendingAttachmentPreview | null
  onDraftTextChange: (next: string) => void
  onBackMobile: () => void
  onOpenCustomerSheet: () => void
  onOpenQuickRepliesDialog: () => void
  onOpenProductPicker?: () => void
  onOpenOrderDraft?: () => void
  onOpenPaymentRequest?: () => void
  onConfirmDraft?: (draft: OrderDraft) => void
  onCancelDraft?: (draftId: string) => void
  onCheckPaymentRequest?: (paymentRequestId: string) => void
  onLoadOlder: () => void
  onChangeStatus: (status: ConversationStatus) => void
  onToggleAutomation: (pause: boolean) => void
  onUploadAttachment: (payload: {
    imageBase64: string
    contentType: InboxImageMime
    previewUrl: string
  }) => void
  onClearPendingAttachment: () => void
  onUploadError: (message: string) => void
  onSend: () => void
  onRetryMessage: (messageId: string) => void
}

const PAYMENT_STATUS_BADGE: Record<
  PaymentRequestStatus,
  { label: string; labelKm: string; type: BadgeType }
> = {
  pending: { label: "Pending", labelKm: "រង់ចាំ", type: "amber" },
  verified: { label: "Verified", labelKm: "បានផ្ទៀងផ្ទាត់", type: "green" },
  expired: { label: "Expired", labelKm: "ផុតកំណត់", type: "gray" },
  review_required: {
    label: "Review required",
    labelKm: "ត្រូវពិនិត្យ",
    type: "red",
  },
  cancelled: { label: "Cancelled", labelKm: "បានបោះបង់", type: "gray" },
}

function readMetaString(
  meta: Record<string, unknown>,
  key: string
): string | null {
  const value = meta[key]
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function readMetaNumber(
  meta: Record<string, unknown>,
  key: string
): number | null {
  const value = meta[key]
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function readMetaCurrency(meta: Record<string, unknown>): Currency | null {
  const value = meta.currency
  return value === "USD" || value === "KHR" ? value : null
}

function readMetaVerificationSource(
  meta: Record<string, unknown>
): PaymentVerificationSource | null {
  const value = meta.verificationSource
  return value === "provider_verified" || value === "staff_confirmed"
    ? value
    : null
}

function isSafeExternalLink(url: string | null): url is string {
  if (!url) return false
  return (
    url.startsWith("https://") ||
    url.startsWith("http://") ||
    url.startsWith("/")
  )
}

function quickReplyBodyForLocale(
  reply: InboxQuickReply,
  locale: Locale
): string {
  if (locale === "km") {
    return reply.bodyKm.trim() || reply.bodyEn.trim()
  }
  return reply.bodyEn.trim() || reply.bodyKm.trim()
}

function resolveProductStockBadge(
  meta: Record<string, unknown>,
  product: ProductRecord | undefined,
  locale: Locale
): { label: string; type: BadgeType } | null {
  if (product) {
    if (!product.active) {
      return {
        label: locale === "km" ? "អស់ស្តុក" : "Out of stock",
        type: "red",
      }
    }
    if (product.variants.length > 0) {
      const available = product.variants.reduce(
        (sum, variant) => sum + Math.max(0, variant.onHand - variant.reserved),
        0
      )
      const minThreshold = product.variants.reduce(
        (min, variant) => Math.min(min, variant.lowStockThreshold),
        Number.POSITIVE_INFINITY
      )
      if (available <= 0) {
        return {
          label: locale === "km" ? "អស់ស្តុក" : "Out of stock",
          type: "red",
        }
      }
      if (available <= minThreshold) {
        return {
          label: locale === "km" ? "ស្តុកជិតអស់" : "Low stock",
          type: "amber",
        }
      }
      return {
        label: locale === "km" ? "មានស្តុក" : "In stock",
        type: "green",
      }
    }
  }

  const rawStatus = readMetaString(meta, "stockStatus")?.toLowerCase()
  if (rawStatus === "out_of_stock") {
    return {
      label: locale === "km" ? "អស់ស្តុក" : "Out of stock",
      type: "red",
    }
  }
  if (rawStatus === "low_stock") {
    return {
      label: locale === "km" ? "ស្តុកជិតអស់" : "Low stock",
      type: "amber",
    }
  }
  if (rawStatus === "in_stock") {
    return {
      label: locale === "km" ? "មានស្តុក" : "In stock",
      type: "green",
    }
  }
  return null
}

function resolveAttachmentLabel(
  msg: InboxMessage,
  index: number,
  locale: Locale
): string {
  const isReceiptContext =
    msg.type === "receipt" ||
    msg.type === "payment_request" ||
    Boolean(msg.body?.toLowerCase().includes("slip")) ||
    Boolean(msg.body?.toLowerCase().includes("receipt"))
  if (isReceiptContext) {
    return locale === "km"
      ? `បង្កាន់ដៃទូទាត់ ${index + 1}`
      : `Payment slip ${index > 0 ? `#${index + 1}` : ""}`.trim()
  }
  return locale === "km"
    ? `រូបភាព ${index + 1}`
    : `Photo ${index > 0 ? `#${index + 1}` : ""}`.trim()
}

export function MessageThread({
  storeId,
  impersonationSessionId,
  conversation,
  messages,
  activeDrafts = [],
  paymentRequests = [],
  storeProducts = [],
  unreadAfterSeq = null,
  messagesLoading,
  loadingOlder,
  hasMoreOlder,
  sending,
  togglingHandover,
  updatingStatus,
  uploadingAttachment,
  retryingMessageId,
  cancellingDraftId = null,
  checkingPaymentRequestId = null,
  canReply,
  canCheckPayment = false,
  locale,
  quickReplies,
  draftText,
  pendingAttachment,
  onDraftTextChange,
  onBackMobile,
  onOpenCustomerSheet,
  onOpenQuickRepliesDialog,
  onOpenProductPicker,
  onOpenOrderDraft,
  onOpenPaymentRequest,
  onConfirmDraft,
  onCancelDraft,
  onCheckPaymentRequest,
  onLoadOlder,
  onChangeStatus,
  onToggleAutomation,
  onUploadAttachment,
  onClearPendingAttachment,
  onUploadError,
  onSend,
  onRetryMessage,
}: MessageThreadProps) {
  const isMobile = useIsMobile()
  const viewportRef = React.useRef<HTMLDivElement | null>(null)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null)
  const prependSnapshotRef = React.useRef<{
    firstId: string
    scrollHeight: number
    scrollTop: number
  } | null>(null)

  const [slashDismissed, setSlashDismissed] = React.useState(false)
  const [highlightedIndex, setHighlightedIndex] = React.useState(0)
  const [nowMs, setNowMs] = React.useState<number | null>(null)
  const [previewAttachment, setPreviewAttachment] =
    React.useState<AttachmentPreviewState | null>(null)
  const [activeQrModal, setActiveQrModal] =
    React.useState<ActiveQrModalState | null>(null)

  const paymentRequestById = React.useMemo(() => {
    const byId = new Map<string, PaymentRequest>()
    for (const pr of paymentRequests) byId.set(pr.id, pr)
    return byId
  }, [paymentRequests])

  const paymentRequestByToken = React.useMemo(() => {
    const byToken = new Map<string, PaymentRequest>()
    for (const pr of paymentRequests) byToken.set(pr.publicToken, pr)
    return byToken
  }, [paymentRequests])

  const productsById = React.useMemo(() => {
    const map = new Map<string, ProductRecord>()
    for (const prod of storeProducts) map.set(prod.id, prod)
    return map
  }, [storeProducts])

  const hasPendingTimer = React.useMemo(() => {
    if (activeQrModal?.status === "pending") return true
    return messages.some((msg) => {
      if (msg.type !== "payment_request") return false
      const meta = msg.metadata ?? {}
      const prId = readMetaString(meta, "paymentRequestId")
      const token = readMetaString(meta, "publicToken")
      const linked =
        (prId ? paymentRequestById.get(prId) : undefined) ??
        (token ? paymentRequestByToken.get(token) : undefined)
      const status =
        linked?.status ??
        ((readMetaString(meta, "status") as PaymentRequestStatus | null) ??
          "pending")
      return status === "pending"
    })
  }, [activeQrModal, messages, paymentRequestById, paymentRequestByToken])

  React.useEffect(() => {
    const initTimer = window.setTimeout(() => setNowMs(Date.now()), 0)
    if (!hasPendingTimer) {
      return () => window.clearTimeout(initTimer)
    }
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => {
      window.clearTimeout(initTimer)
      window.clearInterval(interval)
    }
  }, [hasPendingTimer])

  React.useLayoutEffect(() => {
    const snap = prependSnapshotRef.current
    const viewport = viewportRef.current
    if (!snap || !viewport || messages.length === 0) return
    const nextFirstId = messages[0]!.id
    if (nextFirstId !== snap.firstId) {
      const delta = viewport.scrollHeight - snap.scrollHeight
      if (delta > 0) {
        viewport.scrollTop = snap.scrollTop + delta
      }
      prependSnapshotRef.current = null
    }
  }, [messages])

  const slashMatch = React.useMemo(() => {
    if (!canReply || slashDismissed) return null
    if (!draftText.startsWith("/")) return null
    const spaceIdx = draftText.search(/\s/)
    if (spaceIdx !== -1) return null
    return draftText.slice(1)
  }, [canReply, draftText, slashDismissed])

  const filteredReplies = React.useMemo(() => {
    if (slashMatch === null) return []
    return filterQuickReplies(quickReplies, slashMatch).slice(0, 8)
  }, [quickReplies, slashMatch])

  const showQuickReplyPicker = slashMatch !== null
  const activeHighlightedIndex =
    filteredReplies.length === 0
      ? 0
      : Math.min(highlightedIndex, filteredReplies.length - 1)

  const renderItems = React.useMemo(
    () =>
      buildThreadRenderItems({
        messages,
        locale,
        nowMs,
        unreadAfterSeq,
        automationPausedAt: conversation?.automationPausedAt ?? null,
      }),
    [conversation?.automationPausedAt, locale, messages, nowMs, unreadAfterSeq]
  )

  const liveQrState = React.useMemo(() => {
    if (!activeQrModal) return null
    const fresh = activeQrModal.paymentRequestId
      ? paymentRequestById.get(activeQrModal.paymentRequestId)
      : activeQrModal.publicToken
        ? paymentRequestByToken.get(activeQrModal.publicToken)
        : undefined
    if (!fresh) return activeQrModal
    return {
      ...activeQrModal,
      status: fresh.status,
      statusMeta:
        PAYMENT_STATUS_BADGE[fresh.status] ?? PAYMENT_STATUS_BADGE.pending,
      expiresAt: fresh.expiresAt,
      khqrString: fresh.khqrString ?? activeQrModal.khqrString,
      khqrImageUrl: fresh.khqrImageUrl ?? activeQrModal.khqrImageUrl,
      recipientName: fresh.recipientMerchantName,
    }
  }, [activeQrModal, paymentRequestById, paymentRequestByToken])

  const modalQrPayload = React.useMemo(() => {
    if (!liveQrState) return null
    if (liveQrState.khqrString) return liveQrState.khqrString
    if (liveQrState.publicToken && typeof window !== "undefined") {
      return buildPublicPayUrl(window.location.origin, liveQrState.publicToken)
    }
    return null
  }, [liveQrState])

  const modalQrMatrix = React.useMemo(() => {
    if (!modalQrPayload) return null
    const byteLength = new TextEncoder().encode(modalQrPayload).length
    if (byteLength > 213) return null
    return generateQrMatrix(modalQrPayload)
  }, [modalQrPayload])

  const handleLoadOlderClick = () => {
    const viewport = viewportRef.current
    if (viewport && messages.length > 0) {
      prependSnapshotRef.current = {
        firstId: messages[0]!.id,
        scrollHeight: viewport.scrollHeight,
        scrollTop: viewport.scrollTop,
      }
    }
    onLoadOlder()
  }

  const copyTextToClipboard = (text: string, heading: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text)
    }
    toast.success({ heading })
  }

  const copyPayLink = (token: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : ""
    const url = buildPublicPayUrl(origin, token)
    copyTextToClipboard(
      url,
      locale === "km"
        ? "បានចម្លងតំណទូទាត់"
        : "Payment status link copied"
    )
  }

  const applyQuickReply = React.useCallback(
    (reply: InboxQuickReply) => {
      const text = quickReplyBodyForLocale(reply, locale)
      onDraftTextChange(text)
      setSlashDismissed(false)
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus()
      })
    },
    [locale, onDraftTextChange]
  )

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    const prepared = await prepareInboxAttachmentPayload(file)
    if (!prepared.ok) {
      onUploadError(prepared.message)
      return
    }
    onUploadAttachment({
      imageBase64: prepared.imageBase64,
      contentType: prepared.contentType,
      previewUrl: prepared.previewUrl,
    })
  }

  const handleTextareaKeyDown = (
    event: React.KeyboardEvent<HTMLTextAreaElement>
  ) => {
    if (showQuickReplyPicker && filteredReplies.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault()
        setHighlightedIndex((idx) => (idx + 1) % filteredReplies.length)
        return
      }
      if (event.key === "ArrowUp") {
        event.preventDefault()
        setHighlightedIndex(
          (idx) => (idx - 1 + filteredReplies.length) % filteredReplies.length
        )
        return
      }
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault()
        const picked = filteredReplies[activeHighlightedIndex]
        if (picked) applyQuickReply(picked)
        return
      }
      if (event.key === "Escape") {
        event.preventDefault()
        setSlashDismissed(true)
        return
      }
    }

    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      if (!sending && (draftText.trim() || pendingAttachment)) {
        onSend()
      }
    }
  }

  if (!conversation) {
    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center bg-bg-base p-6">
        <EmptyState
          size="page"
          icon="chat-bubbles"
          title="Select a conversation"
          description="Choose a Telegram customer thread from the left to view messages and reply."
        />
      </div>
    )
  }

  const customerName = formatCustomerName(conversation.customer)
  const customerHandle = formatTelegramHandle(
    conversation.customer.telegramUsername
  )
  const isPaused = conversation.automationPausedAt !== null
  const statusMeta = CONVERSATION_STATUS_META[conversation.status]
  const canSubmit =
    canReply &&
    !sending &&
    !uploadingAttachment &&
    (Boolean(draftText.trim()) || Boolean(pendingAttachment))

  const renderMessageRichCard = (
    msg: InboxMessage,
    linkedPaymentRequest: PaymentRequest | null
  ) => {
    const meta = msg.metadata ?? {}

    if (msg.type === "product_card") {
      const productId = readMetaString(meta, "productId")
      const storeProduct = productId ? productsById.get(productId) : undefined
      const name = readMetaString(meta, "name") ?? msg.body ?? "Product"
      const priceLabel = readMetaString(meta, "priceLabel")
      const deepLink = readMetaString(meta, "deepLink")
      const imageUrl = toSafeMediaUrl(
        readMetaString(meta, "imageUrl") ?? storeProduct?.imageUrl ?? null
      )
      const stockBadge = resolveProductStockBadge(meta, storeProduct, locale)

      return (
        <div className="flex w-full max-w-sm flex-col gap-2 rounded-xl border border-border-gray bg-bg-primary p-3 text-text-primary">
          <div className="flex items-center gap-3">
            {imageUrl ? (
              <div className="size-12 shrink-0 overflow-hidden rounded-lg bg-bg-secondary ring-1 ring-inset ring-border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl}
                  alt={name}
                  className="block size-full object-cover"
                />
              </div>
            ) : (
              <div className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-bg-secondary text-text-tertiary ring-1 ring-inset ring-border">
                <PackageIcon aria-hidden="true" className="size-4" />
              </div>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span
                className={cn(
                  "truncate text-body-small-medium text-text-primary",
                  containsKhmer(name) && "leading-relaxed"
                )}
              >
                {name}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {priceLabel ? (
                  <span className="text-body-small-medium text-text-secondary tabular-nums">
                    {priceLabel}
                  </span>
                ) : null}
                {stockBadge ? (
                  <Badge
                    title={stockBadge.label}
                    type={stockBadge.type}
                    size="micro"
                  />
                ) : null}
              </div>
            </div>
          </div>

          {isSafeExternalLink(deepLink) ? (
            <div className="flex items-center justify-between gap-2 border-t border-border-gray pt-2">
              <span
                className={cn(
                  "truncate font-mono text-body-micro-regular text-text-tertiary",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {locale === "km" ? "តំណ Telegram" : "Telegram link"}
              </span>
              <Button mode="secondary" size="micro" asChild>
                <a href={deepLink} target="_blank" rel="noreferrer">
                  <span>{locale === "km" ? "មើលផលិតផល" : "View product"}</span>
                  <ExternalLinkIcon
                    aria-hidden="true"
                    className="size-3 shrink-0"
                  />
                </a>
              </Button>
            </div>
          ) : null}
        </div>
      )
    }

    if (msg.type === "payment_request") {
      const paymentRequestId =
        linkedPaymentRequest?.id ?? readMetaString(meta, "paymentRequestId")
      const publicToken =
        linkedPaymentRequest?.publicToken ?? readMetaString(meta, "publicToken")
      const title =
        linkedPaymentRequest?.title ??
        readMetaString(meta, "title") ??
        "KHQR payment"
      const amountMinor =
        linkedPaymentRequest?.amountMinor ?? readMetaNumber(meta, "amountMinor")
      const currency = linkedPaymentRequest?.currency ?? readMetaCurrency(meta)
      const amountLabel =
        amountMinor !== null && currency ? formatMinor(amountMinor, currency) : null
      const status =
        linkedPaymentRequest?.status ??
        ((readMetaString(meta, "status") as PaymentRequestStatus | null) ??
          "pending")
      const prStatusMeta =
        PAYMENT_STATUS_BADGE[status] ?? PAYMENT_STATUS_BADGE.pending
      const expiresAt =
        linkedPaymentRequest?.expiresAt ?? readMetaString(meta, "expiresAt")
      const countdown =
        status === "pending" && expiresAt
          ? formatRemainingCountdown(expiresAt, nowMs)
          : null
      const verificationSource =
        linkedPaymentRequest?.verificationSource ??
        readMetaVerificationSource(meta)
      const sourceLabel = formatVerificationSourceLabel(verificationSource)
      const isProvider = isPaymentVerificationSourceProvider(verificationSource)
      const khqrString =
        linkedPaymentRequest?.khqrString ?? readMetaString(meta, "khqrString")
      const khqrImageUrl =
        linkedPaymentRequest?.khqrImageUrl ?? readMetaString(meta, "khqrImageUrl")
      const canShowCheck =
        Boolean(canCheckPayment && onCheckPaymentRequest && paymentRequestId) &&
        (status === "pending" || status === "review_required")

      return (
        <div className="flex w-full max-w-sm flex-col gap-2 rounded-xl border border-border-gray bg-bg-primary px-3.5 py-2.5 text-text-primary">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="shrink-0 rounded bg-red-muted-fill px-1.5 py-0.5 text-body-micro-medium text-red-emphasis">
                KHQR
              </span>
              <span
                className={cn(
                  "truncate text-body-mini-medium text-text-secondary",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {locale === "km" ? "សំណើទូទាត់" : "Payment request"}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {countdown && !countdown.expired ? (
                <span className="font-mono text-body-micro-regular text-text-tertiary tabular-nums">
                  {countdown.label}
                </span>
              ) : null}
              <Badge
                title={locale === "km" ? prStatusMeta.labelKm : prStatusMeta.label}
                type={prStatusMeta.type}
                size="micro"
              />
            </div>
          </div>

          <div className="flex items-baseline justify-between gap-3">
            <span
              className={cn(
                "min-w-0 truncate text-body-small-medium text-text-primary",
                containsKhmer(title) && "leading-relaxed"
              )}
            >
              {title}
            </span>
            {amountLabel ? (
              <span
                className={cn(
                  "shrink-0 text-body-regular-medium tabular-nums",
                  status === "verified"
                    ? "text-green-emphasis"
                    : "text-text-primary"
                )}
              >
                {amountLabel}
              </span>
            ) : null}
          </div>

          {sourceLabel ? (
            <div className="flex items-center gap-1.5">
              <Badge
                title={
                  locale === "km"
                    ? isProvider
                      ? "ផ្ទៀងផ្ទាត់ដោយ Bakong"
                      : "បញ្ជាក់ដោយបុគ្គលិក"
                    : sourceLabel
                }
                type={isProvider ? "green" : "blue"}
                size="micro"
              />
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {canShowCheck && paymentRequestId ? (
              <Button
                type="button"
                mode="secondary"
                size="micro"
                iconStart={<RefreshCwIcon aria-hidden="true" />}
                loading={{
                  isLoading: checkingPaymentRequestId === paymentRequestId,
                }}
                disabled={Boolean(checkingPaymentRequestId)}
                onClick={() => onCheckPaymentRequest?.(paymentRequestId)}
              >
                {locale === "km" ? "ពិនិត្យការទូទាត់" : "Check payment"}
              </Button>
            ) : null}

            {publicToken || khqrString || khqrImageUrl ? (
              <Button
                type="button"
                mode="secondary"
                size="micro"
                iconStart={<QrCodeIcon aria-hidden="true" />}
                onClick={() =>
                  setActiveQrModal({
                    paymentRequestId,
                    publicToken,
                    title,
                    amountLabel,
                    status,
                    statusMeta: prStatusMeta,
                    expiresAt,
                    khqrString,
                    khqrImageUrl,
                    recipientName:
                      linkedPaymentRequest?.recipientMerchantName ?? null,
                  })
                }
              >
                {locale === "km" ? "មើល QR" : "View QR"}
              </Button>
            ) : null}

            {publicToken ? (
              <Button
                type="button"
                mode="ghost"
                size="micro"
                iconStart={<CopyIcon aria-hidden="true" />}
                onClick={() => copyPayLink(publicToken)}
              >
                {locale === "km" ? "ចម្លងតំណ" : "Copy link"}
              </Button>
            ) : null}
          </div>
        </div>
      )
    }

    // msg.type === "receipt"
    const publicToken =
      linkedPaymentRequest?.publicToken ?? readMetaString(meta, "publicToken")
    const amountMinor =
      linkedPaymentRequest?.amountMinor ?? readMetaNumber(meta, "amountMinor")
    const currency = linkedPaymentRequest?.currency ?? readMetaCurrency(meta)
    const verificationSource =
      linkedPaymentRequest?.verificationSource ??
      readMetaVerificationSource(meta)
    const sourceLabel =
      formatVerificationSourceLabel(verificationSource) ?? "Verified"
    const isProvider = isPaymentVerificationSourceProvider(verificationSource)
    const providerTxRef =
      linkedPaymentRequest?.providerTxRef ?? readMetaString(meta, "providerTxRef")

    return (
      <div className="flex w-full max-w-sm flex-col gap-2 rounded-xl border border-border-gray bg-bg-primary px-3.5 py-2.5 text-text-primary">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-green-muted-fill px-1.5 py-0.5 text-body-micro-medium text-green-emphasis">
              KHQR
            </span>
            <span className="text-body-mini-medium text-text-secondary">
              {locale === "km" ? "បង្កាន់ដៃទូទាត់" : "Payment receipt"}
            </span>
          </div>
          <Badge
            title={
              locale === "km"
                ? isProvider
                  ? "ផ្ទៀងផ្ទាត់ដោយ Bakong"
                  : "បញ្ជាក់ដោយបុគ្គលិក"
                : sourceLabel
            }
            type={isProvider ? "green" : "blue"}
            size="micro"
          />
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <span
            className={cn(
              "min-w-0 truncate text-body-small-regular text-text-primary",
              containsKhmer(msg.body) && "leading-relaxed"
            )}
          >
            {msg.body ?? "Payment verified"}
          </span>
          {amountMinor !== null && currency ? (
            <span className="shrink-0 text-body-regular-medium text-green-emphasis tabular-nums">
              {formatMinor(amountMinor, currency)}
            </span>
          ) : null}
        </div>
        {providerTxRef ? (
          <span className="truncate font-mono text-body-micro-regular text-text-tertiary">
            Ref {providerTxRef}
          </span>
        ) : null}
        {publicToken ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <Button mode="secondary" size="micro" asChild>
              <a
                href={`/pay/${encodeURIComponent(publicToken)}`}
                target="_blank"
                rel="noreferrer"
              >
                <span>{locale === "km" ? "មើលបង្កាន់ដៃ" : "View receipt"}</span>
                <ExternalLinkIcon
                  aria-hidden="true"
                  className="size-3 shrink-0"
                />
              </a>
            </Button>
            <Button
              type="button"
              mode="ghost"
              size="micro"
              iconStart={<CopyIcon aria-hidden="true" />}
              onClick={() => copyPayLink(publicToken)}
            >
              {locale === "km" ? "ចម្លងតំណ" : "Copy link"}
            </Button>
          </div>
        ) : null}
      </div>
    )
  }

  const renderMessageDeliveryStatus = (msg: InboxMessage) => {
    if (msg.direction !== "outbound") return null
    if (msg.deliveryStatus === "pending") {
      return (
        <span className="inline-flex items-center gap-1 text-text-tertiary">
          <Spinner className="size-3" />
          <span>{locale === "km" ? "កំពុងផ្ញើ" : "Sending"}</span>
        </span>
      )
    }
    if (msg.deliveryStatus === "failed") {
      const errorText = msg.deliveryError ?? "Telegram delivery failed"
      return (
        <span className="inline-flex items-center gap-1.5">
          <Tooltip content={errorText} focusableTrigger>
            <span className="inline-flex items-center gap-1 text-red-emphasis">
              <AlertCircleIcon aria-hidden="true" className="size-3 shrink-0" />
              <span>{locale === "km" ? "បរាជ័យ" : "Failed"}</span>
            </span>
          </Tooltip>
          {canReply ? (
            <Button
              type="button"
              mode="ghost"
              size="micro"
              iconStart="refresh"
              loading={{ isLoading: retryingMessageId === msg.id }}
              onClick={() => onRetryMessage(msg.id)}
            >
              {locale === "km" ? "សាកល្បងម្តងទៀត" : "Retry"}
            </Button>
          ) : null}
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1 text-text-tertiary">
        <CheckIcon aria-hidden="true" className="size-3 shrink-0" />
        <span>{locale === "km" ? "បានផ្ញើ" : "Sent"}</span>
      </span>
    )
  }

  const renderSingleMessageWithMenu = (
    msg: InboxMessage,
    groupMeta: { isFirst: boolean; isLast: boolean; groupSize: number }
  ) => {
    const isRichCard =
      msg.type === "product_card" ||
      msg.type === "payment_request" ||
      msg.type === "receipt"
    const isOutbound = msg.direction === "outbound"
    const isFailed = isOutbound && msg.deliveryStatus === "failed"
    const hasKhmer = containsKhmer(msg.body)
    const attachments = msg.attachments ?? []
    const meta = msg.metadata ?? {}

    const linkedPaymentRequest = (() => {
      const prId = readMetaString(meta, "paymentRequestId")
      const token = readMetaString(meta, "publicToken")
      return (
        (prId ? paymentRequestById.get(prId) : undefined) ??
        (token ? paymentRequestByToken.get(token) : undefined) ??
        null
      )
    })()

    const payToken =
      linkedPaymentRequest?.publicToken ?? readMetaString(meta, "publicToken")
    const copyableText = msg.body?.trim() || readMetaString(meta, "name") || null

    const bubbleCornersClass =
      groupMeta.groupSize > 1
        ? isOutbound
          ? cn(
              !groupMeta.isFirst && "rounded-tr-md",
              !groupMeta.isLast && "rounded-br-md"
            )
          : cn(
              !groupMeta.isFirst && "rounded-tl-md",
              !groupMeta.isLast && "rounded-bl-md"
            )
        : undefined

    const bubbleNode = (
      <div className="flex w-full min-w-0 flex-col gap-1.5 group-data-[align=end]/message:items-end">
        {attachments.length > 0 ? (
          <AttachmentGroup
            className={cn(isOutbound && "justify-end")}
          >
            {attachments.map((att, attIdx) => {
              const src = privateAttachmentUrl(
                storeId,
                att.id,
                impersonationSessionId
              )
              const attLabel = resolveAttachmentLabel(msg, attIdx, locale)
              const sizeKb = Math.max(1, Math.round(att.byteSize / 1024))
              return (
                <Attachment key={att.id} state="done" size="default">
                  <AttachmentMedia variant="image" className="size-14 rounded-lg">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={attLabel} />
                  </AttachmentMedia>
                  <AttachmentContent>
                    <AttachmentTitle
                      className={cn(
                        "text-body-mini-medium",
                        containsKhmer(attLabel) && "leading-relaxed"
                      )}
                    >
                      {attLabel}
                    </AttachmentTitle>
                    <AttachmentDescription className="tabular-nums">
                      {sizeKb} KB · {att.mimeType.replace("image/", "")}
                    </AttachmentDescription>
                  </AttachmentContent>
                  <AttachmentActions>
                    <Maximize2Icon
                      aria-hidden="true"
                      className="size-3.5 text-text-tertiary"
                    />
                  </AttachmentActions>
                  <AttachmentTrigger
                    aria-label={`Preview ${attLabel}`}
                    onClick={() =>
                      setPreviewAttachment({
                        url: src,
                        label: attLabel,
                        subtitle: formatMessageTimestamp(msg.createdAt),
                      })
                    }
                  />
                </Attachment>
              )
            })}
          </AttachmentGroup>
        ) : null}

        {isRichCard ? (
          <Bubble
            variant="ghost"
            align={isOutbound ? "end" : "start"}
            className="w-full max-w-sm"
          >
            <BubbleContent asChild>
              {renderMessageRichCard(msg, linkedPaymentRequest)}
            </BubbleContent>
          </Bubble>
        ) : msg.body ? (
          <Bubble
            variant={isFailed ? "destructive" : isOutbound ? "tinted" : "muted"}
            align={isOutbound ? "end" : "start"}
          >
            <BubbleContent
              className={cn(
                bubbleCornersClass,
                hasKhmer && "leading-relaxed"
              )}
            >
              {msg.body}
            </BubbleContent>
          </Bubble>
        ) : msg.type !== "image" ? (
          <Bubble variant="secondary" align={isOutbound ? "end" : "start"}>
            <BubbleContent className="text-body-mini-regular text-text-secondary">
              {msg.type.replaceAll("_", " ")}
            </BubbleContent>
          </Bubble>
        ) : null}
      </div>
    )

    const hasMenuActions = Boolean(
      copyableText || payToken || (isFailed && canReply)
    )

    if (!hasMenuActions) {
      return bubbleNode
    }

    return (
      <ContextMenu>
        <ContextMenuTrigger asChild>{bubbleNode}</ContextMenuTrigger>
        <ContextMenuContent>
          {copyableText ? (
            <ContextMenuItem
              onSelect={() =>
                copyTextToClipboard(
                  copyableText,
                  locale === "km" ? "បានចម្លងអត្ថបទ" : "Copied message text"
                )
              }
            >
              <CopyIcon aria-hidden="true" />
              <span>{locale === "km" ? "ចម្លងអត្ថបទ" : "Copy text"}</span>
            </ContextMenuItem>
          ) : null}
          {payToken ? (
            <ContextMenuItem onSelect={() => copyPayLink(payToken)}>
              <QrCodeIcon aria-hidden="true" />
              <span>
                {locale === "km" ? "ចម្លងតំណទូទាត់" : "Copy payment link"}
              </span>
            </ContextMenuItem>
          ) : null}
          {isFailed && canReply ? (
            <>
              {(copyableText || payToken) ? <ContextMenuSeparator /> : null}
              <ContextMenuItem onSelect={() => onRetryMessage(msg.id)}>
                <RefreshCwIcon aria-hidden="true" />
                <span>
                  {locale === "km" ? "ផ្ញើឡើងវិញ" : "Retry failed send"}
                </span>
              </ContextMenuItem>
            </>
          ) : null}
        </ContextMenuContent>
      </ContextMenu>
    )
  }

  return (
    <TooltipProvider delayDuration={250}>
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-bg-base">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border-gray bg-bg-primary px-3 py-2.5 md:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              type="button"
              mode="ghost"
              size="icon-sm"
              aria-label="Back to conversations"
              className="md:hidden"
              onClick={onBackMobile}
            >
              <ArrowLeftIcon aria-hidden="true" className="size-4" />
            </Button>
            <Avatar
              src={safeCustomerAvatar(conversation.customer.avatarUrl)}
              fallbackText={customerName}
              size={34}
              textSize="small"
              className="rounded-full"
            />
            <div className="flex min-w-0 flex-col">
              <span
                className={cn(
                  "truncate text-body-small-medium text-text-primary",
                  containsKhmer(customerName) && "leading-relaxed"
                )}
              >
                {customerName}
              </span>
              {customerHandle ? (
                <span className="truncate font-mono text-body-micro-regular text-text-tertiary">
                  {customerHandle}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {canReply ? (
              <Dropdown.Root>
                <Dropdown.Trigger
                  buttonWithChevron
                  size="small"
                  disabled={updatingStatus}
                  aria-label="Conversation status"
                  className="min-w-28 justify-between"
                >
                  {locale === "km" ? statusMeta.labelKm : statusMeta.label}
                </Dropdown.Trigger>
                <Dropdown.Content align="end" size={160}>
                  <Dropdown.RadioGroup
                    value={conversation.status}
                    onValueChange={(next) =>
                      onChangeStatus(next as ConversationStatus)
                    }
                  >
                    <Dropdown.RadioItem value="open" className="transition-none">
                      Open
                    </Dropdown.RadioItem>
                    <Dropdown.RadioItem
                      value="pending"
                      className="transition-none"
                    >
                      Pending
                    </Dropdown.RadioItem>
                    <Dropdown.RadioItem
                      value="resolved"
                      className="transition-none"
                    >
                      Resolved
                    </Dropdown.RadioItem>
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>
            ) : (
              <Badge
                title={statusMeta.label}
                type={statusMeta.badgeType}
                size="small"
              />
            )}

            <Button
              type="button"
              mode="ghost"
              size="icon-sm"
              aria-label="Open customer details"
              className="xl:hidden"
              onClick={onOpenCustomerSheet}
            >
              <UserIcon aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </header>

        <div
          className={cn(
            "flex shrink-0 items-center justify-between gap-2 border-b border-border-gray px-4 py-2 text-body-mini-regular",
            isPaused ? "bg-amber-muted-fill/60" : "bg-bg-secondary"
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <BotIcon
              aria-hidden="true"
              className={cn(
                "size-3.5 shrink-0",
                isPaused ? "text-amber-emphasis" : "text-text-secondary"
              )}
            />
            <span
              className={cn(
                "truncate",
                locale === "km" && "leading-relaxed",
                isPaused
                  ? "font-medium text-amber-emphasis"
                  : "text-text-secondary"
              )}
            >
              {isPaused
                ? locale === "km"
                  ? "ផ្អាកបូតសម្រាប់ការឆ្លើយតបផ្ទាល់"
                  : "Bot paused for human handover"
                : locale === "km"
                  ? "ការឆ្លើយតបស្វ័យប្រវត្តិកំពុងបើក"
                  : "Auto-replies active"}
            </span>
          </div>

          {canReply ? (
            <Button
              type="button"
              mode="secondary"
              size="micro"
              iconStart={
                isPaused ? (
                  <PlayIcon aria-hidden="true" />
                ) : (
                  <PauseIcon aria-hidden="true" />
                )
              }
              loading={{ isLoading: togglingHandover }}
              onClick={() => onToggleAutomation(!isPaused)}
            >
              {isPaused
                ? locale === "km"
                  ? "បន្តបូត"
                  : "Resume bot"
                : locale === "km"
                  ? "ផ្អាកបូត"
                  : "Pause bot"}
            </Button>
          ) : null}
        </div>

        {activeDrafts.length > 0 ? (
          <div className="flex shrink-0 flex-col divide-y divide-border-gray border-b border-border-gray bg-bg-secondary px-4">
            {activeDrafts.map((draft) => (
              <div
                key={draft.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-body-mini-regular"
              >
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="text-body-mini-medium text-text-primary">
                    Order draft
                  </span>
                  <span className="text-text-secondary tabular-nums">
                    {draft.items.length}{" "}
                    {draft.items.length === 1 ? "item" : "items"} ·{" "}
                    {formatMinor(draft.totalMinor, draft.currency)}
                  </span>
                  {draft.note ? (
                    <span className="hidden truncate text-text-tertiary sm:inline">
                      {draft.note}
                    </span>
                  ) : null}
                </div>
                {canReply ? (
                  <div className="flex shrink-0 items-center gap-1.5">
                    {onConfirmDraft ? (
                      <Button
                        type="button"
                        mode="secondary"
                        size="micro"
                        onClick={() => onConfirmDraft(draft)}
                      >
                        Confirm draft
                      </Button>
                    ) : null}
                    {onCancelDraft ? (
                      <Button
                        type="button"
                        mode="ghost"
                        size="micro"
                        iconStart="x"
                        loading={{ isLoading: cancellingDraftId === draft.id }}
                        disabled={cancellingDraftId !== null}
                        onClick={() => onCancelDraft(draft.id)}
                      >
                        Cancel
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        <div className="relative flex min-h-0 flex-1 flex-col">
          <MessageScrollerProvider
            key={conversation.id}
            autoScroll
            defaultScrollPosition="end"
          >
            <MessageScroller className="min-h-0 flex-1">
              <MessageScrollerViewport
                ref={viewportRef}
                preserveScrollOnPrepend
              >
                <MessageScrollerContent className="px-3 py-4 md:px-4">
                  {hasMoreOlder ? (
                    <div className="flex justify-center pb-1">
                      <Button
                        type="button"
                        mode="secondary"
                        size="small"
                        iconStart="arrow-up"
                        loading={{ isLoading: loadingOlder }}
                        onClick={handleLoadOlderClick}
                      >
                        {locale === "km"
                          ? "ផ្ទុកសារចាស់ៗ"
                          : "Load older messages"}
                      </Button>
                    </div>
                  ) : null}

                  {messagesLoading && messages.length === 0 ? (
                    <div className="flex flex-col gap-3 py-4">
                      <Skeleton className="h-12 w-56 rounded-xl" />
                      <Skeleton className="ml-auto h-12 w-64 rounded-xl" />
                      <Skeleton className="h-16 w-60 rounded-xl" />
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center py-8">
                      <EmptyState
                        size="inline"
                        icon="message-square"
                        title="No messages yet"
                        description="Messages with this customer on Telegram appear here."
                      />
                    </div>
                  ) : (
                    renderItems.map((item, idx) => {
                      const isLastItem = idx === renderItems.length - 1

                      if (item.kind === "date_marker") {
                        return (
                          <MessageScrollerItem
                            key={item.key}
                            scrollAnchor={isLastItem}
                          >
                            <Marker variant="separator" className="my-1">
                              <MarkerContent
                                className={cn(
                                  "rounded-full bg-bg-secondary px-2.5 py-0.5 text-body-micro-medium text-text-tertiary",
                                  locale === "km" && "leading-relaxed"
                                )}
                              >
                                {item.label}
                              </MarkerContent>
                            </Marker>
                          </MessageScrollerItem>
                        )
                      }

                      if (item.kind === "unread_marker") {
                        return (
                          <MessageScrollerItem
                            key={item.key}
                            scrollAnchor={isLastItem}
                          >
                            <Marker
                              variant="separator"
                              className="my-1 text-blue-emphasis before:bg-blue-border after:bg-blue-border"
                            >
                              <MarkerContent
                                className={cn(
                                  "rounded-full bg-blue-muted-fill px-2.5 py-0.5 text-body-micro-medium text-blue-emphasis",
                                  locale === "km" && "leading-relaxed"
                                )}
                              >
                                {locale === "km" ? "សារថ្មី" : "New messages"}
                              </MarkerContent>
                            </Marker>
                          </MessageScrollerItem>
                        )
                      }

                      if (item.kind === "event_marker") {
                        return (
                          <MessageScrollerItem
                            key={item.key}
                            scrollAnchor={isLastItem}
                          >
                            <Marker
                              variant="separator"
                              className={cn(
                                "my-1",
                                item.tone === "amber" &&
                                  "text-amber-emphasis before:bg-amber-border after:bg-amber-border",
                                item.tone === "green" &&
                                  "text-green-emphasis before:bg-green-border after:bg-green-border"
                              )}
                            >
                              <MarkerContent
                                className={cn(
                                  "rounded-full px-2.5 py-0.5 text-body-micro-medium",
                                  item.tone === "amber"
                                    ? "bg-amber-muted-fill text-amber-emphasis"
                                    : item.tone === "green"
                                      ? "bg-green-muted-fill text-green-emphasis"
                                      : "bg-bg-secondary text-text-tertiary",
                                  containsKhmer(item.label) && "leading-relaxed"
                                )}
                              >
                                {item.label}
                              </MarkerContent>
                            </Marker>
                          </MessageScrollerItem>
                        )
                      }

                      // item.kind === "message_group"
                      const isOutbound = item.direction === "outbound"
                      const isInbound = item.direction === "inbound"
                      const lastMsg = item.messages[item.messages.length - 1]!
                      const lastMeta = lastMsg.metadata ?? {}
                      const lastCopyText =
                        lastMsg.body?.trim() ||
                        readMetaString(lastMeta, "name") ||
                        null
                      const lastPayToken = readMetaString(lastMeta, "publicToken")

                      return (
                        <MessageScrollerItem
                          key={item.key}
                          messageId={lastMsg.id}
                          scrollAnchor={isLastItem}
                        >
                          <MessageGroup>
                            <Message align={isOutbound ? "end" : "start"}>
                              {isInbound ? (
                                <MessageAvatar>
                                  <Avatar
                                    src={safeCustomerAvatar(
                                      conversation.customer.avatarUrl
                                    )}
                                    fallbackText={customerName}
                                    size={28}
                                    textSize="small"
                                    className="rounded-full"
                                  />
                                </MessageAvatar>
                              ) : null}

                              <MessageContent>
                                <BubbleGroup>
                                  {item.messages.map((msg, msgIdx) => {
                                    const isFirstInGroup = msgIdx === 0
                                    const isLastInGroup =
                                      msgIdx === item.messages.length - 1
                                    const showInlineFailedFooter =
                                      !isLastInGroup &&
                                      msg.direction === "outbound" &&
                                      msg.deliveryStatus === "failed"

                                    return (
                                      <React.Fragment key={msg.id}>
                                        {renderSingleMessageWithMenu(msg, {
                                          isFirst: isFirstInGroup,
                                          isLast: isLastInGroup,
                                          groupSize: item.messages.length,
                                        })}
                                        {showInlineFailedFooter ? (
                                          <MessageFooter className="py-0.5">
                                            {renderMessageDeliveryStatus(msg)}
                                          </MessageFooter>
                                        ) : null}
                                      </React.Fragment>
                                    )
                                  })}
                                </BubbleGroup>

                                <MessageFooter>
                                  <span>
                                    {formatMessageTimestamp(lastMsg.createdAt)}
                                  </span>
                                  {renderMessageDeliveryStatus(lastMsg)}
                                  {lastCopyText ? (
                                    <button
                                      type="button"
                                      aria-label="Copy message"
                                      onClick={() =>
                                        copyTextToClipboard(
                                          lastCopyText,
                                          locale === "km"
                                            ? "បានចម្លងអត្ថបទ"
                                            : "Copied message text"
                                        )
                                      }
                                      className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-text-tertiary opacity-0 transition-opacity duration-150 group-focus-within/message:opacity-100 group-hover/message:opacity-100 hover:bg-control-hover hover:text-text-primary"
                                    >
                                      <CopyIcon
                                        aria-hidden="true"
                                        className="size-3"
                                      />
                                    </button>
                                  ) : lastPayToken ? (
                                    <button
                                      type="button"
                                      aria-label="Copy payment link"
                                      onClick={() => copyPayLink(lastPayToken)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-text-tertiary opacity-0 transition-opacity duration-150 group-focus-within/message:opacity-100 group-hover/message:opacity-100 hover:bg-control-hover hover:text-text-primary"
                                    >
                                      <CopyIcon
                                        aria-hidden="true"
                                        className="size-3"
                                      />
                                    </button>
                                  ) : null}
                                </MessageFooter>
                              </MessageContent>
                            </Message>
                          </MessageGroup>
                        </MessageScrollerItem>
                      )
                    })
                  )}
                </MessageScrollerContent>
              </MessageScrollerViewport>

              <MessageScrollerButton
                direction="end"
                className="gap-1.5 rounded-full px-3 text-body-mini-medium"
              >
                <ArrowDownIcon aria-hidden="true" className="size-3.5" />
                <span>
                  {locale === "km" ? "ទៅសារថ្មីបំផុត" : "Jump to latest"}
                </span>
              </MessageScrollerButton>
            </MessageScroller>
          </MessageScrollerProvider>
        </div>

        {canReply ? (
          <div className="relative shrink-0 border-t border-border-gray bg-bg-primary p-3">
            {showQuickReplyPicker ? (
              <div
                role="listbox"
                aria-label="Quick replies"
                className="absolute right-3 bottom-full left-3 z-20 mb-2 overflow-hidden rounded-xl border border-border-gray bg-bg-primary"
              >
                <div className="flex items-center justify-between border-b border-border-gray px-3 py-2">
                  <span className="text-body-mini-medium text-text-secondary">
                    Quick replies
                  </span>
                  <Button
                    type="button"
                    mode="ghost"
                    size="micro"
                    onClick={onOpenQuickRepliesDialog}
                  >
                    Manage
                  </Button>
                </div>
                {filteredReplies.length === 0 ? (
                  <div className="px-3 py-3 text-body-mini-regular text-text-tertiary">
                    No matching quick replies.
                  </div>
                ) : (
                  <div className="max-h-56 divide-y divide-border-gray overflow-y-auto">
                    {filteredReplies.map((reply, idx) => {
                      const isActive = idx === activeHighlightedIndex
                      const preview = quickReplyBodyForLocale(reply, locale)
                      return (
                        <button
                          key={reply.id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          onClick={() => applyQuickReply(reply)}
                          className={cn(
                            "flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2 text-left transition-none",
                            isActive
                              ? "bg-control-selected"
                              : "hover:bg-control-hover"
                          )}
                        >
                          <div className="flex items-baseline gap-2">
                            <span className="font-mono text-body-mini-medium text-blue-emphasis">
                              /{reply.shortcut}
                            </span>
                            <span className="truncate text-body-mini-medium text-text-primary">
                              {reply.title}
                            </span>
                          </div>
                          <span
                            className={cn(
                              "truncate text-body-mini-regular text-text-secondary",
                              containsKhmer(preview) && "leading-relaxed"
                            )}
                          >
                            {preview}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            ) : null}

            {pendingAttachment ? (
              <div className="mb-2 flex items-center">
                <Attachment size="sm" state="done">
                  <AttachmentMedia variant="image">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={pendingAttachment.previewUrl}
                      alt="Pending upload"
                    />
                  </AttachmentMedia>
                  <AttachmentContent>
                    <AttachmentTitle className="text-body-mini-medium">
                      {locale === "km"
                        ? "រូបភាពត្រៀមផ្ញើ"
                        : "Image ready to send"}
                    </AttachmentTitle>
                    <AttachmentDescription>
                      {pendingAttachment.mimeType.replace("image/", "")}
                    </AttachmentDescription>
                  </AttachmentContent>
                  <AttachmentActions>
                    <AttachmentAction
                      type="button"
                      aria-label="Remove attachment"
                      onClick={onClearPendingAttachment}
                    >
                      <XIcon aria-hidden="true" className="size-3.5" />
                    </AttachmentAction>
                  </AttachmentActions>
                </Attachment>
              </div>
            ) : null}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => void handleFileChange(event)}
            />

            {onOpenProductPicker || onOpenOrderDraft || onOpenPaymentRequest ? (
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                {onOpenProductPicker ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="micro"
                    iconStart={<PackageIcon aria-hidden="true" />}
                    onClick={onOpenProductPicker}
                  >
                    {locale === "km" ? "កាតផលិតផល" : "Product card"}
                  </Button>
                ) : null}
                {onOpenOrderDraft ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="micro"
                    iconStart={<ClipboardListIcon aria-hidden="true" />}
                    onClick={onOpenOrderDraft}
                  >
                    {locale === "km" ? "ព្រាងការបញ្ជាទិញ" : "Order draft"}
                  </Button>
                ) : null}
                {onOpenPaymentRequest ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="micro"
                    iconStart={<QrCodeIcon aria-hidden="true" />}
                    onClick={onOpenPaymentRequest}
                  >
                    {locale === "km" ? "ស្នើ KHQR" : "Request KHQR"}
                  </Button>
                ) : null}
              </div>
            ) : null}

            <div className="flex items-end gap-2">
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  mode="ghost"
                  size="icon-sm"
                  aria-label="Attach image"
                  disabled={uploadingAttachment || sending}
                  loading={{ isLoading: uploadingAttachment }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlusIcon aria-hidden="true" className="size-4" />
                </Button>
                <Button
                  type="button"
                  mode="ghost"
                  size="icon-sm"
                  aria-label="Insert quick reply"
                  onClick={() => {
                    if (draftText.startsWith("/")) {
                      onOpenQuickRepliesDialog()
                      return
                    }
                    setSlashDismissed(false)
                    onDraftTextChange("/")
                    window.requestAnimationFrame(() => {
                      textareaRef.current?.focus()
                    })
                  }}
                >
                  <SlashIcon aria-hidden="true" className="size-4" />
                </Button>
              </div>

              <div className="min-w-0 flex-1">
                <Textarea
                  ref={textareaRef}
                  value={draftText}
                  size="small"
                  rows={1}
                  placeholder={
                    locale === "km"
                      ? "សរសេរសារ ឬវាយ / សម្រាប់ចម្លើយរហ័ស..."
                      : "Reply on Telegram or type / for quick replies..."
                  }
                  contentClassName={cn(
                    "max-h-32 min-h-9",
                    (locale === "km" || containsKhmer(draftText)) &&
                      "leading-relaxed"
                  )}
                  onChange={(event) => {
                    setSlashDismissed(false)
                    setHighlightedIndex(0)
                    onDraftTextChange(event.target.value)
                  }}
                  onKeyDown={handleTextareaKeyDown}
                />
              </div>

              <Button
                type="button"
                mode="primary"
                size="small"
                iconStart="arrow-up"
                disabled={!canSubmit}
                loading={{ isLoading: sending }}
                onClick={onSend}
              >
                {locale === "km" ? "ផ្ញើ" : "Send"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="shrink-0 border-t border-border-gray bg-bg-secondary px-4 py-2.5 text-body-mini-regular text-text-secondary">
            Read-only access. Ask an owner or manager for reply permissions.
          </div>
        )}
      </div>

      {/* Responsive attachment zoom preview (Dialog on desktop, Drawer on mobile) */}
      {isMobile ? (
        <Drawer
          open={Boolean(previewAttachment)}
          onOpenChange={(open) => {
            if (!open) setPreviewAttachment(null)
          }}
        >
          <DrawerContent>
            <DrawerHeader>
              <DrawerTitle className="text-body-regular-medium">
                {previewAttachment?.label ?? "Attachment"}
              </DrawerTitle>
              {previewAttachment?.subtitle ? (
                <DrawerDescription>
                  {previewAttachment.subtitle}
                </DrawerDescription>
              ) : null}
            </DrawerHeader>
            {previewAttachment ? (
              <div className="flex max-h-[65dvh] items-center justify-center overflow-auto px-4 pb-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewAttachment.url}
                  alt={previewAttachment.label}
                  className="max-h-[60dvh] w-auto rounded-lg object-contain"
                />
              </div>
            ) : null}
            <DrawerFooter>
              {previewAttachment ? (
                <Button mode="secondary" size="small" asChild>
                  <a
                    href={previewAttachment.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span>
                      {locale === "km" ? "បើករូបភាពដើម" : "Open original"}
                    </span>
                    <ExternalLinkIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0"
                    />
                  </a>
                </Button>
              ) : null}
              <DrawerClose asChild>
                <Button type="button" mode="primary" size="small">
                  {locale === "km" ? "បិទ" : "Close"}
                </Button>
              </DrawerClose>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      ) : (
        <Dialog
          open={Boolean(previewAttachment)}
          onOpenChange={(open) => {
            if (!open) setPreviewAttachment(null)
          }}
        >
          <DialogContent variant="structured" size="lg">
            <DialogHeader divider>
              <div className="flex items-start justify-between gap-3">
                <DialogTitle className="text-body-regular-medium">
                  {previewAttachment?.label ?? "Attachment"}
                </DialogTitle>
                <DialogCloseButton />
              </div>
              {previewAttachment?.subtitle ? (
                <DialogDescription>
                  {previewAttachment.subtitle}
                </DialogDescription>
              ) : null}
            </DialogHeader>
            <DialogBody className="flex items-center justify-center bg-bg-secondary p-4">
              {previewAttachment ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewAttachment.url}
                  alt={previewAttachment.label}
                  className="max-h-[70dvh] w-auto rounded-lg object-contain"
                />
              ) : null}
            </DialogBody>
            <DialogFooter divider>
              {previewAttachment ? (
                <Button mode="secondary" size="small" asChild>
                  <a
                    href={previewAttachment.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span>
                      {locale === "km" ? "បើករូបភាពដើម" : "Open original"}
                    </span>
                    <ExternalLinkIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0"
                    />
                  </a>
                </Button>
              ) : null}
              <Button
                type="button"
                mode="primary"
                size="small"
                onClick={() => setPreviewAttachment(null)}
              >
                {locale === "km" ? "បិទ" : "Close"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Full KHQR QR modal */}
      <Dialog
        open={Boolean(liveQrState)}
        onOpenChange={(open) => {
          if (!open) setActiveQrModal(null)
        }}
      >
        <DialogContent variant="structured" size="md">
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="rounded bg-red-muted-fill px-1.5 py-0.5 text-body-micro-medium text-red-emphasis">
                  KHQR
                </span>
                <DialogTitle className="text-body-regular-medium">
                  {liveQrState?.title ?? "KHQR payment"}
                </DialogTitle>
              </div>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              {liveQrState?.recipientName
                ? `${liveQrState.recipientName} · ${
                    locale === "km"
                      ? liveQrState.statusMeta.labelKm
                      : liveQrState.statusMeta.label
                  }`
                : locale === "km"
                  ? "ស្កេន KHQR ដើម្បីទូទាត់ប្រាក់"
                  : "Scan KHQR or share the payment status link."}
            </DialogDescription>
          </DialogHeader>

          {liveQrState ? (
            <>
              <DialogBody className="flex flex-col items-center gap-4">
                <div className="flex w-full items-center justify-between gap-3 rounded-lg bg-bg-secondary px-3.5 py-2.5">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-micro-regular text-text-tertiary">
                      {locale === "km" ? "ចំនួនទឹកប្រាក់" : "Amount"}
                    </span>
                    <span className="text-title-mini-medium text-text-primary tabular-nums">
                      {liveQrState.amountLabel ?? "—"}
                    </span>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge
                      title={
                        locale === "km"
                          ? liveQrState.statusMeta.labelKm
                          : liveQrState.statusMeta.label
                      }
                      type={liveQrState.statusMeta.type}
                      size="small"
                    />
                    {liveQrState.status === "pending" && liveQrState.expiresAt ? (
                      <span className="font-mono text-body-micro-regular text-text-tertiary tabular-nums">
                        {
                          formatRemainingCountdown(liveQrState.expiresAt, nowMs)
                            .label
                        }
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Always dark-on-light quiet zone so KHQR codes scan in both themes */}
                {modalQrMatrix ? (
                  <div className="flex items-center justify-center rounded-xl bg-text-white p-4 text-text-black ring-1 ring-inset ring-border">
                    <svg
                      viewBox={`-2 -2 ${modalQrMatrix.size + 4} ${modalQrMatrix.size + 4}`}
                      role="img"
                      aria-label={`KHQR code for ${liveQrState.title}`}
                      className="size-48"
                    >
                      {modalQrMatrix.modules.map((filled, idx) => {
                        if (!filled) return null
                        const x = idx % modalQrMatrix.size
                        const y = Math.floor(idx / modalQrMatrix.size)
                        return (
                          <rect
                            key={idx}
                            x={x}
                            y={y}
                            width={1}
                            height={1}
                            fill="currentColor"
                          />
                        )
                      })}
                    </svg>
                  </div>
                ) : liveQrState.khqrImageUrl ? (
                  <div className="flex items-center justify-center rounded-xl bg-text-white p-4 ring-1 ring-inset ring-border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={liveQrState.khqrImageUrl}
                      alt={`KHQR code for ${liveQrState.title}`}
                      className="size-48 object-contain"
                    />
                  </div>
                ) : null}
              </DialogBody>

              <DialogFooter divider className="flex-wrap justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {canCheckPayment &&
                  onCheckPaymentRequest &&
                  liveQrState.paymentRequestId &&
                  (liveQrState.status === "pending" ||
                    liveQrState.status === "review_required") ? (
                    <Button
                      type="button"
                      mode="secondary"
                      size="small"
                      iconStart={<RefreshCwIcon aria-hidden="true" />}
                      loading={{
                        isLoading:
                          checkingPaymentRequestId ===
                          liveQrState.paymentRequestId,
                      }}
                      disabled={Boolean(checkingPaymentRequestId)}
                      onClick={() =>
                        onCheckPaymentRequest(liveQrState.paymentRequestId!)
                      }
                    >
                      {locale === "km" ? "ពិនិត្យការទូទាត់" : "Check payment"}
                    </Button>
                  ) : null}
                  {liveQrState.publicToken ? (
                    <>
                      <Button
                        type="button"
                        mode="secondary"
                        size="small"
                        iconStart={<CopyIcon aria-hidden="true" />}
                        onClick={() => copyPayLink(liveQrState.publicToken!)}
                      >
                        {locale === "km" ? "ចម្លងតំណ" : "Copy link"}
                      </Button>
                      <Button mode="ghost" size="small" asChild>
                        <a
                          href={`/pay/${encodeURIComponent(liveQrState.publicToken)}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <span>
                            {locale === "km" ? "បើកទំព័រស្ថានភាព" : "Open status"}
                          </span>
                          <ExternalLinkIcon
                            aria-hidden="true"
                            className="size-3.5 shrink-0"
                          />
                        </a>
                      </Button>
                    </>
                  ) : null}
                </div>
                <Button
                  type="button"
                  mode="primary"
                  size="small"
                  onClick={() => setActiveQrModal(null)}
                >
                  {locale === "km" ? "រួចរាល់" : "Done"}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  )
}
