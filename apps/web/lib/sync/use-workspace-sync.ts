"use client"

import * as React from "react"
import type {
  AiAutoReplyConfig,
  BotUiConfig,
  PatchConversationBody,
  SendInboxMessageBody,
  SetMessageReactionBody,
  SyncEntityType,
} from "@hangbong/contracts"
import type { InfiniteData } from "@tanstack/react-query"

import { toast } from "@workspace/ui/components/ui/toast"
import type { NotificationsConnectionState } from "@/components/notifications/notifications-provider"
import { useNotifications } from "@/components/notifications/notifications-provider"
import { runServerAction } from "@/hooks/use-server-call"
import { clientReads } from "@/lib/api/client-reads"
import {
  adjustStock,
  updateCategory,
  updateProduct,
  deleteProduct,
} from "@/lib/api/catalog"
import { refundOrder, updateOrderCodStatus } from "@/lib/api/finance"
import {
  patchConversation,
  reactInboxMessage,
  sendInboxMessage,
} from "@/lib/api/inbox"
import {
  cancelOrder,
  fulfillOrder,
  verifyOrderPayment,
} from "@/lib/api/orders"
import type { ApiResult } from "@/lib/api/result"
import type { OrderRecord, Page, ProductRecord } from "@/lib/api/schemas"
import {
  disconnectStoreBot,
  reconnectStoreBot,
  updateAiAutoReplyConfig,
  updateBotUi,
  updatePaymentConfig,
  updateStoreBasics,
} from "@/lib/api/stores"
import { updateMember } from "@/lib/api/team"
import { defaultPersistenceDriver } from "@/lib/persistence/indexeddb-persister"
import {
  detectServerDeltaConflicts,
  enqueueMutationInQueue,
  loadPersistentMutationQueue,
  markMutationSyncing,
  nextFlushDelayMs,
  resetFailedMutationsForRetry,
  resolveMutationFailure,
  resolveMutationSuccess,
  savePersistentMutationQueue,
  type MutationDedupeMode,
  type QueuedMutation,
  type QueuedMutationEntityRef,
} from "@/lib/persistence/mutation-queue"
import { subscribeScopeRevocation } from "@/lib/persistence/scope-lifecycle"
import { useAppQueryClient } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { isMerchantScopeReady, type MerchantScope } from "@/lib/query/scope"
import {
  mergeCategoriesDeltaInCache,
  mergeOrdersDeltaInCache,
  mergeProductsDeltaInCache,
  rollbackOptimisticInboxMessage,
  syncConversationMessageInCache,
} from "@/lib/realtime/query-cache-sync"

const SYNC_DELAY_THRESHOLD_MS = 2_000
const MAX_DELTA_SYNC_PAGES = 10
const MAX_FALLBACK_DELTA_PAGES = 5

function syncCheckpointStorageKey(scope: MerchantScope): string {
  return `hb_sync_${scope.principalId}_${scope.impersonationScope}_${scope.storeId}`
}

async function loadSyncCheckpoint(scope: MerchantScope): Promise<number | null> {
  const raw = await defaultPersistenceDriver.getItem(syncCheckpointStorageKey(scope))
  if (!raw) return null
  const parsed = Number(raw)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null
}

function saveSyncCheckpoint(scope: MerchantScope, seq: number): void {
  if (!Number.isInteger(seq) || seq < 0) return
  void defaultPersistenceDriver.setItem(
    syncCheckpointStorageKey(scope),
    String(seq)
  )
}

export type WorkspaceSyncStatus =
  | "synced"
  | "syncing"
  | "delayed"
  | "offline"
  | "attention"
  | "error"

export type WorkspaceSyncMutationPayloads = {
  "inbox.send_message": {
    storeId: string
    conversationId: string
    body: SendInboxMessageBody
    impersonationSessionId?: string
  }
  "inbox.patch_conversation": {
    storeId: string
    conversationId: string
    body: PatchConversationBody
    impersonationSessionId?: string
  }
  "inbox.react_message": {
    storeId: string
    conversationId: string
    messageId: string
    body: SetMessageReactionBody
    impersonationSessionId?: string
  }
  "category.toggle": {
    storeId: string
    categoryId: string
    active: boolean
    impersonationSessionId?: string
  }
  "category.reorder": {
    storeId: string
    updates: Array<{ categoryId: string; sortOrder: number }>
    impersonationSessionId?: string
  }
  "store.bot_ui": {
    storeId: string
    config: BotUiConfig
    impersonationSessionId?: string
  }
  "store.ai_config": {
    storeId: string
    config: AiAutoReplyConfig
    impersonationSessionId?: string
  }
  "store.settings": {
    storeId: string
    action?: "disconnect_bot" | "reconnect_bot"
    basicsPatch?: Parameters<typeof updateStoreBasics>[1]
    paymentPatch?: Parameters<typeof updatePaymentConfig>[1]
    impersonationSessionId?: string
  }
  "staff.toggle_alerts": {
    storeId: string
    staffId: string
    receiveOrderAlerts: boolean
    impersonationSessionId?: string
  }
  "product.update": {
    storeId: string
    productId: string
    patch: Parameters<typeof updateProduct>[2]
    impersonationSessionId?: string
  }
  "product.delete": {
    storeId: string
    productId: string
    impersonationSessionId?: string
  }
  "order.verify_payment": {
    storeId: string
    orderId: string
    decision: "approve" | "reject"
    reason?: string
    impersonationSessionId?: string
  }
  "order.fulfill": {
    storeId: string
    orderId: string
    status: "preparing" | "shipped" | "ready_for_pickup" | "completed"
    deliveryProviderId?: string
    trackingNumber?: string
    trackingUrl?: string
    impersonationSessionId?: string
  }
  "order.cancel": {
    storeId: string
    orderId: string
    impersonationSessionId?: string
  }
  "order.refund": {
    storeId: string
    orderId: string
    amountMinor?: number
    reason?: string
    impersonationSessionId?: string
  }
  "order.cod_status": {
    storeId: string
    orderId: string
    codStatus: "unpaid" | "collected" | "failed"
    note?: string
    impersonationSessionId?: string
  }
  "inventory.adjust_stock": {
    storeId: string
    variantId: string
    delta: number
    reason: Parameters<typeof adjustStock>[1]["reason"]
    note?: string
    impersonationSessionId?: string
  }
}

export type WorkspaceSyncMutationKind = keyof WorkspaceSyncMutationPayloads

export type SubmitSyncMutationInput<K extends WorkspaceSyncMutationKind> = {
  kind: K
  label: string
  dedupeKey: string
  dedupeMode: MutationDedupeMode
  critical: boolean
  entityRef?: QueuedMutationEntityRef | null
  idempotencyKey?: string
  payload: WorkspaceSyncMutationPayloads[K]
}

export type SubmitSyncMutationOutcome<T = unknown> =
  | { status: "completed"; data: T }
  | { status: "queued"; item: QueuedMutation }
  | {
      status: "rejected"
      failure: Extract<ApiResult<never>, { ok: false }>
      conflict: boolean
    }

export type WorkspaceSyncController = {
  visible: boolean
  status: WorkspaceSyncStatus
  isOnline: boolean
  connectionState: NotificationsConnectionState
  isSyncing: boolean
  isDelayed: boolean
  lastSyncedAt: number | null
  nextRetryAt: number | null
  reconnectAttempt: number
  lastNotificationSeq: number
  lastInboxSeq: number
  lastError: string | null
  items: readonly QueuedMutation[]
  pendingCount: number
  failedCount: number
  conflictCount: number
  syncNow: () => Promise<void>
  retryItem: (id: string) => void
  dismissItem: (id: string) => void
  runMutation: <K extends WorkspaceSyncMutationKind, T = unknown>(
    input: SubmitSyncMutationInput<K>
  ) => Promise<SubmitSyncMutationOutcome<T>>
  notifyOrderChanged: (orderId: string) => void
}

type UseWorkspaceSyncOptions = {
  scope: MerchantScope
  storeId: string
  impersonationSessionId?: string
  canViewOrders: boolean
  canViewCatalog: boolean
  canViewInbox: boolean
  canViewTeam: boolean
  lastQueryUpdatedAt: number | null
}

function maxIsoTimestamp(candidates: ReadonlyArray<string | null | undefined>): string | undefined {
  let maxMs = 0
  let maxIso: string | undefined
  for (const iso of candidates) {
    if (!iso) continue
    const ms = Date.parse(iso)
    if (Number.isFinite(ms) && ms > maxMs) {
      maxMs = ms
      maxIso = iso
    }
  }
  return maxIso
}

export function useWorkspaceSync({
  scope,
  storeId,
  impersonationSessionId,
  canViewOrders,
  canViewCatalog,
  canViewInbox,
  canViewTeam,
  lastQueryUpdatedAt,
}: UseWorkspaceSyncOptions): WorkspaceSyncController {
  const queryClient = useAppQueryClient()
  const notifications = useNotifications()
  const callScope = React.useMemo(
    () => (impersonationSessionId ? { impersonationSessionId } : undefined),
    [impersonationSessionId]
  )

  const [queue, setQueue] = React.useState<QueuedMutation[]>([])
  const queueRef = React.useRef<QueuedMutation[]>([])
  const scopeRef = React.useRef(scope)
  const storeIdRef = React.useRef(storeId)
  const isOnlineRef = React.useRef(notifications.isOnline)
  const flushingRef = React.useRef(false)
  const flushAgainRef = React.useRef(false)
  const deltaSyncInFlightRef = React.useRef<Promise<void> | null>(null)
  const syncSeqRef = React.useRef<number | null>(null)
  const runDeltaSyncRef = React.useRef<
    (reason: "sse_reconnected" | "online" | "manual") => Promise<void>
  >(async () => {})
  const retryTimerRef = React.useRef<number | null>(null)
  const delayTimerRef = React.useRef<number | null>(null)
  const [isFlushing, setIsFlushing] = React.useState(false)
  const [isDeltaSyncing, setIsDeltaSyncing] = React.useState(false)
  const [bgFetchingCount, setBgFetchingCount] = React.useState(0)
  const [isDelayed, setIsDelayed] = React.useState(false)
  const [lastDeltaSyncedAt, setLastDeltaSyncedAt] = React.useState<number | null>(null)
  const [lastSyncError, setLastSyncError] = React.useState<string | null>(null)

  React.useEffect(() => {
    scopeRef.current = scope
    storeIdRef.current = storeId
  }, [scope, storeId])

  React.useEffect(() => {
    isOnlineRef.current = notifications.isOnline
  }, [notifications.isOnline])

  const commitQueue = React.useCallback(
    (updater: (prev: readonly QueuedMutation[]) => QueuedMutation[]) => {
      const next = updater(queueRef.current)
      queueRef.current = next
      setQueue(next)
      if (isMerchantScopeReady(scopeRef.current)) {
        void savePersistentMutationQueue(
          defaultPersistenceDriver,
          scopeRef.current,
          next
        )
      }
      return next
    },
    []
  )

  const invalidateScopeDomain = React.useCallback(
    (targetScope: MerchantScope, domain: "orders" | "products" | "categories" | "store" | "team" | "inbox") => {
      if (!isMerchantScopeReady(targetScope)) return
      if (domain === "orders") {
        void queryClient.invalidateQueries({ queryKey: queryKeys.orders(targetScope) })
        void queryClient.invalidateQueries({ queryKey: queryKeys.analyticsRoot(targetScope) })
        void queryClient.invalidateQueries({ queryKey: queryKeys.finance(targetScope) })
        return
      }
      if (domain === "products") {
        void queryClient.invalidateQueries({ queryKey: queryKeys.products(targetScope) })
        return
      }
      if (domain === "categories") {
        void queryClient.invalidateQueries({ queryKey: queryKeys.categories(targetScope) })
        return
      }
      if (domain === "store") {
        void queryClient.invalidateQueries({ queryKey: queryKeys.store(targetScope) })
        return
      }
      if (domain === "team") {
        void queryClient.invalidateQueries({ queryKey: queryKeys.team(targetScope) })
        return
      }
      if (domain === "inbox") {
        void queryClient.invalidateQueries({ queryKey: queryKeys.inbox(targetScope) })
      }
    },
    [queryClient]
  )

  const executeEntry = React.useCallback(
    async (
      entry: QueuedMutation,
      targetScope: MerchantScope
    ): Promise<ApiResult<unknown>> => {
      const kind = entry.kind as WorkspaceSyncMutationKind
      const scopeCall = { idempotencyKey: entry.idempotencyKey }

      switch (kind) {
        case "inbox.send_message": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["inbox.send_message"]
          const res = await runServerAction(() =>
            sendInboxMessage(
              p.storeId,
              p.conversationId,
              p.body,
              p.impersonationSessionId,
              entry.idempotencyKey
            )
          )
          if (res.ok) {
            syncConversationMessageInCache({
              queryClient,
              scope: targetScope,
              message: res.data.message,
              conversation: res.data.conversation,
            })
          }
          return res
        }
        case "inbox.patch_conversation": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["inbox.patch_conversation"]
          const res = await runServerAction(() =>
            patchConversation(
              p.storeId,
              p.conversationId,
              p.body,
              p.impersonationSessionId
            )
          )
          if (res.ok) {
            syncConversationMessageInCache({
              queryClient,
              scope: targetScope,
              message: null,
              conversation: res.data,
            })
          }
          return res
        }
        case "inbox.react_message": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["inbox.react_message"]
          const res = await runServerAction(() =>
            reactInboxMessage(
              p.storeId,
              p.conversationId,
              p.messageId,
              p.body,
              p.impersonationSessionId
            )
          )
          if (res.ok) {
            syncConversationMessageInCache({
              queryClient,
              scope: targetScope,
              message: res.data,
              conversation: null,
            })
          }
          return res
        }
        case "category.toggle": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["category.toggle"]
          const res = await runServerAction(() =>
            updateCategory(
              p.storeId,
              p.categoryId,
              { active: p.active },
              {
                ...scopeCall,
                ...(p.impersonationSessionId
                  ? { impersonationSessionId: p.impersonationSessionId }
                  : {}),
              }
            )
          )
          if (res.ok) invalidateScopeDomain(targetScope, "categories")
          return res
        }
        case "category.reorder": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["category.reorder"]
          const results = await Promise.all(
            p.updates.map((item) =>
              runServerAction(() =>
                updateCategory(
                  p.storeId,
                  item.categoryId,
                  { sortOrder: item.sortOrder },
                  p.impersonationSessionId
                    ? { impersonationSessionId: p.impersonationSessionId }
                    : undefined
                )
              )
            )
          )
          const failed = results.find((item) => !item.ok)
          if (failed) return failed
          invalidateScopeDomain(targetScope, "categories")
          return results[0] ?? { ok: true, data: null }
        }
        case "store.bot_ui": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["store.bot_ui"]
          const res = await runServerAction(() =>
            updateBotUi(
              p.storeId,
              p.config,
              p.impersonationSessionId
                ? { impersonationSessionId: p.impersonationSessionId }
                : undefined
            )
          )
          if (res.ok) invalidateScopeDomain(targetScope, "store")
          return res
        }
        case "store.ai_config": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["store.ai_config"]
          const res = await runServerAction(() =>
            updateAiAutoReplyConfig(
              p.storeId,
              p.config,
              p.impersonationSessionId
                ? { impersonationSessionId: p.impersonationSessionId }
                : undefined
            )
          )
          if (res.ok) {
            if (typeof res.data === "object" && res.data !== null && "id" in res.data) {
              queryClient.setQueryData(queryKeys.store(targetScope), res.data)
            }
            invalidateScopeDomain(targetScope, "store")
          }
          return res
        }
        case "store.settings": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["store.settings"]
          const call = p.impersonationSessionId
            ? { impersonationSessionId: p.impersonationSessionId }
            : undefined
          if (p.action === "disconnect_bot") {
            const res = await runServerAction(() =>
              disconnectStoreBot(p.storeId, call)
            )
            if (res.ok) invalidateScopeDomain(targetScope, "store")
            return res
          }
          if (p.action === "reconnect_bot") {
            const res = await runServerAction(() =>
              reconnectStoreBot(p.storeId, call)
            )
            if (res.ok) invalidateScopeDomain(targetScope, "store")
            return res
          }
          if (p.basicsPatch) {
            const basicsRes = await runServerAction(() =>
              updateStoreBasics(p.storeId, p.basicsPatch!, call)
            )
            if (!basicsRes.ok) return basicsRes
          }
          if (p.paymentPatch) {
            const paymentRes = await runServerAction(() =>
              updatePaymentConfig(p.storeId, p.paymentPatch!, call)
            )
            if (!paymentRes.ok) return paymentRes
          }
          invalidateScopeDomain(targetScope, "store")
          return { ok: true, data: null }
        }
        case "staff.toggle_alerts": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["staff.toggle_alerts"]
          const res = await runServerAction(() =>
            updateMember(
              p.storeId,
              p.staffId,
              { receiveOrderAlerts: p.receiveOrderAlerts },
              p.impersonationSessionId
                ? { impersonationSessionId: p.impersonationSessionId }
                : undefined
            )
          )
          if (res.ok) invalidateScopeDomain(targetScope, "team")
          return res
        }
        case "product.update": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["product.update"]
          const res = await runServerAction(() =>
            updateProduct(
              p.storeId,
              p.productId,
              p.patch,
              p.impersonationSessionId
                ? { impersonationSessionId: p.impersonationSessionId }
                : undefined
            )
          )
          if (res.ok) invalidateScopeDomain(targetScope, "products")
          return res
        }
        case "product.delete": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["product.delete"]
          const res = await runServerAction(() =>
            deleteProduct(
              p.storeId,
              p.productId,
              p.impersonationSessionId
                ? { impersonationSessionId: p.impersonationSessionId }
                : undefined
            )
          )
          if (res.ok) invalidateScopeDomain(targetScope, "products")
          return res
        }
        case "order.verify_payment": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["order.verify_payment"]
          const res = await runServerAction(() =>
            verifyOrderPayment(p.storeId, p.orderId, {
              decision: p.decision,
              reason: p.reason,
              ...scopeCall,
              ...(p.impersonationSessionId
                ? { impersonationSessionId: p.impersonationSessionId }
                : {}),
            })
          )
          if (res.ok) invalidateScopeDomain(targetScope, "orders")
          return res
        }
        case "order.fulfill": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["order.fulfill"]
          const res = await runServerAction(() =>
            fulfillOrder(p.storeId, p.orderId, {
              status: p.status,
              ...(p.deliveryProviderId
                ? { deliveryProviderId: p.deliveryProviderId }
                : {}),
              ...(p.trackingNumber ? { trackingNumber: p.trackingNumber } : {}),
              ...(p.trackingUrl ? { trackingUrl: p.trackingUrl } : {}),
              ...scopeCall,
              ...(p.impersonationSessionId
                ? { impersonationSessionId: p.impersonationSessionId }
                : {}),
            })
          )
          if (res.ok) invalidateScopeDomain(targetScope, "orders")
          return res
        }
        case "order.cancel": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["order.cancel"]
          const res = await runServerAction(() =>
            cancelOrder(p.storeId, p.orderId, {
              ...scopeCall,
              ...(p.impersonationSessionId
                ? { impersonationSessionId: p.impersonationSessionId }
                : {}),
            })
          )
          if (res.ok) {
            invalidateScopeDomain(targetScope, "orders")
            invalidateScopeDomain(targetScope, "products")
          }
          return res
        }
        case "order.refund": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["order.refund"]
          const res = await runServerAction(() =>
            refundOrder(
              p.storeId,
              p.orderId,
              {
                amountMinor: p.amountMinor,
                reason: p.reason,
              },
              {
                ...scopeCall,
                ...(p.impersonationSessionId
                  ? { impersonationSessionId: p.impersonationSessionId }
                  : {}),
              }
            )
          )
          if (res.ok) {
            invalidateScopeDomain(targetScope, "orders")
            invalidateScopeDomain(targetScope, "products")
          }
          return res
        }
        case "order.cod_status": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["order.cod_status"]
          const res = await runServerAction(() =>
            updateOrderCodStatus(
              p.storeId,
              p.orderId,
              { codStatus: p.codStatus, note: p.note },
              {
                ...scopeCall,
                ...(p.impersonationSessionId
                  ? { impersonationSessionId: p.impersonationSessionId }
                  : {}),
              }
            )
          )
          if (res.ok) invalidateScopeDomain(targetScope, "orders")
          return res
        }
        case "inventory.adjust_stock": {
          const p = entry.payload as WorkspaceSyncMutationPayloads["inventory.adjust_stock"]
          const res = await runServerAction(() =>
            adjustStock(p.storeId, {
              variantId: p.variantId,
              delta: p.delta,
              reason: p.reason,
              note: p.note,
              ...scopeCall,
              ...(p.impersonationSessionId
                ? { impersonationSessionId: p.impersonationSessionId }
                : {}),
            })
          )
          if (res.ok) invalidateScopeDomain(targetScope, "products")
          return res
        }
      }
    },
    [invalidateScopeDomain, queryClient]
  )

  const handlePermanentRejection = React.useCallback(
    (entry: QueuedMutation, targetScope: MerchantScope, message: string, isConflict: boolean) => {
      if (entry.kind === "inbox.send_message") {
        const p = entry.payload as WorkspaceSyncMutationPayloads["inbox.send_message"]
        if (p.body.clientMessageId) {
          rollbackOptimisticInboxMessage({
            queryClient,
            scope: targetScope,
            conversationId: p.conversationId,
            clientMessageId: p.body.clientMessageId,
          })
        }
      }
      if (entry.entityRef?.entityType === "order") {
        invalidateScopeDomain(targetScope, "orders")
      } else if (
        entry.entityRef?.entityType === "product" ||
        entry.entityRef?.entityType === "variant"
      ) {
        invalidateScopeDomain(targetScope, "products")
      } else if (entry.entityRef?.entityType === "category") {
        invalidateScopeDomain(targetScope, "categories")
      }
      toast.warning({
        heading: isConflict
          ? `Server conflict: ${entry.label}`
          : `Sync failed: ${entry.label}`,
        description: message,
      })
    },
    [invalidateScopeDomain, queryClient]
  )

  const scheduleNextRetryTimer = React.useCallback(
    (items: readonly QueuedMutation[], triggerFlush: () => void) => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current)
        retryTimerRef.current = null
      }
      if (!isOnlineRef.current) return
      const delayMs = nextFlushDelayMs(items)
      if (delayMs === null) return
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null
        triggerFlush()
      }, delayMs)
    },
    []
  )

  const flushQueueRef = React.useRef<() => Promise<void>>(async () => {})

  const flushQueue = React.useCallback(async () => {
    const activeScope = scopeRef.current
    if (!isMerchantScopeReady(activeScope) || !isOnlineRef.current) {
      return
    }
    if (flushingRef.current) {
      flushAgainRef.current = true
      return
    }
    flushingRef.current = true
    setIsFlushing(true)
    try {
      while (isOnlineRef.current) {
        const now = Date.now()
        const due = queueRef.current.find(
          (item) => item.status === "pending" && item.nextRetryAt <= now
        )
        if (!due) break

        commitQueue((prev) => markMutationSyncing(prev, due.id, now))
        const result = await executeEntry(due, activeScope)
        if (!isMerchantScopeReady(scopeRef.current) || scopeRef.current.storeId !== activeScope.storeId) {
          break
        }

        if (result.ok) {
          setLastSyncError(null)
          setLastDeltaSyncedAt(Date.now())
          commitQueue((prev) => resolveMutationSuccess(prev, due.id))
        } else {
          const failureError = {
            status: result.status,
            code: result.code,
            message: result.message,
          }
          const resolved = resolveMutationFailure(
            queueRef.current,
            due.id,
            failureError
          )
          commitQueue(() => resolved.queue)
          const updated = resolved.item
          if (updated && updated.status !== "pending") {
            handlePermanentRejection(
              updated,
              activeScope,
              result.message,
              updated.status === "conflict"
            )
          } else {
            setLastSyncError(result.message)
          }
        }
      }
    } finally {
      flushingRef.current = false
      setIsFlushing(false)
      scheduleNextRetryTimer(queueRef.current, () => {
        void flushQueueRef.current()
      })
      if (flushAgainRef.current && isOnlineRef.current) {
        flushAgainRef.current = false
        void flushQueueRef.current()
      }
    }
  }, [
    commitQueue,
    executeEntry,
    handlePermanentRejection,
    scheduleNextRetryTimer,
  ])

  React.useEffect(() => {
    flushQueueRef.current = flushQueue
  }, [flushQueue])

  const runLegacyTimestampDeltaSync = React.useCallback(
    async (
      targetScope: MerchantScope,
      activeStoreId: string,
      detectedDeltas: Array<{
        entityType: "order" | "product"
        entityId: string
        updatedAt: string | null | undefined
      }>
    ) => {
      if (canViewOrders) {
        const orderEntries = queryClient.getQueriesData<
          InfiniteData<Page<OrderRecord>, string | undefined>
        >({
          queryKey: queryKeys.orders(targetScope),
        })
        const cachedOrders = orderEntries.flatMap(([, data]) =>
          data ? data.pages.flatMap((page) => page.data) : []
        )
        const orderWatermark = maxIsoTimestamp(
          cachedOrders.map((item) => item.updatedAt ?? item.createdAt)
        )
        if (orderWatermark) {
          let cursor: string | undefined
          for (let pageIndex = 0; pageIndex < MAX_FALLBACK_DELTA_PAGES; pageIndex += 1) {
            const ordersRes = await runServerAction(() =>
              clientReads.listOrders(
                activeStoreId,
                { updatedAfter: orderWatermark, cursor, limit: 100 },
                callScope
              )
            )
            if (!ordersRes.ok) {
              if (ordersRes.status >= 500 || ordersRes.status === 0) {
                setLastSyncError(ordersRes.message)
              }
              break
            }
            for (const order of ordersRes.data.data) {
              detectedDeltas.push({
                entityType: "order",
                entityId: order.id,
                updatedAt: order.updatedAt ?? order.createdAt,
              })
            }
            mergeOrdersDeltaInCache({
              queryClient,
              scope: targetScope,
              items: ordersRes.data.data,
            })
            if (!ordersRes.data.meta.hasMore || !ordersRes.data.meta.nextCursor) {
              break
            }
            cursor = ordersRes.data.meta.nextCursor
          }
        }
        void queryClient.invalidateQueries({
          queryKey: queryKeys.analyticsRoot(targetScope),
          refetchType: "active",
        })
        void queryClient.invalidateQueries({
          queryKey: queryKeys.finance(targetScope),
          refetchType: "active",
        })
      }

      if (canViewCatalog) {
        const productEntries = queryClient.getQueriesData<unknown>({
          queryKey: queryKeys.products(targetScope),
        })
        const cachedProducts: ProductRecord[] = []
        for (const [key, data] of productEntries) {
          if (!data) continue
          if (key[5] === "infinite") {
            const inf = data as InfiniteData<Page<ProductRecord>, string | undefined>
            cachedProducts.push(...inf.pages.flatMap((page) => page.data))
          } else if (key[5] === "page") {
            const pg = data as Page<ProductRecord>
            cachedProducts.push(...pg.data)
          }
        }
        const productWatermark = maxIsoTimestamp(
          cachedProducts.map((item) => item.updatedAt)
        )
        if (productWatermark) {
          let cursor: string | undefined
          for (let pageIndex = 0; pageIndex < MAX_FALLBACK_DELTA_PAGES; pageIndex += 1) {
            const productsRes = await runServerAction(() =>
              clientReads.listProducts(
                activeStoreId,
                { updatedAfter: productWatermark, cursor, limit: 100 },
                callScope
              )
            )
            if (!productsRes.ok) break
            for (const product of productsRes.data.data) {
              detectedDeltas.push({
                entityType: "product",
                entityId: product.id,
                updatedAt: product.updatedAt,
              })
            }
            mergeProductsDeltaInCache({
              queryClient,
              scope: targetScope,
              items: productsRes.data.data,
            })
            if (!productsRes.data.meta.hasMore || !productsRes.data.meta.nextCursor) {
              break
            }
            cursor = productsRes.data.meta.nextCursor
          }
        }
        void queryClient.invalidateQueries({
          queryKey: queryKeys.categories(targetScope),
          refetchType: "active",
        })
      }

      void queryClient.invalidateQueries({
        queryKey: queryKeys.store(targetScope),
        refetchType: "active",
      })
      if (canViewTeam) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.team(targetScope),
          refetchType: "active",
        })
      }
      if (canViewInbox) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.conversationsRoot(targetScope),
          refetchType: "active",
        })
      }
    },
    [callScope, canViewCatalog, canViewInbox, canViewOrders, canViewTeam, queryClient]
  )

  const runDeltaSync = React.useCallback(
    async (_reason: "sse_reconnected" | "online" | "manual") => {
      const targetScope = scopeRef.current
      const activeStoreId = storeIdRef.current
      if (
        !isMerchantScopeReady(targetScope) ||
        !activeStoreId ||
        !isOnlineRef.current
      ) {
        return
      }
      if (deltaSyncInFlightRef.current) {
        return deltaSyncInFlightRef.current
      }

      const task = (async () => {
        setIsDeltaSyncing(true)
        try {
          const detectedDeltas: Array<{
            entityType: "order" | "product"
            entityId: string
            updatedAt: string | null | undefined
          }> = []

          const currentSeq = syncSeqRef.current
          let fallbackNeeded = false
          let ordersTouched = false
          const invalidatedDomains = new Set<SyncEntityType>()

          if (currentSeq !== null) {
            let cursorSeq = currentSeq
            for (let pageIndex = 0; pageIndex < MAX_DELTA_SYNC_PAGES; pageIndex += 1) {
              const deltaRes = await runServerAction(() =>
                clientReads.getStoreSyncDelta(
                  activeStoreId,
                  { afterSeq: cursorSeq, limit: 100 },
                  callScope
                )
              )
              if (!deltaRes.ok) {
                if (deltaRes.status === 404 || deltaRes.status === 501) {
                  fallbackNeeded = true
                } else if (deltaRes.status >= 500 || deltaRes.status === 0) {
                  setLastSyncError(deltaRes.message)
                }
                break
              }

              const { meta, upserts, deletes, invalidations } = deltaRes.data
              cursorSeq = meta.nextSeq
              syncSeqRef.current = meta.nextSeq
              saveSyncCheckpoint(targetScope, meta.nextSeq)

              if (meta.resyncRequired) {
                fallbackNeeded = true
                break
              }

              if (canViewOrders && (upserts.orders.length > 0 || deletes.orders.length > 0)) {
                ordersTouched = true
                for (const order of upserts.orders) {
                  detectedDeltas.push({
                    entityType: "order",
                    entityId: order.id,
                    updatedAt: order.updatedAt ?? order.createdAt,
                  })
                }
                for (const deletedId of deletes.orders) {
                  detectedDeltas.push({
                    entityType: "order",
                    entityId: deletedId,
                    updatedAt: meta.serverTime,
                  })
                }
                mergeOrdersDeltaInCache({
                  queryClient,
                  scope: targetScope,
                  items: upserts.orders,
                  deletedIds: deletes.orders,
                })
              }

              if (
                canViewCatalog &&
                (upserts.products.length > 0 || deletes.products.length > 0)
              ) {
                for (const product of upserts.products) {
                  detectedDeltas.push({
                    entityType: "product",
                    entityId: product.id,
                    updatedAt: product.updatedAt,
                  })
                }
                for (const deletedId of deletes.products) {
                  detectedDeltas.push({
                    entityType: "product",
                    entityId: deletedId,
                    updatedAt: meta.serverTime,
                  })
                }
                mergeProductsDeltaInCache({
                  queryClient,
                  scope: targetScope,
                  items: upserts.products,
                  deletedIds: deletes.products,
                })
              }

              if (
                canViewCatalog &&
                (upserts.categories.length > 0 || deletes.categories.length > 0)
              ) {
                mergeCategoriesDeltaInCache({
                  queryClient,
                  scope: targetScope,
                  items: upserts.categories,
                  deletedIds: deletes.categories,
                })
              }

              for (const domain of invalidations) {
                invalidatedDomains.add(domain)
              }

              if (!meta.hasMore) break
            }
          } else {
            const bootRes = await runServerAction(() =>
              clientReads.getStoreSyncDelta(activeStoreId, {}, callScope)
            )
            if (bootRes.ok) {
              syncSeqRef.current = bootRes.data.meta.latestSeq
              saveSyncCheckpoint(targetScope, bootRes.data.meta.latestSeq)
            }
            fallbackNeeded = true
          }

          if (fallbackNeeded) {
            await runLegacyTimestampDeltaSync(
              targetScope,
              activeStoreId,
              detectedDeltas
            )
          } else {
            // Targeted invalidation only for domains with real actions since afterSeq.
            if (ordersTouched && canViewOrders) {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.analyticsRoot(targetScope),
                refetchType: "active",
              })
              void queryClient.invalidateQueries({
                queryKey: queryKeys.finance(targetScope),
                refetchType: "active",
              })
            }
            if (invalidatedDomains.has("store")) {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.store(targetScope),
                refetchType: "active",
              })
            }
            if (invalidatedDomains.has("team") && canViewTeam) {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.team(targetScope),
                refetchType: "active",
              })
            }
            if (invalidatedDomains.has("customer")) {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.customers(targetScope),
                refetchType: "active",
              })
            }
            if (invalidatedDomains.has("delivery")) {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.deliverySettings(targetScope),
                refetchType: "active",
              })
            }
            if (invalidatedDomains.has("qr")) {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.storeQrAccounts(targetScope),
                refetchType: "active",
              })
            }
            if (invalidatedDomains.has("billing")) {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.storeBilling(targetScope),
                refetchType: "active",
              })
            }
            if (invalidatedDomains.has("broadcast")) {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.broadcasts(targetScope),
                refetchType: "active",
              })
            }
          }

          if (detectedDeltas.length > 0 && queueRef.current.length > 0) {
            const conflictCheck = detectServerDeltaConflicts(
              queueRef.current,
              detectedDeltas
            )
            if (conflictCheck.conflicted.length > 0) {
              commitQueue(() => conflictCheck.queue)
              for (const item of conflictCheck.conflicted) {
                toast.warning({
                  heading: `Server conflict: ${item.label}`,
                  description:
                    item.lastError?.message ??
                    "Changed on server while offline.",
                })
              }
            }
          }

          setLastDeltaSyncedAt(Date.now())
          setLastSyncError(null)
        } finally {
          setIsDeltaSyncing(false)
          deltaSyncInFlightRef.current = null
        }
      })()

      deltaSyncInFlightRef.current = task
      return task
    },
    [
      callScope,
      canViewCatalog,
      canViewOrders,
      canViewTeam,
      commitQueue,
      queryClient,
      runLegacyTimestampDeltaSync,
    ]
  )

  React.useEffect(() => {
    runDeltaSyncRef.current = runDeltaSync
  }, [runDeltaSync])

  React.useEffect(() => {
    return subscribeScopeRevocation(() => {
      queueRef.current = []
      syncSeqRef.current = null
      setQueue([])
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current)
        retryTimerRef.current = null
      }
    })
  }, [])

  React.useEffect(() => {
    if (!isMerchantScopeReady(scope)) {
      let active = true
      queueRef.current = []
      syncSeqRef.current = null
      queueMicrotask(() => {
        if (active) setQueue([])
      })
      return () => {
        active = false
      }
    }
    let active = true
    void loadSyncCheckpoint(scope).then(async (restoredSeq) => {
      if (!active) return
      if (restoredSeq !== null) {
        syncSeqRef.current = restoredSeq
        if (isOnlineRef.current) {
          void runDeltaSyncRef.current("online")
        }
        return
      }
      if (!isOnlineRef.current || !storeIdRef.current) return
      const bootRes = await runServerAction(() =>
        clientReads.getStoreSyncDelta(storeIdRef.current, {}, callScope)
      )
      if (!active || !bootRes.ok) return
      syncSeqRef.current = bootRes.data.meta.latestSeq
      saveSyncCheckpoint(scope, bootRes.data.meta.latestSeq)
    })
    void loadPersistentMutationQueue(defaultPersistenceDriver, scope).then(
      (restored) => {
        if (!active) return
        queueRef.current = restored
        setQueue(restored)
        if (isOnlineRef.current && restored.some((entry) => entry.status === "pending")) {
          void flushQueueRef.current()
        } else {
          scheduleNextRetryTimer(restored, () => {
            void flushQueueRef.current()
          })
        }
      }
    )
    return () => {
      active = false
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current)
        retryTimerRef.current = null
      }
    }
  }, [
    callScope,
    scheduleNextRetryTimer,
    scope,
    scope.impersonationScope,
    scope.principalId,
    scope.storeId,
  ])

  React.useEffect(() => {
    return notifications.subscribeReconnect((info) => {
      void (async () => {
        await runDeltaSync(info.reason)
        if (isOnlineRef.current) {
          void flushQueueRef.current()
        }
      })()
    })
  }, [notifications, runDeltaSync])

  React.useEffect(() => {
    if (!isMerchantScopeReady(scope)) {
      return
    }
    const updateCount = () => {
      const count = queryClient.isFetching({
        queryKey: queryKeys.merchantStore(scope),
        predicate: (query) =>
          query.state.fetchStatus === "fetching" &&
          query.state.status !== "pending",
      })
      setBgFetchingCount(count)
    }
    updateCount()
    return queryClient.getQueryCache().subscribe(() => {
      updateCount()
    })
  }, [queryClient, scope])

  const effectiveBgFetchingCount = isMerchantScopeReady(scope) ? bgFetchingCount : 0
  const isSyncing =
    isFlushing ||
    isDeltaSyncing ||
    effectiveBgFetchingCount > 0 ||
    notifications.connectionState === "reconnecting"

  const busyWhileOnline =
    notifications.isOnline &&
    (isSyncing || notifications.connectionState === "connecting")
  if (!busyWhileOnline && isDelayed) {
    setIsDelayed(false)
  }
  const effectiveIsDelayed = busyWhileOnline && isDelayed

  React.useEffect(() => {
    if (!busyWhileOnline) {
      if (delayTimerRef.current !== null) {
        window.clearTimeout(delayTimerRef.current)
        delayTimerRef.current = null
      }
      return
    }
    if (delayTimerRef.current !== null || isDelayed) return
    delayTimerRef.current = window.setTimeout(() => {
      delayTimerRef.current = null
      setIsDelayed(true)
    }, SYNC_DELAY_THRESHOLD_MS)
  }, [
    busyWhileOnline,
    isDelayed,
  ])

  React.useEffect(() => {
    return () => {
      if (delayTimerRef.current !== null) {
        window.clearTimeout(delayTimerRef.current)
        delayTimerRef.current = null
      }
    }
  }, [])

  const runMutation = React.useCallback(
    async <K extends WorkspaceSyncMutationKind, T = unknown>(
      input: SubmitSyncMutationInput<K>
    ): Promise<SubmitSyncMutationOutcome<T>> => {
      const activeScope = scopeRef.current
      if (!isMerchantScopeReady(activeScope)) {
        return {
          status: "rejected",
          conflict: false,
          failure: {
            ok: false,
            status: 400,
            code: "VALIDATION_ERROR",
            message: "Store workspace is not ready yet.",
          },
        }
      }

      const { queue: nextQueue, item, deduplicated } = enqueueMutationInQueue(
        queueRef.current,
        {
          kind: input.kind,
          label: input.label,
          dedupeKey: input.dedupeKey,
          dedupeMode: input.dedupeMode,
          critical: input.critical,
          entityRef: input.entityRef ?? null,
          idempotencyKey: input.idempotencyKey,
          payload: input.payload,
        }
      )
      commitQueue(() => nextQueue)

      if (deduplicated && item.status === "syncing") {
        return { status: "queued", item }
      }

      if (!isOnlineRef.current) {
        scheduleNextRetryTimer(nextQueue, () => {
          void flushQueueRef.current()
        })
        return { status: "queued", item }
      }

      commitQueue((prev) => markMutationSyncing(prev, item.id))
      const result = await executeEntry(item, activeScope)

      if (result.ok) {
        setLastSyncError(null)
        setLastDeltaSyncedAt(Date.now())
        commitQueue((prev) => resolveMutationSuccess(prev, item.id))
        return { status: "completed", data: result.data as T }
      }

      const resolved = resolveMutationFailure(queueRef.current, item.id, {
        status: result.status,
        code: result.code,
        message: result.message,
      })
      commitQueue(() => resolved.queue)
      scheduleNextRetryTimer(resolved.queue, () => {
        void flushQueueRef.current()
      })

      if (resolved.item && resolved.item.status === "pending") {
        setLastSyncError(result.message)
        return { status: "queued", item: resolved.item }
      }

      const isConflict = resolved.item?.status === "conflict"
      if (resolved.item) {
        commitQueue((prev) => prev.filter((entry) => entry.id !== item.id || isConflict))
      }
      if (isConflict) {
        invalidateScopeDomain(activeScope, "orders")
        invalidateScopeDomain(activeScope, "products")
      }
      return {
        status: "rejected",
        conflict: isConflict,
        failure: {
          ok: false,
          status: result.status,
          code: result.code,
          message: result.message,
        },
      }
    },
    [commitQueue, executeEntry, invalidateScopeDomain, scheduleNextRetryTimer]
  )

  const syncNow = React.useCallback(async () => {
    if (!isOnlineRef.current) return
    setLastSyncError(null)
    commitQueue((prev) => resetFailedMutationsForRetry(prev, Date.now()))
    notifications.reconnectNow()
    await Promise.all([
      flushQueueRef.current(),
      runDeltaSync("manual"),
      notifications.refresh(),
    ])
  }, [commitQueue, notifications, runDeltaSync])

  const retryItem = React.useCallback(
    (id: string) => {
      if (!isOnlineRef.current) return
      commitQueue((prev) => resetFailedMutationsForRetry(prev, Date.now(), id))
      void flushQueueRef.current()
    },
    [commitQueue]
  )

  const dismissItem = React.useCallback(
    (id: string) => {
      const target = queueRef.current.find((entry) => entry.id === id)
      commitQueue((prev) => prev.filter((entry) => entry.id !== id))
      if (target?.kind === "inbox.send_message" && isMerchantScopeReady(scopeRef.current)) {
        const p = target.payload as WorkspaceSyncMutationPayloads["inbox.send_message"]
        if (p.body.clientMessageId) {
          rollbackOptimisticInboxMessage({
            queryClient,
            scope: scopeRef.current,
            conversationId: p.conversationId,
            clientMessageId: p.body.clientMessageId,
          })
        }
      }
    },
    [commitQueue, queryClient]
  )

  const notifyOrderChanged = React.useCallback(
    (orderId: string) => {
      const hasCriticalOrderPending = queueRef.current.some(
        (entry) =>
          entry.critical &&
          entry.entityRef?.entityType === "order" &&
          entry.entityRef.entityId === orderId &&
          (entry.status === "pending" || entry.status === "failed")
      )
      if (!hasCriticalOrderPending) return
      const flagged = detectServerDeltaConflicts(queueRef.current, [
        {
          entityType: "order",
          entityId: orderId,
          updatedAt: new Date().toISOString(),
        },
      ])
      if (flagged.conflicted.length > 0) {
        commitQueue(() => flagged.queue)
        for (const item of flagged.conflicted) {
          toast.warning({
            heading: `Server conflict: ${item.label}`,
            description:
              item.lastError?.message ??
              "Order changed on server — review before retrying.",
          })
        }
      }
    },
    [commitQueue]
  )

  let pendingCount = 0
  let failedCount = 0
  let conflictCount = 0
  for (const item of queue) {
    if (item.status === "pending" || item.status === "syncing") {
      pendingCount += 1
    } else if (item.status === "conflict") {
      conflictCount += 1
    } else if (item.status === "failed") {
      failedCount += 1
    }
  }

  const nextMutationRetryAt = React.useMemo(() => {
    let earliest: number | null = null
    for (const item of queue) {
      if (item.status !== "pending") continue
      if (earliest === null || item.nextRetryAt < earliest) {
        earliest = item.nextRetryAt
      }
    }
    return earliest
  }, [queue])

  const nextRetryAt =
    notifications.nextReconnectAt !== null && nextMutationRetryAt !== null
      ? Math.min(notifications.nextReconnectAt, nextMutationRetryAt)
      : (notifications.nextReconnectAt ?? nextMutationRetryAt)

  const combinedLastError = lastSyncError ?? notifications.lastError
  const isOffline =
    !notifications.isOnline || notifications.connectionState === "offline"

  const visible =
    isOffline ||
    effectiveIsDelayed ||
    pendingCount > 0 ||
    failedCount > 0 ||
    conflictCount > 0 ||
    combinedLastError !== null

  const status: WorkspaceSyncStatus = isOffline
    ? "offline"
    : conflictCount > 0 || failedCount > 0
      ? "error"
      : combinedLastError !== null
        ? "attention"
        : pendingCount > 0 || isSyncing
          ? effectiveIsDelayed
            ? "delayed"
            : "syncing"
          : "synced"

  const lastSyncedAt = React.useMemo(() => {
    const times = [
      lastQueryUpdatedAt,
      lastDeltaSyncedAt,
      notifications.lastConnectedAt,
    ].filter((value): value is number => typeof value === "number" && value > 0)
    return times.length > 0 ? Math.max(...times) : null
  }, [lastDeltaSyncedAt, lastQueryUpdatedAt, notifications.lastConnectedAt])

  return React.useMemo<WorkspaceSyncController>(
    () => ({
      visible,
      status,
      isOnline: notifications.isOnline,
      connectionState: notifications.connectionState,
      isSyncing,
      isDelayed: effectiveIsDelayed,
      lastSyncedAt,
      nextRetryAt,
      reconnectAttempt: notifications.reconnectAttempt,
      lastNotificationSeq: notifications.lastSeenSeq,
      lastInboxSeq: notifications.lastInboxSeq,
      lastError: combinedLastError,
      items: queue,
      pendingCount,
      failedCount,
      conflictCount,
      syncNow,
      retryItem,
      dismissItem,
      runMutation,
      notifyOrderChanged,
    }),
    [
      combinedLastError,
      conflictCount,
      dismissItem,
      effectiveIsDelayed,
      failedCount,
      isSyncing,
      lastSyncedAt,
      nextRetryAt,
      notifications.connectionState,
      notifications.isOnline,
      notifications.lastInboxSeq,
      notifications.lastSeenSeq,
      notifications.reconnectAttempt,
      notifyOrderChanged,
      pendingCount,
      queue,
      retryItem,
      runMutation,
      status,
      syncNow,
      visible,
    ]
  )
}
