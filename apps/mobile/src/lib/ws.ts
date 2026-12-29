import type { WsServerFrame, WsTicketResponse } from '@hangbong/contracts'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { AppState } from 'react-native'

import { api, API_URL } from './api'
import { useSession } from './session'

const PING_INTERVAL_MS = 25_000
const INITIAL_BACKOFF_MS = 2_000
const MAX_BACKOFF_MS = 30_000

function wsEndpointUrl(): string {
  return `${API_URL.replace(/^http/i, 'ws')}/api/v1/ws`
}

function sendFrame(socket: WebSocket | null, payload: Record<string, unknown>) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return
  try {
    socket.send(JSON.stringify(payload))
  } catch {
    // Fall back silently to polling when the socket is closing.
  }
}

/**
 * Lightweight WebSocket sync hook backed by `POST /api/v1/ws/ticket` and `/api/v1/ws`.
 * Invalidates React Query caches on live events and silently falls back to polling if
 * tickets or sockets are unavailable.
 */
export function useRealtimeSync(): void {
  const queryClient = useQueryClient()
  const { token, user, store } = useSession()
  const storeId = store?.id ?? null
  const approved = user?.approvalStatus === 'approved'

  const socketRef = useRef<WebSocket | null>(null)
  const authenticatedRef = useRef(false)
  const subscribedStoreRef = useRef<string | null>(null)
  const storeIdRef = useRef<string | null>(storeId)

  useEffect(() => {
    const previous = storeIdRef.current
    storeIdRef.current = storeId

    if (!authenticatedRef.current || !socketRef.current) return
    if (previous && previous !== storeId) {
      sendFrame(socketRef.current, { type: 'unsubscribe_store', storeId: previous })
      sendFrame(socketRef.current, { type: 'unsubscribe_inbox', storeId: previous })
      subscribedStoreRef.current = null
    }
    if (storeId && subscribedStoreRef.current !== storeId) {
      sendFrame(socketRef.current, { type: 'subscribe_store', storeId })
      sendFrame(socketRef.current, { type: 'subscribe_inbox', storeId })
      subscribedStoreRef.current = storeId
    }
  }, [storeId])

  useEffect(() => {
    if (!token || !approved) return

    let disposed = false
    let fatalStop = false
    let appActive = AppState.currentState === 'active'
    let backoffMs = INITIAL_BACKOFF_MS
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null
    let pingTimer: ReturnType<typeof setInterval> | null = null

    const clearTimers = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      if (pingTimer) {
        clearInterval(pingTimer)
        pingTimer = null
      }
    }

    const closeSocket = () => {
      authenticatedRef.current = false
      subscribedStoreRef.current = null
      const active = socketRef.current
      socketRef.current = null
      if (active) {
        active.onopen = null
        active.onmessage = null
        active.onerror = null
        active.onclose = null
        try {
          active.close()
        } catch {
          // Ignore close errors.
        }
      }
    }

    const handleFrame = (frame: WsServerFrame) => {
      switch (frame.type) {
        case 'auth.ok': {
          backoffMs = INITIAL_BACKOFF_MS
          authenticatedRef.current = true
          const activeStoreId = storeIdRef.current
          if (activeStoreId) {
            sendFrame(socketRef.current, { type: 'subscribe_store', storeId: activeStoreId })
            sendFrame(socketRef.current, { type: 'subscribe_inbox', storeId: activeStoreId })
            subscribedStoreRef.current = activeStoreId
          }
          break
        }
        case 'notification.created':
        case 'notification.read':
        case 'notification.read_all':
          void queryClient.invalidateQueries({ queryKey: ['notifications'] })
          break
        case 'order.changed':
          void queryClient.invalidateQueries({ queryKey: ['orders'] })
          void queryClient.invalidateQueries({ queryKey: ['order', frame.storeId, frame.event.orderId] })
          void queryClient.invalidateQueries({ queryKey: ['analytics'] })
          break
        case 'payment.verified':
          void queryClient.invalidateQueries({ queryKey: ['orders'] })
          void queryClient.invalidateQueries({ queryKey: ['analytics'] })
          void queryClient.invalidateQueries({ queryKey: ['inbox'] })
          break
        case 'inbox.message.created':
        case 'inbox.message.updated':
        case 'inbox.message.status_changed':
        case 'inbox.conversation.updated':
        case 'inbox.unread_count':
        case 'inbox.payment_request.updated':
          void queryClient.invalidateQueries({ queryKey: ['inbox'] })
          break
        case 'store.delivery_updated':
          void queryClient.invalidateQueries({ queryKey: ['delivery-settings', frame.storeId] })
          void queryClient.invalidateQueries({ queryKey: ['store-detail', frame.storeId] })
          break
        case 'store.qr_updated':
          void queryClient.invalidateQueries({ queryKey: ['qr-accounts', frame.storeId] })
          void queryClient.invalidateQueries({ queryKey: ['payway-config', frame.storeId] })
          void queryClient.invalidateQueries({ queryKey: ['store-detail', frame.storeId] })
          void queryClient.invalidateQueries({ queryKey: ['finance', 'payway-config', frame.storeId] })
          break
        case 'store.customers_updated':
          void queryClient.invalidateQueries({ queryKey: ['customers', frame.storeId] })
          void queryClient.invalidateQueries({ queryKey: ['customer-labels', frame.storeId] })
          if (frame.customerId) {
            void queryClient.invalidateQueries({ queryKey: ['customer', frame.storeId, frame.customerId] })
          } else {
            void queryClient.invalidateQueries({ queryKey: ['customer', frame.storeId] })
          }
          break
        case 'store.broadcasts_updated':
          void queryClient.invalidateQueries({ queryKey: ['broadcasts', frame.storeId] })
          if (frame.broadcastId) {
            void queryClient.invalidateQueries({ queryKey: ['broadcast', frame.storeId, frame.broadcastId] })
          }
          break
        case 'store.billing_updated':
          void queryClient.invalidateQueries({ queryKey: ['billing-overview', frame.storeId] })
          break
        case 'channel.connection.updated':
          void queryClient.invalidateQueries({ queryKey: ['store-channels', frame.storeId] })
          void queryClient.invalidateQueries({ queryKey: ['store-detail', frame.storeId] })
          break
        default:
          break
      }
    }

    const scheduleReconnect = () => {
      if (disposed || fatalStop || !appActive || reconnectTimer) return
      const delay = backoffMs
      backoffMs = Math.min(MAX_BACKOFF_MS, backoffMs * 2)
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null
        void connect()
      }, delay)
    }

    const connect = async () => {
      if (disposed || fatalStop || !appActive || socketRef.current) return

      let ticket: string
      try {
        const res = await api<{ data: WsTicketResponse }>('/api/v1/ws/ticket', {
          method: 'POST',
          token,
        })
        ticket = res.data.ticket
      } catch {
        scheduleReconnect()
        return
      }

      if (disposed || fatalStop || !appActive) return

      let ws: WebSocket
      try {
        ws = new WebSocket(wsEndpointUrl())
      } catch {
        scheduleReconnect()
        return
      }

      socketRef.current = ws

      ws.onopen = () => {
        sendFrame(ws, { type: 'auth', ticket })
        if (pingTimer) clearInterval(pingTimer)
        pingTimer = setInterval(() => {
          sendFrame(ws, { type: 'ping' })
        }, PING_INTERVAL_MS)
      }

      ws.onmessage = (event) => {
        if (typeof event.data !== 'string') return
        try {
          const parsed = JSON.parse(event.data) as WsServerFrame
          if (parsed && typeof parsed.type === 'string') {
            handleFrame(parsed)
          }
        } catch {
          // Ignore malformed frames.
        }
      }

      ws.onerror = () => {
        // Close event handles teardown and backoff.
      }

      ws.onclose = (event) => {
        if (pingTimer) {
          clearInterval(pingTimer)
          pingTimer = null
        }
        authenticatedRef.current = false
        subscribedStoreRef.current = null
        if (socketRef.current === ws) {
          socketRef.current = null
        }
        // Auth or origin rejections shouldn't trigger tight reconnect loops.
        if (event.code === 4001 || event.code === 4003) {
          fatalStop = true
          return
        }
        scheduleReconnect()
      }
    }

    const appStateSub = AppState.addEventListener('change', (state) => {
      appActive = state === 'active'
      if (appActive) {
        void connect()
      } else {
        clearTimers()
        closeSocket()
      }
    })

    void connect()

    return () => {
      disposed = true
      appStateSub.remove()
      clearTimers()
      closeSocket()
    }
  }, [token, approved, queryClient])
}
