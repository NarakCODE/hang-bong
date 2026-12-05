"use client"

import * as React from "react"
import type {
  InboxConversationItem,
  InboxConversationListMeta,
  InboxMessage,
  InboxMessageListMeta,
  PaymentRequest,
  PaymentRequestListMeta,
} from "@hangbong/contracts"

import {
  useNotifications,
  type InboxWsFrame,
  type NotificationsConnectionState,
} from "@/components/notifications/notifications-provider"
import { runServerAction } from "@/hooks"
import { listStorePaymentRequests } from "@/lib/api/chat-commerce"
import {
  listConversationMessages,
  listConversations,
} from "@/lib/api/inbox"
import { isOptimisticMessage } from "@/lib/inbox-state"

export type UseInboxSocketOptions = {
  storeId: string
  impersonationSessionId?: string
  enabled: boolean
  activeConversationId: string | null
  activeMessages: readonly InboxMessage[]
  onInboxFrame: (frame: InboxWsFrame) => void
  onConversationsBackfill: (
    items: InboxConversationItem[],
    meta: InboxConversationListMeta
  ) => void
  onMessagesBackfill: (
    conversationId: string,
    messages: InboxMessage[],
    meta: InboxMessageListMeta
  ) => void
  onPaymentRequestsBackfill?: (
    items: PaymentRequest[],
    meta: PaymentRequestListMeta
  ) => void
}

export function useInboxSocket({
  storeId,
  impersonationSessionId,
  enabled,
  activeConversationId,
  activeMessages,
  onInboxFrame,
  onConversationsBackfill,
  onMessagesBackfill,
  onPaymentRequestsBackfill,
}: UseInboxSocketOptions): {
  connectionState: NotificationsConnectionState
} {
  const { connectionState, subscribeInbox } = useNotifications()

  const lastSeenSeqByConvRef = React.useRef<Map<string, number>>(new Map())
  const lastSeenStoreSeqRef = React.useRef(0)
  const hasConnectedInboxRef = React.useRef(false)
  const prevConnectionRef =
    React.useRef<NotificationsConnectionState | null>(null)
  const activeConversationIdRef = React.useRef(activeConversationId)
  const onInboxFrameRef = React.useRef(onInboxFrame)
  const onConversationsBackfillRef = React.useRef(onConversationsBackfill)
  const onMessagesBackfillRef = React.useRef(onMessagesBackfill)
  const onPaymentRequestsBackfillRef = React.useRef(onPaymentRequestsBackfill)

  React.useEffect(() => {
    activeConversationIdRef.current = activeConversationId
    onInboxFrameRef.current = onInboxFrame
    onConversationsBackfillRef.current = onConversationsBackfill
    onMessagesBackfillRef.current = onMessagesBackfill
    onPaymentRequestsBackfillRef.current = onPaymentRequestsBackfill
  }, [
    activeConversationId,
    onConversationsBackfill,
    onInboxFrame,
    onMessagesBackfill,
    onPaymentRequestsBackfill,
  ])

  React.useEffect(() => {
    lastSeenSeqByConvRef.current.clear()
    lastSeenStoreSeqRef.current = 0
    hasConnectedInboxRef.current = false
    prevConnectionRef.current = null
  }, [impersonationSessionId, storeId])

  React.useEffect(() => {
    if (!activeConversationId || activeMessages.length === 0) return
    let maxSeq = lastSeenSeqByConvRef.current.get(activeConversationId) ?? 0
    for (const msg of activeMessages) {
      if (isOptimisticMessage(msg)) continue
      if (msg.seq > maxSeq) maxSeq = msg.seq
      if (msg.seq > lastSeenStoreSeqRef.current) {
        lastSeenStoreSeqRef.current = msg.seq
      }
    }
    if (maxSeq > 0) {
      lastSeenSeqByConvRef.current.set(activeConversationId, maxSeq)
    }
  }, [activeConversationId, activeMessages])

  const runReconnectBackfill = React.useCallback(async () => {
    if (!enabled || !storeId) return

    const convsRes = await runServerAction(() =>
      listConversations(storeId, { limit: 30 }, impersonationSessionId)
    )
    if (convsRes.ok) {
      onConversationsBackfillRef.current(
        convsRes.data.data,
        convsRes.data.meta
      )
    }

    if (onPaymentRequestsBackfillRef.current) {
      const paymentRes = await runServerAction(() =>
        listStorePaymentRequests(
          storeId,
          { limit: 50 },
          impersonationSessionId
        )
      )
      if (paymentRes.ok) {
        onPaymentRequestsBackfillRef.current(
          paymentRes.data.data,
          paymentRes.data.meta
        )
      }
    }

    const convId = activeConversationIdRef.current
    if (!convId) return
    const afterSeq = lastSeenSeqByConvRef.current.get(convId)
    if (afterSeq === undefined || afterSeq <= 0) return

    const msgsRes = await runServerAction(() =>
      listConversationMessages(
        storeId,
        convId,
        { afterSeq, limit: 100 },
        impersonationSessionId
      )
    )
    if (!msgsRes.ok) return

    if (msgsRes.data.meta.truncated) {
      const freshRes = await runServerAction(() =>
        listConversationMessages(
          storeId,
          convId,
          { limit: 50 },
          impersonationSessionId
        )
      )
      if (freshRes.ok) {
        onMessagesBackfillRef.current(
          convId,
          freshRes.data.data,
          freshRes.data.meta
        )
      }
      return
    }

    onMessagesBackfillRef.current(
      convId,
      msgsRes.data.data,
      msgsRes.data.meta
    )
  }, [enabled, impersonationSessionId, storeId])

  React.useEffect(() => {
    if (!enabled || !storeId) return

    return subscribeInbox(storeId, impersonationSessionId, (frame) => {
      if (frame.type === "inbox.message.created") {
        if (!isOptimisticMessage(frame.message)) {
          const currentMax =
            lastSeenSeqByConvRef.current.get(frame.conversationId) ?? 0
          if (frame.message.seq > currentMax) {
            lastSeenSeqByConvRef.current.set(
              frame.conversationId,
              frame.message.seq
            )
          }
          if (frame.message.seq > lastSeenStoreSeqRef.current) {
            lastSeenStoreSeqRef.current = frame.message.seq
          }
        }
      } else if (frame.type === "inbox.connected") {
        const wasConnectedBefore = hasConnectedInboxRef.current
        hasConnectedInboxRef.current = true
        if (
          (wasConnectedBefore &&
            prevConnectionRef.current !== "connected") ||
          (lastSeenStoreSeqRef.current > 0 &&
            frame.latestSeq > lastSeenStoreSeqRef.current)
        ) {
          void runReconnectBackfill()
        }
        if (frame.latestSeq > lastSeenStoreSeqRef.current) {
          lastSeenStoreSeqRef.current = frame.latestSeq
        }
      } else if (
        frame.type === "inbox.subscribed" ||
        frame.type === "inbox.resync_required"
      ) {
        void runReconnectBackfill()
      }
      onInboxFrameRef.current(frame)
    })
  }, [
    enabled,
    impersonationSessionId,
    runReconnectBackfill,
    storeId,
    subscribeInbox,
  ])

  React.useEffect(() => {
    prevConnectionRef.current = connectionState
  }, [connectionState])

  return { connectionState }
}
