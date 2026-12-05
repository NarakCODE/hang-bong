"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  formatMinor,
  type ChannelConnectionDto,
  type ConversationStatus,
  type Currency,
  type DeliveryZoneDto,
  type InboxConversation,
  type InboxConversationItem,
  type InboxConversationListMeta,
  type InboxMessage,
  type InboxMessageListMeta,
  type InboxQuickReply,
  type OrderDraft,
  type PaymentRequest,
  type PaymentRequestCurrencyTotals,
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
import { runServerAction } from "@/hooks"
import { listStoreChannels } from "@/lib/api/channels"
import { listDeliveryZones } from "@/lib/api/finance"
import {
  cancelOrderDraft,
  checkStorePaymentRequest,
  listConversationOrderDrafts,
  listStorePaymentRequests,
} from "@/lib/api/chat-commerce"
import {
  getConversation,
  listConversationMessages,
  listConversations,
  listQuickReplies,
  markConversationRead,
  patchConversation,
  retryInboxMessage,
  sendInboxMessage,
  uploadInboxAttachment,
  type InboxCustomerOrderSummary,
  type InboxCustomerStats,
} from "@/lib/api/inbox"
import {
  applyPaymentVerifiedFrame,
  countActionablePaymentRequests,
  recomputeCurrencyTotals,
  upsertPaymentRequest,
} from "@/lib/chat-commerce-state"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  applyChannelConnectionUpdated,
  applyInboxConversationUpdated,
  applyInboxMessageCreated,
  applyInboxMessageStatusChanged,
  applyInboxUnreadCount,
  applyOptimisticMessageToConversation,
  createOptimisticOutboundMessage,
  getClientMessageId,
  hasActiveChannelConnection,
  isOptimisticMessage,
  mergeConversationMessages,
  removeOptimisticMessage,
  sortConversationsDesc,
} from "@/lib/inbox-state"
import {
  addVariantToDraftLines,
  hydrateDraftLinesFromOrderDraft,
  type DraftOrderLine,
} from "@/lib/inbox-order-state"
import { useStaticMvp } from "@/lib/static-mvp-store"
import { cn } from "@/lib/utils"

type ThreadMeta = {
  hasMoreOlder: boolean
  nextBeforeSeq: number | null
}

type CustomerContextState = {
  orders: InboxCustomerOrderSummary[]
  stats: InboxCustomerStats | null
}

type InboxTab = "conversations" | "payments"

const EMPTY_CURRENCY_TOTALS: PaymentRequestCurrencyTotals = {
  USD: { verifiedMinor: 0, pendingMinor: 0, count: 0 },
  KHR: { verifiedMinor: 0, pendingMinor: 0, count: 0 },
}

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
  const canManageChannels =
    !impersonation &&
    (hasStorePermission(role, "settings:channels") ||
      hasStorePermission(role, "settings:bot"))

  const [channelConnections, setChannelConnections] = React.useState<
    ChannelConnectionDto[]
  >([])
  const [channelsLoading, setChannelsLoading] = React.useState(
    !activeStore.botConnected
  )

  React.useEffect(() => {
    if (!storeId || !canViewInbox) {
      setChannelsLoading(false)
      return
    }
    let active = true
    void (async () => {
      await Promise.resolve()
      if (!active) return
      const res = await runServerAction(() =>
        listStoreChannels(storeId, impersonationSessionId)
      )
      if (!active) return
      if (res.ok) {
        setChannelConnections(res.data.connections)
      }
      setChannelsLoading(false)
    })()
    return () => {
      active = false
    }
  }, [canViewInbox, impersonationSessionId, storeId])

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

  const [conversations, setConversations] = React.useState<
    InboxConversationItem[]
  >([])
  const [listMeta, setListMeta] = React.useState<InboxConversationListMeta>({
    hasMore: false,
    nextCursor: null,
    unreadTotal: 0,
  })
  const [listLoading, setListLoading] = React.useState(true)
  const [loadingMoreConvs, setLoadingMoreConvs] = React.useState(false)
  const [listError, setListError] = React.useState<string | null>(null)

  const [selectedConvId, setSelectedConvId] = React.useState<string | null>(
    null
  )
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
  const [deliveryZones, setDeliveryZones] = React.useState<DeliveryZoneDto[]>([])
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

  const [draftsByConv, setDraftsByConv] = React.useState<
    Record<string, OrderDraft[]>
  >({})
  const [paymentRequests, setPaymentRequests] = React.useState<
    PaymentRequest[]
  >([])
  const [paymentTotals, setPaymentTotals] =
    React.useState<PaymentRequestCurrencyTotals>(EMPTY_CURRENCY_TOTALS)
  const [paymentsMeta, setPaymentsMeta] = React.useState<{
    hasMore: boolean
    nextCursor: string | null
  }>({ hasMore: false, nextCursor: null })
  const [paymentsLoading, setPaymentsLoading] = React.useState(false)
  const [paymentsRefreshing, setPaymentsRefreshing] = React.useState(false)
  const [paymentsLoadingMore, setPaymentsLoadingMore] = React.useState(false)
  const [paymentsError, setPaymentsError] = React.useState<string | null>(null)
  const [paymentStatusFilter, setPaymentStatusFilter] =
    React.useState<PaymentRequestStatusFilter>("all")
  const [paymentCurrencyFilter, setPaymentCurrencyFilter] =
    React.useState<PaymentRequestCurrencyFilter>("all")

  const [messagesByConv, setMessagesByConv] = React.useState<
    Record<string, InboxMessage[]>
  >({})
  const [threadMetaByConv, setThreadMetaByConv] = React.useState<
    Record<string, ThreadMeta>
  >({})
  const [messagesLoading, setMessagesLoading] = React.useState(false)
  const [loadingOlder, setLoadingOlder] = React.useState(false)

  const [customerContextByConv, setCustomerContextByConv] = React.useState<
    Record<string, CustomerContextState>
  >({})
  const [customerContextLoading, setCustomerContextLoading] =
    React.useState(false)

  const [quickReplies, setQuickReplies] = React.useState<InboxQuickReply[]>([])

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
  const messagesByConvRef = React.useRef<Record<string, InboxMessage[]>>({})
  const convListReqSeqRef = React.useRef(0)
  const threadReqSeqRef = React.useRef(0)
  React.useEffect(() => {
    selectedConvIdRef.current = selectedConvId
  }, [selectedConvId])
  React.useEffect(() => {
    messagesByConvRef.current = messagesByConv
  }, [messagesByConv])
  React.useEffect(() => {
    setInboxUnreadCount(listMeta.unreadTotal)
  }, [listMeta.unreadTotal, setInboxUnreadCount])

  const loadConversationsList = React.useCallback(async () => {
    if (!storeId || !canViewInbox || !hasConnectedChannel) {
      setListLoading(false)
      return
    }
    const reqSeq = ++convListReqSeqRef.current
    setListLoading(true)
    setListError(null)
    const res = await runServerAction(() =>
      listConversations(
        storeId,
        {
          status: statusFilter === "all" ? undefined : statusFilter,
          provider:
            channelFilter.provider === "all"
              ? undefined
              : channelFilter.provider,
          connectionId:
            channelFilter.connectionId === "all"
              ? undefined
              : channelFilter.connectionId,
          search: debouncedSearch || undefined,
          limit: 30,
        },
        impersonationSessionId
      )
    )
    if (reqSeq !== convListReqSeqRef.current) return
    if (!res.ok) {
      setListError(res.message)
      setListLoading(false)
      return
    }
    setConversations(res.data.data)
    setListMeta(res.data.meta)
    setListLoading(false)
    setSelectedConvId((prev) => {
      if (prev && res.data.data.some((c) => c.id === prev)) return prev
      return res.data.data[0]?.id ?? null
    })
  }, [
    canViewInbox,
    channelFilter.connectionId,
    channelFilter.provider,
    debouncedSearch,
    hasConnectedChannel,
    impersonationSessionId,
    statusFilter,
    storeId,
  ])

  React.useEffect(() => {
    let active = true
    void (async () => {
      await Promise.resolve()
      if (!active) return
      await loadConversationsList()
    })()
    return () => {
      active = false
    }
  }, [loadConversationsList])

  const loadPaymentRequests = React.useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!storeId || !canViewInbox || !hasConnectedChannel) {
        setPaymentsLoading(false)
        return
      }
      if (mode === "refresh") setPaymentsRefreshing(true)
      else setPaymentsLoading(true)
      setPaymentsError(null)
      const res = await runServerAction(() =>
        listStorePaymentRequests(
          storeId,
          { limit: 50 },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        setPaymentsError(res.message)
        setPaymentsLoading(false)
        setPaymentsRefreshing(false)
        return
      }
      setPaymentRequests(res.data.data)
      setPaymentTotals(res.data.meta.totalsByCurrency)
      setPaymentsMeta({
        hasMore: res.data.meta.hasMore,
        nextCursor: res.data.meta.nextCursor,
      })
      setPaymentsLoading(false)
      setPaymentsRefreshing(false)
    },
    [canViewInbox, hasConnectedChannel, impersonationSessionId, storeId]
  )

  React.useEffect(() => {
    let active = true
    void (async () => {
      await Promise.resolve()
      if (!active) return
      await loadPaymentRequests("initial")
    })()
    return () => {
      active = false
    }
  }, [loadPaymentRequests])

  React.useEffect(() => {
    if (!storeId || !canViewInbox || !hasConnectedChannel) return
    void (async () => {
      const res = await runServerAction(() =>
        listQuickReplies(storeId, impersonationSessionId)
      )
      if (res.ok) {
        setQuickReplies(res.data)
      }
    })()
  }, [canViewInbox, hasConnectedChannel, impersonationSessionId, storeId])

  React.useEffect(() => {
    if (!storeId || !hasConnectedChannel) return
    void (async () => {
      const res = await runServerAction(() =>
        listDeliveryZones(storeId, { impersonationSessionId })
      )
      if (res.ok) {
        setDeliveryZones(res.data.filter((zone) => zone.active))
      }
    })()
  }, [hasConnectedChannel, impersonationSessionId, storeId])

  const markReadAndSync = React.useCallback(
    async (convId: string, lastReadSeq?: number) => {
      if (!storeId) return
      let removedUnread = 0
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c
          removedUnread = c.unreadCount
          return c.unreadCount === 0 && lastReadSeq === undefined
            ? c
            : {
                ...c,
                unreadCount: 0,
                ...(lastReadSeq !== undefined
                  ? { lastReadSeq: Math.max(c.lastReadSeq ?? 0, lastReadSeq) }
                  : {}),
              }
        })
      )
      if (removedUnread > 0) {
        setListMeta((prev) => ({
          ...prev,
          unreadTotal: Math.max(0, prev.unreadTotal - removedUnread),
        }))
      }
      const res = await runServerAction(() =>
        markConversationRead(
          storeId,
          convId,
          lastReadSeq !== undefined ? { lastReadSeq } : {},
          impersonationSessionId
        )
      )
      if (!res.ok) return
      setListMeta((prev) => ({
        ...prev,
        unreadTotal: res.data.unreadTotal,
      }))
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                unreadCount: 0,
                lastReadSeq: res.data.lastReadSeq,
              }
            : c
        )
      )
    },
    [impersonationSessionId, storeId]
  )

  React.useEffect(() => {
    if (!storeId || !selectedConvId || !canViewInbox) return
    let active = true
    const reqSeq = ++threadReqSeqRef.current

    void (async () => {
      await Promise.resolve()
      if (!active || reqSeq !== threadReqSeqRef.current) return
      setMessagesLoading(true)
      setCustomerContextLoading(true)

      const [msgsRes, detailRes, draftsRes] = await Promise.all([
        runServerAction(() =>
          listConversationMessages(
            storeId,
            selectedConvId,
            { limit: 50 },
            impersonationSessionId
          )
        ),
        runServerAction(() =>
          getConversation(storeId, selectedConvId, impersonationSessionId)
        ),
        runServerAction(() =>
          listConversationOrderDrafts(
            storeId,
            selectedConvId,
            impersonationSessionId
          )
        ),
      ])

      if (!active || reqSeq !== threadReqSeqRef.current) return

      if (draftsRes.ok) {
        setDraftsByConv((prev) => ({
          ...prev,
          [selectedConvId]: draftsRes.data,
        }))
      }

      if (msgsRes.ok) {
        setMessagesByConv((prev) => ({
          ...prev,
          [selectedConvId]: mergeConversationMessages(
            prev[selectedConvId] ?? [],
            msgsRes.data.data
          ),
        }))
        setThreadMetaByConv((prev) => ({
          ...prev,
          [selectedConvId]: {
            hasMoreOlder: msgsRes.data.meta.hasMore,
            nextBeforeSeq: msgsRes.data.meta.nextBeforeSeq,
          },
        }))
      } else {
        toast.warning({ heading: msgsRes.message })
      }
      setMessagesLoading(false)

      if (detailRes.ok) {
        setCustomerContextByConv((prev) => ({
          ...prev,
          [selectedConvId]: {
            orders: detailRes.data.customerOrders,
            stats: detailRes.data.customerStats,
          },
        }))
        setConversations((prev) =>
          applyInboxConversationUpdated(prev, detailRes.data.conversation)
        )
        if (detailRes.data.conversation.unreadCount > 0) {
          const fallbackReadSeq = Math.max(
            0,
            detailRes.data.conversation.lastMessageSeq -
              detailRes.data.conversation.unreadCount
          )
          const dividerSeq =
            detailRes.data.conversation.lastReadSeq ?? fallbackReadSeq
          if (dividerSeq > 0) {
            setUnreadDividerByConv((prev) =>
              prev[selectedConvId] !== undefined
                ? prev
                : { ...prev, [selectedConvId]: dividerSeq }
            )
          }
          void markReadAndSync(
            selectedConvId,
            detailRes.data.conversation.lastMessageSeq
          )
        }
      }
      setCustomerContextLoading(false)
    })()

    return () => {
      active = false
    }
  }, [
    canViewInbox,
    impersonationSessionId,
    markReadAndSync,
    selectedConvId,
    storeId,
  ])

  const selectedConversation = React.useMemo(
    () => conversations.find((c) => c.id === selectedConvId) ?? null,
    [conversations, selectedConvId]
  )

  const activeMessages = React.useMemo(
    () => (selectedConvId ? (messagesByConv[selectedConvId] ?? []) : []),
    [messagesByConv, selectedConvId]
  )

  const handleInboxFrame = React.useCallback(
    (frame: InboxWsFrame) => {
      if (frame.type === "inbox.connected") {
        setListMeta((prev) => ({
          ...prev,
          unreadTotal: frame.unreadTotal,
        }))
        return
      }

      if (frame.type === "inbox.unread_count") {
        setListMeta((prev) => ({
          ...prev,
          unreadTotal: frame.unreadTotal,
        }))
        setConversations((prev) => applyInboxUnreadCount(prev, frame))
        return
      }

      if (frame.type === "inbox.message.created") {
        const currentForConv =
          messagesByConvRef.current[frame.conversationId] ?? []
        const incomingClientId = getClientMessageId(frame.message)
        const alreadySeen = currentForConv.some(
          (msg) =>
            msg.id === frame.message.id ||
            (incomingClientId !== null &&
              isOptimisticMessage(msg) &&
              getClientMessageId(msg) === incomingClientId)
        )

        setConversations((prevConvs) =>
          applyInboxMessageCreated(
            prevConvs,
            messagesByConvRef.current,
            selectedConvIdRef.current,
            frame
          ).conversations
        )
        setMessagesByConv((prevMsgs) => {
          const current = prevMsgs[frame.conversationId] ?? []
          return {
            ...prevMsgs,
            [frame.conversationId]: mergeConversationMessages(current, [
              frame.message,
            ]),
          }
        })
        if (
          !alreadySeen &&
          frame.message.direction === "inbound" &&
          frame.conversationId !== selectedConvIdRef.current
        ) {
          setListMeta((prev) => ({
            ...prev,
            unreadTotal: prev.unreadTotal + 1,
          }))
        } else if (
          frame.message.direction === "inbound" &&
          frame.conversationId === selectedConvIdRef.current
        ) {
          void markReadAndSync(frame.conversationId, frame.message.seq)
        }
        return
      }

      if (frame.type === "inbox.message.status_changed") {
        setMessagesByConv((prev) => {
          const current = prev[frame.conversationId]
          if (!current) return prev
          return {
            ...prev,
            [frame.conversationId]: applyInboxMessageStatusChanged(
              current,
              frame
            ),
          }
        })
        return
      }

      if (frame.type === "inbox.conversation.updated") {
        setConversations((prev) =>
          applyInboxConversationUpdated(prev, frame.conversation)
        )
        return
      }

      if (frame.type === "channel.connection.updated") {
        setChannelConnections((prev) =>
          applyChannelConnectionUpdated(prev, frame.connection)
        )
        setConversations((prev) =>
          prev.map((conv) =>
            conv.connectionId === frame.connection.id
              ? { ...conv, connectionStatus: frame.connection.status }
              : conv
          )
        )
        return
      }

      if (frame.type === "payment.verified") {
        setPaymentRequests((prev) => {
          const next = applyPaymentVerifiedFrame(prev, frame)
          setPaymentTotals(next.totalsByCurrency)
          return next.paymentRequests
        })
        toast.success({
          id: `payment-verified:${frame.paymentRequest.id}`,
          heading: "Payment verified",
          description: `${frame.paymentRequest.title} (${formatMinor(
            frame.paymentRequest.amountMinor,
            frame.paymentRequest.currency
          )})`,
        })
        return
      }

      if (frame.type === "inbox.payment_request.updated") {
        setPaymentRequests((prev) => {
          const next = upsertPaymentRequest(prev, frame.paymentRequest)
          setPaymentTotals(recomputeCurrencyTotals(next))
          return next
        })
        if (frame.paymentRequest.status === "review_required") {
          toast.warning({
            id: `payment-review:${frame.paymentRequest.id}`,
            heading: "Payment needs review",
            description: frame.paymentRequest.title,
          })
        }
      }
    },
    [markReadAndSync]
  )

  const handleConversationsBackfill = React.useCallback(
    (items: InboxConversationItem[], meta: InboxConversationListMeta) => {
      setListMeta((prev) => ({
        ...prev,
        unreadTotal: meta.unreadTotal,
      }))
      setConversations((prev) => {
        if (
          statusFilter !== "all" ||
          channelFilter.provider !== "all" ||
          channelFilter.connectionId !== "all" ||
          debouncedSearch
        ) {
          const byId = new Map(items.map((item) => [item.id, item]))
          return sortConversationsDesc(
            prev.map((item) => byId.get(item.id) ?? item)
          )
        }
        const byId = new Map<string, InboxConversationItem>()
        for (const item of prev) byId.set(item.id, item)
        for (const item of items) byId.set(item.id, item)
        return sortConversationsDesc(Array.from(byId.values()))
      })
    },
    [
      channelFilter.connectionId,
      channelFilter.provider,
      debouncedSearch,
      statusFilter,
    ]
  )

  const handleMessagesBackfill = React.useCallback(
    (
      conversationId: string,
      incoming: InboxMessage[],
      meta: InboxMessageListMeta
    ) => {
      if (incoming.length === 0 && !meta.truncated) return
      setMessagesByConv((prev) => ({
        ...prev,
        [conversationId]: meta.truncated
          ? mergeConversationMessages([], incoming)
          : mergeConversationMessages(prev[conversationId] ?? [], incoming),
      }))
      if (meta.truncated) {
        setThreadMetaByConv((prev) => ({
          ...prev,
          [conversationId]: {
            hasMoreOlder: meta.hasMore,
            nextBeforeSeq: meta.nextBeforeSeq,
          },
        }))
      }
    },
    []
  )

  const handlePaymentRequestsBackfill = React.useCallback(
    (items: PaymentRequest[], meta: PaymentRequestListMeta) => {
      setPaymentRequests((prev) => {
        let next = [...prev]
        for (const item of items) {
          next = upsertPaymentRequest(next, item)
        }
        return next
      })
      setPaymentTotals(meta.totalsByCurrency)
      setPaymentsMeta({
        hasMore: meta.hasMore,
        nextCursor: meta.nextCursor,
      })
    },
    []
  )

  useInboxSocket({
    storeId,
    impersonationSessionId,
    enabled: Boolean(storeId && canViewInbox && hasConnectedChannel),
    activeConversationId: selectedConvId,
    activeMessages,
    onInboxFrame: handleInboxFrame,
    onConversationsBackfill: handleConversationsBackfill,
    onMessagesBackfill: handleMessagesBackfill,
    onPaymentRequestsBackfill: handlePaymentRequestsBackfill,
  })

  const handleLoadMorePayments = async () => {
    if (!paymentsMeta.hasMore || !paymentsMeta.nextCursor || paymentsLoadingMore) {
      return
    }
    setPaymentsLoadingMore(true)
    try {
      const res = await runServerAction(() =>
        listStorePaymentRequests(
          storeId,
          { cursor: paymentsMeta.nextCursor ?? undefined, limit: 50 },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      setPaymentRequests((prev) => {
        let next = [...prev]
        for (const item of res.data.data) {
          next = upsertPaymentRequest(next, item)
        }
        return next
      })
      setPaymentTotals(res.data.meta.totalsByCurrency)
      setPaymentsMeta({
        hasMore: res.data.meta.hasMore,
        nextCursor: res.data.meta.nextCursor,
      })
    } finally {
      setPaymentsLoadingMore(false)
    }
  }

  const handleLoadMoreConversations = async () => {
    if (!listMeta.hasMore || !listMeta.nextCursor || loadingMoreConvs) return
    setLoadingMoreConvs(true)
    try {
      const res = await runServerAction(() =>
        listConversations(
          storeId,
          {
            status: statusFilter === "all" ? undefined : statusFilter,
            provider:
              channelFilter.provider === "all"
                ? undefined
                : channelFilter.provider,
            connectionId:
              channelFilter.connectionId === "all"
                ? undefined
                : channelFilter.connectionId,
            search: debouncedSearch || undefined,
            cursor: listMeta.nextCursor ?? undefined,
            limit: 30,
          },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      setConversations((prev) => {
        const byId = new Map(prev.map((item) => [item.id, item]))
        for (const item of res.data.data) byId.set(item.id, item)
        return sortConversationsDesc(Array.from(byId.values()))
      })
      setListMeta(res.data.meta)
    } finally {
      setLoadingMoreConvs(false)
    }
  }

  const handleLoadOlderMessages = async () => {
    if (!selectedConvId || loadingOlder) return
    const meta = threadMetaByConv[selectedConvId]
    if (!meta?.hasMoreOlder || !meta.nextBeforeSeq) return
    setLoadingOlder(true)
    try {
      const res = await runServerAction(() =>
        listConversationMessages(
          storeId,
          selectedConvId,
          { beforeSeq: meta.nextBeforeSeq ?? undefined, limit: 50 },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      setMessagesByConv((prev) => ({
        ...prev,
        [selectedConvId]: mergeConversationMessages(
          res.data.data,
          prev[selectedConvId] ?? []
        ),
      }))
      setThreadMetaByConv((prev) => ({
        ...prev,
        [selectedConvId]: {
          hasMoreOlder: res.data.meta.hasMore,
          nextBeforeSeq: res.data.meta.nextBeforeSeq,
        },
      }))
    } finally {
      setLoadingOlder(false)
    }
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
    if (!selectedConvId || !canReply) return false
    const targetConvId = selectedConvId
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
    setMessagesByConv((prev) => ({
      ...prev,
      [targetConvId]: mergeConversationMessages(prev[targetConvId] ?? [], [
        optimisticMsg,
      ]),
    }))
    setConversations((prev) =>
      applyOptimisticMessageToConversation(prev, targetConvId, optimisticMsg)
    )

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
      setMessagesByConv((prev) => ({
        ...prev,
        [targetConvId]: removeOptimisticMessage(
          prev[targetConvId] ?? [],
          clientMessageId
        ),
      }))
      if (bodyOverride === undefined) {
        setDraftText((prev) => (prev.length === 0 ? rawDraft : prev))
      }
      if (attachmentSnapshot) {
        setPendingAttachment((prev) => prev ?? attachmentSnapshot)
      }
      toast.warning({ heading: res.message })
      return false
    }

    setMessagesByConv((prev) => ({
      ...prev,
      [targetConvId]: mergeConversationMessages(prev[targetConvId] ?? [], [
        res.data.message,
      ]),
    }))
    setConversations((prev) =>
      applyInboxConversationUpdated(prev, res.data.conversation)
    )
    return true
  }

  const handleRetryMessage = async (
    messageId: string,
    confirmDuplicate?: boolean
  ) => {
    if (!selectedConvId || !canReply || retryingMessageId) return
    setRetryingMessageId(messageId)
    try {
      const res = await runServerAction(() =>
        retryInboxMessage(
          storeId,
          selectedConvId,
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
      setMessagesByConv((prev) => ({
        ...prev,
        [selectedConvId]: mergeConversationMessages(prev[selectedConvId] ?? [], [
          res.data,
        ]),
      }))
    } finally {
      setRetryingMessageId(null)
    }
  }

  const handleChangeStatus = async (status: ConversationStatus) => {
    if (!selectedConvId || !canReply || updatingStatus) return
    setUpdatingStatus(true)
    try {
      const res = await runServerAction(() =>
        patchConversation(
          storeId,
          selectedConvId,
          { status },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      setConversations((prev) =>
        applyInboxConversationUpdated(prev, res.data)
      )
      toast.success({ heading: `Marked conversation as ${status}` })
    } finally {
      setUpdatingStatus(false)
    }
  }

  const handleToggleAutomation = async (pause: boolean) => {
    if (!selectedConvId || !canReply || togglingHandover) return
    setTogglingHandover(true)
    try {
      const res = await runServerAction(() =>
        patchConversation(
          storeId,
          selectedConvId,
          { automationPaused: pause },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      setConversations((prev) =>
        applyInboxConversationUpdated(prev, res.data)
      )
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
    if (!selectedConvId || !canReply || cancellingDraftId) return
    setCancellingDraftId(draftId)
    try {
      const res = await runServerAction(() =>
        cancelOrderDraft(storeId, draftId, impersonationSessionId)
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      setDraftsByConv((prev) => ({
        ...prev,
        [selectedConvId]: (prev[selectedConvId] ?? []).map((item) =>
          item.id === draftId ? res.data : item
        ),
      }))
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
      setPaymentRequests((prev) => {
        const next = upsertPaymentRequest(prev, updated)
        setPaymentTotals(recomputeCurrencyTotals(next))
        return next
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
      if (result.conversation) {
        setConversations((prev) =>
          applyInboxConversationUpdated(prev, result.conversation!)
        )
      }
      if (result.message) {
        const convId = result.message.conversationId
        setMessagesByConv((prev) => ({
          ...prev,
          [convId]: mergeConversationMessages(prev[convId] ?? [], [
            result.message!,
          ]),
        }))
      }
    },
    []
  )

  const refreshSelectedCustomerContext = React.useCallback(
    async (convId: string) => {
      const detailRes = await runServerAction(() =>
        getConversation(storeId, convId, impersonationSessionId)
      )
      if (detailRes.ok) {
        setCustomerContextByConv((prev) => ({
          ...prev,
          [convId]: {
            orders: detailRes.data.customerOrders,
            stats: detailRes.data.customerStats,
          },
        }))
      }
    },
    [impersonationSessionId, storeId]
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

  const activeThreadMeta = selectedConvId
    ? threadMetaByConv[selectedConvId]
    : undefined
  const activeCustomerContext = selectedConvId
    ? customerContextByConv[selectedConvId]
    : undefined
  const activeDrafts = React.useMemo(
    () =>
      selectedConvId
        ? (draftsByConv[selectedConvId] ?? []).filter(
            (draft) => draft.status === "draft"
          )
        : [],
    [draftsByConv, selectedConvId]
  )
  const activeAssignee = selectedConvId
    ? (assignments[`conv:${selectedConvId}`] ?? "")
    : ""
  const activeNotesCount = React.useMemo(
    () =>
      selectedConvId
        ? internalNotes.filter(
            (note) =>
              note.entityType === "conversation" &&
              note.entityId === selectedConvId
          ).length
        : 0,
    [internalNotes, selectedConvId]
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
              hasMore={paymentsMeta.hasMore}
              loadingMore={paymentsLoadingMore}
              statusFilter={paymentStatusFilter}
              currencyFilter={paymentCurrencyFilter}
              canVerifyPayment={canVerifyPayment}
              canCheckPayment={canViewInbox}
              locale={locale}
              impersonationSessionId={impersonationSessionId}
              onStatusFilterChange={setPaymentStatusFilter}
              onCurrencyFilterChange={setPaymentCurrencyFilter}
              onRefresh={() => void loadPaymentRequests("refresh")}
              onLoadMore={() => void handleLoadMorePayments()}
              onOpenConversation={(convId) => {
                setSelectedConvId(convId)
                setMobileView("thread")
                handleTabChange("conversations")
              }}
              onPaymentUpdated={(updated) => {
                setPaymentRequests((prev) => {
                  const next = upsertPaymentRequest(prev, updated)
                  setPaymentTotals(recomputeCurrencyTotals(next))
                  return next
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
                selectedId={selectedConvId}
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
                onRetry={() => void loadConversationsList()}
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
                  selectedConvId ? (unreadDividerByConv[selectedConvId] ?? null) : null
                }
                messagesLoading={messagesLoading}
                loadingOlder={loadingOlder}
                hasMoreOlder={Boolean(activeThreadMeta?.hasMoreOlder)}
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
                        if (!selectedConvId) return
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
                              const current = prev[selectedConvId] ?? []
                              const res = addVariantToDraftLines(
                                current,
                                inboxProd,
                                firstVar,
                                activeStore.currency
                              )
                              if (res.error) {
                                toast.warning({ heading: res.error })
                              }
                              return { ...prev, [selectedConvId]: res.lines }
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
                        if (!selectedConvId) return
                        const catalog = products.map((p) =>
                          productRecordToInboxProduct(p, activeStore.currency)
                        )
                        setSelectedDraftByConv((prev) => ({
                          ...prev,
                          [selectedConvId]: draft.id,
                        }))
                        setDraftLinesByConv((prev) => ({
                          ...prev,
                          [selectedConvId]: hydrateDraftLinesFromOrderDraft(
                            draft,
                            catalog
                          ),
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
                selectedConvId ? (selectedDraftByConv[selectedConvId] ?? null) : null
              }
              lines={selectedConvId ? (draftLinesByConv[selectedConvId] ?? []) : []}
              onLinesChange={(updater) => {
                if (!selectedConvId) return
                setDraftLinesByConv((prev) => {
                  const cur = prev[selectedConvId] ?? []
                  const next =
                    typeof updater === "function" ? updater(cur) : updater
                  return { ...prev, [selectedConvId]: next }
                })
              }}
              onSelectDraft={(draft) => {
                if (!selectedConvId) return
                setSelectedDraftByConv((prev) => ({
                  ...prev,
                  [selectedConvId]: draft?.id ?? null,
                }))
                if (draft) {
                  const catalog = products.map((p) =>
                    productRecordToInboxProduct(p, activeStore.currency)
                  )
                  setDraftLinesByConv((prev) => ({
                    ...prev,
                    [selectedConvId]: hydrateDraftLinesFromOrderDraft(
                      draft,
                      catalog
                    ),
                  }))
                }
              }}
              customerOrders={activeCustomerContext?.orders ?? []}
              customerStats={activeCustomerContext?.stats ?? null}
              customerContextLoading={customerContextLoading}
              deliveryZones={deliveryZones}
              storeProducts={products}
              onSendSummaryMessage={(text) => handleSend(text)}
              onDraftSaved={(draft) => {
                setDraftsByConv((prev) => ({
                  ...prev,
                  [draft.conversationId]: [
                    draft,
                    ...(prev[draft.conversationId] ?? []).filter(
                      (item) => item.id !== draft.id
                    ),
                  ],
                }))
              }}
              onDraftCancelled={(draft) => {
                setDraftsByConv((prev) => ({
                  ...prev,
                  [draft.conversationId]: (prev[draft.conversationId] ?? []).map(
                    (item) => (item.id === draft.id ? draft : item)
                  ),
                }))
              }}
              onDraftConfirmed={(result) => {
                setDraftsByConv((prev) => ({
                  ...prev,
                  [result.draft.conversationId]: (
                    prev[result.draft.conversationId] ?? []
                  ).map((item) =>
                    item.id === result.draft.id ? result.draft : item
                  ),
                }))
                if (result.paymentRequestResult) {
                  const prRes = result.paymentRequestResult
                  setPaymentRequests((prev) => {
                    const next = upsertPaymentRequest(prev, prRes.paymentRequest)
                    setPaymentTotals(recomputeCurrencyTotals(next))
                    return next
                  })
                  syncConversationMessageResult(prRes)
                }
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
        onQuickRepliesChange={setQuickReplies}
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
        conversationId={selectedConvId}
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
        conversationId={selectedConvId}
        storeCurrency={activeStore.currency}
        orders={activeCustomerContext?.orders ?? []}
        locale={locale}
        impersonationSessionId={impersonationSessionId}
        initialAmount={paymentRequestPrefill?.amount}
        initialNote={paymentRequestPrefill?.note}
        initialCurrency={paymentRequestPrefill?.currency}
        onCreated={(result) => {
          setPaymentRequests((prev) => {
            const next = upsertPaymentRequest(prev, result.paymentRequest)
            setPaymentTotals(recomputeCurrencyTotals(next))
            return next
          })
          syncConversationMessageResult(result)
        }}
      />
    </>
  )
}
