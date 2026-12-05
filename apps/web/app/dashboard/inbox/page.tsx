"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  formatMinor,
  type ConversationStatus,
  type Currency,
  type InboxConversation,
  type InboxConversationItem,
  type InboxConversationListMeta,
  type InboxMessage,
  type InboxMessageListMeta,
  type PaymentRequest,
  type PaymentRequestListMeta,
} from "@hangbong/contracts"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { toast } from "@workspace/ui/components/ui/toast"
import { DashboardRouteSkeleton } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  ConversationList,
  type ConversationChannelFilter,
  type ConversationStatusFilter,
} from "@/components/inbox/conversation-list"
import { EntryKitDialog } from "@/components/inbox/entry-kit-dialog"
import { FaqRulesDialog } from "@/components/inbox/faq-rules-dialog"
import {
  InboxRightWorkspace,
  productRecordToInboxProduct,
  useIsDesktopXl,
  type RightPaneTab,
} from "@/components/inbox/inbox-order-panel"
import { InboxGovernanceSheet } from "@/components/inbox/inbox-governance-sheet"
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
  markConversationRead,
  patchConversation,
  retryInboxMessage,
  sendInboxMessage,
  uploadInboxAttachment,
} from "@/lib/api/inbox"
import { countActionablePaymentRequests } from "@/lib/chat-commerce-state"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  createOptimisticOutboundMessage,
  hasActiveChannelConnection,
} from "@/lib/inbox-state"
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
import { useStaticMvp } from "@/lib/static-mvp-store"
import { cn } from "@/lib/utils"

type InboxTab = "conversations" | "payments"

export default function InboxPage() {
  const { activeStore } = useHangBong()
  return (
    <React.Suspense fallback={<DashboardRouteSkeleton label="Loading inbox" />}>
      <InboxWorkspace key={activeStore.id} />
    </React.Suspense>
  )
}

function InboxWorkspace() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const impersonation = useImpersonationSession()
  const impersonationSessionId = impersonation?.id
  const { activeStore, role, locale, currency, products, setInboxUnreadCount } =
    useHangBong()
  const { assignments, internalNotes } = useStaticMvp()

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

  const activeTab: InboxTab =
    searchParams.get("tab") === "payments" ? "payments" : "conversations"

  const handleTabChange = React.useCallback(
    (next: InboxTab) => {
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
    [router, searchParams]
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
    status: statusFilter === "all" ? undefined : statusFilter,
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

  const [selectedConvId, setSelectedConvId] = React.useState<string | null>(
    null
  )
  const effectiveSelectedConvId = React.useMemo(() => {
    if (selectedConvId && conversations.some((c) => c.id === selectedConvId)) {
      return selectedConvId
    }
    return conversations[0]?.id ?? null
  }, [conversations, selectedConvId])

  const [mobileView, setMobileView] = React.useState<"list" | "thread">("list")
  const isDesktopXl = useIsDesktopXl()
  const [rightPaneOverride, setRightPaneOverride] = React.useState<
    boolean | null
  >(null)
  const rightPaneOpen = rightPaneOverride ?? isDesktopXl
  const [rightPaneTab, setRightPaneTab] = React.useState<RightPaneTab>("order")
  const [selectedDraftByConv, setSelectedDraftByConv] = React.useState<
    Record<string, string | null>
  >({})
  const [draftLinesByConv, setDraftLinesByConv] = React.useState<
    Record<string, DraftOrderLine[]>
  >({})
  const [entryKitOpen, setEntryKitOpen] = React.useState(false)
  const [quickRepliesOpen, setQuickRepliesOpen] = React.useState(false)
  const [faqRulesOpen, setFaqRulesOpen] = React.useState(false)
  const [governanceSheetOpen, setGovernanceSheetOpen] = React.useState(false)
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
  const [togglingHandover, setTogglingHandover] = React.useState(false)
  const [updatingStatus, setUpdatingStatus] = React.useState(false)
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
          setUnreadDividerByConv((prev) =>
            prev[effectiveSelectedConvId] !== undefined
              ? prev
              : { ...prev, [effectiveSelectedConvId]: dividerSeq }
          )
        }
        void markReadAndSync(
          effectiveSelectedConvId,
          detail.conversation.lastMessageSeq
        )
      }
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
        toast.success({
          id: `payment-verified:${outcome.paymentVerified.id}`,
          heading: "Payment verified",
          description: `${outcome.paymentVerified.title} (${formatMinor(
            outcome.paymentVerified.amountMinor,
            outcome.paymentVerified.currency
          )})`,
        })
      }
      if (outcome.paymentNeedsReview) {
        toast.warning({
          id: `payment-review:${outcome.paymentNeedsReview.id}`,
          heading: "Payment needs review",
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
        toast.warning({ heading: res.message })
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

  const handleSend = async (bodyOverride?: string): Promise<boolean> => {
    if (!effectiveSelectedConvId || !canReply) return false
    const targetConvId = effectiveSelectedConvId
    const rawDraft = bodyOverride ?? draftText
    const trimmed = rawDraft.trim()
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

    if (bodyOverride === undefined) {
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

    const res = await runServerAction(() =>
      sendInboxMessage(
        storeId,
        targetConvId,
        {
          type: msgType,
          body: trimmed || undefined,
          attachmentIds: attachmentSnapshot
            ? [attachmentSnapshot.id]
            : undefined,
          clientMessageId,
        },
        impersonationSessionId,
        clientMessageId
      )
    )

    if (!res.ok) {
      rollbackOptimisticInboxMessage({
        queryClient,
        scope: merchantScope,
        conversationId: targetConvId,
        clientMessageId,
      })
      if (bodyOverride === undefined) {
        setDraftText((prev) => (prev.length === 0 ? rawDraft : prev))
      }
      if (attachmentSnapshot) {
        setPendingAttachment((prev) => prev ?? attachmentSnapshot)
      }
      toast.warning({ heading: res.message })
      return false
    }

    syncConversationMessageInCache({
      queryClient,
      scope: merchantScope,
      message: res.data.message,
      conversation: res.data.conversation,
    })
    return true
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
        toast.warning({ heading: res.message })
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

  const handleChangeStatus = async (status: ConversationStatus) => {
    if (!effectiveSelectedConvId || !canReply || updatingStatus) return
    setUpdatingStatus(true)
    try {
      const res = await runServerAction(() =>
        patchConversation(
          storeId,
          effectiveSelectedConvId,
          { status },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      syncConversationMessageInCache({
        queryClient,
        scope: merchantScope,
        message: null,
        conversation: res.data,
      })
      toast.success({ heading: `Marked conversation as ${status}` })
    } finally {
      setUpdatingStatus(false)
    }
  }

  const handleToggleAutomation = async (pause: boolean) => {
    if (!effectiveSelectedConvId || !canReply || togglingHandover) return
    setTogglingHandover(true)
    try {
      const res = await runServerAction(() =>
        patchConversation(
          storeId,
          effectiveSelectedConvId,
          { automationPaused: pause },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      syncConversationMessageInCache({
        queryClient,
        scope: merchantScope,
        message: null,
        conversation: res.data,
      })
      toast.success({
        heading: pause
          ? "Bot paused for human handover"
          : "Bot auto-replies resumed",
      })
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
        toast.warning({ heading: res.message })
        return
      }
      updateOrderDraftInCache({
        queryClient,
        scope: merchantScope,
        draft: res.data,
      })
      toast.success({ heading: "Order draft cancelled" })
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
        toast.warning({ heading: res.message })
        return
      }
      const updated = res.data.paymentRequest
      upsertPaymentRequestInCache({
        queryClient,
        scope: merchantScope,
        paymentRequest: updated,
      })
      if (updated.status === "verified") {
        toast.success({ heading: "Bakong payment verified" })
      } else if (updated.status === "review_required") {
        toast.warning({ heading: "Payment flagged for manual review" })
      } else {
        toast.info({ heading: "Payment is still pending" })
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
        if (!rightPaneOpen || rightPaneTab !== "customer") {
          setRightPaneTab("customer")
          setRightPaneOverride(true)
        } else {
          setRightPaneOverride(false)
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [activeTab, rightPaneOpen, rightPaneTab])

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
    () =>
      (draftsQuery.data ?? []).filter((draft) => draft.status === "draft"),
    [draftsQuery.data]
  )
  const activeAssignee = effectiveSelectedConvId
    ? (assignments[`conv:${effectiveSelectedConvId}`] ?? "")
    : ""
  const activeNotesCount = React.useMemo(
    () =>
      effectiveSelectedConvId
        ? internalNotes.filter(
            (note) =>
              note.entityType === "conversation" &&
              note.entityId === effectiveSelectedConvId
          ).length
        : 0,
    [effectiveSelectedConvId, internalNotes]
  )
  const actionablePaymentCount = React.useMemo(
    () => countActionablePaymentRequests(paymentRequests),
    [paymentRequests]
  )
  const khqrAvailable =
    activeStore.paymentMode === "static_qr"
      ? Boolean(activeStore.staticQrImageUrl?.trim())
      : activeStore.bakongAccountId.trim().length > 0

  if (!canViewInbox) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          icon="lock"
          title="Inbox is hidden for catalog editors"
          description="Switch to owner, manager, cashier, or fulfillment to view and reply to customer chats."
          action={
            <Button mode="primary" href="/dashboard/products">
              Open catalog
            </Button>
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
          size="page"
          icon="bot"
          title="Connect a channel to start chatting"
          description="Once your Telegram bot or Facebook Page is linked, customer messages, photos, and order questions arrive here in real time."
          action={
            <Button
              mode="primary"
              href="/dashboard/settings?tab=channels"
            >
              Connect a channel
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <>
      <div className="flex h-[calc(100dvh-7.25rem)] min-h-0 w-full flex-col overflow-hidden md:h-[calc(100svh-4.25rem)]">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border-gray bg-bg-primary px-4">
          <Tabs.Root
            value={activeTab}
            onValueChange={(next) => handleTabChange(next as InboxTab)}
          >
            <Tabs.List aria-label="Inbox sections" className="gap-5 pb-px">
              <Tabs.Trigger
                value="conversations"
                className={cn("h-10", locale === "km" && "leading-relaxed")}
              >
                {locale === "km" ? "ការសន្ទនា" : "Conversations"}
              </Tabs.Trigger>
              <Tabs.Trigger
                value="payments"
                className={cn("h-10 gap-2", locale === "km" && "leading-relaxed")}
              >
                <span>{locale === "km" ? "ការទូទាត់" : "Payments"}</span>
                {actionablePaymentCount > 0 ? (
                  <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-amber-muted-fill px-1.5 py-0.5 text-body-micro-medium text-amber-emphasis tabular-nums">
                    {actionablePaymentCount > 99 ? "99+" : actionablePaymentCount}
                  </span>
                ) : null}
              </Tabs.Trigger>
            </Tabs.List>
          </Tabs.Root>

          <div className="flex items-center gap-2 py-1.5">
            <Button
              type="button"
              mode="secondary"
              size="small"
              onClick={() => setFaqRulesOpen(true)}
            >
              FAQ rules
            </Button>
            {activeTab === "conversations" && selectedConversation ? (
              <Button
                type="button"
                mode="secondary"
                size="small"
                onClick={() => setGovernanceSheetOpen(true)}
                className="gap-1.5"
              >
                <span>Assign & notes</span>
                {activeAssignee ? (
                  <Badge
                    title={activeAssignee}
                    type="blue"
                    size="micro"
                  />
                ) : null}
                {activeNotesCount > 0 ? (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-bg-tertiary px-1 text-body-micro-medium text-text-secondary tabular-nums">
                    {activeNotesCount}
                  </span>
                ) : null}
              </Button>
            ) : null}
          </div>
        </div>

        {activeTab === "payments" ? (
          <div className="min-h-0 flex-1 overflow-y-auto bg-bg-base">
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
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <div
              className={cn(
                "h-full min-h-0 w-full shrink-0 border-border-gray md:w-80 md:border-r",
                mobileView === "list" ? "block" : "hidden md:block"
              )}
            >
              <ConversationList
                conversations={conversations}
                connections={channelConnections}
                selectedId={effectiveSelectedConvId}
                statusFilter={statusFilter}
                channelFilter={channelFilter}
                search={searchInput}
                unreadTotal={listMeta.unreadTotal}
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
            </div>

            <div
              className={cn(
                "h-full min-h-0 min-w-0 flex-1",
                mobileView === "thread" ? "flex" : "hidden md:flex"
              )}
            >
              <MessageThread
                key={selectedConversation?.id ?? "none"}
                storeId={storeId}
                impersonationSessionId={impersonationSessionId}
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
                togglingHandover={togglingHandover}
                updatingStatus={updatingStatus}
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
                customerSheetOpen={rightPaneOpen && rightPaneTab === "customer"}
                onOpenCustomerSheet={() => {
                  if (rightPaneOpen && rightPaneTab === "customer") {
                    setRightPaneOverride(false)
                  } else {
                    setRightPaneTab("customer")
                    setRightPaneOverride(true)
                  }
                }}
                onOpenQuickRepliesDialog={() => setQuickRepliesOpen(true)}
                onOpenProductPicker={
                  canReply
                    ? (initialSearch) => {
                        setProductPickerInitialSearch(initialSearch)
                        setProductPickerOpen(true)
                      }
                    : undefined
                }
                onOpenOrderDraft={
                  canReply
                    ? () => {
                        if (rightPaneOpen && rightPaneTab === "order") {
                          setRightPaneOverride(false)
                        } else {
                          setRightPaneTab("order")
                          setRightPaneOverride(true)
                        }
                      }
                    : undefined
                }
                onAddProductToOrder={
                  canReply
                    ? (productId) => {
                        if (!effectiveSelectedConvId) return
                        const storeProd = products.find((p) => p.id === productId)
                        if (storeProd) {
                          const inboxProd = productRecordToInboxProduct(
                            storeProd,
                            activeStore.currency
                          )
                          const firstVar =
                            inboxProd.variants.find((v) => v.availableQty > 0) ??
                            inboxProd.variants[0]
                          if (firstVar) {
                            setDraftLinesByConv((prev) => {
                              const current = prev[effectiveSelectedConvId] ?? []
                              const res = addVariantToDraftLines(
                                current,
                                inboxProd,
                                firstVar,
                                activeStore.currency
                              )
                              if (res.error) {
                                toast.warning({ heading: res.error })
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
                        const catalog = products.map((p) =>
                          productRecordToInboxProduct(p, activeStore.currency)
                        )
                        setSelectedDraftByConv((prev) => ({
                          ...prev,
                          [effectiveSelectedConvId]: draft.id,
                        }))
                        setDraftLinesByConv((prev) => ({
                          ...prev,
                          [effectiveSelectedConvId]:
                            hydrateDraftLinesFromOrderDraft(draft, catalog),
                        }))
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
                onToggleAutomation={(pause) =>
                  void handleToggleAutomation(pause)
                }
                onUploadAttachment={(payload) =>
                  void handleUploadAttachment(payload)
                }
                onClearPendingAttachment={() => setPendingAttachment(null)}
                onUploadError={(message) => toast.warning({ heading: message })}
                onSend={(bodyOverride) => handleSend(bodyOverride)}
                onRetryMessage={(messageId, confirmDuplicate) =>
                  void handleRetryMessage(messageId, confirmDuplicate)
                }
              />
            </div>

            <InboxRightWorkspace
              open={rightPaneOpen}
              activeTab={rightPaneTab}
              onOpenChange={(nextOpen) => setRightPaneOverride(nextOpen)}
              onTabChange={setRightPaneTab}
              storeId={storeId}
              storeName={activeStore.name}
              storeCurrency={activeStore.currency}
              displayCurrency={currency}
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
                  const next =
                    typeof updater === "function" ? updater(cur) : updater
                  return { ...prev, [effectiveSelectedConvId]: next }
                })
              }}
              onSelectDraft={(draft) => {
                if (!effectiveSelectedConvId) return
                setSelectedDraftByConv((prev) => ({
                  ...prev,
                  [effectiveSelectedConvId]: draft?.id ?? null,
                }))
                if (draft) {
                  const catalog = products.map((p) =>
                    productRecordToInboxProduct(p, activeStore.currency)
                  )
                  setDraftLinesByConv((prev) => ({
                    ...prev,
                    [effectiveSelectedConvId]: hydrateDraftLinesFromOrderDraft(
                      draft,
                      catalog
                    ),
                  }))
                }
              }}
              customerOrders={activeCustomerContext?.orders ?? []}
              customerStats={activeCustomerContext?.stats ?? null}
              customerContextLoading={detailQuery.loading}
              deliveryZones={deliveryZones}
              storeProducts={products}
              onSendSummaryMessage={(text) => handleSend(text)}
              onDraftSaved={(draft) => {
                upsertOrderDraftInCache({
                  queryClient,
                  scope: merchantScope,
                  draft,
                })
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
          </div>
        )}
      </div>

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
          queryClient.setQueryData(
            queryKeys.quickReplies(merchantScope),
            next
          )
        }}
        impersonationSessionId={impersonationSessionId}
      />

      <FaqRulesDialog
        open={faqRulesOpen}
        onOpenChange={setFaqRulesOpen}
        locale={locale}
        canManage={canReply}
      />

      <InboxGovernanceSheet
        open={governanceSheetOpen}
        onOpenChange={setGovernanceSheetOpen}
        conversation={selectedConversation}
        locale={locale}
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
