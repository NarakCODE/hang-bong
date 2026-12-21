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
  ArchiveIcon,
  ArchiveRestoreIcon,
  CheckCheckIcon,
  ImagePlusIcon,
  PackageIcon,
  PanelRightIcon,
  PauseIcon,
  PlayIcon,
  QrCodeIcon,
  ReplyIcon,
  SlashIcon
} from "lucide-react"

import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@workspace/ui/components/ui/attachment"
import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import {
  Bubble,
  BubbleContent,
  BubbleGroup,
  BubbleReactions,
} from "@workspace/ui/components/ui/bubble"
import { ReactionButton } from "@workspace/ui/components/ui/c-bubble-4"
import { QuickReplyBubbleGroup } from "@workspace/ui/components/ui/c-bubble-6"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Composer,
  ComposerAttachedWash,
} from "@workspace/ui/components/ui/composer"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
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
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import {
  EmojiPicker,
  EmojiPickerPanel,
} from "@workspace/ui/components/ui/emoji-picker"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Kbd, KbdGroup } from "@workspace/ui/components/ui/kbd"
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
  MessageHeader,
} from "@workspace/ui/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScroller,
  useMessageScrollerScrollable,
} from "@workspace/ui/components/ui/message-scroller"
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/ui/popover"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Skeleton } from "@workspace/ui/components/ui/skeleton"
import { toast } from "@workspace/ui/components/ui/toast"
import { Tooltip, TooltipProvider } from "@workspace/ui/components/ui/tooltip"
import { AiBotAvatar } from "@/components/brand/ai-bot-avatar"
import { LightboxImage } from "@/components/ui/image-lightbox"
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
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { AlertCircleIcon, ArrowDownIcon, ArrowLeft02Icon, Tick02Icon, ArrowDown01Icon, ArrowUp01Icon, Clock01Icon, Copy01Icon, LinkSquare02Icon, HelpCircleIcon, AttachmentIcon, RepeatIcon, SearchIcon, ShoppingBag01Icon, SmileIcon, Cancel01Icon } from "@hugeicons/core-free-icons";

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
  statusMeta: { label: string; labelKm: string; type: BadgeType }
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
  { label: string; labelKm: string; type: BadgeType }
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

export function MessageThread(props: MessageThreadProps) {
  if (!props.conversation) {
    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center bg-bg-base p-6">
        <EmptyState
          size="page"
          icon="chat-bubbles"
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
  const searchInputRef = React.useRef<HTMLInputElement | null>(null)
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
  const [reactPopoverMsgId, setReactPopoverMsgId] = React.useState<string | null>(
    null
  )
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
        ((readMetaString(meta, "status") as PaymentRequestStatus | null) ??
          "pending")
      return status === "pending"
    })
  }, [activeQrModal, messages, paymentRequestById, paymentRequestByToken, qrModalOpen])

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
    () => (searchOpen ? findMatchingThreadMessageIds(messages, searchQuery) : []),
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
      if (!sending && (draftText.trim() || pendingAttachment || quotedMessage)) {
        void triggerSend()
      }
    }
  }

  const handleThreadKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
      event.preventDefault()
      setSearchOpen(true)
      window.requestAnimationFrame(() => {
        searchInputRef.current?.focus()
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
    const iconTone = onSolid ? "text-text-white opacity-85" : "text-text-tertiary"
    if (
      msg.deliveryStatus === "pending" ||
      msg.deliveryStatus === "sending"
    ) {
      return (
        <HugeiconsIcon icon={Clock01Icon} strokeWidth={2} aria-label="Sending" className={cn("size-3 shrink-0", iconTone)} />
      )
    }
    if (msg.deliveryStatus === "sent") {
      return (
        <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-label="Sent" className={cn("size-3 shrink-0", iconTone)} />
      )
    }
    if (msg.deliveryStatus === "delivered") {
      return (
        <CheckCheckIcon
          aria-label="Delivered"
          className={cn("size-3 shrink-0", iconTone)}
        />
      )
    }
    if (msg.deliveryStatus === "read") {
      return (
        <CheckCheckIcon
          aria-label="Read"
          className={cn(
            "size-3 shrink-0",
            onSolid ? "text-text-white" : "text-blue-emphasis"
          )}
        />
      )
    }
    if (msg.deliveryStatus === "unknown") {
      return (
        <HugeiconsIcon
          icon={HelpCircleIcon}
          strokeWidth={2}
          aria-label="Delivery status unknown"
          className={cn(
            "size-3 shrink-0",
            onSolid ? "text-text-white" : "text-amber-emphasis"
          )}
        />
      )
    }
    if (
      msg.deliveryStatus === "failed" ||
      msg.deliveryStatus === "blocked"
    ) {
      return (
        <HugeiconsIcon
          icon={AlertCircleIcon}
          strokeWidth={2}
          aria-label={
            msg.deliveryStatus === "blocked" ? "Blocked by policy" : "Failed to send"
          }
          className="size-3 shrink-0 text-red-emphasis"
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
      className={cn(
        "inline-flex shrink-0 items-center gap-1 text-body-micro-regular tabular-nums select-none",
        onSolid ? "text-text-white opacity-80" : "text-text-tertiary",
        className
      )}
    >
      <span>{formatMessageTimestamp(msg.createdAt)}</span>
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
        <Tooltip content={errorText} focusableTrigger>
          <span
            className={cn(
              "inline-flex items-center gap-1",
              isUnknown ? "text-amber-emphasis" : "text-red-emphasis"
            )}
          >
            {isUnknown ? (
              <HugeiconsIcon icon={HelpCircleIcon} strokeWidth={2} aria-hidden="true" className="size-3 shrink-0" />
            ) : (
              <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden="true" className="size-3 shrink-0" />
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
        </Tooltip>
        {canReply && retryMode !== "none" ? (
          <Button
            type="button"
            mode="ghost"
            size="micro"
            iconStart="refresh"
            loading={{ isLoading: retryingMessageId === msg.id }}
            onClick={() => handleRetryAction(msg)}
          >
            {locale === "km" ? "សាកល្បងម្តងទៀត" : "Retry"}
          </Button>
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

          <div className="flex items-center justify-between gap-2 border-t border-border-gray pt-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {canReply && productId && onAddProductToOrder ? (
                <Button
                  type="button"
                  mode="secondary"
                  size="micro"
                  onClick={() => onAddProductToOrder(productId)}
                >
                  <HugeiconsIcon icon={ShoppingBag01Icon} strokeWidth={2} aria-hidden="true" className="size-3 shrink-0" />
                  <span>
                    {locale === "km" ? "បញ្ចូលការបញ្ជាទិញ" : "Add to order"}
                  </span>
                </Button>
              ) : null}
              {isSafeExternalLink(deepLink) ? (
                <Button mode="secondary" size="micro" asChild>
                  <a href={deepLink} target="_blank" rel="noreferrer">
                    <span>
                      {conversation.capabilities?.supportsNativeStorefront === false
                        ? locale === "km"
                          ? "បើកហាង"
                          : "Open storefront"
                        : locale === "km"
                          ? "មើលផលិតផល"
                          : "View product"}
                    </span>
                    <HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" className="size-3 shrink-0" />
                  </a>
                </Button>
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

          {qrBankName || qrAccountName ? (
            <div className="flex flex-col gap-0.5 rounded-lg bg-bg-secondary px-2.5 py-1.5 text-body-micro-regular text-text-secondary">
              <span className="truncate text-body-mini-medium text-text-primary">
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

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {canShowCheck && paymentRequestId ? (
                <Button
                  type="button"
                  mode="secondary"
                  size="micro"
                  iconStart={<HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />}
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
                  type="button"
                  mode="ghost"
                  size="micro"
                  iconStart={<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" />}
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
      linkedPaymentRequest?.providerTxRef ?? readMetaString(meta, "providerTxRef")

    return (
      <div className="flex w-full flex-col gap-2">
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
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          {publicToken ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button mode="secondary" size="micro" asChild>
                <a
                  href={`/pay/${encodeURIComponent(publicToken)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span>
                    {locale === "km" ? "មើលបង្កាន់ដៃ" : "View receipt"}
                  </span>
                  <HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" className="size-3 shrink-0" />
                </a>
              </Button>
              <Button
                type="button"
                mode="ghost"
                size="micro"
                iconStart={<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" />}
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
    const copyableText = msg.body?.trim() || readMetaString(meta, "name") || null

    const startQuote = () => {
      setQuotedMessage(buildQuotePreview(msg, customerName, locale))
      focusComposer()
    }

    const searchRingClass = isActiveSearchMatch
      ? "ring-2 ring-blue-emphasis"
      : isSearchMatch
        ? "ring-2 ring-blue-border"
        : undefined

    const bubbleVariant = isFailed
      ? ("destructive" as const)
      : alignEnd
        ? ("default" as const)
        : isAiMessage
          ? ("secondary" as const)
          : ("muted" as const)
    const isSolidOutboundBubble = bubbleVariant === "default"

    const bubbleContentNode = isRichCard ? (
      <Bubble
        variant="outline"
        align={alignEnd ? "end" : "start"}
        className="w-full max-w-full sm:max-w-full"
      >
        <BubbleContent className={cn("w-full p-3", searchRingClass)}>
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
        <BubbleContent className={cn("p-1.5", searchRingClass)}>
          <div className="flex flex-col gap-1.5">
            {attachments.map((att, attIdx) => {
              const src = privateAttachmentUrl(
                storeId,
                att.id,
                impersonationSessionId
              )
              const attLabel = resolveAttachmentLabel(msg, attIdx, locale)
              return (
                <LightboxImage
                  key={att.id}
                  src={src}
                  alt={attLabel}
                  caption={msg.body?.trim() || attLabel}
                  gallery={
                    attachments.length > 1
                      ? attachments.map((item, idx) => ({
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
                  buttonClassName="w-full max-w-64 rounded-xl bg-bg-secondary ring-1 ring-inset ring-border sm:max-w-72"
                  className="max-h-72 w-full object-cover"
                />
              )
            })}
            {msg.body ? (
              <div className="flex flex-wrap items-end gap-x-2 gap-y-0.5 px-2 pt-0.5 pb-0.5">
                <span
                  className={cn(
                    "min-w-0 flex-1 text-body-small-regular whitespace-pre-wrap wrap-break-word",
                    hasKhmer && "leading-relaxed"
                  )}
                >
                  {msg.body}
                </span>
                {renderInlineTimestamp(msg, "ml-auto", isSolidOutboundBubble)}
              </div>
            ) : (
              <div className="flex justify-end px-2 pb-0.5">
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
        <BubbleContent className={searchRingClass}>
          <div className="flex flex-wrap items-end gap-x-2 gap-y-0.5">
            <span
              className={cn(
                "min-w-0 flex-1 whitespace-pre-wrap wrap-break-word",
                hasKhmer && "leading-relaxed"
              )}
            >
              {msg.body}
            </span>
            {renderInlineTimestamp(msg, "ml-auto", isSolidOutboundBubble)}
          </div>
        </BubbleContent>
      </Bubble>
    ) : (
      <Bubble
        variant="secondary"
        align={alignEnd ? "end" : "start"}
        position={position}
        className="max-w-full sm:max-w-full"
      >
        <BubbleContent className={cn("text-body-mini-regular text-text-secondary", searchRingClass)}>
          <div className="flex flex-wrap items-end gap-x-2 gap-y-0.5">
            <span>{msg.type.replaceAll("_", " ")}</span>
            {renderInlineTimestamp(msg, "ml-auto")}
          </div>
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
      canReply &&
        supportsBotHandover &&
        msg.providerMessageId &&
        onReactMessage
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
              className="inline-flex items-center gap-1 px-1 py-0.5 text-body-mini-regular text-text-secondary tabular-nums"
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
        className={cn(
          "relative flex min-w-0 flex-col",
          isRichCard
            ? "w-full max-w-sm"
            : "w-fit max-w-[85%] sm:max-w-[76%]",
          alignEnd ? "self-end" : "self-start",
          hasReactions && "mb-4"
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

    const rowNode = (
      <div
        id={`inbox-msg-${msg.id}`}
        className={cn(
          "group/row flex w-full min-w-0 items-end gap-1.5",
          alignEnd ? "flex-row-reverse" : "flex-row"
        )}
      >
        {bubbleWithReactionsNode}

        {hasQuickActions ? (
          <div
            className={cn(
              "inline-flex shrink-0 items-center gap-0.5 rounded-full border border-border-gray bg-bg-primary p-0.5 opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none",
              reactPickerOpen && "opacity-100",
              "group-focus-within/row:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover/row:opacity-100"
            )}
          >
            {canReactMsg ? (
              <Popover
                open={reactPickerOpen}
                onOpenChange={(open) =>
                  setReactPopoverMsgId(open ? msg.id : null)
                }
              >
                <Tooltip content={locale === "km" ? "ប្រតិកម្ម" : "React"}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      mode="ghost"
                      size="icon-xs"
                      aria-label="React to message"
                    >
                      <HugeiconsIcon icon={SmileIcon} strokeWidth={2} aria-hidden="true" />
                    </Button>
                  </PopoverTrigger>
                </Tooltip>
                <PopoverContent
                  align={alignEnd ? "end" : "start"}
                  side="top"
                  sideOffset={6}
                  className="w-auto rounded-full p-1"
                >
                  <div className="flex items-center gap-0.5">
                    {QUICK_INBOX_REACTIONS.map((item) => {
                      const selected =
                        staffReactionNormalized ===
                        normalizeReactionEmoji(item.emoji)
                      return (
                        <Button
                          key={item.key}
                          type="button"
                          mode="ghost"
                          size="icon-sm"
                          aria-label={locale === "km" ? item.labelKm : item.label}
                          aria-pressed={selected}
                          className={cn(
                            "rounded-full text-body-regular",
                            selected && "bg-control-selected"
                          )}
                          onClick={() => {
                            setReactPopoverMsgId(null)
                            onReactMessage?.(
                              msg.id,
                              resolveNextStaffReaction(msg.metadata, item.emoji)
                            )
                          }}
                        >
                          <span aria-hidden="true">{item.emoji}</span>
                        </Button>
                      )
                    })}
                  </div>
                </PopoverContent>
              </Popover>
            ) : null}
            {canReply && supportsBotHandover ? (
              <Tooltip content={locale === "km" ? "ឆ្លើយតប" : "Quote"}>
                <Button
                  type="button"
                  mode="ghost"
                  size="icon-xs"
                  aria-label="Quote message"
                  onClick={startQuote}
                >
                  <ReplyIcon aria-hidden="true" />
                </Button>
              </Tooltip>
            ) : null}
            {copyableText ? (
              <Tooltip content={locale === "km" ? "ចម្លង" : "Copy"}>
                <Button
                  type="button"
                  mode="ghost"
                  size="icon-xs"
                  aria-label="Copy message"
                  onClick={() =>
                    copyTextToClipboard(
                      copyableText,
                      locale === "km"
                        ? "បានចម្លងអត្ថបទ"
                        : "Copied message text"
                    )
                  }
                >
                  <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" />
                </Button>
              </Tooltip>
            ) : payToken ? (
              <Tooltip content={locale === "km" ? "ចម្លងតំណ" : "Copy link"}>
                <Button
                  type="button"
                  mode="ghost"
                  size="icon-xs"
                  aria-label="Copy payment link"
                  onClick={() => copyPayLink(payToken)}
                >
                  <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" />
                </Button>
              </Tooltip>
            ) : null}
            {canRetryMsg && canReply ? (
              <Tooltip content={locale === "km" ? "ផ្ញើឡើងវិញ" : "Retry"}>
                <Button
                  type="button"
                  mode="ghost"
                  size="icon-xs"
                  aria-label="Retry send"
                  onClick={() => handleRetryAction(msg)}
                >
                  <HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />
                </Button>
              </Tooltip>
            ) : null}
          </div>
        ) : null}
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
      <ContextMenu>
        <ContextMenuTrigger asChild>{rowNode}</ContextMenuTrigger>
        <ContextMenuContent>
          {canReactMsg ? (
            <>
              <div className="flex items-center gap-0.5 px-1 pb-1">
                {QUICK_INBOX_REACTIONS.map((item) => {
                  const selected =
                    staffReactionNormalized ===
                    normalizeReactionEmoji(item.emoji)
                  return (
                    <ContextMenuItem
                      key={item.key}
                      aria-label={locale === "km" ? item.labelKm : item.label}
                      aria-pressed={selected}
                      className={cn(
                        "size-7 shrink-0 justify-center rounded-full p-0 text-body-regular",
                        selected && "bg-control-selected"
                      )}
                      onSelect={() =>
                        onReactMessage?.(
                          msg.id,
                          resolveNextStaffReaction(msg.metadata, item.emoji)
                        )
                      }
                    >
                      <span aria-hidden="true">{item.emoji}</span>
                    </ContextMenuItem>
                  )
                })}
              </div>
              <ContextMenuSeparator />
            </>
          ) : null}
          {canReply ? (
            <ContextMenuItem onSelect={startQuote}>
              <ReplyIcon aria-hidden="true" />
              <span>{locale === "km" ? "ដកស្រង់ឆ្លើយតប" : "Quote reply"}</span>
            </ContextMenuItem>
          ) : null}
          {copyableText ? (
            <ContextMenuItem
              onSelect={() =>
                copyTextToClipboard(
                  copyableText,
                  locale === "km" ? "បានចម្លងអត្ថបទ" : "Copied message text"
                )
              }
            >
              <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" />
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
          {canRetryMsg && canReply ? (
            <>
              {(canReply || copyableText || payToken) ? (
                <ContextMenuSeparator />
              ) : null}
              <ContextMenuItem onSelect={() => handleRetryAction(msg)}>
                <HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />
                <span>
                  {locale === "km" ? "ផ្ញើឡើងវិញ" : "Retry send"}
                </span>
              </ContextMenuItem>
            </>
          ) : null}
        </ContextMenuContent>
      </ContextMenu>
    )
  }

  return (
    <TooltipProvider delayDuration={350} skipDelayDuration={300}>
      <div
        className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col bg-bg-base"
        onKeyDown={handleThreadKeyDown}
        onDragEnter={handleThreadDragEnter}
        onDragOver={handleThreadDragOver}
        onDragLeave={handleThreadDragLeave}
        onDrop={handleThreadDrop}
      >
        <header className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border-gray bg-bg-primary px-3 md:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Button
              type="button"
              mode="ghost"
              size="icon-sm"
              aria-label="Back to conversations"
              className="md:hidden"
              onClick={onBackMobile}
            >
              <HugeiconsIcon icon={ArrowLeft02Icon} strokeWidth={2} aria-hidden="true" className="size-4" />
            </Button>

            <div className="flex min-w-0 flex-1 items-center gap-2.5 py-1 pr-1.5">
              <Avatar
                src={safeCustomerAvatar(conversation.customer.avatarUrl, avatarSeed)}
                fallbackText={customerName}
                imageAlt={customerName}
                size={36}
                textSize="small"
                className="shrink-0 rounded-full"
              />
              <div className="flex min-w-0 flex-col">
                <div className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      "truncate text-body-small-medium text-text-primary",
                      containsKhmer(customerName) && "leading-relaxed"
                    )}
                  >
                    {customerName}
                  </span>
                  <ChannelBadge
                    channel={conversation.channel}
                    locale={locale}
                  />
                </div>
                <span
                  className={cn(
                    "truncate text-body-micro-regular tabular-nums",
                    automationSubtitle.isAmber && supportsBotHandover
                      ? "text-orange-emphasis"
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
            <Tooltip
              content={
                <span className="inline-flex items-center gap-1.5">
                  <span>{locale === "km" ? "ស្វែងរកសារ" : "Search messages"}</span>
                  <Kbd keys={["mod", "F"]} />
                </span>
              }
            >
              <Button
                type="button"
                mode={searchOpen ? "secondary" : "ghost"}
                size="icon-sm"
                aria-label="Search messages in thread"
                aria-pressed={searchOpen}
                onClick={() => {
                  setSearchOpen((prev) => {
                    const next = !prev
                    if (next) {
                      window.requestAnimationFrame(() => {
                        searchInputRef.current?.focus()
                      })
                    } else {
                      setSearchQuery("")
                      setActiveMatchIndex(0)
                    }
                    return next
                  })
                }}
              >
                <HugeiconsIcon icon={SearchIcon} strokeWidth={2} aria-hidden="true" className="size-4" />
              </Button>
            </Tooltip>

            {canReply && supportsBotHandover ? (
              <Tooltip
                content={
                  isPaused
                    ? locale === "km"
                      ? "បន្តការឆ្លើយតបស្វ័យប្រវត្តិ"
                      : "Resume bot auto-replies"
                    : locale === "km"
                      ? "ផ្អាកបូតសម្រាប់ការឆ្លើយតបផ្ទាល់"
                      : "Pause bot for human handover"
                }
              >
                <Button
                  type="button"
                  mode={isPaused ? "secondary" : "ghost"}
                  aria-label={
                    isPaused
                      ? locale === "km"
                        ? "បន្តបូត"
                        : "Resume bot"
                      : locale === "km"
                        ? "ផ្អាកបូត"
                        : "Pause bot"
                  }
                  className="max-xl:size-8 max-xl:ps-0 max-xl:pe-0"
                  iconStart={
                    isPaused ? (
                      <PlayIcon aria-hidden="true" className="translate-x-0.5" />
                    ) : (
                      <PauseIcon aria-hidden="true" />
                    )
                  }
                  loading={{ isLoading: togglingHandover }}
                  onClick={() => onToggleAutomation(!isPaused)}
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
                </Button>
              </Tooltip>
            ) : null}

            {canReply ? (
              <Dropdown.Root>
                <Dropdown.Trigger
                  buttonWithChevron
                  disabled={updatingStatus}
                  aria-label={`${locale === "km" ? statusMeta.labelKm : statusMeta.label} — ${locale === "km" ? "ស្ថានភាពការសន្ទនា" : "Conversation status"}`}
                  className="min-w-24 justify-between"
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

            {canReply && onToggleArchive ? (
              <Tooltip
                content={
                  isArchived
                    ? locale === "km"
                      ? "ស្តារការសន្ទនាទៅប្រអប់សារ"
                      : "Unarchive conversation"
                    : locale === "km"
                      ? "រក្សាទុកការសន្ទនា"
                      : "Archive conversation"
                }
              >
                <Button
                  type="button"
                  mode={isArchived ? "secondary" : "ghost"}
                  size="icon-sm"
                  aria-label={
                    isArchived
                      ? locale === "km"
                        ? "ស្តារការសន្ទនា"
                        : "Unarchive conversation"
                      : locale === "km"
                        ? "រក្សាទុកការសន្ទនា"
                        : "Archive conversation"
                  }
                  loading={{ isLoading: archiving }}
                  onClick={() => onToggleArchive(!isArchived)}
                >
                  {isArchived ? (
                    <ArchiveRestoreIcon aria-hidden="true" className="size-4" />
                  ) : (
                    <ArchiveIcon aria-hidden="true" className="size-4" />
                  )}
                </Button>
              </Tooltip>
            ) : null}

            <Tooltip
              content={
                <span className="inline-flex items-center gap-1.5">
                  <span>
                    {locale === "km"
                      ? "បើក/បិទផ្ទាំងលម្អិត"
                      : "Toggle details panel"}
                  </span>
                  <Kbd keys={["mod", "I"]} />
                </span>
              }
            >
              <Button
                type="button"
                mode={detailsPanelOpen ? "secondary" : "ghost"}
                size="icon-sm"
                aria-label={
                  locale === "km"
                    ? "បើក/បិទផ្ទាំងលម្អិត"
                    : "Toggle details panel"
                }
                aria-expanded={detailsPanelOpen}
                onClick={onToggleDetailsPanel}
              >
                <PanelRightIcon aria-hidden="true" className="size-4" />
              </Button>
            </Tooltip>
          </div>
        </header>

        {searchOpen ? (
          <div className="flex shrink-0 items-center gap-2 border-b border-border-gray bg-bg-primary px-3 py-2">
            <div className="min-w-0 flex-1">
              <SearchField
                ref={searchInputRef}
                value={searchQuery}
                placeholder={
                  locale === "km"
                    ? "ស្វែងរកក្នុងសន្ទនានេះ..."
                    : "Search in conversation"
                }
                clearLabel="Clear thread search"
                onChange={(event) => {
                  setSearchQuery(event.target.value)
                  setActiveMatchIndex(0)
                }}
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
              />
            </div>
            <span className="min-w-12 shrink-0 text-right text-body-mini-regular text-text-secondary tabular-nums">
              {matchingMessageIds.length > 0
                ? `${clampedMatchIndex + 1} / ${matchingMessageIds.length}`
                : "0 / 0"}
            </span>
            <div className="flex shrink-0 items-center gap-0.5">
              <Button
                type="button"
                mode="ghost"
                size="icon-xs"
                aria-label="Previous match"
                disabled={matchingMessageIds.length === 0}
                onClick={() => stepSearchMatch(-1)}
              >
                <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} aria-hidden="true" />
              </Button>
              <Button
                type="button"
                mode="ghost"
                size="icon-xs"
                aria-label="Next match"
                disabled={matchingMessageIds.length === 0}
                onClick={() => stepSearchMatch(1)}
              >
                <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} aria-hidden="true" />
              </Button>
              <Button
                type="button"
                mode="ghost"
                size="icon-xs"
                aria-label="Close search"
                onClick={() => {
                  setSearchOpen(false)
                  setSearchQuery("")
                  setActiveMatchIndex(0)
                  focusComposer()
                }}
              >
                <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />
              </Button>
            </div>
          </div>
        ) : null}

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
                        {locale === "km" ? "បើកព្រាង" : "Open draft"}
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
                        onClick={() => setCancelDraftTarget(draft)}
                      >
                        {locale === "km" ? "បោះបង់ព្រាង" : "Cancel draft"}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        <div className="relative flex min-h-0 flex-1 flex-col bg-bg-base">
          <MessageScroller className="min-h-0 flex-1">
            <MessageScrollerViewport preserveScrollOnPrepend>
              <MessageScrollerContent className="justify-end gap-3 px-3 py-4 md:px-4">
                {hasMoreOlder ? (
                  <div className="flex justify-center pb-1">
                    <Button
                      type="button"
                      mode="secondary"
                      iconStart="arrow-up"
                      loading={{ isLoading: loadingOlder }}
                      onClick={onLoadOlder}
                    >
                      {locale === "km"
                        ? "ផ្ទុកសារចាស់ៗ"
                        : "Load older messages"}
                    </Button>
                  </div>
                ) : null}

                {messagesLoading && messages.length === 0 ? (
                  <div className="mt-auto flex flex-col gap-3 py-2">
                    <Skeleton className="h-12 w-56 rounded-2xl" />
                    <Skeleton className="ml-auto h-12 w-64 rounded-2xl" />
                    <Skeleton className="h-16 w-60 rounded-2xl" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="my-auto flex items-center justify-center py-8">
                    <EmptyState
                      size="inline"
                      icon="message-square"
                      title="No messages yet"
                      description="Messages with this customer appear here."
                    />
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
                              <div className="h-px flex-1 bg-border-gray" />
                              <span
                                className={cn(
                                  "shrink-0 text-body-micro-medium text-text-tertiary",
                                  locale === "km" && "leading-relaxed"
                                )}
                              >
                                {item.label}
                              </span>
                              <div className="h-px flex-1 bg-border-gray" />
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
                              <div className="h-px flex-1 bg-blue-border" />
                              <span
                                className={cn(
                                  "shrink-0 rounded-md bg-blue-muted-fill px-2 py-0.5 text-body-micro-medium text-blue-emphasis",
                                  locale === "km" && "leading-relaxed"
                                )}
                              >
                                {locale === "km" ? "សារថ្មី" : "New messages"}
                              </span>
                              <div className="h-px flex-1 bg-blue-border" />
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
                                className={cn(
                                  "h-px flex-1",
                                  item.tone === "amber"
                                    ? "bg-amber-border"
                                    : item.tone === "green"
                                      ? "bg-green-border"
                                      : "bg-border-gray"
                                )}
                              />
                              <span
                                className={cn(
                                  "shrink-0 text-body-micro-medium",
                                  item.tone === "amber"
                                    ? "text-amber-emphasis"
                                    : item.tone === "green"
                                      ? "text-green-emphasis"
                                      : "text-text-tertiary",
                                  containsKhmer(item.label) && "leading-relaxed"
                                )}
                              >
                                {item.label}
                              </span>
                              <div
                                className={cn(
                                  "h-px flex-1",
                                  item.tone === "amber"
                                    ? "bg-amber-border"
                                    : item.tone === "green"
                                      ? "bg-green-border"
                                      : "bg-border-gray"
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
                                  <Avatar
                                    src={safeCustomerAvatar(
                                      conversation.customer.avatarUrl,
                                      avatarSeed
                                    )}
                                    fallbackText={customerName}
                                    imageAlt={customerName}
                                    size={28}
                                    textSize="small"
                                    className="rounded-full"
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
                                    <Badge
                                      title={
                                        locale === "km"
                                          ? "ការឆ្លើយតប AI"
                                          : "AI reply"
                                      }
                                      type="purple"
                                      size="micro"
                                    />
                                    {singleAiNeedsHuman ? (
                                      <Badge
                                        title={
                                          locale === "km"
                                            ? "ត្រូវការបុគ្គលិក"
                                            : "Needs human"
                                        }
                                        type="orange"
                                        iconStart="warning"
                                        size="micro"
                                      />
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
                                            <Badge
                                              title={
                                                locale === "km"
                                                  ? "ត្រូវការបុគ្គលិក"
                                                  : "Needs human"
                                              }
                                              type="orange"
                                              iconStart="warning"
                                              size="micro"
                                            />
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
              className="gap-1.5 px-2.5 text-body-mini-medium"
            >
              <HugeiconsIcon icon={ArrowDownIcon} strokeWidth={2} aria-hidden="true" className="size-4" />
              {scrolledUnreadCount > 0 ? (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-blue-muted-fill px-1.5 py-0.5 text-body-micro-medium text-blue-emphasis tabular-nums">
                  {scrolledUnreadCount > 99 ? "99+" : scrolledUnreadCount}
                </span>
              ) : null}
            </MessageScrollerButton>
          </MessageScroller>

          {isDragOver && canReply ? (
            <div className="pointer-events-none absolute inset-3 z-30 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-border bg-bg-primary p-6 text-center">
              <ImagePlusIcon
                aria-hidden="true"
                className="size-6 text-blue-emphasis"
              />
              <span className="text-body-small-medium text-text-primary">
                {locale === "km"
                  ? "ទម្លាក់រូបភាពដើម្បីផ្ញើ"
                  : "Drop image to attach"}
              </span>
              <span className="text-body-mini-regular text-text-secondary">
                PNG, JPG, or WebP up to 3.2 MB
              </span>
            </div>
          ) : null}
        </div>

        {canReply ? (
          <div className="sticky bottom-0 z-10 shrink-0 border-t border-border-gray bg-bg-base px-3 py-2 md:px-5 md:py-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => void handleFileChange(event)}
            />

            <Popover open={showCommandPalette}>
              <PopoverAnchor asChild>
                <div ref={composerAnchorRef} className="w-full">
                  <Composer
                    activityState={composerBlock.blocked ? "disabled" : "idle"}
                    scrollControl={null}
                    sendDisabled={!canSubmit}
                    sendLoading={sending}
                    sendLabel={locale === "km" ? "ផ្ញើសារ" : "Send message"}
                    onSubmit={() => void triggerSend()}
                    cardProps={{
                      className:
                        "rounded-xl border border-border-gray bg-bg-primary shadow-none has-[textarea:focus-visible]:border-ring has-[textarea:focus-visible]:ring-2 has-[textarea:focus-visible]:ring-ring/25",
                    }}
                    className="[&_[data-slot=composer-editor]]:px-3 [&_[data-slot=composer-editor]]:pt-2.5 [&_[data-slot=composer-editor]]:pb-1 [&_[data-slot=composer-footer]]:px-2 [&_[data-slot=composer-footer]]:pt-0.5 [&_[data-slot=composer-footer]]:pb-1.5"
                    topElement={
                      isPaused || composerBlock.blocked ? (
                        <>
                          <ComposerAttachedWash className="rounded-2xl" />
                          {isPaused ? (
                            <div
                              role="status"
                              className={cn(
                                "relative z-10 flex min-w-0 flex-wrap items-center gap-2 px-3.5 pt-3",
                                composerBlock.blocked ? "pb-2" : "-mb-3 pb-6"
                              )}
                            >
                              <span
                                aria-hidden="true"
                                className="size-3.5 shrink-0 rounded-full bg-bot-orb"
                              />
                              <div className="min-w-0 flex-1">
                                <div
                                  className={cn(
                                    "truncate text-body-mini-medium text-text-primary",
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
                                  className={cn(
                                    "shrink-0 text-body-mini-regular text-text-secondary tabular-nums",
                                    locale === "km" && "leading-relaxed"
                                  )}
                                >
                                  {handoverState.resumeLabel}
                                </span>
                              ) : null}
                              {supportsBotHandover ? (
                                <Button
                                  type="button"
                                  size="micro"
                                  mode="secondary"
                                  iconStart={
                                    <PlayIcon
                                      aria-hidden="true"
                                      className="translate-x-px"
                                    />
                                  }
                                  loading={{ isLoading: togglingHandover }}
                                  onClick={() => onToggleAutomation(false)}
                                >
                                  {locale === "km" ? "បន្តបូត" : "Resume"}
                                </Button>
                              ) : null}
                            </div>
                          ) : null}
                          {composerBlock.blocked ? (
                            <div
                              role="status"
                              className={cn(
                                "relative z-10 -mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2 px-3.5 pb-6",
                                isPaused ? "pt-1" : "pt-3",
                                composerBlock.tone === "red"
                                  ? "text-red-emphasis"
                                  : "text-amber-emphasis"
                              )}
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2">
                                <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0" />
                                <span
                                  className={cn(
                                    "min-w-0 text-body-mini-medium",
                                    locale === "km" && "leading-relaxed"
                                  )}
                                >
                                  {locale === "km" && !composerBlock.canReconnect
                                    ? "បង្អួចឆ្លើយតប 24 ម៉ោងបានផុតកំណត់។ សូមរង់ចាំសារថ្មីពីអតិថិជន ឬបង្កើតតំណទូទាត់ KHQR។"
                                    : composerBlock.reason}
                                </span>
                              </div>
                              {composerBlock.canReconnect && canManageChannels ? (
                                <Button
                                  mode="secondary"
                                  size="micro"
                                  href="/settings/channels"
                                >
                                  {locale === "km"
                                    ? "ភ្ជាប់ឡើងវិញ"
                                    : "Reconnect in Settings"}
                                </Button>
                              ) : onOpenPaymentRequest && khqrAvailable ? (
                                <Button
                                  type="button"
                                  mode="secondary"
                                  size="micro"
                                  iconStart={<QrCodeIcon aria-hidden="true" />}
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
                      quotedMessage ||
                      uploadingAttachment ||
                      pendingAttachment ? (
                        <div className="flex flex-col gap-2">
                          {quotedMessage ? (
                            <div className="flex items-center justify-between gap-2 rounded-r-md border-l-2 border-blue-emphasis bg-bg-secondary px-2.5 py-1.5">
                              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span className="truncate text-body-micro-medium text-blue-emphasis">
                                  {quotedMessage.senderLabel}
                                </span>
                                <span
                                  className={cn(
                                    "truncate text-body-mini-regular text-text-secondary",
                                    containsKhmer(quotedMessage.snippet) &&
                                      "leading-relaxed"
                                  )}
                                >
                                  {quotedMessage.snippet}
                                </span>
                              </div>
                              <Button
                                type="button"
                                mode="ghost"
                                size="icon-xs"
                                aria-label="Remove quoted reply"
                                onClick={() => setQuotedMessage(null)}
                              >
                                <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />
                              </Button>
                            </div>
                          ) : null}

                          {uploadingAttachment ? (
                            <Attachment size="sm" state="uploading">
                              <AttachmentMedia variant="icon">
                                <ImagePlusIcon aria-hidden="true" />
                              </AttachmentMedia>
                              <AttachmentContent>
                                <AttachmentTitle className="text-body-mini-medium">
                                  {locale === "km"
                                    ? "កំពុងផ្ទុកឡើងរូបភាព..."
                                    : "Uploading image..."}
                                </AttachmentTitle>
                                <AttachmentDescription>
                                  Channel media
                                </AttachmentDescription>
                              </AttachmentContent>
                            </Attachment>
                          ) : pendingAttachment ? (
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
                                  {pendingAttachment.mimeType.replace(
                                    "image/",
                                    ""
                                  )}
                                </AttachmentDescription>
                              </AttachmentContent>
                              <AttachmentActions>
                                <AttachmentAction
                                  type="button"
                                  aria-label="Remove attachment"
                                  onClick={onClearPendingAttachment}
                                >
                                  <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                                </AttachmentAction>
                              </AttachmentActions>
                            </Attachment>
                          ) : null}
                        </div>
                      ) : undefined
                    }
                    footerStart={
                      <>
                        <Popover
                          open={attachPopoverOpen}
                          onOpenChange={setAttachPopoverOpen}
                        >
                          <Tooltip
                            content={
                              locale === "km"
                                ? "ភ្ជាប់ និងពាណិជ្ជកម្ម"
                                : "Attach & commerce"
                            }
                          >
                            <PopoverTrigger asChild>
                              <Button
                                type="button"
                                mode="ghost"
                                size="icon-sm"
                                aria-label="Attach or insert commerce action"
                                className="rounded-full"
                              >
                                <HugeiconsIcon icon={AttachmentIcon} strokeWidth={2} aria-hidden="true" />
                              </Button>
                            </PopoverTrigger>
                          </Tooltip>
                          <PopoverContent
                            side="top"
                            align="start"
                            sideOffset={8}
                            className="w-60 p-1.5"
                          >
                            <div className="flex flex-col gap-0.5">
                              {canSendImages ? (
                                <button
                                  type="button"
                                  disabled={composerBlock.blocked}
                                  onClick={() => {
                                    setAttachPopoverOpen(false)
                                    fileInputRef.current?.click()
                                  }}
                                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-body-small-regular text-text-primary transition-none hover:bg-control-hover disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <span className="flex items-center gap-2">
                                    <ImagePlusIcon
                                      aria-hidden="true"
                                      className="size-4 text-text-secondary"
                                    />
                                    <span>
                                      {locale === "km"
                                        ? "ផ្ញើរូបភាព"
                                        : "Upload photo"}
                                    </span>
                                  </span>
                                </button>
                              ) : null}

                              {onOpenProductPicker && canSendProductCards ? (
                                <button
                                  type="button"
                                  disabled={composerBlock.blocked}
                                  onClick={() => {
                                    setAttachPopoverOpen(false)
                                    onOpenProductPicker()
                                  }}
                                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-body-small-regular text-text-primary transition-none hover:bg-control-hover disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <span className="flex items-center gap-2">
                                    <PackageIcon
                                      aria-hidden="true"
                                      className="size-4 text-text-secondary"
                                    />
                                    <span>
                                      {locale === "km"
                                        ? "កាតផលិតផល"
                                        : "Product card"}
                                    </span>
                                  </span>
                                  <Kbd>/item</Kbd>
                                </button>
                              ) : null}

                              {onOpenPaymentRequest ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAttachPopoverOpen(false)
                                    onOpenPaymentRequest()
                                  }}
                                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-body-small-regular text-text-primary transition-none hover:bg-control-hover"
                                >
                                  <span className="flex items-center gap-2">
                                    <QrCodeIcon
                                      aria-hidden="true"
                                      className="size-4 text-text-secondary"
                                    />
                                    <span>
                                      {locale === "km"
                                        ? "ស្នើ KHQR"
                                        : "Request KHQR"}
                                    </span>
                                  </span>
                                  <Kbd>/khqr</Kbd>
                                </button>
                              ) : null}
                            </div>
                          </PopoverContent>
                        </Popover>

                        <Tooltip
                          content={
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
                          <Button
                            type="button"
                            mode="ghost"
                            size="icon-sm"
                            aria-label="Insert slash command or quick reply"
                            className="rounded-full"
                            onClick={() => {
                              if (draftText.startsWith("/")) {
                                onOpenQuickRepliesDialog()
                                return
                              }
                              setSlashDismissed(false)
                              onDraftTextChange("/")
                              focusComposer()
                            }}
                          >
                            <SlashIcon aria-hidden="true" />
                          </Button>
                        </Tooltip>

                        <Popover
                          open={emojiPopoverOpen}
                          onOpenChange={setEmojiPopoverOpen}
                        >
                          <Tooltip
                            content={locale === "km" ? "បញ្ចូល Emoji" : "Emoji"}
                          >
                            <PopoverTrigger asChild>
                              <Button
                                type="button"
                                mode="ghost"
                                size="icon-sm"
                                aria-label="Insert emoji"
                                className="rounded-full"
                              >
                                <HugeiconsIcon icon={SmileIcon} strokeWidth={2} aria-hidden="true" />
                              </Button>
                            </PopoverTrigger>
                          </Tooltip>
                          <PopoverContent
                            side="top"
                            align="start"
                            sideOffset={8}
                            className="w-fit overflow-hidden border border-border-gray bg-bg-primary p-0"
                          >
                            <EmojiPicker
                              value={null}
                              onValueChange={(emoji) => {
                                if (!emoji) return
                                const el = textareaRef.current
                                const start =
                                  el?.selectionStart ?? draftText.length
                                const end =
                                  el?.selectionEnd ?? draftText.length
                                const next =
                                  draftText.slice(0, start) +
                                  emoji +
                                  draftText.slice(end)
                                onDraftTextChange(next)
                                setEmojiPopoverOpen(false)
                                window.requestAnimationFrame(() => {
                                  const pos = start + emoji.length
                                  textareaRef.current?.focus()
                                  textareaRef.current?.setSelectionRange(
                                    pos,
                                    pos
                                  )
                                })
                              }}
                            >
                              <EmojiPickerPanel />
                            </EmojiPicker>
                          </PopoverContent>
                        </Popover>

                        <div className="hidden items-center gap-0.5 sm:flex">
                          {canSendImages ? (
                            <Tooltip
                              content={
                                locale === "km" ? "ផ្ញើរូបភាព" : "Upload photo"
                              }
                            >
                              <Button
                                type="button"
                                mode="ghost"
                                size="icon-sm"
                                aria-label="Attach image"
                                className="rounded-full"
                                iconStart={<ImagePlusIcon aria-hidden="true" />}
                                disabled={
                                  composerBlock.blocked ||
                                  uploadingAttachment ||
                                  sending
                                }
                                loading={{ isLoading: uploadingAttachment }}
                                onClick={() => fileInputRef.current?.click()}
                              />
                            </Tooltip>
                          ) : null}

                          {onOpenProductPicker && canSendProductCards ? (
                            <Tooltip
                              content={
                                <span className="inline-flex items-center gap-1.5">
                                  <span>
                                    {locale === "km"
                                      ? "កាតផលិតផល"
                                      : "Product card"}
                                  </span>
                                  <Kbd>/item</Kbd>
                                </span>
                              }
                            >
                              <Button
                                type="button"
                                mode="ghost"
                                size="icon-sm"
                                aria-label="Send product card"
                                className="rounded-full"
                                disabled={composerBlock.blocked}
                                onClick={() => onOpenProductPicker()}
                              >
                                <PackageIcon aria-hidden="true" />
                              </Button>
                            </Tooltip>
                          ) : null}

                          {onOpenPaymentRequest ? (
                            <Tooltip
                              content={
                                <span className="inline-flex items-center gap-1.5">
                                  <span>
                                    {locale === "km"
                                      ? "ស្នើ KHQR"
                                      : "Request KHQR"}
                                  </span>
                                  <Kbd>/khqr</Kbd>
                                </span>
                              }
                            >
                              <Button
                                type="button"
                                mode="ghost"
                                size="icon-sm"
                                aria-label="Request KHQR payment"
                                className="rounded-full"
                                onClick={() => onOpenPaymentRequest()}
                              >
                                <QrCodeIcon aria-hidden="true" />
                              </Button>
                            </Tooltip>
                          ) : null}
                        </div>
                      </>
                    }
                    footerEnd={
                      onDraftAiReply ? (
                        <Button
                          type="button"
                          mode="secondary"
                          iconStart="sparkles"
                          className="rounded-full"
                          disabled={
                            composerBlock.blocked ||
                            sending ||
                            uploadingAttachment
                          }
                          loading={{ isLoading: draftingAi }}
                          onClick={() => void triggerDraftAi()}
                        >
                          <span className="hidden sm:inline">
                            {locale === "km" ? "ព្រាងដោយ AI" : "Draft AI reply"}
                          </span>
                          <span className="sm:hidden">
                            {locale === "km" ? "AI" : "AI draft"}
                          </span>
                        </Button>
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
                      className={cn(
                        "scrollbar-custom field-sizing-content max-h-32 min-h-8 w-full resize-none bg-transparent text-body-small-regular text-text-primary placeholder:text-text-tertiary outline-none disabled:cursor-not-allowed",
                        (locale === "km" || containsKhmer(draftText)) &&
                          "leading-relaxed"
                      )}
                    />
                  </Composer>
                </div>
              </PopoverAnchor>

              <PopoverContent
                role="listbox"
                aria-label="Inbox commands and quick replies"
                side="top"
                align="start"
                sideOffset={8}
                onOpenAutoFocus={(event) => event.preventDefault()}
                onCloseAutoFocus={(event) => event.preventDefault()}
                onFocusOutside={(event) => event.preventDefault()}
                className="w-(--radix-popover-anchor-width) gap-0 overflow-hidden p-0 transition-none duration-0 data-closed:animate-none data-open:animate-none"
              >
                <div className="flex items-center justify-between gap-2 border-b border-border-gray px-3 py-2">
                  <span
                    className={cn(
                      "text-body-mini-medium text-text-secondary",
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
                    <KbdGroup className="hidden sm:inline-flex">
                      <Kbd>↑↓</Kbd>
                      <Kbd keys={["enter"]} />
                      <Kbd>Esc</Kbd>
                    </KbdGroup>
                    <Button
                      type="button"
                      mode="ghost"
                      size="micro"
                      onClick={onOpenQuickRepliesDialog}
                    >
                      {locale === "km" ? "គ្រប់គ្រង" : "Manage"}
                    </Button>
                  </div>
                </div>

                {paletteState.emptyMessage ? (
                  <div
                    className={cn(
                      "px-3 py-3 text-body-mini-regular text-text-tertiary",
                      locale === "km" && "leading-relaxed"
                    )}
                  >
                    {paletteState.emptyMessage}
                  </div>
                ) : (
                  <div className="max-h-64 divide-y divide-border-gray overflow-y-auto overscroll-contain">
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
                        const title = locale === "km" ? cmd.titleKm : cmd.titleEn
                        const desc =
                          locale === "km" ? cmd.descriptionKm : cmd.descriptionEn
                        return (
                          <React.Fragment key={action.id}>
                            {isFirstBuiltin ? (
                              <div className="bg-bg-secondary px-3 py-1 text-body-micro-medium text-text-tertiary">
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
                              className={cn(
                                "flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2 text-left transition-none",
                                isActive
                                  ? "bg-control-selected"
                                  : "hover:bg-control-hover"
                              )}
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="font-mono text-body-mini-medium text-blue-emphasis">
                                  {cmd.usage}
                                </span>
                                <span
                                  className={cn(
                                    "truncate text-body-mini-medium text-text-primary",
                                    locale === "km" && "leading-relaxed"
                                  )}
                                >
                                  {title}
                                </span>
                              </div>
                              <span
                                className={cn(
                                  "truncate text-body-mini-regular text-text-secondary",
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
                            className={cn(
                              "flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2.5 text-left transition-none",
                              isActive
                                ? "bg-control-selected"
                                : "hover:bg-control-hover"
                            )}
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="font-mono text-body-mini-medium text-blue-emphasis">
                                {action.amountInput
                                  ? `/khqr ${action.amountInput}${action.currencyHint ? ` ${action.currencyHint}` : ""}`
                                  : "/khqr"}
                              </span>
                              <span className="text-body-mini-medium text-text-primary tabular-nums">
                                {action.amountInput
                                  ? `Open dialog (${action.amountInput}${action.currencyHint ? ` ${action.currencyHint}` : ""})`
                                  : "Open payment dialog"}
                              </span>
                            </div>
                            <span className="truncate text-body-mini-regular text-text-secondary">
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
                            className={cn(
                              "flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2.5 text-left transition-none",
                              isActive
                                ? "bg-control-selected"
                                : "hover:bg-control-hover"
                            )}
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="font-mono text-body-mini-medium text-blue-emphasis">
                                {action.query
                                  ? `/item ${action.query}`
                                  : "/item"}
                              </span>
                              <span className="text-body-mini-medium text-text-primary">
                                {action.query
                                  ? `Search "${action.query}"`
                                  : "Browse store catalog"}
                              </span>
                            </div>
                            <span className="truncate text-body-mini-regular text-text-secondary">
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
                            className={cn(
                              "flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2 text-left transition-none",
                              isActive
                                ? "bg-control-selected"
                                : "hover:bg-control-hover"
                            )}
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="font-mono text-body-mini-medium text-blue-emphasis tabular-nums">
                                #{cleanNum}
                              </span>
                              <div className="flex items-baseline gap-2">
                                <span className="text-body-mini-regular text-text-secondary">
                                  {getOrderStatusLabel(
                                    action.order.status,
                                    locale
                                  )}
                                </span>
                                <span className="text-body-mini-medium text-text-primary tabular-nums">
                                  {formatMinor(
                                    action.order.totalMinor,
                                    orderCur
                                  )}
                                </span>
                              </div>
                            </div>
                            <span
                              className={cn(
                                "truncate text-body-mini-regular text-text-secondary",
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
                            <div className="bg-bg-secondary px-3 py-1 text-body-micro-medium text-text-tertiary">
                              {locale === "km"
                                ? "ចម្លើយរហ័ស"
                                : "Quick replies"}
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
                            className={cn(
                              "flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2 text-left transition-none",
                              isActive
                                ? "bg-control-selected"
                                : "hover:bg-control-hover"
                            )}
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <div className="flex min-w-0 items-baseline gap-2">
                                <span className="font-mono text-body-mini-medium text-blue-emphasis">
                                  /{reply.shortcut}
                                </span>
                                <span className="truncate text-body-mini-medium text-text-primary">
                                  {reply.title}
                                </span>
                              </div>
                              {langTag ? (
                                <span className="shrink-0 rounded bg-bg-secondary px-1.5 py-0.5 text-body-micro-medium text-text-secondary">
                                  {langTag}
                                </span>
                              ) : null}
                            </div>
                            <span
                              className={cn(
                                "truncate text-body-mini-regular text-text-secondary",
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
              </PopoverContent>
            </Popover>
          </div>
        ) : (
          <div className="shrink-0 border-t border-border-gray bg-bg-secondary px-4 py-2.5 text-body-mini-regular text-text-secondary">
            Read-only access. Ask an owner or manager for reply permissions.
          </div>
        )}
      </div>

      {/* Full KHQR QR modal (retains last non-null item during exit animation) */}
      <Dialog
        open={qrModalOpen && Boolean(liveQrState)}
        onOpenChange={(open) => {
          if (!open) setQrModalOpen(false)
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
                      iconStart={<HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />}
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
                        iconStart={<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" />}
                        onClick={() => copyPayLink(liveQrState.publicToken!)}
                      >
                        {locale === "km" ? "ចម្លងតំណ" : "Copy link"}
                      </Button>
                      <Button mode="ghost" asChild>
                        <a
                          href={`/pay/${encodeURIComponent(liveQrState.publicToken)}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <span>
                            {locale === "km" ? "បើកទំព័រស្ថានភាព" : "Open status"}
                          </span>
                          <HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0" />
                        </a>
                      </Button>
                    </>
                  ) : null}
                </div>
                <Button
                  type="button"
                  mode="primary"
                  onClick={() => setQrModalOpen(false)}
                >
                  {locale === "km" ? "រួចរាល់" : "Done"}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={unknownRetryMessageId !== null}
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
        confirmText={locale === "km" ? "ផ្ញើឡើងវិញ" : "Send anyway"}
        cancelText={locale === "km" ? "បោះបង់" : "Cancel"}
        confirmIconStart="refresh"
        isLoading={retryingMessageId !== null}
        onConfirm={() => {
          const targetId = unknownRetryMessageId
          setUnknownRetryMessageId(null)
          if (targetId) {
            onRetryMessage(targetId, true)
          }
        }}
      />

      <ConfirmDialog
        open={cancelDraftTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && cancellingDraftId === null) {
            setCancelDraftTarget(null)
          }
        }}
        variant="destructive"
        title={
          locale === "km" ? "បោះបង់ព្រាងការបញ្ជាទិញ?" : "Cancel order draft?"
        }
        description={
          locale === "km"
            ? "សកម្មភាពនេះនឹងបោះបង់ព្រាងនេះ និងបញ្ចេញស្តុកដែលបានបម្រុងទុក។"
            : "This cancels the saved order draft and releases any reserved stock."
        }
        confirmText={locale === "km" ? "បោះបង់ព្រាង" : "Cancel draft"}
        cancelText={locale === "km" ? "រក្សាទុក" : "Keep draft"}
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
    </TooltipProvider>
  )
}
