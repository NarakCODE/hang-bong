"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  formatMinor,
  mergeMessageReactionsMetadata,
  type ConversationStatus,
  type Currency,
  type InboxConversation,
  type InboxConversationItem,
  type InboxConversationListMeta,
  type InboxMessage,
  type InboxMessageListMeta,
  type OrderDraft,
  type PaymentRequest,
  type PaymentRequestListMeta,
} from "@hangbong/contracts"
import { RiChat3Line, RiQrCodeLine } from "@remixicon/react"

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  type ResizableGroupHandle,
  type ResizableLayout,
} from "@workspace/ui/components/base/resizable/resizable"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "@workspace/ui/components/base/tabs/tabs"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
import { DashboardRouteSkeleton } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  ConversationList,
  type ConversationChannelFilter,
  type ConversationStatusFilter,
} from "@/components/inbox/conversation-list"
import { EntryKitDialog } from "@/components/inbox/entry-kit-dialog"
import {
  InboxRightWorkspace,
  productRecordToInboxProduct,
  useIsDesktopXl,
  type RightPaneTab,
} from "@/components/inbox/inbox-order-panel"
import type { InboxImageMime } from "@/components/inbox/inbox-utils"
import {
  MessageThread,
  type PendingAttachmentPreview,
} from "@/components/inbox/message-thread"
import { PaymentRequestDialog } from "@/components/inbox/payment-request-dialog"
import {
  PaymentsInboxPanel,
  type PaymentRequestCurrencyFilter,
  type PaymentRequestStatusFilter,
} from "@/components/inbox/payments-inbox-panel"
import { ProductPickerDialog } from "@/components/inbox/product-picker-dialog"
import { QuickRepliesDialog } from "@/components/inbox/quick-replies-dialog"
import { useInboxSocket } from "@/components/inbox/use-inbox-socket"
import type { InboxWsFrame } from "@/components/notifications/notifications-provider"
import {
  runServerAction,
  useConversationOrderDrafts,
  useDeliverySettings,
  useDeliveryZones,
  useInboxConversationDetail,
  useInboxConversations,
  useInboxMessages,
  useQuickReplies,
  useStoreChannels,
  useStorePaymentRequests,
} from "@/hooks"
import {
  cancelOrderDraft,
  checkStorePaymentRequest,
} from "@/lib/api/chat-commerce"
import {
  draftInboxAiReply,
  markConversationRead,
  retryInboxMessage,
  uploadInboxAttachment,
} from "@/lib/api/inbox"
import { countActionablePaymentRequests } from "@/lib/chat-commerce-state"
import { hasPaymentQr, hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  createOptimisticOutboundMessage,
  hasActiveChannelConnection,
} from "@/lib/inbox-state"
import {
  createInboxOrderFormStore,
  hasUnsavedOrderChanges,
} from "@/lib/inbox-order-form"
import {
  addVariantToDraftLines,
  hydrateDraftLinesFromOrderDraft,
  type DraftOrderLine,
} from "@/lib/inbox-order-state"
import { useAppQueryClient, useMerchantQueryScope } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import {
  applyInboxConversationReadResult,
  applyInboxConversationsBackfill,
  applyInboxFrameToQueryCache,
  applyInboxMessagesBackfill,
  applyOptimisticInboxMessage,
  applyPaymentRequestsBackfill,
  markInboxConversationReadOptimistic,
  rollbackOptimisticInboxMessage,
  syncConversationMessageInCache,
  updateOrderDraftInCache,
  upsertOrderDraftInCache,
  upsertPaymentRequestInCache,
} from "@/lib/realtime/query-cache-sync"
import { ButtonNextLink } from "@/components/ui/links"

type InboxTab = "conversations" | "payments"

export default function InboxPage() {
  const { activeStore } = useHangBong()
  return (
    <React.Suspense fallback={<DashboardRouteSkeleton label="Loading inbox" />}>
      <InboxWorkspace key={activeStore.id} />
    </React.Suspense>
  )
}

const INBOX_PANEL_LAYOUT_KEY = "hangbong:inbox-list-layout:v1"
const INBOX_PANEL_THREE_LAYOUT_KEY = "hangbong:inbox-three-panel-layout:v1"

const subscribeDesktopMd = (callback: () => void) => {
  if (typeof window === "undefined") return () => {}
  const mq = window.matchMedia("(min-width: 768px)")
  mq.addEventListener("change", callback)
  return () => mq.removeEventListener("change", callback)
}

function useIsDesktopMd(): boolean {
  return React.useSyncExternalStore(
    subscribeDesktopMd,
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 768px)").matches,
    () => true
  )
}

function InboxWorkspace() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const impersonation = useImpersonationSession()
  const impersonationSessionId = impersonation?.id
  const {
    activeStore,
    ownerProfile,
    aiAutoReplyConfig,
    role,
    locale,
    products,
    setInboxUnreadCount,
    sync,
  } = useHangBong()

  const canViewInbox =
    Boolean(impersonation) || hasStorePermission(role, "inbox:view")
  const canReply = !impersonation && hasStorePermission(role, "inbox:reply")
  const canVerifyPayment =
    !impersonation && hasStorePermission(role, "payment:verify")
  const storeId = activeStore.id
  const queryClient = useAppQueryClient()
  const { scope: merchantScope } = useMerchantQueryScope(storeId, {
    impersonationSessionId,
  })
  const canManageChannels =
    !impersonation &&
    (hasStorePermission(role, "settings:channels") ||
      hasStorePermission(role, "settings:bot"))

  const channelsQuery = useStoreChannels(storeId, {
    enabled: Boolean(storeId) && canViewInbox,
    impersonationSessionId,
  })
  const channelConnections = React.useMemo(
    () => channelsQuery.data?.connections ?? [],
    [channelsQuery.data?.connections]
  )
  const channelsLoading = channelsQuery.loading && !activeStore.botConnected
  const hasConnectedChannel = hasActiveChannelConnection(
    channelConnections,
    activeStore.botConnected
  )

  const urlTab: InboxTab =
    searchParams.get("tab") === "payments" ? "payments" : "conversations"
  const [tabOverride, setTabOverride] = React.useState<{
    fromUrl: InboxTab
    tab: InboxTab
  } | null>(null)
  const activeTab: InboxTab =
    tabOverride && tabOverride.fromUrl === urlTab ? tabOverride.tab : urlTab

  const handleTabChange = React.useCallback(
    (next: InboxTab) => {
      setTabOverride({ fromUrl: urlTab, tab: next })
      const params = new URLSearchParams(searchParams.toString())
      if (next === "payments") {
        params.set("tab", "payments")
      } else {
        params.delete("tab")
      }
      const query = params.toString()
      router.replace(query ? `/dashboard/inbox?${query}` : "/dashboard/inbox", {
        scroll: false,
      })
    },
    [router, searchParams, urlTab]
  )

  const [statusFilter, setStatusFilter] =
    React.useState<ConversationStatusFilter>("all")
  const [channelFilter, setChannelFilter] =
    React.useState<ConversationChannelFilter>({
      provider: "all",
      connectionId: "all",
    })
  const [searchInput, setSearchInput] = React.useState("")
  const [debouncedSearch, setDebouncedSearch] = React.useState("")

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
    }, 220)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const conversationsQuery = useInboxConversations(storeId, {
    enabled: Boolean(storeId) && canViewInbox && hasConnectedChannel,
    impersonationSessionId,
    status:
      statusFilter === "all" || statusFilter === "archived"
        ? undefined
        : statusFilter,
    archived: statusFilter === "archived" ? true : undefined,
    provider:
      channelFilter.provider === "all" ? undefined : channelFilter.provider,
    connectionId:
      channelFilter.connectionId === "all"
        ? undefined
        : channelFilter.connectionId,
    search: debouncedSearch || undefined,
    limit: 30,
  })
  const conversations = conversationsQuery.items
  const listMeta = conversationsQuery.meta
  const listLoading = conversationsQuery.loading
  const loadingMoreConvs = conversationsQuery.loadingMore
  const listError = conversationsQuery.error?.message ?? null

  const urlConvId = searchParams.get("conversation")
  const [selectedConvId, setSelectedConvId] = React.useState<string | null>(
    () => urlConvId
  )
  const [prevUrlConvId, setPrevUrlConvId] = React.useState(urlConvId)
  if (urlConvId !== prevUrlConvId) {
    setPrevUrlConvId(urlConvId)
    if (urlConvId) setSelectedConvId(urlConvId)
  }
  const effectiveSelectedConvId = React.useMemo(() => {
    if (selectedConvId && conversations.some((c) => c.id === selectedConvId)) {
      return selectedConvId
    }
    return conversations[0]?.id ?? null
  }, [conversations, selectedConvId])

  const [mobileView, setMobileView] = React.useState<"list" | "thread">("list")
  const isDesktopMd = useIsDesktopMd()
  const isDesktopXl = useIsDesktopXl()
  const [rightPaneOverride, setRightPaneOverride] = React.useState<
    boolean | null
  >(null)
  const rightPaneOpen = rightPaneOverride ?? isDesktopXl
  const hasResizableRightPane = isDesktopXl && rightPaneOpen
  const [rightPaneTab, setRightPaneTab] = React.useState<RightPaneTab>("order")
  const inboxPanelsRef = React.useRef<ResizableGroupHandle | null>(null)

  React.useLayoutEffect(() => {
    if (!isDesktopMd) return
    const group = inboxPanelsRef.current
    if (!group) return
    const key = hasResizableRightPane
      ? INBOX_PANEL_THREE_LAYOUT_KEY
      : INBOX_PANEL_LAYOUT_KEY
    try {
      const raw = window.localStorage.getItem(key)
      if (!raw) return
      const parsed = JSON.parse(raw) as unknown
      if (!parsed || typeof parsed !== "object") return
      const layout = parsed as ResizableLayout
      const listSize = layout["inbox-list"]
      const threadSize = layout["inbox-thread"]
      if (typeof listSize !== "number" || typeof threadSize !== "number") return
      if (hasResizableRightPane) {
        const rightSize = layout["inbox-right-pane"]
        if (typeof rightSize !== "number") return
        if (listSize + threadSize + rightSize <= 0) return
        if (
          listSize < 5 ||
          listSize > 45 ||
          threadSize < 20 ||
          rightSize < 15 ||
          rightSize > 50
        ) {
          return
        }
        group.setLayout({
          "inbox-list": listSize,
          "inbox-thread": threadSize,
          "inbox-right-pane": rightSize,
        })
        return
      }
      if (listSize + threadSize <= 0) return
      if (listSize < 5 || listSize > 55 || threadSize < 45) return
      group.setLayout({
        "inbox-list": listSize,
        "inbox-thread": threadSize,
      })
    } catch {
      // ignore invalid stored layout
    }
  }, [hasResizableRightPane, isDesktopMd])

  const handleInboxLayoutChanged = React.useCallback(
    (layout: ResizableLayout) => {
      if (!isDesktopMd) return
      const listSize = layout["inbox-list"]
      const threadSize = layout["inbox-thread"]
      if (typeof listSize !== "number" || typeof threadSize !== "number") return
      if (hasResizableRightPane) {
        const rightSize = layout["inbox-right-pane"]
        if (typeof rightSize !== "number") return
        if (listSize + threadSize + rightSize <= 0) return
        if (
          listSize < 5 ||
          listSize > 45 ||
          threadSize < 20 ||
          rightSize < 15 ||
          rightSize > 50
        ) {
          return
        }
        try {
          window.localStorage.setItem(
            INBOX_PANEL_THREE_LAYOUT_KEY,
            JSON.stringify({
              "inbox-list": listSize,
              "inbox-thread": threadSize,
              "inbox-right-pane": rightSize,
            })
          )
        } catch {
          // ignore storage quota errors
        }
        return
      }
      if ("inbox-right-pane" in layout) return
      if (listSize + threadSize <= 0) return
      if (listSize < 5 || listSize > 55 || threadSize < 45) return
      try {
        window.localStorage.setItem(
          INBOX_PANEL_LAYOUT_KEY,
          JSON.stringify({
            "inbox-list": listSize,
            "inbox-thread": threadSize,
          })
        )
      } catch {
        // ignore storage quota errors
      }
    },
    [hasResizableRightPane, isDesktopMd]
  )
  const [selectedDraftByConv, setSelectedDraftByConv] = React.useState<
    Record<string, string | null>
  >({})
  const [draftLinesByConv, setDraftLinesByConv] = React.useState<
    Record<string, DraftOrderLine[]>
  >({})
  const [orderForms] = React.useState(createInboxOrderFormStore)
  const openDraftLines = (conversationId: string, draft: OrderDraft | null) => {
    setSelectedDraftByConv((prev) => ({
      ...prev,
      [conversationId]: draft?.id ?? null,
    }))
    setDraftLinesByConv((prev) => ({
      ...prev,
      [conversationId]: draft
        ? hydrateDraftLinesFromOrderDraft(
            draft,
            products.map((product) =>
              productRecordToInboxProduct(product, activeStore.currency)
            )
          )
        : [],
    }))
  }
  const openOrder = (conversationId: string, draft: OrderDraft | null) => {
    openDraftLines(conversationId, draft)
    orderForms.startNextOrder(conversationId)
  }
  /** An order staff asked to open while the current one has unsaved work. */
  const [discardFor, setDiscardFor] = React.useState<{
    conversationId: string
    next: OrderDraft | null
    editingDraft: boolean
  } | null>(null)
  const requestOrder = (
    conversationId: string,
    next: OrderDraft | null,
    drafts: readonly OrderDraft[]
  ) => {
    const current =
      drafts.find((item) => item.id === selectedDraftByConv[conversationId]) ??
      null
    const lines = draftLinesByConv[conversationId] ?? []
    if (next && next.id === current?.id && lines.length > 0) return
    const unsaved = hasUnsavedOrderChanges({
      draft: current,
      lines,
      edits: orderForms.get(conversationId),
    })
    if (unsaved) {
      setDiscardFor({ conversationId, next, editingDraft: current !== null })
    } else {
      openOrder(conversationId, next)
    }
  }
  const [entryKitOpen, setEntryKitOpen] = React.useState(false)
  const [quickRepliesOpen, setQuickRepliesOpen] = React.useState(false)
  const [productPickerOpen, setProductPickerOpen] = React.useState(false)
  const [productPickerInitialSearch, setProductPickerInitialSearch] =
    React.useState<string | undefined>(undefined)
  const [paymentRequestOpen, setPaymentRequestOpen] = React.useState(false)
  const [paymentRequestPrefill, setPaymentRequestPrefill] = React.useState<{
    amount?: string
    note?: string
    currency?: Currency
  } | null>(null)
  const [cancellingDraftId, setCancellingDraftId] = React.useState<
    string | null
  >(null)
  const [checkingPaymentRequestId, setCheckingPaymentRequestId] =
    React.useState<string | null>(null)
  const [unreadDividerByConv, setUnreadDividerByConv] = React.useState<
    Record<string, number | null>
  >({})

  const [paymentStatusFilter, setPaymentStatusFilter] =
    React.useState<PaymentRequestStatusFilter>("all")
  const [paymentCurrencyFilter, setPaymentCurrencyFilter] =
    React.useState<PaymentRequestCurrencyFilter>("all")

  const paymentRequestsQuery = useStorePaymentRequests(storeId, {
    enabled: Boolean(storeId) && canViewInbox && hasConnectedChannel,
    impersonationSessionId,
    limit: 50,
  })
  const paymentRequests = paymentRequestsQuery.items
  const paymentTotals = paymentRequestsQuery.totalsByCurrency
  const paymentsLoading = paymentRequestsQuery.loading
  const paymentsRefreshing = paymentRequestsQuery.refreshing
  const paymentsLoadingMore = paymentRequestsQuery.loadingMore
  const paymentsError = paymentRequestsQuery.error?.message ?? null

  const quickRepliesQuery = useQuickReplies(storeId, {
    enabled: Boolean(storeId) && canViewInbox && hasConnectedChannel,
    impersonationSessionId,
  })
  const quickReplies = quickRepliesQuery.data ?? []

  const zonesQuery = useDeliveryZones(storeId, {
    enabled: Boolean(storeId) && hasConnectedChannel,
    impersonationSessionId,
  })
  const deliverySettingsQuery = useDeliverySettings(storeId, {
    enabled: Boolean(storeId) && hasConnectedChannel,
    impersonationSessionId,
  })
  const deliveryZones = React.useMemo(
    () => (zonesQuery.data ?? []).filter((zone) => zone.active),
    [zonesQuery.data]
  )

  const messagesQuery = useInboxMessages(storeId, effectiveSelectedConvId, {
    enabled:
      Boolean(storeId) && Boolean(effectiveSelectedConvId) && canViewInbox,
    impersonationSessionId,
  })
  const detailQuery = useInboxConversationDetail(
    storeId,
    effectiveSelectedConvId,
    {
      enabled:
        Boolean(storeId) && Boolean(effectiveSelectedConvId) && canViewInbox,
      impersonationSessionId,
    }
  )
  const draftsQuery = useConversationOrderDrafts(
    storeId,
    effectiveSelectedConvId,
    {
      enabled:
        Boolean(storeId) && Boolean(effectiveSelectedConvId) && canViewInbox,
      impersonationSessionId,
    }
  )

  const [draftText, setDraftText] = React.useState("")
  const [pendingAttachment, setPendingAttachment] =
    React.useState<PendingAttachmentPreview | null>(null)
  const [uploadingAttachment, setUploadingAttachment] = React.useState(false)
  const [draftingConvId, setDraftingConvId] = React.useState<string | null>(
    null
  )
  const draftingAiRef = React.useRef(false)
  const [togglingHandover, setTogglingHandover] = React.useState(false)
  const [updatingStatus, setUpdatingStatus] = React.useState(false)
  const [archiving, setArchiving] = React.useState(false)
  const [retryingMessageId, setRetryingMessageId] = React.useState<
    string | null
  >(null)

  const selectedConvIdRef = React.useRef<string | null>(null)
  const autoMarkedReadRef = React.useRef<Set<string>>(new Set())
  React.useEffect(() => {
    selectedConvIdRef.current = effectiveSelectedConvId
  }, [effectiveSelectedConvId])
  React.useEffect(() => {
    setInboxUnreadCount(listMeta.unreadTotal)
  }, [listMeta.unreadTotal, setInboxUnreadCount])

  const markReadAndSync = React.useCallback(
    async (convId: string, lastReadSeq?: number) => {
      if (!storeId) return
      markInboxConversationReadOptimistic({
        queryClient,
        scope: merchantScope,
        conversationId: convId,
        lastReadSeq,
      })
      const res = await runServerAction(() =>
        markConversationRead(
          storeId,
          convId,
          lastReadSeq !== undefined ? { lastReadSeq } : {},
          impersonationSessionId
        )
      )
      if (!res.ok) return
      applyInboxConversationReadResult({
        queryClient,
        scope: merchantScope,
        conversationId: convId,
        lastReadSeq: res.data.lastReadSeq,
        unreadTotal: res.data.unreadTotal,
      })
    },
    [impersonationSessionId, merchantScope, queryClient, storeId]
  )

  React.useEffect(() => {
    const detail = detailQuery.data
    if (!detail || !effectiveSelectedConvId) return
    if (detail.conversation.id !== effectiveSelectedConvId) return

    syncConversationMessageInCache({
      queryClient,
      scope: merchantScope,
      message: null,
      conversation: detail.conversation,
    })

    let cancelled = false
    if (detail.conversation.unreadCount > 0) {
      const readKey = `${effectiveSelectedConvId}:${detail.conversation.lastMessageSeq}`
      if (!autoMarkedReadRef.current.has(readKey)) {
        autoMarkedReadRef.current.add(readKey)
        const fallbackReadSeq = Math.max(
          0,
          detail.conversation.lastMessageSeq - detail.conversation.unreadCount
        )
        const dividerSeq = detail.conversation.lastReadSeq ?? fallbackReadSeq
        if (dividerSeq > 0) {
          queueMicrotask(() => {
            if (cancelled) return
            setUnreadDividerByConv((prev) =>
              prev[effectiveSelectedConvId] !== undefined
                ? prev
                : { ...prev, [effectiveSelectedConvId]: dividerSeq }
            )
          })
        }
        void markReadAndSync(
          effectiveSelectedConvId,
          detail.conversation.lastMessageSeq
        )
      }
    }
    return () => {
      cancelled = true
    }
  }, [
    detailQuery.data,
    effectiveSelectedConvId,
    markReadAndSync,
    merchantScope,
    queryClient,
  ])

  const selectedConversation = React.useMemo(
    () =>
      conversations.find((c) => c.id === effectiveSelectedConvId) ??
      detailQuery.data?.conversation ??
      null,
    [conversations, detailQuery.data?.conversation, effectiveSelectedConvId]
  )

  const activeMessages = messagesQuery.messages

  const handleInboxFrame = React.useCallback(
    (frame: InboxWsFrame) => {
      const outcome = applyInboxFrameToQueryCache({
        queryClient,
        scope: merchantScope,
        frame,
        activeConversationId: selectedConvIdRef.current,
      })
      if (
        outcome.shouldMarkReadSeq !== undefined &&
        selectedConvIdRef.current
      ) {
        void markReadAndSync(
          selectedConvIdRef.current,
          outcome.shouldMarkReadSeq
        )
      }
      if (outcome.paymentVerified) {
        toast.success("Payment verified", {
          id: `payment-verified:${outcome.paymentVerified.id}`,
          description: `${outcome.paymentVerified.title} (${formatMinor(
            outcome.paymentVerified.amountMinor,
            outcome.paymentVerified.currency
          )})`,
        })
      }
      if (outcome.paymentNeedsReview) {
        toast.warning("Payment needs review", {
          id: `payment-review:${outcome.paymentNeedsReview.id}`,
          description: outcome.paymentNeedsReview.title,
        })
      }
    },
    [markReadAndSync, merchantScope, queryClient]
  )

  const handleConversationsBackfill = React.useCallback(
    (items: InboxConversationItem[], meta: InboxConversationListMeta) => {
      applyInboxConversationsBackfill({
        queryClient,
        scope: merchantScope,
        items,
        meta,
      })
    },
    [merchantScope, queryClient]
  )

  const handleMessagesBackfill = React.useCallback(
    (
      conversationId: string,
      incoming: InboxMessage[],
      meta: InboxMessageListMeta
    ) => {
      applyInboxMessagesBackfill({
        queryClient,
        scope: merchantScope,
        conversationId,
        messages: incoming,
        meta,
      })
    },
    [merchantScope, queryClient]
  )

  const handlePaymentRequestsBackfill = React.useCallback(
    (items: PaymentRequest[], meta: PaymentRequestListMeta) => {
      applyPaymentRequestsBackfill({
        queryClient,
        scope: merchantScope,
        items,
        meta,
      })
    },
    [merchantScope, queryClient]
  )

  useInboxSocket({
    storeId,
    impersonationSessionId,
    enabled: Boolean(storeId && canViewInbox && hasConnectedChannel),
    activeConversationId: effectiveSelectedConvId,
    activeMessages,
    onInboxFrame: handleInboxFrame,
    onConversationsBackfill: handleConversationsBackfill,
    onMessagesBackfill: handleMessagesBackfill,
    onPaymentRequestsBackfill: handlePaymentRequestsBackfill,
  })

  const handleLoadMorePayments = async () => {
    await paymentRequestsQuery.loadMore()
  }

  const handleLoadMoreConversations = async () => {
    await conversationsQuery.loadMore()
  }

  const handleLoadOlderMessages = async () => {
    await messagesQuery.loadOlder()
  }

  const handleUploadAttachment = async (payload: {
    imageBase64: string
    contentType: InboxImageMime
    previewUrl: string
  }) => {
    if (!storeId || uploadingAttachment) return
    setUploadingAttachment(true)
    try {
      const res = await runServerAction(() =>
        uploadInboxAttachment(
          storeId,
          {
            imageBase64: payload.imageBase64,
            contentType: payload.contentType,
          },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        toast.warning(res.message)
        return
      }
      setPendingAttachment({
        id: res.data.id,
        previewUrl: payload.previewUrl,
        mimeType: payload.contentType,
      })
    } finally {
      setUploadingAttachment(false)
    }
  }

  const handleSend = async (
    bodyOverride?: string,
    options?: { clearDraft?: boolean }
  ): Promise<boolean> => {
    if (!effectiveSelectedConvId || !canReply) return false
    const targetConvId = effectiveSelectedConvId
    const draftSnapshot = draftText
    const rawDraft = bodyOverride ?? draftSnapshot
    const trimmed = rawDraft.trim()
    const shouldClearDraft = options?.clearDraft ?? bodyOverride === undefined
    const attachmentSnapshot = pendingAttachment
    if (!trimmed && !attachmentSnapshot) return false

    const clientMessageId = crypto.randomUUID()
    const msgType = attachmentSnapshot ? "image" : "text"
    const optimisticMsg = createOptimisticOutboundMessage({
      storeId,
      conversationId: targetConvId,
      clientMessageId,
      type: msgType,
      body: trimmed || null,
      attachments: attachmentSnapshot
        ? [
            {
              id: attachmentSnapshot.id,
              storeId,
              messageId: null,
              objectKey: "",
              mimeType: attachmentSnapshot.mimeType,
              byteSize: 0,
              telegramFileId: null,
              createdAt: new Date().toISOString(),
            },
          ]
        : [],
    })

    if (shouldClearDraft) {
      setDraftText("")
    }
    setPendingAttachment(null)
    setUnreadDividerByConv((prev) => ({
      ...prev,
      [targetConvId]: null,
    }))
    applyOptimisticInboxMessage({
      queryClient,
      scope: merchantScope,
      conversationId: targetConvId,
      message: optimisticMsg,
    })

    const outcome = await sync.runMutation({
      kind: "inbox.send_message",
      label: "Send inbox message",
      dedupeKey: `inbox.send:${storeId}:${targetConvId}:${clientMessageId}`,
      dedupeMode: "dedupe_identical",
      critical: false,
      idempotencyKey: clientMessageId,
      entityRef: { entityType: "conversation", entityId: targetConvId },
      payload: {
        storeId,
        conversationId: targetConvId,
        body: {
          type: msgType,
          body: trimmed || undefined,
          attachmentIds: attachmentSnapshot
            ? [attachmentSnapshot.id]
            : undefined,
          clientMessageId,
        },
        impersonationSessionId,
      },
    })

    if (outcome.status === "rejected") {
      rollbackOptimisticInboxMessage({
        queryClient,
        scope: merchantScope,
        conversationId: targetConvId,
        clientMessageId,
      })
      if (shouldClearDraft) {
        setDraftText((prev) => (prev.length === 0 ? draftSnapshot : prev))
      }
      if (attachmentSnapshot) {
        setPendingAttachment((prev) => prev ?? attachmentSnapshot)
      }
      toast.warning(outcome.failure.message)
      return false
    }

    return true
  }

  const handleDraftAiReply = async (): Promise<boolean> => {
    const targetConvId = effectiveSelectedConvId
    if (!storeId || !targetConvId || !canReply || draftingAiRef.current) {
      return false
    }
    draftingAiRef.current = true
    setDraftingConvId(targetConvId)
    try {
      const res = await runServerAction(() =>
        draftInboxAiReply(storeId, targetConvId, impersonationSessionId)
      )
      if (!res.ok) {
        toast.warning(res.message)
        return false
      }
      if (selectedConvIdRef.current !== targetConvId) {
        return false
      }
      setDraftText(res.data.draftText)
      if (res.data.needsHuman) {
        toast.info(
          locale === "km"
            ? "AI ណែនាំឱ្យបុគ្គលិកពិនិត្យបន្ថែម"
            : "AI flagged this reply for human review"
        )
      }
      return true
    } finally {
      draftingAiRef.current = false
      setDraftingConvId(null)
    }
  }

  const handleRetryMessage = async (
    messageId: string,
    confirmDuplicate?: boolean
  ) => {
    if (!effectiveSelectedConvId || !canReply || retryingMessageId) return
    setRetryingMessageId(messageId)
    try {
      const res = await runServerAction(() =>
        retryInboxMessage(
          storeId,
          effectiveSelectedConvId,
          messageId,
          impersonationSessionId,
          undefined,
          confirmDuplicate ? { confirmDuplicate: true } : undefined
        )
      )
      if (!res.ok) {
        toast.warning(res.message)
        return
      }
      syncConversationMessageInCache({
        queryClient,
        scope: merchantScope,
        message: res.data,
        conversation: null,
      })
    } finally {
      setRetryingMessageId(null)
    }
  }

  const handleReactMessage = async (
    messageId: string,
    emoji: string | null
  ) => {
    if (!storeId || !effectiveSelectedConvId || !canReply) return
    const targetConvId = effectiveSelectedConvId
    const previous =
      messagesQuery.messages.find((item) => item.id === messageId) ?? null
    if (previous) {
      syncConversationMessageInCache({
        queryClient,
        scope: merchantScope,
        message: {
          ...previous,
          metadata: mergeMessageReactionsMetadata(
            previous.metadata,
            "staff",
            emoji ? [emoji] : []
          ),
        },
        conversation: null,
      })
    }
    const outcome = await sync.runMutation({
      kind: "inbox.react_message",
      label: "Update message reaction",
      dedupeKey: `inbox.react:${storeId}:${targetConvId}:${messageId}`,
      dedupeMode: "replace",
      critical: false,
      entityRef: { entityType: "conversation", entityId: targetConvId },
      payload: {
        storeId,
        conversationId: targetConvId,
        messageId,
        body: { emoji },
        impersonationSessionId,
      },
    })
    if (outcome.status === "rejected") {
      if (previous) {
        syncConversationMessageInCache({
          queryClient,
          scope: merchantScope,
          message: previous,
          conversation: null,
        })
      }
      toast.warning(outcome.failure.message)
    }
  }

  const handleChangeStatus = async (status: ConversationStatus) => {
    if (!effectiveSelectedConvId || !canReply || updatingStatus) return
    setUpdatingStatus(true)
    try {
      const outcome = await sync.runMutation({
        kind: "inbox.patch_conversation",
        label: `Mark conversation as ${status}`,
        dedupeKey: `inbox.status:${storeId}:${effectiveSelectedConvId}`,
        dedupeMode: "replace",
        critical: false,
        entityRef: {
          entityType: "conversation",
          entityId: effectiveSelectedConvId,
        },
        payload: {
          storeId,
          conversationId: effectiveSelectedConvId,
          body: { status },
          impersonationSessionId,
        },
      })
      if (outcome.status === "rejected") {
        toast.warning(outcome.failure.message)
        return
      }
      if (outcome.status === "queued") {
        toast.info(`Queued status update (${status})`)
        return
      }
      toast.success(`Marked conversation as ${status}`)
    } finally {
      setUpdatingStatus(false)
    }
  }

  const handleToggleArchive = async (archived: boolean) => {
    if (!effectiveSelectedConvId || !canReply || archiving) return
    setArchiving(true)
    try {
      const outcome = await sync.runMutation({
        kind: "inbox.patch_conversation",
        label: archived ? "Archive conversation" : "Unarchive conversation",
        dedupeKey: `inbox.archive:${storeId}:${effectiveSelectedConvId}`,
        dedupeMode: "replace",
        critical: false,
        entityRef: {
          entityType: "conversation",
          entityId: effectiveSelectedConvId,
        },
        payload: {
          storeId,
          conversationId: effectiveSelectedConvId,
          body: { archived },
          impersonationSessionId,
        },
      })
      if (outcome.status === "rejected") {
        toast.warning(outcome.failure.message)
        return
      }
      if (outcome.status === "queued") {
        toast.info(
          archived
            ? locale === "km"
              ? "បានដាក់ក្នុងជួររក្សាទុក"
              : "Queued archive update"
            : locale === "km"
              ? "បានដាក់ក្នុងជួរស្តារការសន្ទនា"
              : "Queued unarchive update"
        )
        return
      }
      toast.success(
        archived
          ? locale === "km"
            ? "បានរក្សាទុកការសន្ទនា"
            : "Conversation archived"
          : locale === "km"
            ? "បានស្តារការសន្ទនាទៅប្រអប់សារ"
            : "Conversation moved back to inbox"
      )
      if (archived && statusFilter !== "archived" && !isDesktopMd) {
        setMobileView("list")
      }
    } finally {
      setArchiving(false)
    }
  }

  const handleToggleAutomation = async (pause: boolean) => {
    if (!effectiveSelectedConvId || !canReply || togglingHandover) return
    setTogglingHandover(true)
    try {
      const outcome = await sync.runMutation({
        kind: "inbox.patch_conversation",
        label: pause ? "Pause bot auto-replies" : "Resume bot auto-replies",
        dedupeKey: `inbox.automation:${storeId}:${effectiveSelectedConvId}`,
        dedupeMode: "replace",
        critical: false,
        entityRef: {
          entityType: "conversation",
          entityId: effectiveSelectedConvId,
        },
        payload: {
          storeId,
          conversationId: effectiveSelectedConvId,
          body: { automationPaused: pause },
          impersonationSessionId,
        },
      })
      if (outcome.status === "rejected") {
        toast.warning(outcome.failure.message)
        return
      }
      if (outcome.status === "queued") {
        toast.info("Bot handover change queued offline")
        return
      }
      toast.success(
        pause ? "Bot paused for human handover" : "Bot auto-replies resumed"
      )
    } finally {
      setTogglingHandover(false)
    }
  }

  const handleCancelDraft = async (draftId: string) => {
    if (!effectiveSelectedConvId || !canReply || cancellingDraftId) return
    setCancellingDraftId(draftId)
    try {
      const res = await runServerAction(() =>
        cancelOrderDraft(storeId, draftId, impersonationSessionId)
      )
      if (!res.ok) {
        toast.warning(res.message)
        return
      }
      updateOrderDraftInCache({
        queryClient,
        scope: merchantScope,
        draft: res.data,
      })
      toast.success("Order draft cancelled")
    } finally {
      setCancellingDraftId(null)
    }
  }

  const handleCheckPaymentRequest = async (paymentRequestId: string) => {
    if (!canViewInbox || checkingPaymentRequestId) return
    setCheckingPaymentRequestId(paymentRequestId)
    try {
      const res = await runServerAction(() =>
        checkStorePaymentRequest(
          storeId,
          paymentRequestId,
          impersonationSessionId
        )
      )
      if (!res.ok) {
        toast.warning(res.message)
        return
      }
      const updated = res.data.paymentRequest
      upsertPaymentRequestInCache({
        queryClient,
        scope: merchantScope,
        paymentRequest: updated,
      })
      if (updated.status === "verified") {
        toast.success("Bakong payment verified")
      } else if (updated.status === "review_required") {
        toast.warning("Payment flagged for manual review")
      } else {
        toast.info("Payment is still pending")
      }
    } finally {
      setCheckingPaymentRequestId(null)
    }
  }

  const syncConversationMessageResult = React.useCallback(
    (result: {
      message: InboxMessage | null
      conversation: InboxConversation | null
    }) => {
      syncConversationMessageInCache({
        queryClient,
        scope: merchantScope,
        message: result.message,
        conversation: result.conversation,
      })
    },
    [merchantScope, queryClient]
  )

  const refreshSelectedCustomerContext = React.useCallback(
    async (convId: string) => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.conversationDetail(merchantScope, convId),
      })
    },
    [merchantScope, queryClient]
  )

  React.useEffect(() => {
    if (activeTab !== "conversations") return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "i"
      ) {
        event.preventDefault()
        setRightPaneOverride(!rightPaneOpen)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [activeTab, rightPaneOpen])

  const activeCustomerContext = React.useMemo(
    () =>
      detailQuery.data
        ? {
            orders: detailQuery.data.customerOrders,
            stats: detailQuery.data.customerStats,
          }
        : undefined,
    [detailQuery.data]
  )
  const activeDrafts = React.useMemo(
    () => (draftsQuery.data ?? []).filter((draft) => draft.status === "draft"),
    [draftsQuery.data]
  )
  const actionablePaymentCount = React.useMemo(
    () => countActionablePaymentRequests(paymentRequests),
    [paymentRequests]
  )
  const khqrAvailable = hasPaymentQr(activeStore)

  if (!canViewInbox) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          figure="no-files"
          size="page"
          title={
            locale === "km"
              ? "ប្រអប់សារត្រូវបានលាក់សម្រាប់អ្នកកែកាតាឡុក"
              : "Inbox is hidden for catalog editors"
          }
          description={
            locale === "km"
              ? "ប្តូរទៅម្ចាស់ហាង អ្នកគ្រប់គ្រង អ្នកគិតលុយ ឬអ្នកដឹកជញ្ជូន ដើម្បីមើល និងឆ្លើយសារអតិថិជន។"
              : "Switch to owner, manager, cashier, or fulfillment to view and reply to customer chats."
          }
          actions={
            <ButtonNextLink size="small" href="/dashboard/products">
              {locale === "km" ? "បើកកាតាឡុក" : "Open catalog"}
            </ButtonNextLink>
          }
        />
      </div>
    )
  }

  if (channelsLoading && !activeStore.botConnected) {
    return <DashboardRouteSkeleton label="Loading inbox" />
  }

  if (!hasConnectedChannel) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          figure="no-prompts"
          size="page"
          title={
            locale === "km"
              ? "ភ្ជាប់ប៉ុស្តិ៍ដើម្បីចាប់ផ្តើមជជែក"
              : "Connect a channel to start chatting"
          }
          description={
            locale === "km"
              ? "ពេលបូត Telegram ឬទំព័រ Facebook របស់អ្នកត្រូវបានភ្ជាប់ សារ រូបភាព និងសំណួរអំពីការបញ្ជាទិញពីអតិថិជននឹងមកដល់ទីនេះភ្លាមៗ។"
              : "Once your Telegram bot or Facebook Page is linked, customer messages, photos, and order questions arrive here in real time."
          }
          actions={
            <ButtonNextLink
              size="small"
              href="/dashboard/settings?tab=channels"
            >
              {locale === "km" ? "ភ្ជាប់ប៉ុស្តិ៍" : "Connect a channel"}
            </ButtonNextLink>
          }
        />
      </div>
    )
  }

  const renderRightWorkspace = (resizable: boolean) => (
    <InboxRightWorkspace
      resizable={resizable}
      open={rightPaneOpen}
      activeTab={rightPaneTab}
      onOpenChange={(nextOpen) => setRightPaneOverride(nextOpen)}
      onTabChange={setRightPaneTab}
      storeId={storeId}
      storeName={activeStore.name}
      storeCurrency={activeStore.currency}
      locale={locale}
      impersonationSessionId={impersonationSessionId}
      canReply={canReply}
      khqrAvailable={khqrAvailable}
      conversation={selectedConversation}
      activeDrafts={activeDrafts}
      selectedDraftId={
        effectiveSelectedConvId
          ? (selectedDraftByConv[effectiveSelectedConvId] ?? null)
          : null
      }
      lines={
        effectiveSelectedConvId
          ? (draftLinesByConv[effectiveSelectedConvId] ?? [])
          : []
      }
      onLinesChange={(updater) => {
        if (!effectiveSelectedConvId) return
        setDraftLinesByConv((prev) => {
          const cur = prev[effectiveSelectedConvId] ?? []
          const next = typeof updater === "function" ? updater(cur) : updater
          return { ...prev, [effectiveSelectedConvId]: next }
        })
      }}
      orderForms={orderForms}
      onSelectDraft={(draft) => {
        if (!effectiveSelectedConvId) return
        openOrder(effectiveSelectedConvId, draft)
      }}
      onRequestOrder={(draft) => {
        if (!effectiveSelectedConvId) return
        requestOrder(effectiveSelectedConvId, draft, activeDrafts)
      }}
      customerOrders={activeCustomerContext?.orders ?? []}
      customerStats={activeCustomerContext?.stats ?? null}
      customerContextLoading={detailQuery.loading}
      deliveryZones={deliveryZones}
      deliveryBundle={deliverySettingsQuery.data ?? null}
      onRefreshDeliverySettings={() => {
        void deliverySettingsQuery.refresh()
        void zonesQuery.refresh()
      }}
      storeProducts={products}
      onSendSummaryMessage={(text) => handleSend(text)}
      onDraftSaved={(draft) => {
        upsertOrderDraftInCache({
          queryClient,
          scope: merchantScope,
          draft,
        })
        openDraftLines(draft.conversationId, draft)
      }}
      onDraftCancelled={(draft) => {
        updateOrderDraftInCache({
          queryClient,
          scope: merchantScope,
          draft,
        })
      }}
      onDraftConfirmed={(result) => {
        updateOrderDraftInCache({
          queryClient,
          scope: merchantScope,
          draft: result.draft,
        })
        if (result.paymentRequestResult) {
          const prRes = result.paymentRequestResult
          upsertPaymentRequestInCache({
            queryClient,
            scope: merchantScope,
            paymentRequest: prRes.paymentRequest,
          })
          syncConversationMessageResult(prRes)
        }
        void queryClient.invalidateQueries({
          queryKey: queryKeys.orders(merchantScope),
        })
        void refreshSelectedCustomerContext(result.draft.conversationId)
      }}
    />
  )

  return (
    <>
      <Tabs
        selectedKey={activeTab}
        className="flex h-[calc(100dvh-7.25rem)] min-h-0 w-full flex-col gap-0 overflow-hidden md:h-[calc(100dvh-3.25rem)]"
        onSelectionChange={(next) => handleTabChange(next as InboxTab)}
      >
        <div className="flex min-h-11 shrink-0 items-end justify-between gap-2 border-b border-separator-border bg-background-full px-3 sm:px-4">
          {/* The tab strip is full width, so it needs a box that can shrink. */}
          <div className="min-w-0 flex-1">
            <TabList aria-label="Inbox sections" className="border-b-0">
              <Tab id="conversations">
                <span>{locale === "km" ? "ការសន្ទនា" : "Conversations"}</span>
                {listMeta.unreadTotal > 0 ? (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-status-blue-background px-1.5 py-0.5 text-caption-1-medium text-accent-600 tabular-nums">
                    {listMeta.unreadTotal > 99 ? "99+" : listMeta.unreadTotal}
                  </span>
                ) : null}
              </Tab>
              <Tab id="payments">
                <span>{locale === "km" ? "ការទូទាត់" : "Payments"}</span>
                {actionablePaymentCount > 0 ? (
                  <Chip
                    variant="caption"
                    color="yellow"
                    className="min-w-5 tabular-nums"
                  >
                    {actionablePaymentCount > 99
                      ? "99+"
                      : String(actionablePaymentCount)}
                  </Chip>
                ) : null}
              </Tab>
            </TabList>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 py-1.5">
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiChat3Line}
              type="button"
              aria-label={locale === "km" ? "ចម្លើយរហ័ស" : "Quick replies"}
              onClick={() => setQuickRepliesOpen(true)}
              className="max-sm:size-8 max-sm:ps-0 max-sm:pe-0"
            >
              <span className="hidden sm:inline">
                {locale === "km" ? "ចម្លើយរហ័ស" : "Quick replies"}
              </span>
            </Button>
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiQrCodeLine}
              type="button"
              aria-label={locale === "km" ? "តំណហាង" : "Entry kit"}
              onClick={() => setEntryKitOpen(true)}
              className="max-sm:size-8 max-sm:ps-0 max-sm:pe-0"
            >
              <span className="hidden sm:inline">
                {locale === "km" ? "តំណហាង" : "Entry kit"}
              </span>
            </Button>
          </div>
        </div>

        <TabPanel
          id="payments"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background-full"
        >
          <PaymentsInboxPanel
            storeId={storeId}
            requests={paymentRequests}
            totalsByCurrency={paymentTotals}
            loading={paymentsLoading}
            refreshing={paymentsRefreshing}
            error={paymentsError}
            hasMore={paymentRequestsQuery.hasMore}
            loadingMore={paymentsLoadingMore}
            statusFilter={paymentStatusFilter}
            currencyFilter={paymentCurrencyFilter}
            canVerifyPayment={canVerifyPayment}
            canCheckPayment={canViewInbox}
            locale={locale}
            impersonationSessionId={impersonationSessionId}
            onStatusFilterChange={setPaymentStatusFilter}
            onCurrencyFilterChange={setPaymentCurrencyFilter}
            onRefresh={() => void paymentRequestsQuery.refresh()}
            onLoadMore={() => void handleLoadMorePayments()}
            onOpenConversation={(convId) => {
              setSelectedConvId(convId)
              setMobileView("thread")
              handleTabChange("conversations")
            }}
            onPaymentUpdated={(updated) => {
              upsertPaymentRequestInCache({
                queryClient,
                scope: merchantScope,
                paymentRequest: updated,
              })
            }}
          />
        </TabPanel>

        <TabPanel
          id="conversations"
          className="flex min-h-0 flex-1 overflow-hidden"
        >
          <ResizablePanelGroup
            id="inbox-workspace-panels"
            groupRef={inboxPanelsRef}
            orientation="horizontal"
            disabled={!isDesktopMd}
            onLayoutChanged={handleInboxLayoutChanged}
            className={cx(
              "min-w-0 flex-1",
              mobileView === "list"
                ? "max-md:[&>#inbox-list]:flex-1! max-md:[&>#inbox-thread]:hidden!"
                : "max-md:[&>#inbox-list]:hidden! max-md:[&>#inbox-thread]:flex-1!"
            )}
          >
            <ResizablePanel
              id="inbox-list"
              defaultSize="288px"
              minSize={isDesktopMd ? 240 : 0}
              maxSize={
                isDesktopMd
                  ? hasResizableRightPane
                    ? "40%"
                    : "50%"
                  : undefined
              }
              groupResizeBehavior="preserve-pixel-size"
              className="flex min-h-0 flex-col overflow-hidden"
            >
              <ConversationList
                conversations={conversations}
                connections={channelConnections}
                selectedId={effectiveSelectedConvId}
                statusFilter={statusFilter}
                channelFilter={channelFilter}
                search={searchInput}
                loading={listLoading}
                loadingMore={loadingMoreConvs}
                hasMore={listMeta.hasMore}
                error={listError}
                locale={locale}
                onStatusFilterChange={setStatusFilter}
                onChannelFilterChange={setChannelFilter}
                onSearchChange={setSearchInput}
                onSelectConversation={(convId) => {
                  setSelectedConvId(convId)
                  setMobileView("thread")
                }}
                onLoadMore={() => void handleLoadMoreConversations()}
                onRetry={() => void conversationsQuery.refresh()}
                onOpenEntryKit={() => setEntryKitOpen(true)}
              />
            </ResizablePanel>

            <ResizableHandle
              withHandle
              aria-label={
                locale === "km"
                  ? "ប្តូរទំហំបញ្ជីការសន្ទនា"
                  : "Resize conversation list"
              }
              className="hidden md:flex"
            />

            <ResizablePanel
              id="inbox-thread"
              minSize={isDesktopMd ? 260 : 0}
              className="flex min-h-0 min-w-0 flex-col overflow-hidden md:p-2"
            >
              <MessageThread
                key={selectedConversation?.id ?? "none"}
                storeId={storeId}
                impersonationSessionId={impersonationSessionId}
                aiAutoReplyConfig={aiAutoReplyConfig}
                conversation={selectedConversation}
                messages={activeMessages}
                activeDrafts={activeDrafts}
                paymentRequests={paymentRequests}
                storeProducts={products}
                customerOrders={activeCustomerContext?.orders ?? []}
                unreadAfterSeq={
                  effectiveSelectedConvId
                    ? (unreadDividerByConv[effectiveSelectedConvId] ?? null)
                    : null
                }
                messagesLoading={messagesQuery.loading}
                loadingOlder={messagesQuery.loadingOlder}
                hasMoreOlder={messagesQuery.hasMoreOlder}
                sending={false}
                draftingAi={
                  draftingConvId !== null &&
                  draftingConvId === effectiveSelectedConvId
                }
                togglingHandover={togglingHandover}
                updatingStatus={updatingStatus}
                archiving={archiving}
                uploadingAttachment={uploadingAttachment}
                retryingMessageId={retryingMessageId}
                cancellingDraftId={cancellingDraftId}
                checkingPaymentRequestId={checkingPaymentRequestId}
                canReply={canReply}
                canManageChannels={canManageChannels}
                canCheckPayment={canViewInbox}
                khqrAvailable={khqrAvailable}
                locale={locale}
                quickReplies={quickReplies}
                draftText={draftText}
                pendingAttachment={pendingAttachment}
                onDraftTextChange={setDraftText}
                onBackMobile={() => setMobileView("list")}
                detailsPanelOpen={rightPaneOpen}
                onToggleDetailsPanel={() =>
                  setRightPaneOverride(!rightPaneOpen)
                }
                onOpenQuickRepliesDialog={() => setQuickRepliesOpen(true)}
                onOpenProductPicker={
                  canReply
                    ? (initialSearch) => {
                        setProductPickerInitialSearch(initialSearch)
                        setProductPickerOpen(true)
                      }
                    : undefined
                }
                onAddProductToOrder={
                  canReply
                    ? (productId) => {
                        if (!effectiveSelectedConvId) return
                        const storeProd = products.find(
                          (p) => p.id === productId
                        )
                        if (storeProd) {
                          const inboxProd = productRecordToInboxProduct(
                            storeProd,
                            activeStore.currency
                          )
                          const firstVar =
                            inboxProd.variants.find(
                              (v) => v.availableQty > 0
                            ) ?? inboxProd.variants[0]
                          if (firstVar) {
                            setDraftLinesByConv((prev) => {
                              const current =
                                prev[effectiveSelectedConvId] ?? []
                              const res = addVariantToDraftLines(
                                current,
                                inboxProd,
                                firstVar,
                                activeStore.currency
                              )
                              if (res.error) {
                                toast.warning(res.error)
                              }
                              return {
                                ...prev,
                                [effectiveSelectedConvId]: res.lines,
                              }
                            })
                          }
                        }
                        setRightPaneTab("order")
                        setRightPaneOverride(true)
                      }
                    : undefined
                }
                onOpenPaymentRequest={
                  canReply
                    ? (prefill) => {
                        setPaymentRequestPrefill(prefill ?? null)
                        setPaymentRequestOpen(true)
                      }
                    : undefined
                }
                onConfirmDraft={
                  canReply
                    ? (draft) => {
                        if (!effectiveSelectedConvId) return
                        requestOrder(
                          effectiveSelectedConvId,
                          draft,
                          activeDrafts
                        )
                        setRightPaneTab("order")
                        setRightPaneOverride(true)
                      }
                    : undefined
                }
                onCancelDraft={
                  canReply
                    ? (draftId) => void handleCancelDraft(draftId)
                    : undefined
                }
                onCheckPaymentRequest={
                  canViewInbox
                    ? (paymentRequestId) =>
                        void handleCheckPaymentRequest(paymentRequestId)
                    : undefined
                }
                onLoadOlder={() => void handleLoadOlderMessages()}
                onChangeStatus={(status) => void handleChangeStatus(status)}
                onToggleArchive={(archived) =>
                  void handleToggleArchive(archived)
                }
                onToggleAutomation={(pause) =>
                  void handleToggleAutomation(pause)
                }
                onUploadAttachment={(payload) =>
                  void handleUploadAttachment(payload)
                }
                onClearPendingAttachment={() => setPendingAttachment(null)}
                onUploadError={(message) => toast.warning(message)}
                onSend={(bodyOverride, options) =>
                  handleSend(bodyOverride, options)
                }
                onDraftAiReply={
                  canReply ? () => handleDraftAiReply() : undefined
                }
                onRetryMessage={(messageId, confirmDuplicate) =>
                  void handleRetryMessage(messageId, confirmDuplicate)
                }
                onReactMessage={
                  canReply
                    ? (messageId, emoji) =>
                        void handleReactMessage(messageId, emoji)
                    : undefined
                }
              />
            </ResizablePanel>

            {hasResizableRightPane ? (
              <>
                <ResizableHandle
                  withHandle
                  aria-label={
                    locale === "km"
                      ? "ប្តូរទំហំបន្ទះបញ្ជាទិញ និងអតិថិជន"
                      : "Resize order and customer panel"
                  }
                  className="flex"
                />
                <ResizablePanel
                  id="inbox-right-pane"
                  defaultSize="384px"
                  minSize={320}
                  maxSize="45%"
                  groupResizeBehavior="preserve-pixel-size"
                  className="flex min-h-0 flex-col overflow-hidden"
                >
                  {renderRightWorkspace(true)}
                </ResizablePanel>
              </>
            ) : null}
          </ResizablePanelGroup>

          {!hasResizableRightPane ? renderRightWorkspace(false) : null}
        </TabPanel>
      </Tabs>

      <ConfirmModal
        variant="danger"
        isOpen={discardFor !== null}
        onOpenChange={(open) => {
          if (!open) setDiscardFor(null)
        }}
        title={
          discardFor?.editingDraft
            ? locale === "km"
              ? "បោះបង់ការកែប្រែ?"
              : "Discard your changes?"
            : locale === "km"
              ? "សម្អាតការបញ្ជាទិញនេះ?"
              : "Clear this order?"
        }
        description={
          discardFor?.editingDraft
            ? locale === "km"
              ? "ការកែប្រែលើព្រាងនេះមិនទាន់បានរក្សាទុកទេ។"
              : "Your changes to this draft haven’t been saved."
            : locale === "km"
              ? "ការបញ្ជាទិញនេះមិនទាន់បានរក្សាទុកជាព្រាងទេ។"
              : "This order hasn’t been saved as a draft."
        }
        confirmLabel={
          discardFor?.editingDraft
            ? locale === "km"
              ? "បោះបង់ការកែប្រែ"
              : "Discard changes"
            : locale === "km"
              ? "សម្អាត"
              : "Clear order"
        }
        cancelLabel={locale === "km" ? "បន្តកែ" : "Keep editing"}
        onConfirm={() => {
          if (discardFor) openOrder(discardFor.conversationId, discardFor.next)
          setDiscardFor(null)
        }}
      />

      <EntryKitDialog
        open={entryKitOpen}
        onOpenChange={setEntryKitOpen}
        storeId={storeId}
        storeName={activeStore.name}
        locale={locale}
        impersonationSessionId={impersonationSessionId}
      />

      <QuickRepliesDialog
        open={quickRepliesOpen}
        onOpenChange={setQuickRepliesOpen}
        storeId={storeId}
        locale={locale}
        canManage={canReply}
        quickReplies={quickReplies}
        onQuickRepliesChange={(next) => {
          queryClient.setQueryData(queryKeys.quickReplies(merchantScope), next)
        }}
        impersonationSessionId={impersonationSessionId}
      />

      <ProductPickerDialog
        open={productPickerOpen}
        onOpenChange={(nextOpen) => {
          setProductPickerOpen(nextOpen)
          if (!nextOpen) setProductPickerInitialSearch(undefined)
        }}
        storeId={storeId}
        conversationId={effectiveSelectedConvId}
        locale={locale}
        impersonationSessionId={impersonationSessionId}
        initialSearch={productPickerInitialSearch}
        onProductCardSent={(result) => syncConversationMessageResult(result)}
      />

      <PaymentRequestDialog
        open={paymentRequestOpen}
        onOpenChange={(nextOpen) => {
          setPaymentRequestOpen(nextOpen)
          if (!nextOpen) setPaymentRequestPrefill(null)
        }}
        storeId={storeId}
        conversationId={effectiveSelectedConvId}
        storeCurrency={activeStore.currency}
        orders={activeCustomerContext?.orders ?? []}
        locale={locale}
        impersonationSessionId={impersonationSessionId}
        initialAmount={paymentRequestPrefill?.amount}
        initialNote={paymentRequestPrefill?.note}
        initialCurrency={paymentRequestPrefill?.currency}
        onCreated={(result) => {
          upsertPaymentRequestInCache({
            queryClient,
            scope: merchantScope,
            paymentRequest: result.paymentRequest,
          })
          syncConversationMessageResult(result)
        }}
      />
    </>
  )
}
