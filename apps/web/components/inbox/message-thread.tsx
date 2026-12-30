"use client"

import * as React from "react"
import {
  formatMinor,
  type AiAutoReplyConfig,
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
  RiArchiveLine,
  RiArrowDownLine,
  RiArrowDownSLine,
  RiArrowLeftLine,
  RiArrowUpLine,
  RiArrowUpSLine,
  RiAttachment2,
  RiBox3Line,
  RiChat3Line,
  RiCheckDoubleLine,
  RiCheckLine,
  RiCloseLine,
  RiEmotionLine,
  RiErrorWarningLine,
  RiExternalLinkLine,
  RiFileCopyLine,
  RiImageAddLine,
  RiImageLine,
  RiInboxUnarchiveLine,
  RiLayoutRightLine,
  RiMicLine,
  RiMore2Line,
  RiPauseLine,
  RiPlayLine,
  RiQrCodeLine,
  RiQuestionLine,
  RiRefreshLine,
  RiReplyLine,
  RiRobot2Line,
  RiSearchLine,
  RiShoppingBag3Line,
  RiSlashCommands2,
  RiSparklingLine,
  RiTimeLine,
  RiVideoLine,
} from "@remixicon/react"

import {
  Bubble,
  BubbleContent,
  BubbleGroup,
  BubbleReactions,
  QuickReplyBubbleGroup,
  ReactionButton,
} from "@workspace/ui/components/base/chat/bubble"
import { Composer } from "@workspace/ui/components/base/chat/composer"
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
  MessageHeader,
} from "@workspace/ui/components/base/chat/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScroller,
  useMessageScrollerScrollable,
} from "@workspace/ui/components/base/chat/message-scroller"
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSubmenu,
  ContextMenuTrigger,
} from "@workspace/ui/components/base/context-menu/context-menu"
import {
  ActionMenu,
  ActionMenuItem,
} from "@workspace/ui/components/base/dropdown/action-menu"
import {
  EmojiPicker,
  EmojiPickerPanel,
} from "@workspace/ui/components/base/emoji-picker/emoji-picker"
import {
  Popover,
  PopoverTrigger,
} from "@workspace/ui/components/base/popover/popover"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Hint } from "@workspace/ui/components/base/tooltip/hint"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import {
  Button,
  ButtonLink,
} from "@workspace/ui/components/base/buttons/button"
import { Kbd } from "@workspace/ui/components/base/kbd/kbd"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
import { AiBotAvatar } from "@/components/brand/ai-bot-avatar"
import { LightboxImage } from "@/components/ui/image-lightbox"
import { AudioMessagePlayer } from "@/components/inbox/audio-message-player"
import {
  CONVERSATION_STATUS_META,
  containsKhmer,
  formatCustomerName,
  formatMessageTimestamp,
  prepareInboxAttachmentPayload,
  safeCustomerAvatar,
  type InboxImageMime,
} from "@/components/inbox/inbox-utils"
import type { InboxCustomerOrderSummary } from "@/lib/api/inbox"
import {
  buildPublicPayUrl,
  formatRemainingCountdown,
  formatVerificationSourceLabel,
  isPaymentVerificationSourceProvider,
} from "@/lib/chat-commerce-state"
import type { Locale, ProductRecord } from "@/lib/hangbong-types"
import {
  filterBuiltinSlashCommands,
  filterCustomerOrdersForSlash,
  filterQuickRepliesForLanguage,
  formatOrderStatusSummary,
  getOrderStatusLabel,
  parseInboxSlashInput,
  type BuiltinSlashCommandMeta,
} from "@/lib/inbox-slash-commands"
import {
  QUICK_INBOX_REACTIONS,
  aggregateMessageReactions,
  getStaffSelectedReaction,
  normalizeReactionEmoji,
  resolveNextStaffReaction,
} from "@/lib/inbox-reactions"
import { ChannelBadge } from "@/components/inbox/channel-badge"
import {
  canRetryDeliveryStatus,
  filterQuickReplies,
  formatChannelProviderLabel,
  formatCustomerChannelIdentity,
  isConversationComposerBlocked,
  privateAttachmentUrl,
  resolveHandoverAutoReturnState,
} from "@/lib/inbox-state"
import {
  buildQuotePreview,
  composeQuotedMessageBody,
  findMatchingThreadMessageIds,
  resolveBubblePosition,
  type QuotedInboxMessage,
} from "@/lib/inbox-thread-helpers"
import {
  buildThreadRenderItems,
  isAiAuthoredMessage,
  isAiNeedsHumanMessage,
} from "@/lib/inbox-thread-items"
import {
  formatBotAutomationStatusLabel,
  getPhnomPenhMinutesNow,
} from "@/lib/ai-auto-reply-schedule"
import { toSafeMediaUrl } from "@/lib/media-url"
import { generateQrMatrix } from "@/lib/qr-svg"
import { Shortcut } from "@/components/ui/shortcut"
import { chipColor, type ChipTone } from "@/lib/chip-color"
import { PersonAvatar } from "@/components/ui/person-avatar"
import { ButtonNextLink } from "@/components/ui/links"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

export type PendingAttachmentPreview = {
  id: string
  previewUrl: string
  mimeType: InboxImageMime
}

type ActiveQrModalState = {
  paymentRequestId: string | null
  publicToken: string | null
  title: string
  amountLabel: string | null
  status: PaymentRequestStatus
  statusMeta: { label: string; labelKm: string; type: ChipTone }
  expiresAt: string | null
  khqrString: string | null
  khqrImageUrl: string | null
  recipientName: string | null
}

interface MessageThreadProps {
  storeId: string
  impersonationSessionId?: string
  aiAutoReplyConfig?: AiAutoReplyConfig
  conversation: InboxConversationItem | null
  messages: readonly InboxMessage[]
  activeDrafts?: readonly OrderDraft[]
  paymentRequests?: readonly PaymentRequest[]
  storeProducts?: readonly ProductRecord[]
  customerOrders?: readonly InboxCustomerOrderSummary[]
  unreadAfterSeq?: number | null
  messagesLoading: boolean
  loadingOlder: boolean
  hasMoreOlder: boolean
  sending: boolean
  draftingAi?: boolean
  togglingHandover: boolean
  updatingStatus: boolean
  archiving?: boolean
  uploadingAttachment: boolean
  retryingMessageId: string | null
  cancellingDraftId?: string | null
  checkingPaymentRequestId?: string | null
  canReply: boolean
  canManageChannels?: boolean
  canCheckPayment?: boolean
  khqrAvailable?: boolean
  detailsPanelOpen?: boolean
  locale: Locale
  quickReplies: readonly InboxQuickReply[]
  draftText: string
  pendingAttachment: PendingAttachmentPreview | null
  onDraftTextChange: (next: string) => void
  onBackMobile: () => void
  onToggleDetailsPanel: () => void
  onOpenQuickRepliesDialog: () => void
  onOpenProductPicker?: (initialSearch?: string) => void
  onAddProductToOrder?: (productId: string) => void
  onOpenPaymentRequest?: (prefill?: {
    amount?: string
    note?: string
    currency?: Currency
  }) => void
  onConfirmDraft?: (draft: OrderDraft) => void
  onCancelDraft?: (draftId: string) => void
  onCheckPaymentRequest?: (paymentRequestId: string) => void
  onLoadOlder: () => void
  onChangeStatus: (status: ConversationStatus) => void
  onToggleArchive?: (archived: boolean) => void
  onToggleAutomation: (pause: boolean) => void
  onUploadAttachment: (payload: {
    imageBase64: string
    contentType: InboxImageMime
    previewUrl: string
  }) => void
  onClearPendingAttachment: () => void
  onUploadError: (message: string) => void
  onSend: (
    bodyOverride?: string,
    options?: { clearDraft?: boolean }
  ) => Promise<boolean> | void
  onDraftAiReply?: () => Promise<boolean> | void
  onRetryMessage: (messageId: string, confirmDuplicate?: boolean) => void
  onReactMessage?: (messageId: string, emoji: string | null) => void
}

const PAYMENT_STATUS_BADGE: Record<
  PaymentRequestStatus,
  { label: string; labelKm: string; type: ChipTone }
> = {
  pending: { label: "Pending", labelKm: "រង់ចាំ", type: "amber" },
  verified: { label: "Verified", labelKm: "បានផ្ទៀងផ្ទាត់", type: "green" },
  rejected: { label: "Rejected", labelKm: "បានបដិសេធ", type: "red" },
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
): { label: string; type: ChipTone } | null {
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

function readSafeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const url = new URL(trimmed)
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.toString()
      : null
  } catch {
    return null
  }
}

function renderNonTextFallbackContent(
  msg: InboxMessage,
  locale: Locale,
  onSolid: boolean
): React.ReactNode {
  const meta = msg.metadata ?? {}
  const attachmentKind =
    typeof meta.attachmentKind === "string"
      ? meta.attachmentKind.toLowerCase()
      : null
  const downloadFailed = meta.attachmentDownloadFailed === true
  const isSticker = meta.isSticker === true || attachmentKind === "sticker"
  const iconClass = cx(
    "size-4 shrink-0",
    onSolid ? "text-white opacity-85" : "text-text-tertiary"
  )
  const textClass = cx(
    "min-w-0 text-body-2-regular",
    locale === "km" && "leading-relaxed",
    onSolid ? "text-white opacity-90" : "text-text-secondary"
  )

  if (msg.type === "audio" || attachmentKind === "audio") {
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <RiMicLine className={iconClass} aria-hidden="true" />
        <span className={textClass}>
          {downloadFailed
            ? locale === "km"
              ? "សារសំឡេងមិនអាចទាញយកបាន"
              : "Voice message unavailable"
            : locale === "km"
              ? "សារសំឡេង"
              : "Voice message"}
        </span>
      </span>
    )
  }

  if (isSticker) {
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <RiEmotionLine className={iconClass} aria-hidden="true" />
        <span className={textClass}>
          {locale === "km" ? "ស្ទីគ័រ" : "Sticker"}
        </span>
      </span>
    )
  }

  if (msg.type === "image" || attachmentKind === "image") {
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <RiImageLine className={iconClass} aria-hidden="true" />
        <span className={textClass}>
          {downloadFailed
            ? locale === "km"
              ? "រូបភាពមិនអាចទាញយកបាន"
              : "Photo unavailable"
            : locale === "km"
              ? "រូបភាព"
              : "Photo"}
        </span>
      </span>
    )
  }

  if (attachmentKind === "video") {
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <RiVideoLine className={iconClass} aria-hidden="true" />
        <span className={textClass}>
          {locale === "km" ? "សារវីដេអូ" : "Video message"}
        </span>
      </span>
    )
  }

  if (attachmentKind === "file") {
    const filename =
      typeof meta.attachmentFilename === "string" &&
      meta.attachmentFilename.trim()
        ? meta.attachmentFilename.trim()
        : null
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <RiAttachment2 className={iconClass} aria-hidden="true" />
        <span className={cx(textClass, "truncate")}>
          {filename ?? (locale === "km" ? "ឯកសារភ្ជាប់" : "File attachment")}
        </span>
      </span>
    )
  }

  const shared =
    meta.sharedAttachment &&
    typeof meta.sharedAttachment === "object" &&
    !Array.isArray(meta.sharedAttachment)
      ? (meta.sharedAttachment as Record<string, unknown>)
      : null
  if (shared) {
    const sharedTitle =
      typeof shared.title === "string" && shared.title.trim()
        ? shared.title.trim()
        : shared.kind === "location"
          ? locale === "km"
            ? "ទីតាំងដែលបានចែករំលែក"
            : "Shared location"
          : shared.kind === "reel" || shared.kind === "ig_reel"
            ? locale === "km"
              ? "វីដេអូ Reel"
              : "Shared reel"
            : locale === "km"
              ? "តំណដែលបានចែករំលែក"
              : "Shared attachment"
    const sharedUrl = readSafeExternalUrl(shared.url)
    if (sharedUrl) {
      return (
        <a
          href={sharedUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cx(
            "inline-flex min-w-0 items-center gap-1.5 underline underline-offset-2",
            textClass
          )}
        >
          <RiExternalLinkLine className={iconClass} aria-hidden="true" />
          <span className="truncate">{sharedTitle}</span>
        </a>
      )
    }
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <RiAttachment2 className={iconClass} aria-hidden="true" />
        <span className={cx(textClass, "truncate")}>{sharedTitle}</span>
      </span>
    )
  }

  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <RiAttachment2 className={iconClass} aria-hidden="true" />
      <span className={textClass}>
        {locale === "km" ? "សារមេឌៀ" : "Media message"}
      </span>
    </span>
  )
}

export function MessageThread(props: MessageThreadProps) {
  if (!props.conversation) {
    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center bg-background-secondary-default p-6 md:rounded-3xl">
        <EmptyState
          figure="no-prompts"
          size="page"
          title="Select a conversation"
          description="Choose a customer thread from the left to view messages and reply."
        />
      </div>
    )
  }

  return (
    <MessageScrollerProvider
      key={props.conversation.id}
      autoScroll
      defaultScrollPosition="end"
    >
      <MessageThreadInner {...props} conversation={props.conversation} />
    </MessageScrollerProvider>
  )
}

function MessageThreadInner({
  storeId,
  impersonationSessionId,
  aiAutoReplyConfig,
  conversation,
  messages,
  activeDrafts = [],
  paymentRequests = [],
  storeProducts = [],
  customerOrders = [],
  unreadAfterSeq = null,
  messagesLoading,
  loadingOlder,
  hasMoreOlder,
  sending,
  draftingAi = false,
  togglingHandover,
  updatingStatus,
  archiving = false,
  uploadingAttachment,
  retryingMessageId,
  cancellingDraftId = null,
  checkingPaymentRequestId = null,
  canReply,
  canManageChannels = false,
  canCheckPayment = false,
  khqrAvailable = true,
  detailsPanelOpen = false,
  locale,
  quickReplies,
  draftText,
  pendingAttachment,
  onDraftTextChange,
  onBackMobile,
  onToggleDetailsPanel,
  onOpenQuickRepliesDialog,
  onOpenProductPicker,
  onAddProductToOrder,
  onOpenPaymentRequest,
  onConfirmDraft,
  onCancelDraft,
  onCheckPaymentRequest,
  onLoadOlder,
  onChangeStatus,
  onToggleArchive,
  onToggleAutomation,
  onUploadAttachment,
  onClearPendingAttachment,
  onUploadError,
  onSend,
  onDraftAiReply,
  onRetryMessage,
  onReactMessage,
}: Omit<MessageThreadProps, "conversation"> & {
  conversation: InboxConversationItem
}) {
  const { scrollToMessage } = useMessageScroller()
  const scrollable = useMessageScrollerScrollable()

  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null)
  const searchFieldRef = React.useRef<HTMLDivElement | null>(null)
  const composerAnchorRef = React.useRef<HTMLDivElement | null>(null)
  const dragDepthRef = React.useRef(0)

  const [slashDismissed, setSlashDismissed] = React.useState(false)
  const [highlightedIndex, setHighlightedIndex] = React.useState(0)
  const [nowMs, setNowMs] = React.useState<number | null>(null)

  const [qrModalOpen, setQrModalOpen] = React.useState(false)
  const [activeQrModal, setActiveQrModal] =
    React.useState<ActiveQrModalState | null>(null)

  const [attachPopoverOpen, setAttachPopoverOpen] = React.useState(false)
  const [emojiPopoverOpen, setEmojiPopoverOpen] = React.useState(false)
  const [reactPopoverMsgId, setReactPopoverMsgId] = React.useState<
    string | null
  >(null)
  const [quotedMessage, setQuotedMessage] =
    React.useState<QuotedInboxMessage | null>(null)
  const [isDragOver, setIsDragOver] = React.useState(false)

  const [searchOpen, setSearchOpen] = React.useState(false)
  const [searchQuery, setSearchQuery] = React.useState("")
  const [activeMatchIndex, setActiveMatchIndex] = React.useState(0)
  const [unknownRetryMessageId, setUnknownRetryMessageId] = React.useState<
    string | null
  >(null)
  const [cancelDraftTarget, setCancelDraftTarget] =
    React.useState<OrderDraft | null>(null)
  const [scrolledUnder, setScrolledUnder] = React.useState(false)

  const latestMessageSeq =
    messages.length > 0 ? messages[messages.length - 1]!.seq : 0
  const [seenSeqAtBottom, setSeenSeqAtBottom] = React.useState(latestMessageSeq)

  React.useEffect(() => {
    if (!scrollable.end && seenSeqAtBottom !== latestMessageSeq) {
      const timer = window.setTimeout(
        () => setSeenSeqAtBottom(latestMessageSeq),
        0
      )
      return () => window.clearTimeout(timer)
    }
  }, [latestMessageSeq, scrollable.end, seenSeqAtBottom])

  const scrolledUnreadCount = React.useMemo(() => {
    if (!scrollable.end) return 0
    let count = 0
    for (const msg of messages) {
      if (msg.direction === "inbound" && msg.seq > seenSeqAtBottom) {
        count += 1
      }
    }
    return count
  }, [messages, scrollable.end, seenSeqAtBottom])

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
    if (qrModalOpen && activeQrModal?.status === "pending") return true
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
        (readMetaString(meta, "status") as PaymentRequestStatus | null) ??
        "pending"
      return status === "pending"
    })
  }, [
    activeQrModal,
    messages,
    paymentRequestById,
    paymentRequestByToken,
    qrModalOpen,
  ])

  const pauseExpiresAt = conversation.automationPauseExpiresAt ?? null
  const hasActiveHandoverTimer = Boolean(
    conversation.automationPausedAt && pauseExpiresAt
  )
  const hasAiScheduleCheck = Boolean(
    aiAutoReplyConfig?.enabled && aiAutoReplyConfig.mode === "after_hours_only"
  )

  React.useEffect(() => {
    const initTimer = window.setTimeout(() => setNowMs(Date.now()), 0)
    if (!hasPendingTimer && !hasActiveHandoverTimer && !hasAiScheduleCheck) {
      return () => window.clearTimeout(initTimer)
    }
    const intervalMs = hasPendingTimer
      ? 1000
      : hasActiveHandoverTimer
        ? 15_000
        : 60_000
    const interval = window.setInterval(() => setNowMs(Date.now()), intervalMs)
    return () => {
      window.clearTimeout(initTimer)
      window.clearInterval(interval)
    }
  }, [hasActiveHandoverTimer, hasAiScheduleCheck, hasPendingTimer])

  const matchingMessageIds = React.useMemo(
    () =>
      searchOpen ? findMatchingThreadMessageIds(messages, searchQuery) : [],
    [messages, searchOpen, searchQuery]
  )
  const matchingIdSet = React.useMemo(
    () => new Set(matchingMessageIds),
    [matchingMessageIds]
  )
  const clampedMatchIndex =
    matchingMessageIds.length === 0
      ? 0
      : Math.min(activeMatchIndex, matchingMessageIds.length - 1)
  const activeMatchMessageId =
    matchingMessageIds.length > 0 ? matchingMessageIds[clampedMatchIndex] : null

  const jumpToMessage = React.useCallback(
    (messageId: string) => {
      const scrolled = scrollToMessage(messageId, {
        align: "center",
        behavior: "smooth",
      })
      if (!scrolled && typeof document !== "undefined") {
        document
          .getElementById(`inbox-msg-${messageId}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" })
      }
    },
    [scrollToMessage]
  )

  React.useEffect(() => {
    if (!searchOpen || !activeMatchMessageId) return
    jumpToMessage(activeMatchMessageId)
  }, [activeMatchMessageId, jumpToMessage, searchOpen])

  const stepSearchMatch = (delta: 1 | -1) => {
    if (matchingMessageIds.length === 0) return
    setActiveMatchIndex(
      (idx) =>
        (idx + delta + matchingMessageIds.length) % matchingMessageIds.length
    )
  }

  const parsedSlash = React.useMemo(() => {
    if (!canReply || slashDismissed) return { active: false as const }
    return parseInboxSlashInput(draftText)
  }, [canReply, draftText, slashDismissed])

  type SlashPaletteAction =
    | { id: string; kind: "builtin"; command: BuiltinSlashCommandMeta }
    | {
        id: string
        kind: "quick_reply"
        reply: InboxQuickReply
        text: string
        langTag?: "KM" | "EN"
      }
    | {
        id: string
        kind: "khqr_open"
        amountInput: string
        note: string
        currencyHint: Currency | null
      }
    | { id: string; kind: "item_open"; query: string }
    | {
        id: string
        kind: "order_insert"
        order: InboxCustomerOrderSummary
        summary: string
      }

  const paletteState = React.useMemo(() => {
    if (!parsedSlash.active) {
      return {
        open: false,
        builtinCommands: [] as BuiltinSlashCommandMeta[],
        actions: [] as SlashPaletteAction[],
        emptyMessage: null as string | null,
      }
    }

    const canUseKhqr = Boolean(onOpenPaymentRequest) && khqrAvailable
    const canUseItem = Boolean(onOpenProductPicker)

    if (parsedSlash.mode === "root" || parsedSlash.mode === "command_search") {
      const builtinCommands = filterBuiltinSlashCommands(parsedSlash.query, {
        khqrEnabled: canUseKhqr,
      }).filter((cmd) => (cmd.name === "item" ? canUseItem : true))

      const matchedReplies = filterQuickReplies(
        quickReplies,
        parsedSlash.query
      ).slice(0, 8)

      const actions: SlashPaletteAction[] = [
        ...builtinCommands.map((command) => ({
          id: `cmd:${command.name}`,
          kind: "builtin" as const,
          command,
        })),
        ...matchedReplies.map((reply) => ({
          id: `qr:${reply.id}`,
          kind: "quick_reply" as const,
          reply,
          text: quickReplyBodyForLocale(reply, locale),
        })),
      ]

      return {
        open: true,
        builtinCommands,
        actions,
        emptyMessage:
          actions.length === 0
            ? locale === "km"
              ? "គ្មានពាក្យបញ្ជា ឬចម្លើយរហ័សដែលត្រូវគ្នាទេ។"
              : "No matching commands or quick replies."
            : null,
      }
    }

    if (parsedSlash.mode === "khqr") {
      if (!onOpenPaymentRequest) {
        return {
          open: true,
          builtinCommands: [],
          actions: [],
          emptyMessage:
            locale === "km"
              ? "អ្នកមិនមានសិទ្ធិស្នើការទូទាត់ KHQR ទេ។"
              : "You do not have permission to request KHQR payments.",
        }
      }
      if (!khqrAvailable) {
        return {
          open: true,
          builtinCommands: [],
          actions: [],
          emptyMessage:
            locale === "km"
              ? "ហាងនេះមិនទាន់បានកំណត់ KHQR នៅឡើយទេ។ សូមកំណត់ Bakong ID ឬរូបភាព QR នៅក្នុងការកំណត់។"
              : "KHQR is not configured for this store. Add a Bakong ID or static QR in Settings.",
        }
      }
      if (parsedSlash.hasArgs && !parsedSlash.amountValid) {
        return {
          open: true,
          builtinCommands: [],
          actions: [],
          emptyMessage:
            locale === "km"
              ? "សូមបញ្ចូលចំនួនទឹកប្រាក់វិជ្ជមាន (ឧទាហរណ៍ /khqr 12.50 deposit ឬ /khqr 18000)"
              : "Enter a positive amount, for example /khqr 12.50 deposit or /khqr 18000.",
        }
      }
      return {
        open: true,
        builtinCommands: [],
        actions: [
          {
            id: "khqr:open",
            kind: "khqr_open" as const,
            amountInput: parsedSlash.amountInput,
            note: parsedSlash.note,
            currencyHint: parsedSlash.currencyHint,
          },
        ],
        emptyMessage: null,
      }
    }

    if (parsedSlash.mode === "item") {
      if (!onOpenProductPicker) {
        return {
          open: true,
          builtinCommands: [],
          actions: [],
          emptyMessage:
            locale === "km"
              ? "មិនអាចបើកឧបករណ៍ជ្រើសផលិតផលបានទេ។"
              : "Product picker is unavailable.",
        }
      }
      return {
        open: true,
        builtinCommands: [],
        actions: [
          {
            id: "item:open",
            kind: "item_open" as const,
            query: parsedSlash.query,
          },
        ],
        emptyMessage: null,
      }
    }

    if (parsedSlash.mode === "order") {
      const matchedOrders = filterCustomerOrdersForSlash(
        customerOrders,
        parsedSlash.query,
        6
      )
      const actions: SlashPaletteAction[] = matchedOrders.map((order) => ({
        id: `order:${order.id}`,
        kind: "order_insert" as const,
        order,
        summary: formatOrderStatusSummary(order, locale),
      }))
      return {
        open: true,
        builtinCommands: [],
        actions,
        emptyMessage:
          actions.length === 0
            ? parsedSlash.query
              ? locale === "km"
                ? `គ្មានការបញ្ជាទិញត្រូវនឹង "${parsedSlash.query}" ទេ។`
                : `No customer orders match "${parsedSlash.query}".`
              : locale === "km"
                ? "អតិថិជននេះមិនទាន់មានការបញ្ជាទិញនៅឡើយទេ។"
                : "No orders placed by this customer yet."
            : null,
      }
    }

    // parsedSlash.mode === "lang_quick_reply"
    const langMatches = filterQuickRepliesForLanguage(
      quickReplies,
      parsedSlash.query,
      parsedSlash.lang
    ).slice(0, 8)
    const actions: SlashPaletteAction[] = langMatches.map((reply) => ({
      id: `qr-lang:${parsedSlash.lang}:${reply.id}`,
      kind: "quick_reply" as const,
      reply,
      text:
        parsedSlash.lang === "km" ? reply.bodyKm.trim() : reply.bodyEn.trim(),
      langTag: parsedSlash.lang === "km" ? ("KM" as const) : ("EN" as const),
    }))
    return {
      open: true,
      builtinCommands: [],
      actions,
      emptyMessage:
        actions.length === 0
          ? parsedSlash.lang === "km"
            ? "គ្មានចម្លើយរហ័សជាភាសាខ្មែរដែលត្រូវគ្នាទេ។"
            : "No matching English quick replies."
          : null,
    }
  }, [
    customerOrders,
    khqrAvailable,
    locale,
    onOpenPaymentRequest,
    onOpenProductPicker,
    parsedSlash,
    quickReplies,
  ])

  const showCommandPalette = paletteState.open
  const activeHighlightedIndex =
    paletteState.actions.length === 0
      ? 0
      : Math.min(highlightedIndex, paletteState.actions.length - 1)

  const renderItems = React.useMemo(
    () =>
      buildThreadRenderItems({
        messages,
        locale,
        nowMs,
        unreadAfterSeq,
        automationPausedAt: conversation.automationPausedAt ?? null,
      }),
    [conversation.automationPausedAt, locale, messages, nowMs, unreadAfterSeq]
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

  const copyTextToClipboard = (text: string, heading: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text)
    }
    toast.success(heading)
  }

  const copyPayLink = (token: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : ""
    const url = buildPublicPayUrl(origin, token)
    copyTextToClipboard(
      url,
      locale === "km" ? "បានចម្លងតំណទូទាត់" : "Payment status link copied"
    )
  }

  const focusComposer = React.useCallback(() => {
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus()
    })
  }, [])

  const applyDraftInsertion = React.useCallback(
    (text: string) => {
      onDraftTextChange(text)
      setSlashDismissed(false)
      setHighlightedIndex(0)
      focusComposer()
    },
    [focusComposer, onDraftTextChange]
  )

  const executePaletteAction = React.useCallback(
    (action: SlashPaletteAction, trigger: "enter" | "tab") => {
      if (action.kind === "quick_reply") {
        applyDraftInsertion(action.text)
        return
      }
      if (action.kind === "order_insert") {
        applyDraftInsertion(action.summary)
        return
      }
      if (action.kind === "builtin") {
        if (
          trigger === "tab" ||
          action.command.name === "order" ||
          action.command.name === "km" ||
          action.command.name === "en"
        ) {
          applyDraftInsertion(`/${action.command.name} `)
          return
        }
        if (action.command.name === "khqr") {
          onDraftTextChange("")
          setSlashDismissed(false)
          onOpenPaymentRequest?.()
          return
        }
        if (action.command.name === "item") {
          onDraftTextChange("")
          setSlashDismissed(false)
          onOpenProductPicker?.()
          return
        }
      }
      if (action.kind === "khqr_open") {
        onDraftTextChange("")
        setSlashDismissed(false)
        onOpenPaymentRequest?.({
          amount: action.amountInput || undefined,
          note: action.note || undefined,
          currency: action.currencyHint ?? undefined,
        })
        return
      }
      if (action.kind === "item_open") {
        onDraftTextChange("")
        setSlashDismissed(false)
        onOpenProductPicker?.(action.query || undefined)
      }
    },
    [
      applyDraftInsertion,
      onDraftTextChange,
      onOpenPaymentRequest,
      onOpenProductPicker,
    ]
  )

  const uploadImageFile = React.useCallback(
    async (file: File) => {
      if (!canReply || uploadingAttachment || sending) return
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
    },
    [canReply, onUploadAttachment, onUploadError, sending, uploadingAttachment]
  )

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    await uploadImageFile(file)
  }

  const handleComposerPaste = (
    event: React.ClipboardEvent<HTMLTextAreaElement>
  ) => {
    if (!canReply || uploadingAttachment || sending) return
    const items = Array.from(event.clipboardData?.items ?? [])
    const imageItem = items.find(
      (item) => item.kind === "file" && item.type.startsWith("image/")
    )
    const file = imageItem?.getAsFile()
    if (!file) return
    event.preventDefault()
    void uploadImageFile(file)
  }

  const handleThreadDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    if (!canReply) return
    if (!Array.from(event.dataTransfer.types).includes("Files")) return
    event.preventDefault()
    dragDepthRef.current += 1
    setIsDragOver(true)
  }

  const handleThreadDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (!canReply) return
    if (!Array.from(event.dataTransfer.types).includes("Files")) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "copy"
  }

  const handleThreadDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (!canReply) return
    event.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDragOver(false)
    }
  }

  const handleThreadDrop = (event: React.DragEvent<HTMLDivElement>) => {
    if (!canReply) return
    event.preventDefault()
    dragDepthRef.current = 0
    setIsDragOver(false)
    const file = event.dataTransfer.files?.[0]
    if (file) {
      void uploadImageFile(file)
    }
  }

  const triggerSend = React.useCallback(async () => {
    if (!canReply || sending || uploadingAttachment) return
    const composed = composeQuotedMessageBody(quotedMessage, draftText)
    if (!composed && !pendingAttachment) return
    const ok = await onSend(composed || undefined, { clearDraft: true })
    if (ok !== false) {
      setQuotedMessage(null)
    }
  }, [
    canReply,
    draftText,
    onSend,
    pendingAttachment,
    quotedMessage,
    sending,
    uploadingAttachment,
  ])

  const handleTextareaKeyDown = (
    event: React.KeyboardEvent<HTMLTextAreaElement>
  ) => {
    if (showCommandPalette) {
      if (event.key === "ArrowDown" && paletteState.actions.length > 0) {
        event.preventDefault()
        setHighlightedIndex((idx) => (idx + 1) % paletteState.actions.length)
        return
      }
      if (event.key === "ArrowUp" && paletteState.actions.length > 0) {
        event.preventDefault()
        setHighlightedIndex(
          (idx) =>
            (idx - 1 + paletteState.actions.length) %
            paletteState.actions.length
        )
        return
      }
      if (event.key === "Tab" && paletteState.actions.length > 0) {
        event.preventDefault()
        const picked = paletteState.actions[activeHighlightedIndex]
        if (picked) executePaletteAction(picked, "tab")
        return
      }
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault()
        const picked = paletteState.actions[activeHighlightedIndex]
        if (picked) executePaletteAction(picked, "enter")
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
      if (
        !sending &&
        (draftText.trim() || pendingAttachment || quotedMessage)
      ) {
        void triggerSend()
      }
    }
  }

  const handleThreadKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
      event.preventDefault()
      setSearchOpen(true)
      window.requestAnimationFrame(() => {
        searchFieldRef.current?.querySelector("input")?.focus()
      })
    }
  }

  const customerName = formatCustomerName(conversation.customer)
  const customerIdentity = formatCustomerChannelIdentity(
    conversation.customer,
    conversation.channel
  )
  const avatarSeed =
    conversation.customer.externalUserId ??
    conversation.customer.telegramUserId ??
    customerName
  const composerBlock = isConversationComposerBlocked(conversation)
  const supportedKinds = conversation.capabilities?.supportedMessageKinds ?? [
    "text",
    "image",
  ]
  const canSendImages = supportedKinds.includes("image")
  const canSendProductCards =
    conversation.capabilities?.supportsProductCard ?? true
  const supportsBotHandover = conversation.channel === "telegram"
  const handoverState = resolveHandoverAutoReturnState({
    automationPausedAt: conversation.automationPausedAt,
    automationPauseExpiresAt: pauseExpiresAt,
    nowMs,
    locale,
  })
  const isPaused = handoverState.isPaused
  const statusMeta = CONVERSATION_STATUS_META[conversation.status]
  const isArchived = Boolean(conversation.archivedAt)
  const canSubmit =
    canReply &&
    !composerBlock.blocked &&
    !sending &&
    !uploadingAttachment &&
    (Boolean(draftText.trim()) ||
      Boolean(pendingAttachment) ||
      Boolean(quotedMessage))

  const triggerDraftAi = React.useCallback(async () => {
    if (
      !onDraftAiReply ||
      !canReply ||
      composerBlock.blocked ||
      draftingAi ||
      sending ||
      uploadingAttachment
    ) {
      return
    }
    const ok = await onDraftAiReply()
    if (ok !== false) {
      setSlashDismissed(false)
      focusComposer()
    }
  }, [
    canReply,
    composerBlock.blocked,
    draftingAi,
    focusComposer,
    onDraftAiReply,
    sending,
    uploadingAttachment,
  ])

  const ictMinutes =
    nowMs !== null && nowMs > 0 ? getPhnomPenhMinutesNow(new Date(nowMs)) : null
  const automationSubtitle = formatBotAutomationStatusLabel({
    locale,
    isPaused,
    handoverResumeLabel: handoverState.resumeLabel,
    aiAutoReplyConfig,
    ictMinutes,
  })
  const subtitleParts = [
    customerIdentity,
    supportsBotHandover
      ? automationSubtitle.label
      : composerBlock.blocked
        ? locale === "km"
          ? "បង្អួច 24 ម៉ោងបានផុតកំណត់"
          : "Reply window closed"
        : null,
  ].filter(Boolean)

  const handleRetryAction = (msg: InboxMessage) => {
    const mode = canRetryDeliveryStatus(msg.deliveryStatus)
    if (mode === "direct") {
      onRetryMessage(msg.id)
    } else if (mode === "confirm_duplicate") {
      setUnknownRetryMessageId(msg.id)
    }
  }

  const renderInlineDeliveryIcon = (msg: InboxMessage, onSolid = false) => {
    if (msg.direction !== "outbound") return null
    const iconTone = onSolid ? "text-white opacity-85" : "text-text-tertiary"
    if (msg.deliveryStatus === "pending" || msg.deliveryStatus === "sending") {
      return (
        <RiTimeLine
          aria-label="Sending"
          className={cx("size-3 shrink-0", iconTone)}
        />
      )
    }
    if (msg.deliveryStatus === "sent") {
      return (
        <RiCheckLine
          aria-label="Sent"
          className={cx("size-3 shrink-0", iconTone)}
        />
      )
    }
    if (msg.deliveryStatus === "delivered") {
      return (
        <RiCheckDoubleLine
          aria-label="Delivered"
          className={cx("size-3 shrink-0", iconTone)}
        />
      )
    }
    if (msg.deliveryStatus === "read") {
      return (
        <RiCheckDoubleLine
          aria-label="Read"
          className={cx(
            "size-3 shrink-0",
            onSolid ? "text-white" : "text-accent-600"
          )}
        />
      )
    }
    if (msg.deliveryStatus === "unknown") {
      return (
        <RiQuestionLine
          aria-label="Delivery status unknown"
          className={cx(
            "size-3 shrink-0",
            onSolid ? "text-white" : "text-status-yellow-text"
          )}
        />
      )
    }
    if (msg.deliveryStatus === "failed" || msg.deliveryStatus === "blocked") {
      return (
        <RiErrorWarningLine
          aria-label={
            msg.deliveryStatus === "blocked"
              ? "Blocked by policy"
              : "Failed to send"
          }
          className="size-3 shrink-0 text-text-error-primary"
        />
      )
    }
    return null
  }

  const renderInlineTimestamp = (
    msg: InboxMessage,
    className?: string,
    onSolid = false
  ) => (
    <span
      className={cx(
        "inline-flex shrink-0 items-center gap-1 text-caption-1-regular tabular-nums",
        onSolid ? "text-white opacity-80" : "text-text-tertiary",
        className
      )}
    >
      <span>{formatMessageTimestamp(msg.createdAt, locale)}</span>
      {renderInlineDeliveryIcon(msg, onSolid)}
    </span>
  )

  const renderFailedDeliveryFooter = (msg: InboxMessage) => {
    if (msg.direction !== "outbound") return null
    if (
      msg.deliveryStatus !== "failed" &&
      msg.deliveryStatus !== "unknown" &&
      msg.deliveryStatus !== "blocked"
    ) {
      return null
    }
    const isUnknown = msg.deliveryStatus === "unknown"
    const isBlocked = msg.deliveryStatus === "blocked"
    const fallbackText = isUnknown
      ? "Delivery timed out; customer may have received it."
      : isBlocked
        ? "Blocked by channel policy window."
        : "Channel delivery failed"
    const errorText = msg.deliveryError ?? fallbackText
    const retryMode = canRetryDeliveryStatus(msg.deliveryStatus)
    return (
      <MessageFooter className="py-0.5">
        <Hint label={errorText}>
          <span
            className={cx(
              "inline-flex items-center gap-1",
              isUnknown ? "text-status-yellow-text" : "text-text-error-primary"
            )}
          >
            {isUnknown ? (
              <RiQuestionLine aria-hidden="true" className="size-3 shrink-0" />
            ) : (
              <RiErrorWarningLine
                aria-hidden="true"
                className="size-3 shrink-0"
              />
            )}
            <span>
              {isUnknown
                ? locale === "km"
                  ? "មិនច្បាស់ — អាចផ្ញើរួច"
                  : "Unknown status"
                : isBlocked
                  ? locale === "km"
                    ? "ត្រូវបានរារាំង"
                    : "Blocked"
                  : locale === "km"
                    ? "បរាជ័យក្នុងការផ្ញើ"
                    : "Failed"}
            </span>
          </span>
        </Hint>
        {canReply && retryMode !== "none" ? (
          <LoadingButton
            variant="secondary"
            size="xs"
            leadingIcon={RiRefreshLine}
            isLoading={retryingMessageId === msg.id}
            type="button"
            onClick={() => handleRetryAction(msg)}
          >
            {locale === "km" ? "សាកល្បងម្តងទៀត" : "Retry"}
          </LoadingButton>
        ) : null}
      </MessageFooter>
    )
  }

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
        <div className="flex w-full flex-col gap-2">
          <div className="flex items-center gap-3">
            {imageUrl ? (
              <div className="size-12 shrink-0 overflow-hidden rounded-lg bg-background-secondary-default ring-1 ring-border-button-default ring-inset">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl}
                  alt={name}
                  width={48}
                  height={48}
                  loading="lazy"
                  decoding="async"
                  className="block size-full object-cover"
                />
              </div>
            ) : (
              <div className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-background-secondary-default text-text-tertiary ring-1 ring-border-button-default ring-inset">
                <RiBox3Line aria-hidden="true" className="size-4" />
              </div>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span
                className={cx(
                  "truncate text-body-medium text-text-primary",
                  containsKhmer(name) && "leading-relaxed"
                )}
              >
                {name}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {priceLabel ? (
                  <span className="text-body-medium text-text-secondary tabular-nums">
                    {priceLabel}
                  </span>
                ) : null}
                {stockBadge ? (
                  <Chip variant="caption" color={chipColor(stockBadge.type)}>
                    {stockBadge.label}
                  </Chip>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-border-button-default pt-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {canReply && productId && onAddProductToOrder ? (
                <Button
                  variant="secondary"
                  size="xs"
                  leadingIcon={RiShoppingBag3Line}
                  type="button"
                  onClick={() => onAddProductToOrder(productId)}
                >
                  {locale === "km" ? "បញ្ចូលការបញ្ជាទិញ" : "Add to order"}
                </Button>
              ) : null}
              {isSafeExternalLink(deepLink) ? (
                <ButtonLink
                  variant="secondary"
                  size="xs"
                  trailingIcon={RiExternalLinkLine}
                  href={deepLink}
                  target="_blank"
                  rel="noreferrer"
                >
                  {conversation.capabilities?.supportsNativeStorefront === false
                    ? locale === "km"
                      ? "បើកហាង"
                      : "Open storefront"
                    : locale === "km"
                      ? "មើលផលិតផល"
                      : "View product"}
                </ButtonLink>
              ) : null}
            </div>
            {renderInlineTimestamp(msg)}
          </div>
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
        amountMinor !== null && currency
          ? formatMinor(amountMinor, currency)
          : null
      const status =
        linkedPaymentRequest?.status ??
        (readMetaString(meta, "status") as PaymentRequestStatus | null) ??
        "pending"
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
        linkedPaymentRequest?.khqrImageUrl ??
        readMetaString(meta, "khqrImageUrl")
      const qrBankName =
        linkedPaymentRequest?.qrBankName ?? readMetaString(meta, "qrBankName")
      const qrAccountName =
        linkedPaymentRequest?.qrAccountName ??
        readMetaString(meta, "qrAccountName")
      const qrInstructions =
        linkedPaymentRequest?.qrInstructions ??
        readMetaString(meta, "qrInstructions")
      const canShowCheck =
        Boolean(canCheckPayment && onCheckPaymentRequest && paymentRequestId) &&
        (status === "pending" || status === "review_required")

      return (
        <div className="flex w-full flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="shrink-0 rounded bg-status-rose-background px-1.5 py-0.5 text-caption-1-medium text-text-error-primary">
                KHQR
              </span>
              <span
                className={cx(
                  "truncate text-body-2-medium text-text-secondary",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {locale === "km" ? "សំណើទូទាត់" : "Payment request"}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {countdown && !countdown.expired ? (
                <span className="font-mono text-caption-1-regular text-text-tertiary tabular-nums">
                  {countdown.label}
                </span>
              ) : null}
              <Chip variant="caption" color={chipColor(prStatusMeta.type)}>
                {locale === "km" ? prStatusMeta.labelKm : prStatusMeta.label}
              </Chip>
            </div>
          </div>

          <div className="flex items-baseline justify-between gap-3">
            <span
              className={cx(
                "min-w-0 truncate text-body-medium text-text-primary",
                containsKhmer(title) && "leading-relaxed"
              )}
            >
              {title}
            </span>
            {amountLabel ? (
              <span
                className={cx(
                  "shrink-0 text-headline-medium tabular-nums",
                  status === "verified"
                    ? "text-status-lime-text"
                    : "text-text-primary"
                )}
              >
                {amountLabel}
              </span>
            ) : null}
          </div>

          {qrBankName || qrAccountName ? (
            <div className="flex flex-col gap-0.5 rounded-lg bg-background-secondary-default px-2.5 py-1.5 text-caption-1-regular text-text-secondary">
              <span className="truncate text-body-2-medium text-text-primary">
                {[qrBankName, qrAccountName].filter(Boolean).join(" · ")}
              </span>
              {qrInstructions ? (
                <span className="line-clamp-2 text-text-tertiary">
                  {qrInstructions}
                </span>
              ) : null}
            </div>
          ) : null}

          {sourceLabel ? (
            <div className="flex items-center gap-1.5">
              <Chip variant="caption" color={isProvider ? "lime" : "blue"}>
                {locale === "km"
                  ? isProvider
                    ? "ផ្ទៀងផ្ទាត់ដោយ Bakong"
                    : "បញ្ជាក់ដោយបុគ្គលិក"
                  : sourceLabel}
              </Chip>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {canShowCheck && paymentRequestId ? (
                <LoadingButton
                  variant="secondary"
                  size="xs"
                  leadingIcon={RiRefreshLine}
                  isLoading={checkingPaymentRequestId === paymentRequestId}
                  type="button"
                  disabled={Boolean(checkingPaymentRequestId)}
                  onClick={() => onCheckPaymentRequest?.(paymentRequestId)}
                >
                  {locale === "km" ? "ពិនិត្យការទូទាត់" : "Check payment"}
                </LoadingButton>
              ) : null}

              {publicToken || khqrString || khqrImageUrl ? (
                <Button
                  variant="secondary"
                  size="xs"
                  leadingIcon={RiQrCodeLine}
                  type="button"
                  onClick={() => {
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
                    setQrModalOpen(true)
                  }}
                >
                  {locale === "km" ? "មើល QR" : "View QR"}
                </Button>
              ) : null}

              {publicToken ? (
                <Button
                  variant="secondary"
                  size="xs"
                  leadingIcon={RiFileCopyLine}
                  type="button"
                  onClick={() => copyPayLink(publicToken)}
                >
                  {locale === "km" ? "ចម្លងតំណ" : "Copy link"}
                </Button>
              ) : null}
            </div>

            {renderInlineTimestamp(msg)}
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
      linkedPaymentRequest?.providerTxRef ??
      readMetaString(meta, "providerTxRef")

    return (
      <div className="flex w-full flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-status-lime-background px-1.5 py-0.5 text-caption-1-medium text-status-lime-text">
              KHQR
            </span>
            <span className="text-body-2-medium text-text-secondary">
              {locale === "km" ? "បង្កាន់ដៃទូទាត់" : "Payment receipt"}
            </span>
          </div>
          <Chip variant="caption" color={isProvider ? "lime" : "blue"}>
            {locale === "km"
              ? isProvider
                ? "ផ្ទៀងផ្ទាត់ដោយ Bakong"
                : "បញ្ជាក់ដោយបុគ្គលិក"
              : sourceLabel}
          </Chip>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <span
            className={cx(
              "min-w-0 truncate text-body-regular text-text-primary",
              containsKhmer(msg.body) && "leading-relaxed"
            )}
          >
            {msg.body ?? "Payment verified"}
          </span>
          {amountMinor !== null && currency ? (
            <span className="shrink-0 text-headline-medium text-status-lime-text tabular-nums">
              {formatMinor(amountMinor, currency)}
            </span>
          ) : null}
        </div>
        {providerTxRef ? (
          <span className="truncate font-mono text-caption-1-regular text-text-tertiary">
            Ref {providerTxRef}
          </span>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          {publicToken ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <ButtonLink
                variant="secondary"
                size="xs"
                trailingIcon={RiExternalLinkLine}
                href={`/pay/${encodeURIComponent(publicToken)}`}
                target="_blank"
                rel="noreferrer"
              >
                {locale === "km" ? "មើលបង្កាន់ដៃ" : "View receipt"}
              </ButtonLink>
              <Button
                variant="secondary"
                size="xs"
                leadingIcon={RiFileCopyLine}
                type="button"
                onClick={() => copyPayLink(publicToken)}
              >
                {locale === "km" ? "ចម្លងតំណ" : "Copy link"}
              </Button>
            </div>
          ) : (
            <span />
          )}
          {renderInlineTimestamp(msg)}
        </div>
      </div>
    )
  }

  const renderSingleMessageWithMenu = (
    msg: InboxMessage,
    groupMeta: { index: number; groupSize: number }
  ) => {
    const isRichCard =
      msg.type === "product_card" ||
      msg.type === "payment_request" ||
      msg.type === "receipt"
    const isOutbound = msg.direction === "outbound"
    const isAiMessage = isAiAuthoredMessage(msg)
    const alignEnd = isOutbound && !isAiMessage
    const isFailed =
      isOutbound &&
      (msg.deliveryStatus === "failed" || msg.deliveryStatus === "blocked")
    const canRetryMsg =
      isOutbound && canRetryDeliveryStatus(msg.deliveryStatus) !== "none"
    const hasKhmer = containsKhmer(msg.body)
    const attachments = msg.attachments ?? []
    const meta = msg.metadata ?? {}
    const position = resolveBubblePosition(groupMeta.index, groupMeta.groupSize)
    const isSearchMatch = matchingIdSet.has(msg.id)
    const isActiveSearchMatch = activeMatchMessageId === msg.id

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
    const copyableText =
      msg.body?.trim() || readMetaString(meta, "name") || null

    const startQuote = () => {
      setQuotedMessage(buildQuotePreview(msg, customerName, locale))
      focusComposer()
    }

    const searchRingClass = isActiveSearchMatch
      ? "ring-2 ring-accent-500"
      : isSearchMatch
        ? "ring-2 ring-accent-200"
        : undefined

    const isGhostTextMessage =
      !isRichCard && attachments.length === 0 && !alignEnd && !isFailed

    const bubbleVariant = isFailed
      ? ("destructive" as const)
      : alignEnd
        ? ("default" as const)
        : isGhostTextMessage
          ? ("ghost" as const)
          : ("muted" as const)
    const isSolidOutboundBubble = false

    const audioAttachments = attachments.filter((att) =>
      att.mimeType.toLowerCase().startsWith("audio/")
    )
    const imageAttachments = attachments.filter(
      (att) => !att.mimeType.toLowerCase().startsWith("audio/")
    )
    const isStickerMessage = msg.metadata?.isSticker === true
    const hasOnlyAudioAttachments =
      audioAttachments.length > 0 && imageAttachments.length === 0

    const bubbleContentNode = isRichCard ? (
      <Bubble
        variant="outline"
        align={alignEnd ? "end" : "start"}
        className="w-full max-w-full sm:max-w-full"
      >
        <BubbleContent className={cx("w-full p-3", searchRingClass)}>
          {renderMessageRichCard(msg, linkedPaymentRequest)}
        </BubbleContent>
      </Bubble>
    ) : attachments.length > 0 ? (
      <Bubble
        variant={bubbleVariant}
        align={alignEnd ? "end" : "start"}
        position={position}
        className="max-w-full sm:max-w-full"
      >
        <BubbleContent
          className={cx(
            hasOnlyAudioAttachments ? "px-2.5 py-2" : "p-1.5",
            searchRingClass
          )}
        >
          <div className="flex flex-col gap-1.5">
            {imageAttachments.map((att, attIdx) => {
              const src = privateAttachmentUrl(
                storeId,
                att.id,
                impersonationSessionId
              )
              const attLabel = isStickerMessage
                ? locale === "km"
                  ? "ស្ទីគ័រ"
                  : "Sticker"
                : resolveAttachmentLabel(msg, attIdx, locale)
              return (
                <LightboxImage
                  key={att.id}
                  src={src}
                  alt={attLabel}
                  caption={msg.body?.trim() || attLabel}
                  gallery={
                    imageAttachments.length > 1
                      ? imageAttachments.map((item, idx) => ({
                          src: privateAttachmentUrl(
                            storeId,
                            item.id,
                            impersonationSessionId
                          ),
                          alt: resolveAttachmentLabel(msg, idx, locale),
                          caption:
                            msg.body?.trim() ||
                            resolveAttachmentLabel(msg, idx, locale),
                        }))
                      : undefined
                  }
                  initialIndex={attIdx}
                  buttonClassName={
                    isStickerMessage
                      ? "size-32 max-w-full rounded-xl bg-transparent"
                      : "aspect-4/3 w-64 max-w-full rounded-xl bg-background-secondary-default ring-1 ring-inset ring-border-button-default sm:w-72"
                  }
                  className={
                    isStickerMessage
                      ? "size-full object-contain"
                      : "size-full object-cover"
                  }
                />
              )
            })}
            {audioAttachments.map((att) => (
              <AudioMessagePlayer
                key={att.id}
                id={att.id}
                src={privateAttachmentUrl(
                  storeId,
                  att.id,
                  impersonationSessionId
                )}
                locale={locale}
                onSolid={isSolidOutboundBubble}
              />
            ))}
            {msg.body ? (
              <div
                className={cx(
                  "flex flex-wrap items-end gap-x-2 gap-y-0.5 pt-0.5 pb-0.5",
                  hasOnlyAudioAttachments ? "px-1" : "px-2"
                )}
              >
                <span
                  className={cx(
                    "min-w-0 flex-1 text-body-regular wrap-break-word whitespace-pre-wrap",
                    hasKhmer && "leading-relaxed"
                  )}
                >
                  {msg.body}
                </span>
                {renderInlineTimestamp(msg, "ml-auto", isSolidOutboundBubble)}
              </div>
            ) : (
              <div
                className={cx(
                  "flex justify-end",
                  hasOnlyAudioAttachments ? "px-1" : "px-2 pb-0.5"
                )}
              >
                {renderInlineTimestamp(msg, undefined, isSolidOutboundBubble)}
              </div>
            )}
          </div>
        </BubbleContent>
      </Bubble>
    ) : msg.body ? (
      <Bubble
        variant={bubbleVariant}
        align={alignEnd ? "end" : "start"}
        position={position}
        className="max-w-full sm:max-w-full"
      >
        <BubbleContent
          className={cx(
            isGhostTextMessage && "rounded-lg px-1 py-0.5",
            searchRingClass
          )}
        >
          {isGhostTextMessage ? (
            <p
              className={cx(
                "text-body-regular wrap-break-word whitespace-pre-wrap text-text-primary",
                hasKhmer && "leading-relaxed"
              )}
            >
              {msg.body}
            </p>
          ) : (
            <div className="flex flex-wrap items-end gap-x-2 gap-y-0.5">
              <span
                className={cx(
                  "min-w-0 flex-1 wrap-break-word whitespace-pre-wrap",
                  hasKhmer && "leading-relaxed"
                )}
              >
                {msg.body}
              </span>
              {renderInlineTimestamp(msg, "ml-auto", isSolidOutboundBubble)}
            </div>
          )}
        </BubbleContent>
      </Bubble>
    ) : (
      <Bubble
        variant={bubbleVariant}
        align={alignEnd ? "end" : "start"}
        position={position}
        className="max-w-full sm:max-w-full"
      >
        <BubbleContent
          className={cx(
            isGhostTextMessage && "rounded-lg px-1 py-0.5",
            searchRingClass
          )}
        >
          {isGhostTextMessage ? (
            renderNonTextFallbackContent(msg, locale, isSolidOutboundBubble)
          ) : (
            <div className="flex flex-wrap items-end gap-x-2 gap-y-0.5">
              {renderNonTextFallbackContent(msg, locale, isSolidOutboundBubble)}
              {renderInlineTimestamp(msg, "ml-auto", isSolidOutboundBubble)}
            </div>
          )}
        </BubbleContent>
      </Bubble>
    )

    const reactions = aggregateMessageReactions(msg.metadata, locale)
    const hasReactions = reactions.length > 0
    const staffSelectedReaction = getStaffSelectedReaction(msg.metadata)
    const staffReactionNormalized = staffSelectedReaction
      ? normalizeReactionEmoji(staffSelectedReaction)
      : null
    const canReactMsg = Boolean(
      canReply && supportsBotHandover && msg.providerMessageId && onReactMessage
    )
    const reactPickerOpen = reactPopoverMsgId === msg.id

    const reactionsNode = hasReactions ? (
      <BubbleReactions align={alignEnd ? "end" : "start"} side="bottom">
        {reactions.map((reaction) =>
          canReactMsg ? (
            <ReactionButton
              key={reaction.key}
              pressed={reaction.staffReacted}
              count={reaction.count}
              label={reaction.label}
              onClick={() =>
                onReactMessage?.(
                  msg.id,
                  resolveNextStaffReaction(msg.metadata, reaction.emoji)
                )
              }
            >
              <span aria-hidden="true">{reaction.emoji}</span>
            </ReactionButton>
          ) : (
            <span
              key={reaction.key}
              title={reaction.label}
              className="inline-flex items-center gap-1 px-1 py-0.5 text-body-2-regular text-text-secondary tabular-nums"
            >
              <span aria-hidden="true">{reaction.emoji}</span>
              {reaction.count > 1 ? <span>{reaction.count}</span> : null}
            </span>
          )
        )}
      </BubbleReactions>
    ) : null

    const bubbleWithReactionsNode = (
      <div
        className={cx(
          "relative flex min-w-0 flex-col",
          isRichCard
            ? "w-full max-w-md"
            : isGhostTextMessage
              ? "w-fit max-w-[92%] sm:max-w-[82%] lg:max-w-[74%]"
              : "w-fit max-w-[88%] sm:max-w-[78%] lg:max-w-[68%]",
          alignEnd ? "self-end" : "self-start",
          !isGhostTextMessage && "md:self-auto",
          hasReactions && isGhostTextMessage && "mb-4"
        )}
      >
        {bubbleContentNode}
        {reactionsNode}
      </div>
    )

    const hasQuickActions = Boolean(
      copyableText ||
      payToken ||
      canReply ||
      canReactMsg ||
      (canRetryMsg && canReply)
    )

    const actionIconClass =
      "flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-foreground-icon-tertiary transition-[transform,background-color,color] duration-150 ease-[var(--ease-out)] outline-none active:scale-95 focus-visible:ring-2 focus-visible:ring-border-focus-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-primary-default [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground-icon-primary motion-reduce:transition-none"

    const quickActionButtons = hasQuickActions ? (
      <div
        className={cx(
          "flex shrink-0 items-center gap-0.5 transition-opacity duration-150 ease-[var(--ease-out)] motion-reduce:transition-none",
          reactPickerOpen
            ? "opacity-100"
            : "opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover/row:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-focus-within/row:opacity-100"
        )}
      >
              {canReactMsg ? (
                <PopoverTrigger
                  isOpen={reactPickerOpen}
                  onOpenChange={(open) =>
                    setReactPopoverMsgId(open ? msg.id : null)
                  }
                >
                  <button
                    type="button"
                    aria-label="React to message"
                    title={locale === "km" ? "ប្រតិកម្ម" : "React"}
                    className={actionIconClass}
                  >
                    <RiEmotionLine aria-hidden="true" className="size-4" />
                  </button>
                  <Popover
                    placement={alignEnd ? "top end" : "top start"}
                    aria-label={locale === "km" ? "ប្រតិកម្ម" : "Reactions"}
                    className="w-auto rounded-full p-1"
                    dialogClassName="p-0"
                  >
                    <div className="flex items-center gap-0.5">
                      {QUICK_INBOX_REACTIONS.map((item) => {
                        const selected =
                          staffReactionNormalized ===
                          normalizeReactionEmoji(item.emoji)
                        return (
                          <button
                            key={item.key}
                            type="button"
                            aria-label={
                              locale === "km" ? item.labelKm : item.label
                            }
                            aria-pressed={selected}
                            onClick={() => {
                              setReactPopoverMsgId(null)
                              onReactMessage?.(
                                msg.id,
                                resolveNextStaffReaction(
                                  msg.metadata,
                                  item.emoji
                                )
                              )
                            }}
                            className={cx(
                              "flex size-8 cursor-pointer items-center justify-center rounded-full text-headline-regular transition-[transform,background-color] duration-125 ease-[var(--ease-out)] outline-none active:scale-90 focus-visible:ring-2 focus-visible:ring-border-focus-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-secondary-hover motion-reduce:transition-none",
                              selected && "bg-button-ghost-background"
                            )}
                          >
                            <span aria-hidden="true">{item.emoji}</span>
                          </button>
                        )
                      })}
                    </div>
                  </Popover>
                </PopoverTrigger>
              ) : null}
              {canReply && supportsBotHandover ? (
                <Hint label={locale === "km" ? "ឆ្លើយតប" : "Quote"}>
                  <button
                    type="button"
                    aria-label="Quote message"
                    onClick={startQuote}
                    className={actionIconClass}
                  >
                    <RiReplyLine aria-hidden="true" className="size-4" />
                  </button>
                </Hint>
              ) : null}
              {copyableText ? (
                <Hint label={locale === "km" ? "ចម្លង" : "Copy"}>
                  <button
                    type="button"
                    aria-label="Copy message"
                    onClick={() =>
                      copyTextToClipboard(
                        copyableText,
                        locale === "km"
                          ? "បានចម្លងអត្ថបទ"
                          : "Copied message text"
                      )
                    }
                    className={actionIconClass}
                  >
                    <RiFileCopyLine aria-hidden="true" className="size-4" />
                  </button>
                </Hint>
              ) : payToken ? (
                <Hint label={locale === "km" ? "ចម្លងតំណ" : "Copy link"}>
                  <button
                    type="button"
                    aria-label="Copy payment link"
                    onClick={() => copyPayLink(payToken)}
                    className={actionIconClass}
                  >
                    <RiFileCopyLine aria-hidden="true" className="size-4" />
                  </button>
                </Hint>
              ) : null}
              {canRetryMsg && canReply ? (
                <Hint label={locale === "km" ? "ផ្ញើឡើងវិញ" : "Retry"}>
                  <button
                    type="button"
                    aria-label="Retry send"
                    onClick={() => handleRetryAction(msg)}
                    className={actionIconClass}
                  >
                    <RiRefreshLine aria-hidden="true" className="size-4" />
                  </button>
                </Hint>
              ) : null}
      </div>
    ) : null

    const rowNode = isGhostTextMessage ? (
      <div
        id={`inbox-msg-${msg.id}`}
        className={cx(
          "group/row flex w-full min-w-0 flex-col gap-1",
          alignEnd ? "items-end" : "items-start"
        )}
      >
        {bubbleWithReactionsNode}
        <div
          className={cx(
            "flex flex-wrap items-center gap-1 px-0.5",
            alignEnd ? "justify-end" : "justify-start"
          )}
        >
          {quickActionButtons}
          {renderInlineTimestamp(msg, "ms-0.5", false)}
        </div>
      </div>
    ) : (
      <div
        id={`inbox-msg-${msg.id}`}
        className={cx(
          "group/row flex w-full min-w-0 flex-col gap-1 md:flex-row md:items-center md:gap-1.5",
          alignEnd
            ? "items-end md:flex-row-reverse md:justify-start"
            : "items-start md:justify-start",
          hasReactions && "mb-4"
        )}
      >
        {bubbleWithReactionsNode}
        {quickActionButtons}
      </div>
    )

    const hasMenuActions = Boolean(
      copyableText ||
      payToken ||
      canReply ||
      canReactMsg ||
      (canRetryMsg && canReply)
    )

    if (!hasMenuActions) {
      return rowNode
    }

    return (
      <ContextMenuTrigger>
        {rowNode}
        <ContextMenu
          aria-label={locale === "km" ? "សកម្មភាពសារ" : "Message actions"}
        >
          {canReactMsg ? (
            <ContextMenuSubmenu
              label={locale === "km" ? "ប្រតិកម្ម" : "React"}
              icon={RiEmotionLine}
            >
              {QUICK_INBOX_REACTIONS.map((item) => {
                const label = locale === "km" ? item.labelKm : item.label
                return (
                  <ContextMenuItem
                    key={item.key}
                    textValue={label}
                    onAction={() =>
                      onReactMessage?.(
                        msg.id,
                        resolveNextStaffReaction(msg.metadata, item.emoji)
                      )
                    }
                  >
                    {item.emoji} {label}
                  </ContextMenuItem>
                )
              })}
            </ContextMenuSubmenu>
          ) : null}
          {canReply ? (
            <ContextMenuItem icon={RiReplyLine} onAction={startQuote}>
              {locale === "km" ? "ដកស្រង់ឆ្លើយតប" : "Quote reply"}
            </ContextMenuItem>
          ) : null}
          {copyableText ? (
            <ContextMenuItem
              icon={RiFileCopyLine}
              onAction={() =>
                copyTextToClipboard(
                  copyableText,
                  locale === "km" ? "បានចម្លងអត្ថបទ" : "Copied message text"
                )
              }
            >
              {locale === "km" ? "ចម្លងអត្ថបទ" : "Copy text"}
            </ContextMenuItem>
          ) : null}
          {payToken ? (
            <ContextMenuItem
              icon={RiQrCodeLine}
              onAction={() => copyPayLink(payToken)}
            >
              {locale === "km" ? "ចម្លងតំណទូទាត់" : "Copy payment link"}
            </ContextMenuItem>
          ) : null}
          {canRetryMsg && canReply ? <ContextMenuSeparator /> : null}
          {canRetryMsg && canReply ? (
            <ContextMenuItem
              icon={RiRefreshLine}
              onAction={() => handleRetryAction(msg)}
            >
              {locale === "km" ? "ផ្ញើឡើងវិញ" : "Retry send"}
            </ContextMenuItem>
          ) : null}
        </ContextMenu>
      </ContextMenuTrigger>
    )
  }

  const toggleSearch = () => {
    const next = !searchOpen
    setSearchOpen(next)
    if (next) {
      window.requestAnimationFrame(() => {
        searchFieldRef.current?.querySelector("input")?.focus()
      })
    } else {
      setSearchQuery("")
      setActiveMatchIndex(0)
    }
  }

  const overlayHeader = !searchOpen && activeDrafts.length === 0

  return (
    <>
      <div
        className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background-secondary-default md:rounded-3xl"
        onKeyDown={handleThreadKeyDown}
        onDragEnter={handleThreadDragEnter}
        onDragOver={handleThreadDragOver}
        onDragLeave={handleThreadDragLeave}
        onDrop={handleThreadDrop}
      >
        <header
          className={cx(
            "z-10 flex h-13 shrink-0 items-center justify-between gap-2 border-b px-3 transition-[background-color,border-color,backdrop-filter] duration-150 ease-[var(--ease-out)] sm:px-5 motion-reduce:transition-none",
            overlayHeader
              ? cx(
                  "absolute inset-x-0 top-0",
                  scrolledUnder
                    ? "border-separator-border bg-background-secondary-default/85 backdrop-blur-md"
                    : "border-transparent bg-transparent"
                )
              : "border-separator-border bg-background-secondary-default"
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <IconButton
              icon={RiArrowLeftLine}
              type="button"
              aria-label="Back to conversations"
              onClick={onBackMobile}
              className="md:hidden"
            />

            <div className="flex min-w-0 flex-1 items-center gap-2.5 py-1 pr-1.5">
              <PersonAvatar
                name={customerName}
                src={safeCustomerAvatar(
                  conversation.customer.avatarUrl,
                  avatarSeed
                )}
                size="lg"
                className="max-sm:hidden"
              />
              <div className="flex min-w-0 flex-col">
                <div className="flex items-center gap-1.5">
                  <span
                    className={cx(
                      "truncate text-body-medium text-text-primary",
                      containsKhmer(customerName) && "leading-relaxed"
                    )}
                  >
                    {customerName}
                  </span>
                  <ChannelBadge
                    channel={conversation.channel}
                    locale={locale}
                    className="max-sm:[&>span]:sr-only"
                  />
                </div>
                <span
                  className={cx(
                    "truncate text-caption-1-regular tabular-nums",
                    automationSubtitle.isAmber && supportsBotHandover
                      ? "text-status-orange-text"
                      : "text-text-tertiary",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {subtitleParts.join(" · ")}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Hint
              label={
                <span className="inline-flex items-center gap-1.5">
                  <span>
                    {locale === "km" ? "ស្វែងរកសារ" : "Search messages"}
                  </span>
                  <Shortcut letter="F" />
                </span>
              }
            >
              <IconButton
                icon={RiSearchLine}
                className={cx(
                  "max-sm:hidden",
                  searchOpen &&
                    "border-transparent bg-button-ghost-background text-button-ghost-foreground"
                )}
                type="button"
                aria-label="Search messages in thread"
                aria-pressed={searchOpen}
                onClick={toggleSearch}
              />
            </Hint>

            {canReply && supportsBotHandover ? (
              <Hint
                label={
                  isPaused
                    ? locale === "km"
                      ? "បន្តការឆ្លើយតបស្វ័យប្រវត្តិ"
                      : "Resume bot auto-replies"
                    : locale === "km"
                      ? "ផ្អាកបូតសម្រាប់ការឆ្លើយតបផ្ទាល់"
                      : "Pause bot for human handover"
                }
              >
                <LoadingButton
                  variant="secondary"
                  size="small"
                  leadingIcon={isPaused ? RiPlayLine : RiPauseLine}
                  isLoading={togglingHandover}
                  type="button"
                  aria-label={
                    isPaused
                      ? locale === "km"
                        ? "បន្តបូត"
                        : "Resume bot"
                      : locale === "km"
                        ? "ផ្អាកបូត"
                        : "Pause bot"
                  }
                  onClick={() => onToggleAutomation(!isPaused)}
                  className="max-xl:size-8 max-xl:ps-0 max-xl:pe-0 max-sm:hidden"
                >
                  <span className="hidden xl:inline">
                    {isPaused
                      ? locale === "km"
                        ? "បន្តបូត"
                        : "Resume"
                      : locale === "km"
                        ? "ផ្អាកបូត"
                        : "Pause"}
                  </span>
                </LoadingButton>
              </Hint>
            ) : null}

            {canReply ? (
              <Select
                aria-label={
                  locale === "km"
                    ? "ស្ថានភាពការសន្ទនា"
                    : "Conversation status"
                }
                size="sm"
                className="min-w-24"
                isDisabled={updatingStatus}
                selectedKey={conversation.status}
                onSelectionChange={(key) => {
                  const next = String(key)
                  onChangeStatus(next as ConversationStatus)
                }}
              >
                <SelectItem id="open">Open</SelectItem>
                <SelectItem id="pending">Pending</SelectItem>
                <SelectItem id="resolved">Resolved</SelectItem>
              </Select>
            ) : (
              <Chip variant="caption" color={chipColor(statusMeta.badgeType)}>
                {statusMeta.label}
              </Chip>
            )}

            {canReply && onToggleArchive ? (
              <Hint
                label={
                  isArchived
                    ? locale === "km"
                      ? "ស្តារការសន្ទនាទៅប្រអប់សារ"
                      : "Unarchive conversation"
                    : locale === "km"
                      ? "រក្សាទុកការសន្ទនា"
                      : "Archive conversation"
                }
              >
                <IconButton
                  icon={isArchived ? RiInboxUnarchiveLine : RiArchiveLine}
                  className="max-sm:hidden"
                  isLoading={archiving}
                  type="button"
                  aria-label={
                    isArchived
                      ? locale === "km"
                        ? "ស្តារការសន្ទនា"
                        : "Unarchive conversation"
                      : locale === "km"
                        ? "រក្សាទុកការសន្ទនា"
                        : "Archive conversation"
                  }
                  onClick={() => onToggleArchive(!isArchived)}
                />
              </Hint>
            ) : null}

            {/* A phone has no room for these next to the customer's name. */}
            <ActionMenu
              aria-label={locale === "km" ? "សកម្មភាពបន្ថែម" : "More actions"}
              trigger={
                <IconButton
                  icon={RiMore2Line}
                  type="button"
                  aria-label={locale === "km" ? "សកម្មភាពបន្ថែម" : "More actions"}
                  className="sm:hidden"
                />
              }
            >
              <ActionMenuItem icon={RiSearchLine} onAction={toggleSearch}>
                {locale === "km" ? "ស្វែងរកសារ" : "Search messages"}
              </ActionMenuItem>
              {canReply && supportsBotHandover ? (
                <ActionMenuItem
                  icon={isPaused ? RiPlayLine : RiPauseLine}
                  isDisabled={togglingHandover}
                  onAction={() => onToggleAutomation(!isPaused)}
                >
                  {isPaused
                    ? locale === "km"
                      ? "បន្តបូត"
                      : "Resume bot"
                    : locale === "km"
                      ? "ផ្អាកបូត"
                      : "Pause bot"}
                </ActionMenuItem>
              ) : null}
              {canReply && onToggleArchive ? (
                <ActionMenuItem
                  icon={isArchived ? RiInboxUnarchiveLine : RiArchiveLine}
                  isDisabled={archiving}
                  onAction={() => onToggleArchive(!isArchived)}
                >
                  {isArchived
                    ? locale === "km"
                      ? "ស្តារការសន្ទនា"
                      : "Unarchive conversation"
                    : locale === "km"
                      ? "រក្សាទុកការសន្ទនា"
                      : "Archive conversation"}
                </ActionMenuItem>
              ) : null}
            </ActionMenu>

            <Hint
              label={
                <span className="inline-flex items-center gap-1.5">
                  <span>
                    {locale === "km"
                      ? "បើក/បិទផ្ទាំងលម្អិត"
                      : "Toggle details panel"}
                  </span>
                  <Shortcut letter="I" />
                </span>
              }
            >
              <IconButton
                icon={RiLayoutRightLine}
                className={cx(
                  detailsPanelOpen &&
                    "border-transparent bg-button-ghost-background text-button-ghost-foreground"
                )}
                type="button"
                aria-label={
                  locale === "km" ? "បើក/បិទផ្ទាំងលម្អិត" : "Toggle details panel"
                }
                aria-expanded={detailsPanelOpen}
                onClick={onToggleDetailsPanel}
              />
            </Hint>
          </div>
        </header>

        {searchOpen ? (
          <div className="flex shrink-0 items-center gap-2 border-b border-separator-border bg-background-secondary-default px-3 py-2">
            <div ref={searchFieldRef} className="min-w-0 flex-1">
              <SearchField
                size="small"
                value={searchQuery}
                placeholder={
                  locale === "km"
                    ? "ស្វែងរកក្នុងសន្ទនានេះ..."
                    : "Search in conversation"
                }
                clearLabel="Clear thread search"
                onKeyDown={(event) => {
                  if (event.key === "ArrowUp") {
                    event.preventDefault()
                    stepSearchMatch(-1)
                    return
                  }
                  if (event.key === "ArrowDown") {
                    event.preventDefault()
                    stepSearchMatch(1)
                    return
                  }
                  if (event.key === "Enter") {
                    event.preventDefault()
                    stepSearchMatch(event.shiftKey ? -1 : 1)
                    return
                  }
                  if (event.key === "Escape") {
                    event.preventDefault()
                    setSearchOpen(false)
                    setSearchQuery("")
                    setActiveMatchIndex(0)
                    focusComposer()
                  }
                }}
                onChange={(value) => {
                  setSearchQuery(value)
                  setActiveMatchIndex(0)
                }}
              />
            </div>
            <span className="min-w-12 shrink-0 text-right text-body-2-regular text-text-secondary tabular-nums">
              {matchingMessageIds.length > 0
                ? `${clampedMatchIndex + 1} / ${matchingMessageIds.length}`
                : "0 / 0"}
            </span>
            <div className="flex shrink-0 items-center gap-0.5">
              <IconButton
                icon={RiArrowUpSLine}
                type="button"
                aria-label="Previous match"
                disabled={matchingMessageIds.length === 0}
                onClick={() => stepSearchMatch(-1)}
              />
              <IconButton
                icon={RiArrowDownSLine}
                type="button"
                aria-label="Next match"
                disabled={matchingMessageIds.length === 0}
                onClick={() => stepSearchMatch(1)}
              />
              <IconButton
                icon={RiCloseLine}
                type="button"
                aria-label="Close search"
                onClick={() => {
                  setSearchOpen(false)
                  setSearchQuery("")
                  setActiveMatchIndex(0)
                  focusComposer()
                }}
              />
            </div>
          </div>
        ) : null}

        {activeDrafts.length > 0 ? (
          <div className="flex shrink-0 flex-col divide-y divide-separator-border border-b border-separator-border bg-background-tertiary-default px-4">
            {activeDrafts.map((draft) => (
              <div
                key={draft.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-body-2-regular"
              >
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="text-body-2-medium text-text-primary">
                    Order draft
                  </span>
                  <span className="text-text-secondary tabular-nums">
                    {draft.items.length}{" "}
                    {new Intl.PluralRules("en-US").select(
                      draft.items.length
                    ) === "one"
                      ? "item"
                      : "items"}{" "}
                    · {formatMinor(draft.totalMinor, draft.currency)}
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
                        variant="secondary"
                        size="xs"
                        type="button"
                        onClick={() => onConfirmDraft(draft)}
                      >
                        {locale === "km" ? "បើកព្រាង" : "Open draft"}
                      </Button>
                    ) : null}
                    {onCancelDraft ? (
                      <LoadingButton
                        variant="secondary"
                        size="xs"
                        leadingIcon={RiCloseLine}
                        isLoading={cancellingDraftId === draft.id}
                        type="button"
                        disabled={cancellingDraftId !== null}
                        onClick={() => setCancelDraftTarget(draft)}
                      >
                        {locale === "km" ? "បោះបង់ព្រាង" : "Cancel draft"}
                      </LoadingButton>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        <div className="relative flex min-h-0 flex-1 flex-col bg-background-secondary-default">
          <MessageScroller className="min-h-0 flex-1">
            <MessageScrollerViewport
              preserveScrollOnPrepend
              onScroll={(event) =>
                setScrolledUnder(event.currentTarget.scrollTop > 0)
              }
            >
              <MessageScrollerContent
                className={cx(
                  "w-full justify-end gap-4 px-4 pb-6 sm:px-6",
                  overlayHeader ? "pt-16" : "pt-4",
                  messages.length === 0 && "min-h-full justify-center"
                )}
              >
                {hasMoreOlder ? (
                  <div className="flex justify-center pb-1">
                    <LoadingButton
                      variant="secondary"
                      size="small"
                      leadingIcon={RiArrowUpLine}
                      isLoading={loadingOlder}
                      type="button"
                      onClick={onLoadOlder}
                    >
                      {locale === "km" ? "ផ្ទុកសារចាស់ៗ" : "Load older messages"}
                    </LoadingButton>
                  </div>
                ) : null}

                {messagesLoading && messages.length === 0 ? (
                  <div className="mt-auto flex flex-col gap-3 py-2">
                    <Skeleton className="h-12 w-56 rounded-2xl" />
                    <Skeleton className="ml-auto h-12 w-64 rounded-2xl" />
                    <Skeleton className="h-16 w-60 rounded-2xl" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="my-auto flex flex-col items-center gap-4 px-2 py-8 text-center">
                    <div className="flex flex-col gap-1">
                      <h2
                        className={cx(
                          "text-title-2-medium text-text-primary",
                          locale === "km" && "leading-relaxed"
                        )}
                      >
                        {locale === "km" ? "មិនទាន់មានសារទេ" : "No messages yet"}
                      </h2>
                      <p
                        className={cx(
                          "text-body-regular text-text-secondary",
                          locale === "km" && "leading-relaxed"
                        )}
                      >
                        {locale === "km"
                          ? "សារជាមួយអតិថិជននេះនឹងបង្ហាញនៅទីនេះ។"
                          : "Messages with this customer appear here."}
                      </p>
                    </div>
                    {canReply &&
                    !composerBlock.blocked &&
                    quickReplies.length > 0 ? (
                      <div className="flex flex-wrap justify-center gap-2">
                        {quickReplies
                          .slice(0, 3)
                          .map((reply) => ({
                            id: reply.id,
                            label: quickReplyBodyForLocale(reply, locale),
                          }))
                          .filter((option) => option.label.length > 0)
                          .map((option) => (
                            <button
                              key={option.id}
                              type="button"
                              onClick={() => {
                                onDraftTextChange(option.label)
                                focusComposer()
                              }}
                              className="cursor-pointer rounded-full bg-background-primary-default px-3.5 py-2 text-body-regular leading-relaxed text-text-secondary shadow-xs ring-1 ring-inset ring-border-button-default/50 transition-[transform,background-color,color] duration-150 ease-[var(--ease-out)] outline-none active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-border-focus-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-primary-hover [@media(hover:hover)_and_(pointer:fine)]:hover:text-text-primary motion-reduce:transition-none"
                            >
                              {option.label}
                            </button>
                          ))}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <>
                    {renderItems.map((item, idx) => {
                      const isLastItem = idx === renderItems.length - 1

                      if (item.kind === "date_marker") {
                        return (
                          <MessageScrollerItem
                            key={item.key}
                            scrollAnchor={isLastItem}
                          >
                            <div
                              role="separator"
                              aria-label={item.label}
                              className="my-2 flex items-center gap-3"
                            >
                              <div className="h-px flex-1 bg-separator-border" />
                              <span
                                className={cx(
                                  "shrink-0 text-caption-1-medium text-text-tertiary",
                                  locale === "km" && "leading-relaxed"
                                )}
                              >
                                {item.label}
                              </span>
                              <div className="h-px flex-1 bg-separator-border" />
                            </div>
                          </MessageScrollerItem>
                        )
                      }

                      if (item.kind === "unread_marker") {
                        return (
                          <MessageScrollerItem
                            key={item.key}
                            scrollAnchor={isLastItem}
                          >
                            <div
                              role="separator"
                              className="my-1.5 flex items-center gap-3"
                            >
                              <div className="h-px flex-1 bg-accent-300" />
                              <span
                                className={cx(
                                  "shrink-0 rounded-md bg-status-blue-background px-2 py-0.5 text-caption-1-medium text-accent-600",
                                  locale === "km" && "leading-relaxed"
                                )}
                              >
                                {locale === "km" ? "សារថ្មី" : "New messages"}
                              </span>
                              <div className="h-px flex-1 bg-accent-300" />
                            </div>
                          </MessageScrollerItem>
                        )
                      }

                      if (item.kind === "event_marker") {
                        return (
                          <MessageScrollerItem
                            key={item.key}
                            scrollAnchor={isLastItem}
                          >
                            <div
                              role="separator"
                              className="my-1.5 flex items-center gap-3"
                            >
                              <div
                                className={cx(
                                  "h-px flex-1",
                                  item.tone === "amber"
                                    ? "bg-status-yellow-text/40"
                                    : item.tone === "green"
                                      ? "bg-status-lime-text/40"
                                      : "bg-separator-border"
                                )}
                              />
                              <span
                                className={cx(
                                  "shrink-0 text-caption-1-medium",
                                  item.tone === "amber"
                                    ? "text-status-yellow-text"
                                    : item.tone === "green"
                                      ? "text-status-lime-text"
                                      : "text-text-tertiary",
                                  containsKhmer(item.label) && "leading-relaxed"
                                )}
                              >
                                {item.label}
                              </span>
                              <div
                                className={cx(
                                  "h-px flex-1",
                                  item.tone === "amber"
                                    ? "bg-status-yellow-text/40"
                                    : item.tone === "green"
                                      ? "bg-status-lime-text/40"
                                      : "bg-separator-border"
                                )}
                              />
                            </div>
                          </MessageScrollerItem>
                        )
                      }

                      // item.kind === "message_group"
                      const isOutbound = item.direction === "outbound"
                      const isInbound = item.direction === "inbound"
                      const isAiGroup = item.senderType === "ai"
                      const alignEnd = isOutbound && !isAiGroup
                      const singleAiNeedsHuman =
                        isAiGroup &&
                        item.messages.length === 1 &&
                        isAiNeedsHumanMessage(item.messages[0]!)
                      const lastMsg = item.messages[item.messages.length - 1]!

                      return (
                        <MessageScrollerItem
                          key={item.key}
                          messageId={lastMsg.id}
                          scrollAnchor={isLastItem}
                        >
                          <MessageGroup>
                            <Message align={alignEnd ? "end" : "start"}>
                              {isInbound ? (
                                <MessageAvatar>
                                  <PersonAvatar
                                    name={customerName}
                                    src={safeCustomerAvatar(
                                      conversation.customer.avatarUrl,
                                      avatarSeed
                                    )}
                                    size="md"
                                  />
                                </MessageAvatar>
                              ) : isAiGroup ? (
                                <MessageAvatar>
                                  <AiBotAvatar locale={locale} size={28} />
                                </MessageAvatar>
                              ) : null}

                              <MessageContent>
                                {isAiGroup ? (
                                  <MessageHeader>
                                    <Chip variant="caption" color="purple">
                                      {locale === "km"
                                        ? "ការឆ្លើយតប AI"
                                        : "AI reply"}
                                    </Chip>
                                    {singleAiNeedsHuman ? (
                                      <Chip variant="caption" color="orange">
                                        {locale === "km"
                                          ? "ត្រូវការបុគ្គលិក"
                                          : "Needs human"}
                                      </Chip>
                                    ) : null}
                                  </MessageHeader>
                                ) : null}
                                <BubbleGroup>
                                  {item.messages.map((msg, msgIdx) => {
                                    const showPerMessageNeedsHuman =
                                      !singleAiNeedsHuman &&
                                      isAiNeedsHumanMessage(msg)
                                    return (
                                      <React.Fragment key={msg.id}>
                                        {renderSingleMessageWithMenu(msg, {
                                          index: msgIdx,
                                          groupSize: item.messages.length,
                                        })}
                                        {showPerMessageNeedsHuman ? (
                                          <MessageFooter className="py-0.5">
                                            <Chip
                                              variant="caption"
                                              color="orange"
                                            >
                                              {locale === "km"
                                                ? "ត្រូវការបុគ្គលិក"
                                                : "Needs human"}
                                            </Chip>
                                          </MessageFooter>
                                        ) : null}
                                        {renderFailedDeliveryFooter(msg)}
                                      </React.Fragment>
                                    )
                                  })}
                                </BubbleGroup>
                              </MessageContent>
                            </Message>
                          </MessageGroup>
                        </MessageScrollerItem>
                      )
                    })}
                    {!messagesLoading &&
                    messages[messages.length - 1]?.direction === "inbound" &&
                    canReply &&
                    !composerBlock.blocked &&
                    quickReplies.length > 0 ? (
                      <MessageScrollerItem scrollAnchor={false}>
                        <QuickReplyBubbleGroup
                          options={quickReplies
                            .slice(0, 3)
                            .map((reply) => ({
                              id: reply.id,
                              label: quickReplyBodyForLocale(reply, locale),
                            }))
                            .filter((option) => option.label.length > 0)}
                          onSelect={(option) => {
                            onDraftTextChange(option.label)
                            focusComposer()
                          }}
                          className="pt-1"
                        />
                      </MessageScrollerItem>
                    ) : null}
                  </>
                )}
              </MessageScrollerContent>
            </MessageScrollerViewport>

            <MessageScrollerButton
              direction="end"
              position="end"
              aria-label="Scroll to latest messages"
              onClick={() => setSeenSeqAtBottom(latestMessageSeq)}
              className="gap-1.5 px-2.5 text-body-2-medium"
            >
              <RiArrowDownLine aria-hidden="true" className="size-4" />
              {scrolledUnreadCount > 0 ? (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-status-blue-background px-1.5 py-0.5 text-caption-1-medium text-accent-600 tabular-nums">
                  {scrolledUnreadCount > 99 ? "99+" : scrolledUnreadCount}
                </span>
              ) : null}
            </MessageScrollerButton>
          </MessageScroller>

          {isDragOver && canReply ? (
            <div className="pointer-events-none absolute inset-3 z-30 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border-button-default bg-background-primary-default/90 p-6 text-center backdrop-blur-sm">
              <RiImageAddLine
                aria-hidden="true"
                className="size-6 text-accent-600"
              />
              <span className="text-body-medium text-text-primary">
                {locale === "km" ? "ទម្លាក់រូបភាពដើម្បីផ្ញើ" : "Drop image to attach"}
              </span>
              <span className="text-body-2-regular text-text-secondary">
                PNG, JPG, or WebP up to 3.2 MB
              </span>
            </div>
          ) : null}
        </div>

        {canReply ? (
          <div className="sticky bottom-0 z-10 shrink-0 bg-linear-to-t from-background-secondary-default via-background-secondary-default/95 to-transparent px-3 pt-3 pb-2.5 sm:px-6 md:pb-3.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => void handleFileChange(event)}
            />

            <div
              ref={composerAnchorRef}
              className="relative w-full"
            >
              <Composer
                isDisabled={composerBlock.blocked}
                isLoading={draftingAi}
                sendDisabled={!canSubmit}
                isSending={sending}
                sendLabel={locale === "km" ? "ផ្ញើសារ" : "Send message"}
                onSend={() => void triggerSend()}
                statusStart={
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <RiChat3Line
                      aria-hidden="true"
                      className="size-4 shrink-0 text-foreground-icon-secondary"
                    />
                    <span
                      className={cx(
                        "truncate",
                        locale === "km" && "leading-relaxed"
                      )}
                    >
                      {formatChannelProviderLabel(conversation.channel, locale)}
                      {supportsBotHandover
                        ? ` · ${automationSubtitle.label}`
                        : composerBlock.blocked
                          ? locale === "km"
                            ? " · បង្អួច 24 ម៉ោងបានផុតកំណត់"
                            : " · Reply window closed"
                          : ""}
                    </span>
                  </span>
                }
                statusEnd={
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <RiSparklingLine
                      aria-hidden="true"
                      className="size-4 shrink-0 text-foreground-icon-secondary"
                    />
                    <span className={cx(locale === "km" && "leading-relaxed")}>
                      {messages.length === 0
                        ? locale === "km"
                          ? "សន្ទនាថ្មី"
                          : "New thread"
                        : locale === "km"
                          ? `${messages.length} សារ`
                          : `${messages.length} ${messages.length === 1 ? "message" : "messages"}`}
                    </span>
                  </span>
                }
                notice={
                  isPaused || composerBlock.blocked ? (
                    <>
                      {isPaused ? (
                        <div
                          role="status"
                          className={cx(
                            "flex min-w-0 flex-wrap items-center gap-2 px-3.5 pt-3",
                            composerBlock.blocked ? "pb-1" : "pb-3"
                          )}
                        >
                          <RiRobot2Line
                            aria-hidden="true"
                            className="size-4 shrink-0 text-text-secondary"
                          />
                          <div className="min-w-0 flex-1">
                            <div
                              className={cx(
                                "truncate text-body-2-medium text-text-primary",
                                locale === "km" && "leading-relaxed"
                              )}
                            >
                              {locale === "km"
                                ? "ផ្អាកបូតសម្រាប់ការឆ្លើយតបផ្ទាល់"
                                : "Bot paused for human handover"}
                            </div>
                          </div>
                          {handoverState.resumeLabel ? (
                            <span
                              className={cx(
                                "shrink-0 text-body-2-regular text-text-secondary tabular-nums max-sm:hidden",
                                locale === "km" && "leading-relaxed"
                              )}
                            >
                              {handoverState.resumeLabel}
                            </span>
                          ) : null}
                          {supportsBotHandover ? (
                            <LoadingButton
                              variant="secondary"
                              size="xs"
                              leadingIcon={RiPlayLine}
                              isLoading={togglingHandover}
                              type="button"
                              onClick={() => onToggleAutomation(false)}
                            >
                              {locale === "km" ? "បន្តបូត" : "Resume"}
                            </LoadingButton>
                          ) : null}
                        </div>
                      ) : null}
                      {composerBlock.blocked ? (
                        <div
                          role="status"
                          className={cx(
                            "flex min-w-0 flex-wrap items-center justify-between gap-2 px-3.5 pb-3",
                            isPaused ? "pt-1" : "pt-3",
                            composerBlock.tone === "red"
                              ? "text-text-error-primary"
                              : "text-status-yellow-text"
                          )}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <RiErrorWarningLine
                              aria-hidden="true"
                              className="size-3.5 shrink-0"
                            />
                            <span
                              className={cx(
                                "min-w-0 text-body-2-medium",
                                locale === "km" && "leading-relaxed"
                              )}
                            >
                              {locale === "km" && !composerBlock.canReconnect
                                ? "បង្អួចឆ្លើយតប 24 ម៉ោងបានផុតកំណត់។ សូមរង់ចាំសារថ្មីពីអតិថិជន ឬបង្កើតតំណទូទាត់ KHQR។"
                                : composerBlock.reason}
                            </span>
                          </div>
                          {composerBlock.canReconnect && canManageChannels ? (
                            <ButtonNextLink
                              variant="secondary"
                              size="xs"
                              href="/settings/channels"
                            >
                              {locale === "km"
                                ? "ភ្ជាប់ឡើងវិញ"
                                : "Reconnect in Settings"}
                            </ButtonNextLink>
                          ) : onOpenPaymentRequest && khqrAvailable ? (
                            <Button
                              variant="secondary"
                              size="xs"
                              leadingIcon={RiQrCodeLine}
                              type="button"
                              onClick={() => onOpenPaymentRequest()}
                            >
                              {locale === "km"
                                ? "បង្កើតតំណ KHQR"
                                : "Create /pay link"}
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </>
                  ) : undefined
                }
                attachments={
                  quotedMessage || uploadingAttachment || pendingAttachment ? (
                    <div className="flex flex-col gap-2">
                      {quotedMessage ? (
                        <div className="flex items-center justify-between gap-2 rounded-md border-s-2 border-accent-500 bg-background-secondary-default px-2.5 py-1.5">
                          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="truncate text-caption-1-medium text-accent-600">
                              {quotedMessage.senderLabel}
                            </span>
                            <span
                              className={cx(
                                "truncate text-body-2-regular text-text-secondary",
                                containsKhmer(quotedMessage.snippet) &&
                                  "leading-relaxed"
                              )}
                            >
                              {quotedMessage.snippet}
                            </span>
                          </div>
                          <IconButton
                            size="xs"
                            icon={RiCloseLine}
                            type="button"
                            aria-label="Remove quoted reply"
                            onClick={() => setQuotedMessage(null)}
                          />
                        </div>
                      ) : null}

                      {uploadingAttachment ? (
                        <div
                          role="status"
                          className="flex items-center gap-2.5"
                        >
                          <Skeleton className="size-10 shrink-0 rounded-lg" />
                          <span className="text-body-2-medium text-text-secondary">
                            {locale === "km"
                              ? "កំពុងផ្ទុកឡើងរូបភាព..."
                              : "Uploading image..."}
                          </span>
                        </div>
                      ) : pendingAttachment ? (
                        <div className="flex items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={pendingAttachment.previewUrl}
                            alt="Pending upload"
                            width={40}
                            height={40}
                            decoding="async"
                            className="size-10 shrink-0 rounded-lg object-cover"
                          />
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-body-2-medium text-text-primary">
                              {locale === "km"
                                ? "រូបភាពត្រៀមផ្ញើ"
                                : "Image ready to send"}
                            </span>
                            <span className="text-caption-1-regular text-text-tertiary uppercase">
                              {pendingAttachment.mimeType.replace("image/", "")}
                            </span>
                          </div>
                          <IconButton
                            size="xs"
                            icon={RiCloseLine}
                            type="button"
                            aria-label="Remove attachment"
                            onClick={onClearPendingAttachment}
                          />
                        </div>
                      ) : null}
                    </div>
                  ) : undefined
                }
                footerStart={
                  <>
                    <ActionMenu
                      isOpen={attachPopoverOpen}
                      onOpenChange={setAttachPopoverOpen}
                      placement="top start"
                      aria-label={
                        locale === "km"
                          ? "ភ្ជាប់ និងពាណិជ្ជកម្ម"
                          : "Attach & commerce"
                      }
                      trigger={
                        <IconButton
                          icon={RiAttachment2}
                          type="button"
                          aria-label="Attach or insert commerce action"
                          className="size-9 rounded-full border-0 bg-ai-chat-composer-add-background text-foreground-icon-primary hover:bg-ai-chat-composer-add-hover-background"
                        />
                      }
                    >
                      {canSendImages ? (
                        <ActionMenuItem
                          icon={RiImageAddLine}
                          isDisabled={composerBlock.blocked}
                          onAction={() => fileInputRef.current?.click()}
                        >
                          {locale === "km" ? "ផ្ញើរូបភាព" : "Upload photo"}
                        </ActionMenuItem>
                      ) : null}
                      {onOpenProductPicker && canSendProductCards ? (
                        <ActionMenuItem
                          icon={RiBox3Line}
                          shortcut="/item"
                          isDisabled={composerBlock.blocked}
                          onAction={() => onOpenProductPicker()}
                        >
                          {locale === "km" ? "កាតផលិតផល" : "Product card"}
                        </ActionMenuItem>
                      ) : null}
                      {onOpenPaymentRequest ? (
                        <ActionMenuItem
                          icon={RiQrCodeLine}
                          shortcut="/khqr"
                          onAction={() => onOpenPaymentRequest()}
                        >
                          {locale === "km" ? "ស្នើ KHQR" : "Request KHQR"}
                        </ActionMenuItem>
                      ) : null}
                    </ActionMenu>

                    <Hint
                      label={
                        <span className="inline-flex items-center gap-1.5">
                          <span>
                            {locale === "km"
                              ? "ពាក្យបញ្ជា និងចម្លើយរហ័ស"
                              : "Commands & quick replies"}
                          </span>
                          <Kbd>/</Kbd>
                        </span>
                      }
                    >
                      <IconButton
                        icon={RiSlashCommands2}
                        type="button"
                        aria-label="Insert slash command or quick reply"
                        onClick={() => {
                          if (draftText.startsWith("/")) {
                            onOpenQuickRepliesDialog()
                            return
                          }
                          setSlashDismissed(false)
                          onDraftTextChange("/")
                          focusComposer()
                        }}
                      />
                    </Hint>

                    <PopoverTrigger
                      isOpen={emojiPopoverOpen}
                      onOpenChange={setEmojiPopoverOpen}
                    >
                      <IconButton
                        icon={RiEmotionLine}
                        type="button"
                        aria-label="Insert emoji"
                        title={locale === "km" ? "បញ្ចូល Emoji" : "Emoji"}
                      />
                      <Popover
                        placement="top start"
                        aria-label="Emoji"
                        className="w-fit overflow-hidden p-0"
                        dialogClassName="p-0"
                      >
                        <EmojiPicker
                          value={null}
                          onValueChange={(emoji) => {
                            if (!emoji) return
                            const el = textareaRef.current
                            const start = el?.selectionStart ?? draftText.length
                            const end = el?.selectionEnd ?? draftText.length
                            const next =
                              draftText.slice(0, start) +
                              emoji +
                              draftText.slice(end)
                            onDraftTextChange(next)
                            setEmojiPopoverOpen(false)
                            window.requestAnimationFrame(() => {
                              const pos = start + emoji.length
                              textareaRef.current?.focus()
                              textareaRef.current?.setSelectionRange(pos, pos)
                            })
                          }}
                        >
                          <EmojiPickerPanel />
                        </EmojiPicker>
                      </Popover>
                    </PopoverTrigger>

                    <div className="hidden items-center gap-0.5 sm:flex">
                      {canSendImages ? (
                        <Hint
                          label={locale === "km" ? "ផ្ញើរូបភាព" : "Upload photo"}
                        >
                          <IconButton
                            icon={RiImageAddLine}
                            isLoading={uploadingAttachment}
                            type="button"
                            aria-label="Attach image"
                            disabled={
                              composerBlock.blocked ||
                              uploadingAttachment ||
                              sending
                            }
                            onClick={() => fileInputRef.current?.click()}
                          />
                        </Hint>
                      ) : null}

                      {onOpenProductPicker && canSendProductCards ? (
                        <Hint
                          label={
                            <span className="inline-flex items-center gap-1.5">
                              <span>
                                {locale === "km" ? "កាតផលិតផល" : "Product card"}
                              </span>
                              <Kbd>/item</Kbd>
                            </span>
                          }
                        >
                          <IconButton
                            icon={RiBox3Line}
                            type="button"
                            aria-label="Send product card"
                            disabled={composerBlock.blocked}
                            onClick={() => onOpenProductPicker()}
                          />
                        </Hint>
                      ) : null}

                      {onOpenPaymentRequest ? (
                        <Hint
                          label={
                            <span className="inline-flex items-center gap-1.5">
                              <span>
                                {locale === "km" ? "ស្នើ KHQR" : "Request KHQR"}
                              </span>
                              <Kbd>/khqr</Kbd>
                            </span>
                          }
                        >
                          <IconButton
                            icon={RiQrCodeLine}
                            type="button"
                            aria-label="Request KHQR payment"
                            onClick={() => onOpenPaymentRequest()}
                          />
                        </Hint>
                      ) : null}
                    </div>
                  </>
                }
                footerEnd={
                  onDraftAiReply ? (
                    <LoadingButton
                      variant="secondary"
                      size="small"
                      leadingIcon={RiSparklingLine}
                      isLoading={draftingAi}
                      type="button"
                      disabled={
                        composerBlock.blocked || sending || uploadingAttachment
                      }
                      onClick={() => void triggerDraftAi()}
                    >
                      <span className="hidden sm:inline">
                        {locale === "km" ? "ព្រាងដោយ AI" : "Draft AI reply"}
                      </span>
                      <span className="sm:hidden">
                        {locale === "km" ? "AI" : "AI draft"}
                      </span>
                    </LoadingButton>
                  ) : null
                }
              >
                <textarea
                  ref={textareaRef}
                  rows={1}
                  aria-label={
                    locale === "km" ? "ប្រអប់សរសេរសារ" : "Message editor"
                  }
                  value={draftText}
                  disabled={composerBlock.blocked}
                  placeholder={
                    composerBlock.blocked
                      ? locale === "km"
                        ? "មិនអាចផ្ញើសារបានទេនៅពេលនេះ"
                        : "Replies are currently blocked for this thread"
                      : locale === "km"
                        ? "សរសេរសារ ឬវាយ / សម្រាប់ពាក្យបញ្ជា..."
                        : "Write a message or type / for commands..."
                  }
                  onChange={(event) => {
                    setSlashDismissed(false)
                    setHighlightedIndex(0)
                    onDraftTextChange(event.target.value)
                  }}
                  onKeyDown={handleTextareaKeyDown}
                  onPaste={handleComposerPaste}
                  className={cx(
                    "scrollbar-custom field-sizing-content max-h-32 min-h-8 w-full resize-none bg-transparent text-body-regular text-text-primary outline-none placeholder:text-text-tertiary disabled:cursor-not-allowed max-sm:text-base",
                    (locale === "km" || containsKhmer(draftText)) &&
                      "leading-relaxed"
                  )}
                />
              </Composer>

              {showCommandPalette ? (
                <div
                  role="listbox"
                  aria-label="Inbox commands and quick replies"
                  className="absolute inset-x-0 bottom-full z-20 mb-2 overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-dropdown"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-border-button-default px-3 py-2">
                    <span
                      className={cx(
                        "text-body-2-medium text-text-secondary",
                        locale === "km" && "leading-relaxed"
                      )}
                    >
                      {parsedSlash.active && parsedSlash.mode === "khqr"
                        ? locale === "km"
                          ? "ស្នើ KHQR"
                          : "Request KHQR"
                        : parsedSlash.active && parsedSlash.mode === "item"
                          ? locale === "km"
                            ? "ស្វែងរកផលិតផល"
                            : "Catalog search"
                          : parsedSlash.active && parsedSlash.mode === "order"
                            ? locale === "km"
                              ? "ការបញ្ជាទិញរបស់អតិថិជន"
                              : "Customer orders"
                            : parsedSlash.active &&
                                parsedSlash.mode === "lang_quick_reply"
                              ? parsedSlash.lang === "km"
                                ? "Quick replies · Khmer"
                                : "Quick replies · English"
                              : locale === "km"
                                ? "ពាក្យបញ្ជា និងចម្លើយរហ័ស"
                                : "Commands & quick replies"}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="hidden items-center gap-1 sm:inline-flex">
                        <Kbd>↑↓</Kbd>
                        <Kbd>↵</Kbd>
                        <Kbd>Esc</Kbd>
                      </span>
                      <Button
                        variant="secondary"
                        size="xs"
                        type="button"
                        onClick={onOpenQuickRepliesDialog}
                      >
                        {locale === "km" ? "គ្រប់គ្រង" : "Manage"}
                      </Button>
                    </div>
                  </div>

                  {paletteState.emptyMessage ? (
                    <div
                      className={cx(
                        "px-3 py-3 text-body-2-regular text-text-tertiary",
                        locale === "km" && "leading-relaxed"
                      )}
                    >
                      {paletteState.emptyMessage}
                    </div>
                  ) : (
                    <div className="max-h-64 divide-y divide-separator-border overflow-y-auto overscroll-contain">
                      {paletteState.actions.map((action, idx) => {
                        const isActive = idx === activeHighlightedIndex
                        const isFirstReplyAfterCommands =
                          action.kind === "quick_reply" &&
                          paletteState.builtinCommands.length > 0 &&
                          idx === paletteState.builtinCommands.length
                        const isFirstBuiltin =
                          action.kind === "builtin" && idx === 0

                        if (action.kind === "builtin") {
                          const cmd = action.command
                          const title =
                            locale === "km" ? cmd.titleKm : cmd.titleEn
                          const desc =
                            locale === "km"
                              ? cmd.descriptionKm
                              : cmd.descriptionEn
                          return (
                            <React.Fragment key={action.id}>
                              {isFirstBuiltin ? (
                                <div className="bg-background-secondary-default px-3 py-1 text-caption-1-medium text-text-tertiary">
                                  {locale === "km" ? "ពាក្យបញ្ជា" : "Commands"}
                                </div>
                              ) : null}
                              <button
                                type="button"
                                role="option"
                                aria-selected={isActive}
                                onMouseEnter={() => setHighlightedIndex(idx)}
                                onClick={() =>
                                  executePaletteAction(action, "enter")
                                }
                                className={cx(
                                  "flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2 text-left transition-none",
                                  isActive
                                    ? "bg-background-tertiary-default"
                                    : "hover:bg-background-secondary-default"
                                )}
                              >
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className="font-mono text-body-2-medium text-accent-600">
                                    {cmd.usage}
                                  </span>
                                  <span
                                    className={cx(
                                      "truncate text-body-2-medium text-text-primary",
                                      locale === "km" && "leading-relaxed"
                                    )}
                                  >
                                    {title}
                                  </span>
                                </div>
                                <span
                                  className={cx(
                                    "truncate text-body-2-regular text-text-secondary",
                                    locale === "km" && "leading-relaxed"
                                  )}
                                >
                                  {desc}
                                </span>
                              </button>
                            </React.Fragment>
                          )
                        }

                        if (action.kind === "khqr_open") {
                          return (
                            <button
                              key={action.id}
                              type="button"
                              role="option"
                              aria-selected={isActive}
                              onMouseEnter={() => setHighlightedIndex(idx)}
                              onClick={() =>
                                executePaletteAction(action, "enter")
                              }
                              className={cx(
                                "flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2.5 text-left transition-none",
                                isActive
                                  ? "bg-background-tertiary-default"
                                  : "hover:bg-background-secondary-default"
                              )}
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="font-mono text-body-2-medium text-accent-600">
                                  {action.amountInput
                                    ? `/khqr ${action.amountInput}${action.currencyHint ? ` ${action.currencyHint}` : ""}`
                                    : "/khqr"}
                                </span>
                                <span className="text-body-2-medium text-text-primary tabular-nums">
                                  {action.amountInput
                                    ? `Open dialog (${action.amountInput}${action.currencyHint ? ` ${action.currencyHint}` : ""})`
                                    : "Open payment dialog"}
                                </span>
                              </div>
                              <span className="truncate text-body-2-regular text-text-secondary">
                                {action.note
                                  ? `Note: ${action.note} · Review in dialog before sending`
                                  : "Review amount and title in payment dialog before sending"}
                              </span>
                            </button>
                          )
                        }

                        if (action.kind === "item_open") {
                          return (
                            <button
                              key={action.id}
                              type="button"
                              role="option"
                              aria-selected={isActive}
                              onMouseEnter={() => setHighlightedIndex(idx)}
                              onClick={() =>
                                executePaletteAction(action, "enter")
                              }
                              className={cx(
                                "flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2.5 text-left transition-none",
                                isActive
                                  ? "bg-background-tertiary-default"
                                  : "hover:bg-background-secondary-default"
                              )}
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="font-mono text-body-2-medium text-accent-600">
                                  {action.query
                                    ? `/item ${action.query}`
                                    : "/item"}
                                </span>
                                <span className="text-body-2-medium text-text-primary">
                                  {action.query
                                    ? `Search "${action.query}"`
                                    : "Browse store catalog"}
                                </span>
                              </div>
                              <span className="truncate text-body-2-regular text-text-secondary">
                                Open product picker with live store stock
                              </span>
                            </button>
                          )
                        }

                        if (action.kind === "order_insert") {
                          const orderCur: Currency =
                            action.order.currency === "KHR" ? "KHR" : "USD"
                          const cleanNum = action.order.orderNumber.replace(
                            /^#+/,
                            ""
                          )
                          return (
                            <button
                              key={action.id}
                              type="button"
                              role="option"
                              aria-selected={isActive}
                              onMouseEnter={() => setHighlightedIndex(idx)}
                              onClick={() =>
                                executePaletteAction(action, "enter")
                              }
                              className={cx(
                                "flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2 text-left transition-none",
                                isActive
                                  ? "bg-background-tertiary-default"
                                  : "hover:bg-background-secondary-default"
                              )}
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="font-mono text-body-2-medium text-accent-600 tabular-nums">
                                  #{cleanNum}
                                </span>
                                <div className="flex items-baseline gap-2">
                                  <span className="text-body-2-regular text-text-secondary">
                                    {getOrderStatusLabel(
                                      action.order.status,
                                      locale
                                    )}
                                  </span>
                                  <span className="text-body-2-medium text-text-primary tabular-nums">
                                    {formatMinor(
                                      action.order.totalMinor,
                                      orderCur
                                    )}
                                  </span>
                                </div>
                              </div>
                              <span
                                className={cx(
                                  "truncate text-body-2-regular text-text-secondary",
                                  containsKhmer(action.summary) &&
                                    "leading-relaxed"
                                )}
                              >
                                {action.summary}
                              </span>
                            </button>
                          )
                        }

                        // action.kind === "quick_reply"
                        const { reply, text, langTag } = action
                        return (
                          <React.Fragment key={action.id}>
                            {isFirstReplyAfterCommands ? (
                              <div className="bg-background-secondary-default px-3 py-1 text-caption-1-medium text-text-tertiary">
                                {locale === "km" ? "ចម្លើយរហ័ស" : "Quick replies"}
                              </div>
                            ) : null}
                            <button
                              type="button"
                              role="option"
                              aria-selected={isActive}
                              onMouseEnter={() => setHighlightedIndex(idx)}
                              onClick={() =>
                                executePaletteAction(action, "enter")
                              }
                              className={cx(
                                "flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2 text-left transition-none",
                                isActive
                                  ? "bg-background-tertiary-default"
                                  : "hover:bg-background-secondary-default"
                              )}
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <div className="flex min-w-0 items-baseline gap-2">
                                  <span className="font-mono text-body-2-medium text-accent-600">
                                    /{reply.shortcut}
                                  </span>
                                  <span className="truncate text-body-2-medium text-text-primary">
                                    {reply.title}
                                  </span>
                                </div>
                                {langTag ? (
                                  <span className="shrink-0 rounded bg-background-secondary-default px-1.5 py-0.5 text-caption-1-medium text-text-secondary">
                                    {langTag}
                                  </span>
                                ) : null}
                              </div>
                              <span
                                className={cx(
                                  "truncate text-body-2-regular text-text-secondary",
                                  containsKhmer(text) && "leading-relaxed"
                                )}
                              >
                                {text}
                              </span>
                            </button>
                          </React.Fragment>
                        )
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="shrink-0 border-t border-border-button-default bg-background-secondary-default px-4 py-2.5 text-body-2-regular text-text-secondary">
            Read-only access. Ask an owner or manager for reply permissions.
          </div>
        )}
      </div>

      {/* Full KHQR QR modal (retains last non-null item during exit animation) */}
      <Modal
        isOpen={qrModalOpen && Boolean(liveQrState)}
        onOpenChange={(open) => {
          if (!open) setQrModalOpen(false)
        }}
      >
        <ModalHeader
          title={liveQrState?.title ?? "KHQR payment"}
          description={
            liveQrState?.recipientName
              ? `${liveQrState.recipientName} · ${
                  locale === "km"
                    ? liveQrState.statusMeta.labelKm
                    : liveQrState.statusMeta.label
                }`
              : locale === "km"
                ? "ស្កេន KHQR ដើម្បីទូទាត់ប្រាក់"
                : "Scan KHQR or share the payment status link."
          }
        />

        {liveQrState ? (
          <>
            <ModalBody className="flex flex-col items-center gap-4">
              <div className="flex w-full items-center justify-between gap-3 rounded-lg bg-background-secondary-default px-3.5 py-2.5">
                <div className="flex flex-col gap-0.5">
                  <span className="text-caption-1-regular text-text-tertiary">
                    {locale === "km" ? "ចំនួនទឹកប្រាក់" : "Amount"}
                  </span>
                  <span className="text-title-3-medium text-text-primary tabular-nums">
                    {liveQrState.amountLabel ?? "—"}
                  </span>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Chip
                    variant="caption"
                    color={chipColor(liveQrState.statusMeta.type)}
                  >
                    {locale === "km"
                      ? liveQrState.statusMeta.labelKm
                      : liveQrState.statusMeta.label}
                  </Chip>
                  {liveQrState.status === "pending" && liveQrState.expiresAt ? (
                    <span className="font-mono text-caption-1-regular text-text-tertiary tabular-nums">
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
                <div className="flex items-center justify-center rounded-xl bg-white p-4 text-black ring-1 ring-border-button-default ring-inset">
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
                <div className="flex items-center justify-center rounded-xl bg-white p-4 ring-1 ring-border-button-default ring-inset">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={liveQrState.khqrImageUrl}
                    alt={`KHQR code for ${liveQrState.title}`}
                    width={192}
                    height={192}
                    decoding="async"
                    className="size-48 object-contain"
                  />
                </div>
              ) : null}
            </ModalBody>

            <ModalFooter className="flex-wrap justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {canCheckPayment &&
                onCheckPaymentRequest &&
                liveQrState.paymentRequestId &&
                (liveQrState.status === "pending" ||
                  liveQrState.status === "review_required") ? (
                  <LoadingButton
                    variant="secondary"
                    leadingIcon={RiRefreshLine}
                    isLoading={
                      checkingPaymentRequestId === liveQrState.paymentRequestId
                    }
                    type="button"
                    disabled={Boolean(checkingPaymentRequestId)}
                    onClick={() =>
                      onCheckPaymentRequest(liveQrState.paymentRequestId!)
                    }
                  >
                    {locale === "km" ? "ពិនិត្យការទូទាត់" : "Check payment"}
                  </LoadingButton>
                ) : null}
                {liveQrState.publicToken ? (
                  <>
                    <Button
                      variant="secondary"
                      leadingIcon={RiFileCopyLine}
                      type="button"
                      onClick={() => copyPayLink(liveQrState.publicToken!)}
                    >
                      {locale === "km" ? "ចម្លងតំណ" : "Copy link"}
                    </Button>
                    <ButtonLink
                      variant="secondary"
                      trailingIcon={RiExternalLinkLine}
                      href={`/pay/${encodeURIComponent(liveQrState.publicToken)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {locale === "km" ? "បើកទំព័រស្ថានភាព" : "Open status"}
                    </ButtonLink>
                  </>
                ) : null}
              </div>
              <Button
                type="button"
                onClick={() => setQrModalOpen(false)}
              >
                {locale === "km" ? "រួចរាល់" : "Done"}
              </Button>
            </ModalFooter>
          </>
        ) : null}
      </Modal>

      <ConfirmModal
        isOpen={unknownRetryMessageId !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setUnknownRetryMessageId(null)
        }}
        title={
          locale === "km"
            ? "សាកល្បងផ្ញើសារឡើងវិញ?"
            : "Retry message with unknown status?"
        }
        description={
          locale === "km"
            ? "ការផ្ញើមុនអាចបានទៅដល់អតិថិជនរួចហើយ។ ការសាកល្បងម្តងទៀតអាចផ្ញើសារស្ទួន។"
            : "The previous send timed out after reaching the provider, so the customer may have already received it. Retrying could send a duplicate message."
        }
        confirmLabel={locale === "km" ? "ផ្ញើឡើងវិញ" : "Send anyway"}
        cancelLabel={locale === "km" ? "បោះបង់" : "Cancel"}
        isLoading={retryingMessageId !== null}
        onConfirm={() => {
          const targetId = unknownRetryMessageId
          setUnknownRetryMessageId(null)
          if (targetId) {
            onRetryMessage(targetId, true)
          }
        }}
      />

      <ConfirmModal
        variant="danger"
        isOpen={cancelDraftTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && cancellingDraftId === null) {
            setCancelDraftTarget(null)
          }
        }}
        title={locale === "km" ? "បោះបង់ព្រាងការបញ្ជាទិញ?" : "Cancel order draft?"}
        description={
          locale === "km"
            ? "សកម្មភាពនេះនឹងបោះបង់ព្រាងនេះ និងបញ្ចេញស្តុកដែលបានបម្រុងទុក។"
            : "This cancels the saved order draft and releases any reserved stock."
        }
        confirmLabel={locale === "km" ? "បោះបង់ព្រាង" : "Cancel draft"}
        cancelLabel={locale === "km" ? "រក្សាទុក" : "Keep draft"}
        isLoading={
          cancelDraftTarget !== null &&
          cancellingDraftId === cancelDraftTarget.id
        }
        onConfirm={() => {
          const targetId = cancelDraftTarget?.id
          setCancelDraftTarget(null)
          if (targetId) {
            onCancelDraft?.(targetId)
          }
        }}
      />
    </>
  )
}
