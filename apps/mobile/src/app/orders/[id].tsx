import { formatMinor, hasStorePermission } from '@hangbong/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { type SFSymbol } from 'expo-symbols'
import { useRef, useState, type ReactNode } from 'react'
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AppIcon, GroupedDivider, GroupedSection, triggerHaptic } from '@/components/auth-ui'
import { NativeButton } from '@/components/native-button'
import { StateView, StatusChip } from '@/components/ui'
import { mediaSource } from '@/lib/api'
import { customerName, formatWhen, ORDER_STATUS, paymentMethodLabel } from '@/lib/format'
import {
  canCancelOrder,
  canResendDelivery,
  canUpdateCodStatus,
  getNextFulfillmentActions,
  getRefundableMinor,
  makeIdempotencyKey,
  ordersApi,
  parseMinorAmountInput,
  type FulfillmentActionSpec,
  type OrderDetail,
  type OrderPaymentProof,
  type OrderTransaction,
} from '@/lib/orders-api'
import { useSession } from '@/lib/session'
import { useTheme, type Tone } from '@/lib/theme'

const ORIGIN_LABELS: Record<string, string> = {
  telegram: 'Telegram',
  storefront: 'Storefront',
  inbox: 'Inbox',
  pos: 'POS',
}

const PROOF_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: 'Pending review', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
  rejected: { label: 'Rejected', tone: 'red' },
}

const TX_STATUS: Record<string, { label: string; tone: Tone }> = {
  succeeded: { label: 'Succeeded', tone: 'green' },
  paid: { label: 'Paid', tone: 'green' },
  pending: { label: 'Pending', tone: 'amber' },
  failed: { label: 'Failed', tone: 'red' },
  refunded: { label: 'Refunded', tone: 'gray' },
  expired: { label: 'Expired', tone: 'gray' },
}

const COD_STATUS: Record<string, { label: string; tone: Tone }> = {
  unpaid: { label: 'COD unpaid', tone: 'amber' },
  collected: { label: 'COD collected', tone: 'green' },
  failed: { label: 'COD failed', tone: 'red' },
}

function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false
  return /^https?:\/\/\S+$/i.test(url.trim())
}

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const theme = useTheme()
  const { token, store } = useSession()
  const queryClient = useQueryClient()
  const [refreshing, setRefreshing] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const [shippingAction, setShippingAction] = useState<FulfillmentActionSpec | null>(null)
  const [refundOpen, setRefundOpen] = useState(false)

  const canView = Boolean(store && hasStorePermission(store.role, 'orders:view'))

  const orderQuery = useQuery({
    queryKey: ['order', store?.id, id],
    enabled: Boolean(store && id && canView),
    queryFn: ({ signal }) => ordersApi.get(store!.id, id, token, signal),
  })

  const proofsQuery = useQuery({
    queryKey: ['order-proofs', store?.id, id],
    enabled: Boolean(store && id && canView),
    queryFn: ({ signal }) => ordersApi.listProofs(store!.id, id, token, signal),
  })

  const transactionsQuery = useQuery({
    queryKey: ['order-transactions', store?.id, id],
    enabled: Boolean(store && id && canView),
    queryFn: ({ signal }) => ordersApi.listTransactions(store!.id, id, token, signal),
  })

  const invalidateOrderGraph = (updated?: OrderDetail) => {
    if (!store) return
    if (updated) {
      queryClient.setQueryData(['order', store.id, id], updated)
    }
    void queryClient.invalidateQueries({ queryKey: ['order', store.id, id] })
    void queryClient.invalidateQueries({ queryKey: ['order-proofs', store.id, id] })
    void queryClient.invalidateQueries({ queryKey: ['order-transactions', store.id, id] })
    void queryClient.invalidateQueries({ queryKey: ['orders'] })
    void queryClient.invalidateQueries({ queryKey: ['analytics'] })
  }

  const attemptKeys = useRef<Map<string, string>>(new Map())
  const idempotencyKeyFor = (op: string, payloadKey: string) => {
    const cacheKey = `${op}:${payloadKey}`
    const existing = attemptKeys.current.get(cacheKey)
    if (existing) return existing
    const next = makeIdempotencyKey(op)
    attemptKeys.current.set(cacheKey, next)
    return next
  }

  const fulfillMutation = useMutation({
    mutationFn: (body: {
      status: FulfillmentActionSpec['status']
      trackingNumber?: string
      trackingUrl?: string
    }) =>
      ordersApi.fulfill(
        store!.id,
        id,
        token,
        body,
        idempotencyKeyFor('fulfill', JSON.stringify(body))
      ),
    onSuccess: (updated) => {
      attemptKeys.current.clear()
      triggerHaptic('success')
      setActionError(null)
      setActionNotice(`Order updated to ${ORDER_STATUS[updated.status].label}.`)
      setShippingAction(null)
      invalidateOrderGraph(updated)
    },
    onError: (err) => {
      triggerHaptic('error')
      setActionNotice(null)
      setActionError(err.message)
    },
  })

  const cancelMutation = useMutation({
    mutationFn: () => ordersApi.cancel(store!.id, id, token, idempotencyKeyFor('cancel', id)),
    onSuccess: (updated) => {
      attemptKeys.current.clear()
      triggerHaptic('success')
      setActionError(null)
      setActionNotice('Order cancelled and reserved stock released.')
      invalidateOrderGraph(updated)
    },
    onError: (err) => {
      triggerHaptic('error')
      setActionNotice(null)
      setActionError(err.message)
    },
  })

  const resendMutation = useMutation({
    mutationFn: () => ordersApi.resendDelivery(store!.id, id, token),
    onSuccess: () => {
      triggerHaptic('success')
      setActionError(null)
      setActionNotice('Delivery confirmation has been queued for the customer.')
    },
    onError: (err) => {
      triggerHaptic('error')
      setActionNotice(null)
      setActionError(err.message)
    },
  })

  const codMutation = useMutation({
    mutationFn: (codStatus: 'collected' | 'failed') =>
      ordersApi.updateCodStatus(
        store!.id,
        id,
        token,
        { codStatus },
        idempotencyKeyFor('cod', codStatus)
      ),
    onSuccess: ({ order: updated }) => {
      attemptKeys.current.clear()
      triggerHaptic('success')
      setActionError(null)
      setActionNotice(
        updated.codStatus === 'collected'
          ? 'COD payment marked as collected.'
          : 'COD payment marked as failed.'
      )
      invalidateOrderGraph(updated)
    },
    onError: (err) => {
      triggerHaptic('error')
      setActionNotice(null)
      setActionError(err.message)
    },
  })

  const refundMutation = useMutation({
    mutationFn: (input: { amountMinor: number; reason?: string }) =>
      ordersApi.refund(
        store!.id,
        id,
        token,
        input,
        idempotencyKeyFor('refund', JSON.stringify(input))
      ),
    onSuccess: ({ order: updated }) => {
      attemptKeys.current.clear()
      triggerHaptic('success')
      setActionError(null)
      setActionNotice('Refund recorded successfully.')
      setRefundOpen(false)
      invalidateOrderGraph(updated)
    },
    onError: (err) => {
      triggerHaptic('error')
      setActionNotice(null)
      setActionError(err.message)
    },
  })

  if (!store) {
    return (
      <>
        <Stack.Screen options={{ title: 'Order' }} />
        <ScrollView
          style={{ backgroundColor: theme.groupedBackground }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ flexGrow: 1 }}>
          <StateView
            title="No store selected"
            message="Select or create a store first."
            action={{ label: 'Go to Orders', onPress: () => router.back() }}
          />
        </ScrollView>
      </>
    )
  }

  if (!canView) {
    return (
      <>
        <Stack.Screen options={{ title: 'Order' }} />
        <ScrollView
          style={{ backgroundColor: theme.groupedBackground }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ flexGrow: 1 }}>
          <StateView
            title="Access denied"
            message={`Your role (${store.role.replaceAll('_', ' ')}) does not allow viewing orders.`}
          />
        </ScrollView>
      </>
    )
  }

  const order = orderQuery.data
  if (!order) {
    return (
      <>
        <Stack.Screen options={{ title: 'Order' }} />
        <ScrollView
          style={{ backgroundColor: theme.groupedBackground }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ flexGrow: 1 }}>
          {orderQuery.error ? (
            <StateView
              title="Could not load this order"
              message={orderQuery.error.message}
              action={{ label: 'Try again', onPress: () => void orderQuery.refetch() }}
            />
          ) : (
            <StateView loading />
          )}
        </ScrollView>
      </>
    )
  }

  const canVerify =
    order.status === 'awaiting_verification' && hasStorePermission(store.role, 'payment:verify')
  const canFulfill = hasStorePermission(store.role, 'orders:fulfill')
  const canCancel = hasStorePermission(store.role, 'orders:cancel') && canCancelOrder(order)
  const canCod =
    hasStorePermission(store.role, 'orders:verify_payment') && canUpdateCodStatus(order)
  const refundableMinor = getRefundableMinor(order)
  const canRefund = hasStorePermission(store.role, 'finance:refund') && refundableMinor > 0
  const fulfillmentActions = canFulfill ? getNextFulfillmentActions(order) : []
  const canResend = canFulfill && canResendDelivery(order)

  const hasOrderActions =
    fulfillmentActions.length > 0 || canCod || canResend || canRefund || canCancel

  const anyActionPending =
    fulfillMutation.isPending ||
    cancelMutation.isPending ||
    resendMutation.isPending ||
    codMutation.isPending ||
    refundMutation.isPending

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([
      orderQuery.refetch(),
      proofsQuery.refetch(),
      transactionsQuery.refetch(),
    ])
    setRefreshing(false)
  }

  const handleFulfillmentPress = (spec: FulfillmentActionSpec) => {
    triggerHaptic('light')
    setActionError(null)
    if (spec.needsTracking) {
      setShippingAction(spec)
      return
    }
    Alert.alert(spec.confirmTitle, spec.confirmMessage, [
      { text: 'Cancel', style: 'cancel' },
      { text: spec.label, onPress: () => fulfillMutation.mutate({ status: spec.status }) },
    ])
  }

  const handleCodPress = (next: 'collected' | 'failed') => {
    triggerHaptic('light')
    setActionError(null)
    Alert.alert(
      next === 'collected' ? 'Mark COD collected?' : 'Mark COD failed?',
      next === 'collected'
        ? `Confirm you received ${formatMinor(order.totalMinor, order.currency)} for ${order.orderNumber}.`
        : `Record that cash collection failed for ${order.orderNumber}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: next === 'collected' ? 'Mark Collected' : 'Mark Failed',
          style: next === 'failed' ? 'destructive' : 'default',
          onPress: () => codMutation.mutate(next),
        },
      ]
    )
  }

  const handleResendPress = () => {
    triggerHaptic('light')
    setActionError(null)
    Alert.alert(
      'Resend delivery?',
      `Queue the paid confirmation / digital items again for ${order.orderNumber}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Resend', onPress: () => resendMutation.mutate() },
      ]
    )
  }

  const handleCancelPress = () => {
    triggerHaptic('light')
    setActionError(null)
    Alert.alert(
      'Cancel order?',
      `Cancel ${order.orderNumber} and release its reserved stock. This cannot be undone.`,
      [
        { text: 'Keep Order', style: 'cancel' },
        { text: 'Cancel Order', style: 'destructive', onPress: () => cancelMutation.mutate() },
      ]
    )
  }

  const proofs = proofsQuery.data ?? (order.latestProof ? [order.latestProof] : [])
  const transactions = transactionsQuery.data ?? []

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      <Stack.Screen options={{ title: order.orderNumber }} />
      <ScrollView
        style={{ backgroundColor: theme.groupedBackground }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 48 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={theme.muted as string}
          />
        }>
        <SummarySection order={order} />

        {actionError ? (
          <View
            accessibilityLiveRegion="polite"
            style={{
              backgroundColor: theme.tones.red.bg,
              borderRadius: 12,
              borderCurve: 'continuous',
              padding: 12,
            }}>
            <Text selectable style={{ color: theme.tones.red.fg, fontSize: 14, lineHeight: 20 }}>
              {actionError}
            </Text>
          </View>
        ) : actionNotice ? (
          <View
            accessibilityLiveRegion="polite"
            style={{
              backgroundColor: theme.tones.green.bg,
              borderRadius: 12,
              borderCurve: 'continuous',
              padding: 12,
            }}>
            <Text style={{ color: theme.tones.green.fg, fontSize: 14, lineHeight: 20 }}>
              {actionNotice}
            </Text>
          </View>
        ) : null}

        <PaymentSlipSection order={order} proofs={proofs} />

        <CustomerSection order={order} />

        <ItemsSection order={order} />

        {transactions.length > 0 ? <TransactionsSection transactions={transactions} /> : null}

        {hasOrderActions ? (
          <GroupedSection header="Actions">
            {fulfillmentActions.map((spec, index) => (
              <View key={spec.status}>
                {index > 0 ? <GroupedDivider inset={46} /> : null}
                <ActionRow
                  testID={`action-fulfill-${spec.status}`}
                  icon={
                    spec.status === 'preparing'
                      ? 'shippingbox'
                      : spec.status === 'ready_for_pickup'
                        ? 'bag.fill'
                        : spec.status === 'shipped'
                          ? 'bicycle'
                          : 'checkmark.circle.fill'
                  }
                  fallback=">"
                  label={spec.label}
                  color={spec.status === 'completed' ? theme.systemGreen : theme.accent}
                  disabled={anyActionPending}
                  onPress={() => handleFulfillmentPress(spec)}
                />
              </View>
            ))}

            {canCod ? (
              <>
                {fulfillmentActions.length > 0 ? <GroupedDivider inset={46} /> : null}
                <ActionRow
                  testID="action-cod-collected"
                  icon="banknote.fill"
                  fallback="$"
                  label="Mark COD Collected"
                  color={theme.systemGreen}
                  disabled={anyActionPending}
                  onPress={() => handleCodPress('collected')}
                />
                <GroupedDivider inset={46} />
                <ActionRow
                  testID="action-cod-failed"
                  icon="exclamationmark.triangle.fill"
                  fallback="!"
                  label="Mark COD Failed"
                  color={theme.systemOrange}
                  disabled={anyActionPending}
                  onPress={() => handleCodPress('failed')}
                />
              </>
            ) : null}

            {canResend ? (
              <>
                {fulfillmentActions.length > 0 || canCod ? <GroupedDivider inset={46} /> : null}
                <ActionRow
                  testID="action-resend"
                  icon="paperplane.fill"
                  fallback="R"
                  label="Resend Delivery Confirmation"
                  color={theme.accent}
                  disabled={anyActionPending}
                  onPress={handleResendPress}
                />
              </>
            ) : null}

            {canRefund ? (
              <>
                {fulfillmentActions.length > 0 || canCod || canResend ? (
                  <GroupedDivider inset={46} />
                ) : null}
                <ActionRow
                  testID="action-refund"
                  icon="arrow.uturn.backward.circle"
                  fallback="↩"
                  label={`Issue Refund (up to ${formatMinor(refundableMinor, order.currency)})`}
                  color={theme.systemOrange}
                  disabled={anyActionPending}
                  onPress={() => {
                    triggerHaptic('light')
                    setActionError(null)
                    setRefundOpen(true)
                  }}
                />
              </>
            ) : null}

            {canCancel ? (
              <>
                {fulfillmentActions.length > 0 || canCod || canResend || canRefund ? (
                  <GroupedDivider inset={46} />
                ) : null}
                <ActionRow
                  testID="action-cancel"
                  icon="xmark.circle"
                  fallback="×"
                  label="Cancel Order"
                  color={theme.systemRed}
                  destructive
                  disabled={anyActionPending}
                  onPress={handleCancelPress}
                />
              </>
            ) : null}
          </GroupedSection>
        ) : null}
      </ScrollView>

      {canVerify ? (
        <VerifyBar
          order={order}
          storeId={store.id}
          onUpdated={(updated) => {
            setActionError(null)
            setActionNotice(null)
            invalidateOrderGraph(updated)
          }}
        />
      ) : null}

      {shippingAction ? (
        <ShippingModal
          key={`${shippingAction.status}-${order.trackingNumber ?? ''}-${order.trackingUrl ?? ''}`}
          action={shippingAction}
          order={order}
          pending={fulfillMutation.isPending}
          error={fulfillMutation.error?.message ?? null}
          onClose={() => {
            setShippingAction(null)
            fulfillMutation.reset()
          }}
          onSubmit={(trackingNumber, trackingUrl) => {
            fulfillMutation.mutate({
              status: shippingAction.status,
              trackingNumber: trackingNumber || undefined,
              trackingUrl: trackingUrl || undefined,
            })
          }}
        />
      ) : null}

      {refundOpen ? (
        <RefundModal
          key={`${order.currency}-${refundableMinor}`}
          order={order}
          refundableMinor={refundableMinor}
          pending={refundMutation.isPending}
          error={refundMutation.error?.message ?? null}
          onClose={() => {
            setRefundOpen(false)
            refundMutation.reset()
          }}
          onSubmit={(amountMinor, reason) => refundMutation.mutate({ amountMinor, reason })}
        />
      ) : null}
    </KeyboardAvoidingView>
  )
}

function KeyValueRow({
  label,
  value,
  strong,
  valueColor,
  selectable,
}: {
  label: string
  value: string
  strong?: boolean
  valueColor?: string
  selectable?: boolean
}) {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: 16,
        paddingHorizontal: 16,
        paddingVertical: 11,
      }}>
      <Text
        style={{
          color: strong ? theme.text : theme.muted,
          fontSize: 15,
          fontWeight: strong ? '600' : '400',
          lineHeight: 21,
        }}>
        {label}
      </Text>
      <Text
        selectable={selectable}
        style={{
          flexShrink: 1,
          textAlign: 'right',
          color: valueColor ?? theme.text,
          fontSize: 15,
          fontWeight: strong ? '700' : '500',
          lineHeight: 21,
          fontVariant: ['tabular-nums'],
        }}>
        {value}
      </Text>
    </View>
  )
}

function ActionRow({
  icon,
  fallback,
  label,
  color,
  destructive,
  disabled,
  onPress,
  testID,
}: {
  icon: Parameters<typeof AppIcon>[0]['name']
  fallback: string
  label: string
  color: Parameters<typeof AppIcon>[0]['color']
  destructive?: boolean
  disabled?: boolean
  onPress: () => void
  testID?: string
}) {
  const theme = useTheme()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 48,
        paddingHorizontal: 16,
        gap: 12,
        opacity: disabled ? 0.5 : pressed ? 0.65 : 1,
      })}>
      <AppIcon name={icon} fallbackText={fallback} color={color} size={18} />
      <Text
        style={{
          flex: 1,
          color: destructive ? theme.systemRed : theme.text,
          fontSize: 16,
          fontWeight: '500',
          lineHeight: 22,
        }}>
        {label}
      </Text>
      <AppIcon name="chevron.right" fallbackText=">" color={theme.muted} size={13} />
    </Pressable>
  )
}

function statusHeroIcon(status: OrderDetail['status']): {
  icon: SFSymbol
  fallback: string
  headline: string
} {
  switch (status) {
    case 'awaiting_verification':
      return { icon: 'clock.fill', fallback: '!', headline: 'Payment awaiting review' }
    case 'pending_payment':
      return { icon: 'hourglass', fallback: '…', headline: 'Waiting for payment' }
    case 'partially_paid':
      return { icon: 'circle.lefthalf.filled', fallback: '½', headline: 'Partially paid' }
    case 'paid':
      return { icon: 'checkmark.seal.fill', fallback: '✓', headline: 'Payment confirmed' }
    case 'preparing':
      return { icon: 'shippingbox.fill', fallback: 'P', headline: 'Preparing order' }
    case 'shipped':
      return { icon: 'bicycle', fallback: '→', headline: 'Out for delivery' }
    case 'ready_for_pickup':
      return { icon: 'bag.fill', fallback: 'B', headline: 'Ready for pickup' }
    case 'completed':
      return { icon: 'checkmark.circle.fill', fallback: '✓', headline: 'Order completed' }
    case 'partially_refunded':
      return { icon: 'arrow.uturn.backward.circle.fill', fallback: '↩', headline: 'Partially refunded' }
    case 'refunded':
      return { icon: 'arrow.uturn.backward.circle.fill', fallback: '↩', headline: 'Order refunded' }
    case 'rejected':
      return { icon: 'xmark.octagon.fill', fallback: '×', headline: 'Payment rejected' }
    case 'expired':
    case 'cancelled':
    default:
      return { icon: 'minus.circle.fill', fallback: '–', headline: 'Order cancelled' }
  }
}

type TimelineStepState = 'done' | 'current' | 'upcoming'

function buildFulfillmentTimeline(order: OrderDetail): {
  steps: { key: string; label: string; state: TimelineStepState }[]
  terminalNote: { text: string; tone: Tone } | null
} {
  const isTerminalClosed =
    order.paymentStatus === 'rejected' ||
    order.paymentStatus === 'expired' ||
    order.paymentStatus === 'failed' ||
    order.fulfillmentStatus === 'cancelled'
  const isRefunded = order.paymentStatus === 'refunded'
  const isPartiallyRefunded = order.paymentStatus === 'partially_refunded'

  const isPaid =
    order.paymentStatus === 'paid' || isPartiallyRefunded || isRefunded
  const isCod = order.paymentMethod === 'cod'
  const fulfilledStepLabel = order.fulfillmentMode === 'pickup' ? 'Pickup' : 'Shipped'

  const f = order.fulfillmentStatus
  const preparingDone =
    f === 'preparing' || f === 'shipped' || f === 'ready_for_pickup' || f === 'completed'
  const shippedDone = f === 'shipped' || f === 'ready_for_pickup' || f === 'completed'
  const completedDone = f === 'completed'

  const steps: { key: string; label: string; state: TimelineStepState }[] = [
    { key: 'placed', label: 'Placed', state: 'done' },
    {
      key: 'paid',
      label: isCod && !isPaid ? 'COD' : 'Paid',
      state: isPaid
        ? 'done'
        : isTerminalClosed
          ? 'upcoming'
          : 'current',
    },
    {
      key: 'preparing',
      label: 'Prep',
      state: preparingDone
        ? completedDone || shippedDone
          ? 'done'
          : 'current'
        : isPaid && !isTerminalClosed
          ? 'current'
          : 'upcoming',
    },
    {
      key: 'shipped',
      label: fulfilledStepLabel,
      state: shippedDone
        ? completedDone
          ? 'done'
          : 'current'
        : 'upcoming',
    },
    {
      key: 'done',
      label: 'Done',
      state: completedDone ? 'done' : 'upcoming',
    },
  ]

  // Keep at most one glowing "current" node for crisp visual focus.
  if (isPaid && f === 'preparing') {
    steps[2]!.state = 'current'
  } else if (isPaid && (f === 'shipped' || f === 'ready_for_pickup')) {
    steps[2]!.state = 'done'
    steps[3]!.state = 'current'
  } else if (completedDone) {
    steps.forEach((s) => {
      s.state = 'done'
    })
  } else if (isTerminalClosed) {
    steps[2]!.state = 'upcoming'
    steps[3]!.state = 'upcoming'
    steps[4]!.state = 'upcoming'
  } else if (!isPaid && isCod && preparingDone) {
    steps[1]!.state = 'upcoming'
    steps[2]!.state = shippedDone ? 'done' : 'current'
    steps[3]!.state = completedDone ? 'done' : shippedDone ? 'current' : 'upcoming'
  }

  let terminalNote: { text: string; tone: Tone } | null = null
  if (order.paymentStatus === 'rejected') {
    terminalNote = {
      text: order.rejectionReason
        ? `Rejected: ${order.rejectionReason}`
        : 'Payment was rejected and reserved stock was released.',
      tone: 'red',
    }
  } else if (order.paymentStatus === 'expired') {
    terminalNote = { text: 'Order expired before payment was completed.', tone: 'gray' }
  } else if (order.fulfillmentStatus === 'cancelled' || order.paymentStatus === 'failed') {
    terminalNote = { text: 'Order was cancelled and stock was released.', tone: 'gray' }
  } else if (isRefunded) {
    terminalNote = {
      text: `Full refund issued (${formatMinor(order.refundedMinor, order.currency)}).`,
      tone: 'gray',
    }
  } else if (isPartiallyRefunded) {
    terminalNote = {
      text: `Partial refund issued (${formatMinor(order.refundedMinor, order.currency)}).`,
      tone: 'amber',
    }
  }

  return { steps, terminalNote }
}

const HERO_SHADOW: Record<Tone, string> = {
  gray: 'rgba(142, 142, 147, 0.14)',
  blue: 'rgba(0, 122, 255, 0.12)',
  green: 'rgba(52, 199, 89, 0.13)',
  amber: 'rgba(255, 149, 0, 0.14)',
  red: 'rgba(255, 59, 48, 0.13)',
}

function SummarySection({ order }: { order: OrderDetail }) {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const status = ORDER_STATUS[order.status]
  const hero = statusHeroIcon(order.status)
  const codInfo = order.codStatus ? COD_STATUS[order.codStatus] : null
  const { steps, terminalNote } = buildFulfillmentTimeline(order)
  const activeStepColor =
    status.tone === 'green'
      ? theme.systemGreen
      : status.tone === 'amber'
        ? theme.systemOrange
        : status.tone === 'red'
          ? theme.systemRed
          : theme.accent

  return (
    <View
      style={{
        backgroundColor: theme.card,
        borderRadius: 16,
        borderCurve: 'continuous',
        padding: 20,
        gap: 16,
        ...(isDark ? null : { boxShadow: `0 6px 20px ${HERO_SHADOW[status.tone]}` }),
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View
          style={{
            width: 52,
            height: 52,
            borderRadius: 16,
            borderCurve: 'continuous',
            backgroundColor: theme.tones[status.tone].bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <AppIcon
            name={hero.icon}
            fallbackText={hero.fallback}
            color={theme.tones[status.tone].fg}
            size={24}
          />
        </View>

        <View style={{ flex: 1, gap: 4 }}>
          <Text
            style={{
              color: theme.text,
              fontSize: 18,
              fontWeight: '700',
              lineHeight: 24,
            }}>
            {hero.headline}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <StatusChip label={ORIGIN_LABELS[order.origin] ?? order.origin} tone="gray" />
            <StatusChip
              label={order.fulfillmentMode === 'pickup' ? 'Pickup' : 'Delivery'}
              tone="gray"
            />
            {codInfo && order.paymentMethod === 'cod' ? (
              <StatusChip label={codInfo.label} tone={codInfo.tone} />
            ) : null}
          </View>
        </View>
      </View>

      <View style={{ gap: 4 }}>
        <Text
          selectable
          style={{
            color: theme.text,
            fontSize: 34,
            fontWeight: '700',
            lineHeight: 46,
            fontVariant: ['tabular-nums'],
          }}>
          {formatMinor(order.totalMinor, order.currency)}
        </Text>
        <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>
          {paymentMethodLabel(order.paymentMethod)} · Placed {formatWhen(order.createdAt)}
          {order.paidAt ? ` · Paid ${formatWhen(order.paidAt)}` : ''}
        </Text>
      </View>

      {/* Horizontal fulfillment progress timeline */}
      <View style={{ paddingTop: 4, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {steps.map((step, index) => {
            const isLast = index === steps.length - 1
            const nextStep = steps[index + 1]
            const lineActive = step.state === 'done' && nextStep && nextStep.state !== 'upcoming'
            return (
              <View
                key={step.key}
                style={{
                  flex: isLast ? 0 : 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                }}>
                <View
                  style={{
                    width: step.state === 'current' ? 16 : 12,
                    height: step.state === 'current' ? 16 : 12,
                    borderRadius: 8,
                    backgroundColor:
                      step.state === 'done'
                        ? activeStepColor
                        : step.state === 'current'
                          ? theme.tones[status.tone].bg
                          : theme.chip,
                    borderWidth: step.state === 'current' ? 2.5 : 0,
                    borderColor: activeStepColor,
                  }}
                />
                {!isLast ? (
                  <View
                    style={{
                      flex: 1,
                      height: 2.5,
                      marginHorizontal: 3,
                      borderRadius: 2,
                      backgroundColor: lineActive ? activeStepColor : theme.chip,
                    }}
                  />
                ) : null}
              </View>
            )
          })}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {steps.map((step, index) => (
            <Text
              key={`${step.key}-lbl`}
              numberOfLines={1}
              style={{
                fontSize: 11,
                fontWeight: step.state === 'current' || step.state === 'done' ? '600' : '400',
                color:
                  step.state === 'current'
                    ? theme.tones[status.tone].fg
                    : step.state === 'done'
                      ? theme.text
                      : theme.muted,
                textAlign: index === 0 ? 'left' : index === steps.length - 1 ? 'right' : 'center',
                minWidth: 38,
              }}>
              {step.label}
            </Text>
          ))}
        </View>
      </View>

      {terminalNote ? (
        <View
          style={{
            backgroundColor: theme.tones[terminalNote.tone].bg,
            borderRadius: 10,
            borderCurve: 'continuous',
            paddingHorizontal: 12,
            paddingVertical: 10,
          }}>
          <Text
            selectable
            style={{
              color: theme.tones[terminalNote.tone].fg,
              fontSize: 14,
              fontWeight: '500',
              lineHeight: 20,
              fontVariant: ['tabular-nums'],
            }}>
            {terminalNote.text}
          </Text>
        </View>
      ) : null}
    </View>
  )
}

function PaymentSlipSection({
  order,
  proofs,
}: {
  order: OrderDetail
  proofs: OrderPaymentProof[]
}) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { token } = useSession()
  const [selectedProof, setSelectedProof] = useState<OrderPaymentProof | null>(null)
  const [zoomedUri, setZoomedUri] = useState<string | null>(null)
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({})

  const activeProof = selectedProof ?? order.latestProof ?? proofs[0] ?? null
  const previewUrl = activeProof?.slipImageUrl ?? order.slipImageUrl
  const hasAnyPaymentInfo = Boolean(
    previewUrl || activeProof || order.paymentReference || order.qrBankName || proofs.length > 0
  )

  if (!hasAnyPaymentInfo) return null

  const source = previewUrl ? mediaSource(previewUrl, token) : null
  const imageFailed = previewUrl ? Boolean(failedUrls[previewUrl]) : false
  const proofStatus = activeProof ? PROOF_STATUS[activeProof.status] : null
  const bankName = activeProof?.senderBankName ?? order.qrBankName
  const reference = activeProof?.transactionRef ?? order.paymentReference

  return (
    <GroupedSection header="Payment Slip">
      {activeProof && activeProof.duplicateSlipCount > 0 ? (
        <View style={{ backgroundColor: theme.tones.red.bg, paddingHorizontal: 16, paddingVertical: 11 }}>
          <Text
            style={{
              color: theme.tones.red.fg,
              fontSize: 14,
              fontWeight: '600',
              lineHeight: 20,
            }}>
            Warning: this slip image matches {activeProof.duplicateSlipCount} other payment
            {activeProof.duplicateSlipCount === 1 ? '' : 's'}. Verify in your bank app before
            approving.
          </Text>
        </View>
      ) : null}

      <View style={{ padding: 12, gap: 10 }}>
        {source && !imageFailed ? (
          <Pressable
            accessibilityRole="imagebutton"
            accessibilityLabel="Open full-screen payment slip preview"
            onPress={() => {
              triggerHaptic('light')
              setZoomedUri(previewUrl)
            }}>
            <Image
              source={source}
              contentFit="contain"
              onError={() => {
                if (previewUrl) setFailedUrls((prev) => ({ ...prev, [previewUrl]: true }))
              }}
              style={{
                width: '100%',
                height: 300,
                borderRadius: 10,
                backgroundColor: theme.chip,
              }}
            />
            <Text
              style={{
                color: theme.muted,
                fontSize: 12,
                textAlign: 'center',
                marginTop: 6,
              }}>
              Tap image to zoom
            </Text>
          </Pressable>
        ) : (
          <View
            style={{
              backgroundColor: theme.chip,
              borderRadius: 10,
              padding: 16,
              alignItems: 'center',
            }}>
            <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>
              {imageFailed ? 'The slip image could not be loaded.' : 'No slip image was attached.'}
            </Text>
          </View>
        )}
      </View>

      {proofStatus ? (
        <>
          <GroupedDivider />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 16,
              paddingVertical: 11,
            }}>
            <Text style={{ color: theme.muted, fontSize: 15 }}>Proof status</Text>
            <StatusChip label={proofStatus.label} tone={proofStatus.tone} />
          </View>
        </>
      ) : null}

      {activeProof?.claimedAmountMinor != null ? (
        <>
          <GroupedDivider />
          <KeyValueRow
            label="Claimed amount"
            value={formatMinor(activeProof.claimedAmountMinor, activeProof.currency)}
          />
        </>
      ) : null}

      {bankName ? (
        <>
          <GroupedDivider />
          <KeyValueRow label="Bank" value={bankName} selectable />
        </>
      ) : null}

      {reference ? (
        <>
          <GroupedDivider />
          <KeyValueRow label="Reference" value={reference} selectable />
        </>
      ) : null}

      {activeProof?.reviewNote ? (
        <>
          <GroupedDivider />
          <KeyValueRow label="Review note" value={activeProof.reviewNote} selectable />
        </>
      ) : null}

      {proofs.length > 1 ? (
        <>
          <GroupedDivider />
          <View style={{ paddingHorizontal: 16, paddingTop: 11, paddingBottom: 6 }}>
            <Text
              style={{
                color: theme.muted,
                fontSize: 12,
                fontWeight: '600',
                textTransform: 'uppercase',
              }}>
              Proof History ({proofs.length})
            </Text>
          </View>
          {proofs.map((proof, index) => {
            const isSelected = proof.id === activeProof?.id
            const st = PROOF_STATUS[proof.status]
            return (
              <View key={proof.id}>
                {index > 0 ? <GroupedDivider /> : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    triggerHaptic('light')
                    setSelectedProof(proof)
                  }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    backgroundColor: pressed ? theme.chip : isSelected ? theme.chip : 'transparent',
                  })}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: theme.text,
                        fontSize: 14,
                        fontWeight: '600',
                        lineHeight: 20,
                        fontVariant: ['tabular-nums'],
                      }}>
                      {proof.claimedAmountMinor != null
                        ? formatMinor(proof.claimedAmountMinor, proof.currency)
                        : 'Proof submitted'}
                    </Text>
                    <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 17 }}>
                      {proof.senderBankName ? `${proof.senderBankName} · ` : ''}
                      {formatWhen(proof.createdAt)}
                    </Text>
                  </View>
                  <StatusChip label={st.label} tone={st.tone} />
                </Pressable>
              </View>
            )
          })}
        </>
      ) : null}

      <Modal
        visible={zoomedUri !== null}
        animationType="fade"
        onRequestClose={() => setZoomedUri(null)}>
        <View
          style={{
            flex: 1,
            backgroundColor: '#000000',
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          }}>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
            maximumZoomScale={4}
            minimumZoomScale={1}
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            centerContent>
            {zoomedUri ? (
              <Image
                source={mediaSource(zoomedUri, token)}
                contentFit="contain"
                style={{ width: '100%', height: '100%', minHeight: 420 }}
              />
            ) : null}
          </ScrollView>
          <View style={{ padding: 16 }}>
            <NativeButton
              label="Close"
              variant="secondary"
              onPress={() => setZoomedUri(null)}
            />
          </View>
        </View>
      </Modal>
    </GroupedSection>
  )
}

function CustomerSection({ order }: { order: OrderDetail }) {
  const theme = useTheme()
  const phone = order.checkoutPhone ?? order.customer?.phone
  const username = order.customer?.telegramUsername?.replace(/^@/, '')
  const customerId = order.customer?.id
  const canOpenTracking = isSafeHttpUrl(order.trackingUrl)

  const addressLines = [
    order.checkoutAddress,
    order.deliveryLocation?.formattedKm &&
    order.deliveryLocation.formattedKm !== order.checkoutAddress
      ? order.deliveryLocation.formattedKm
      : null,
    order.deliveryLocation?.landmark ? `Landmark: ${order.deliveryLocation.landmark}` : null,
  ].filter(Boolean) as string[]

  return (
    <GroupedSection header="Customer & Delivery">
      {customerId ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            triggerHaptic('light')
            router.push({ pathname: '/customers/[id]', params: { id: customerId } })
          }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingHorizontal: 16,
            paddingVertical: 13,
            backgroundColor: pressed ? theme.chip : theme.card,
          })}>
          <AppIcon name="person.circle.fill" fallbackText="C" color={theme.accent} size={22} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text
              selectable
              style={{ color: theme.text, fontSize: 16, fontWeight: '600', lineHeight: 23 }}>
              {customerName(order)}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>
              View customer profile
            </Text>
          </View>
          <AppIcon name="chevron.right" fallbackText=">" color={theme.muted} size={13} />
        </Pressable>
      ) : (
        <View style={{ paddingHorizontal: 16, paddingVertical: 13 }}>
          <Text
            selectable
            style={{ color: theme.text, fontSize: 16, fontWeight: '600', lineHeight: 23 }}>
            {customerName(order)}
          </Text>
        </View>
      )}

      {phone ? (
        <>
          <GroupedDivider inset={46} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Call ${phone}`}
            onPress={() => {
              triggerHaptic('light')
              void Linking.openURL(`tel:${encodeURIComponent(phone)}`)
            }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingHorizontal: 16,
              paddingVertical: 12,
              backgroundColor: pressed ? theme.chip : theme.card,
            })}>
            <AppIcon name="phone.fill" fallbackText="P" color={theme.systemGreen} size={18} />
            <Text
              selectable
              style={{
                flex: 1,
                color: theme.accent,
                fontSize: 15,
                fontWeight: '500',
                fontVariant: ['tabular-nums'],
              }}>
              {phone}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 13 }}>Call</Text>
          </Pressable>
        </>
      ) : null}

      {username ? (
        <>
          <GroupedDivider inset={46} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open Telegram @${username}`}
            onPress={() => {
              triggerHaptic('light')
              void Linking.openURL(`https://t.me/${encodeURIComponent(username)}`)
            }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingHorizontal: 16,
              paddingVertical: 12,
              backgroundColor: pressed ? theme.chip : theme.card,
            })}>
            <AppIcon name="paperplane.fill" fallbackText="T" color={theme.accent} size={18} />
            <Text selectable style={{ flex: 1, color: theme.accent, fontSize: 15, fontWeight: '500' }}>
              @{username}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 13 }}>Telegram</Text>
          </Pressable>
        </>
      ) : null}

      <GroupedDivider />
      <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 4 }}>
        <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>
          {order.fulfillmentMode === 'pickup' ? 'Fulfillment' : 'Delivery address'}
        </Text>
        {order.fulfillmentMode === 'pickup' ? (
          <Text style={{ color: theme.text, fontSize: 15, lineHeight: 22 }}>
            Pickup at the store
          </Text>
        ) : addressLines.length > 0 ? (
          addressLines.map((line) => (
            <Text key={line} selectable style={{ color: theme.text, fontSize: 15, lineHeight: 22 }}>
              {line}
            </Text>
          ))
        ) : (
          <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 22 }}>
            No address provided
          </Text>
        )}
      </View>

      {order.deliveryProviderName || order.trackingNumber ? (
        <>
          <GroupedDivider />
          <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 4 }}>
            <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>Tracking</Text>
            {order.deliveryProviderName ? (
              <Text style={{ color: theme.text, fontSize: 15, fontWeight: '500', lineHeight: 22 }}>
                {order.deliveryProviderName}
                {order.deliveryRateName ? ` · ${order.deliveryRateName}` : ''}
              </Text>
            ) : null}
            {order.trackingNumber ? (
              <Text
                selectable
                style={{
                  color: theme.text,
                  fontSize: 15,
                  lineHeight: 21,
                  fontVariant: ['tabular-nums'],
                }}>
                #{order.trackingNumber}
              </Text>
            ) : null}
            {canOpenTracking ? (
              <Pressable
                accessibilityRole="link"
                onPress={() => {
                  triggerHaptic('light')
                  void Linking.openURL(order.trackingUrl!)
                }}
                style={{ paddingTop: 2 }}>
                <Text style={{ color: theme.accent, fontSize: 14, fontWeight: '600' }}>
                  Open Tracking Link
                </Text>
              </Pressable>
            ) : null}
          </View>
        </>
      ) : null}

      {order.checkoutNote ? (
        <>
          <GroupedDivider />
          <View style={{ backgroundColor: theme.tones.amber.bg, paddingHorizontal: 16, paddingVertical: 12 }}>
            <Text
              selectable
              style={{
                color: theme.tones.amber.fg,
                fontSize: 14,
                fontWeight: '500',
                lineHeight: 21,
              }}>
              Customer note: {order.checkoutNote}
            </Text>
          </View>
        </>
      ) : null}
    </GroupedSection>
  )
}

function ItemsSection({ order }: { order: OrderDetail }) {
  const theme = useTheme()
  const money = (minor: number) => formatMinor(minor, order.currency)
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0)

  return (
    <GroupedSection header={`Items (${itemCount})`}>
      {order.items.map((item, index) => (
        <View key={item.id}>
          {index > 0 ? <GroupedDivider /> : null}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: 12,
              paddingHorizontal: 16,
              paddingVertical: 12,
            }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text
                selectable
                style={{ color: theme.text, fontSize: 15, fontWeight: '600', lineHeight: 22 }}>
                {item.name}
              </Text>
              <Text
                style={{
                  color: theme.muted,
                  fontSize: 13,
                  lineHeight: 19,
                  fontVariant: ['tabular-nums'],
                }}>
                {item.variantTitle}
                {item.sku ? ` · ${item.sku}` : ''} · {item.quantity} × {money(item.unitPriceMinor)}
              </Text>
              {item.itemNote ? (
                <Text style={{ color: theme.tones.amber.fg, fontSize: 13, lineHeight: 19 }}>
                  Note: {item.itemNote}
                </Text>
              ) : null}
            </View>
            <Text
              style={{
                color: theme.text,
                fontSize: 15,
                fontWeight: '600',
                lineHeight: 22,
                textAlign: 'right',
                fontVariant: ['tabular-nums'],
              }}>
              {money(item.lineTotalMinor)}
            </Text>
          </View>
        </View>
      ))}

      <GroupedDivider />
      <KeyValueRow label="Subtotal" value={money(order.subtotalMinor)} />
      {order.discountMinor > 0 ? (
        <KeyValueRow label="Discount" value={`-${money(order.discountMinor)}`} />
      ) : null}
      <KeyValueRow
        label="Delivery"
        value={
          order.deliveryFeeMinor === 0
            ? 'Free'
            : money(order.deliveryFeeMinor)
        }
      />
      {order.refundedMinor > 0 ? (
        <KeyValueRow
          label="Refunded"
          value={`-${money(order.refundedMinor)}`}
          valueColor={theme.tones.red.fg}
        />
      ) : null}
      <GroupedDivider />
      <KeyValueRow label="Total" value={money(order.totalMinor)} strong />
    </GroupedSection>
  )
}

function TransactionsSection({ transactions }: { transactions: OrderTransaction[] }) {
  const theme = useTheme()
  return (
    <GroupedSection header={`Transactions (${transactions.length})`}>
      {transactions.map((tx, index) => {
        const isRefund = tx.txType === 'refund'
        const statusInfo = TX_STATUS[tx.status] ?? { label: tx.status, tone: 'gray' as Tone }
        const ref = tx.externalRef ?? tx.tranId
        return (
          <View key={tx.id}>
            {index > 0 ? <GroupedDivider /> : null}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: 12,
                paddingHorizontal: 16,
                paddingVertical: 11,
              }}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600', lineHeight: 21 }}>
                  {tx.txType.charAt(0).toUpperCase() + tx.txType.slice(1)} ·{' '}
                  {paymentMethodLabel(tx.method)}
                </Text>
                <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 17 }}>
                  {formatWhen(tx.settledAt ?? tx.createdAt)}
                </Text>
                {ref ? (
                  <Text
                    selectable
                    style={{
                      color: theme.muted,
                      fontSize: 12,
                      lineHeight: 17,
                      fontVariant: ['tabular-nums'],
                    }}>
                    Ref: {ref}
                  </Text>
                ) : null}
                <View style={{ paddingTop: 2 }}>
                  <StatusChip label={statusInfo.label} tone={statusInfo.tone} />
                </View>
              </View>
              <Text
                style={{
                  color: isRefund ? theme.tones.red.fg : theme.text,
                  fontSize: 15,
                  fontWeight: '600',
                  lineHeight: 21,
                  textAlign: 'right',
                  fontVariant: ['tabular-nums'],
                }}>
                {isRefund ? '-' : ''}
                {formatMinor(tx.amountMinor, tx.currency)}
              </Text>
            </View>
          </View>
        )
      })}
    </GroupedSection>
  )
}

type VerifyDecision = { decision: 'approve' | 'reject'; reason?: string }

function VerifyBar({
  order,
  storeId,
  onUpdated,
}: {
  order: OrderDetail
  storeId: string
  onUpdated: (order: OrderDetail) => void
}) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { token } = useSession()
  const [rejectModalOpen, setRejectModalOpen] = useState(false)
  const [reason, setReason] = useState('')
  const attempt = useRef<{ body: string; key: string } | null>(null)

  const verifyMutation = useMutation({
    mutationFn: async (input: VerifyDecision) => {
      const body = { ...input, proofId: order.latestProof?.id }
      const serialized = JSON.stringify(body)
      if (attempt.current?.body !== serialized) {
        attempt.current = { body: serialized, key: makeIdempotencyKey('verify') }
      }
      return ordersApi.verifyPayment(storeId, order.id, token, body, attempt.current.key)
    },
    onSuccess: (updated) => {
      attempt.current = null
      triggerHaptic('success')
      setRejectModalOpen(false)
      setReason('')
      onUpdated(updated)
    },
    onError: () => triggerHaptic('error'),
  })

  const confirmApprove = () => {
    triggerHaptic('light')
    Alert.alert(
      'Approve payment?',
      `Mark ${formatMinor(order.totalMinor, order.currency)} for ${order.orderNumber} as paid. The customer will be notified.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Approve', onPress: () => verifyMutation.mutate({ decision: 'approve' }) },
      ]
    )
  }

  const trimmedReason = reason.trim()

  return (
    <>
      <View
        style={{
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: Math.max(insets.bottom, 12),
          gap: 10,
          borderTopWidth: 0.5,
          borderTopColor: theme.border,
          backgroundColor: theme.card,
        }}>
        {verifyMutation.error && !rejectModalOpen ? (
          <Text selectable accessibilityLiveRegion="polite" style={{ color: theme.tones.red.fg }}>
            {verifyMutation.error.message}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <NativeButton
            testID="reject"
            label="Reject"
            variant="danger"
            style={{ flex: 1 }}
            disabled={verifyMutation.isPending}
            onPress={() => {
              triggerHaptic('light')
              verifyMutation.reset()
              setRejectModalOpen(true)
            }}
          />
          <NativeButton
            testID="approve"
            label="Approve Payment"
            style={{ flex: 2 }}
            pending={verifyMutation.isPending && !rejectModalOpen}
            disabled={verifyMutation.isPending}
            onPress={confirmApprove}
          />
        </View>
      </View>

      <CompactSheetModal
        visible={rejectModalOpen}
        title="Reject Payment"
        onClose={() => {
          if (!verifyMutation.isPending) setRejectModalOpen(false)
        }}>
        <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>
          Enter the reason shown to the customer. Rejecting closes {order.orderNumber} and releases
          its reserved stock.
        </Text>
        <TextInput
          testID="reason"
          accessibilityLabel="Rejection reason"
          placeholder="e.g. Amount does not match transfer slip"
          placeholderTextColor={theme.muted as string}
          value={reason}
          onChangeText={setReason}
          multiline
          maxLength={300}
          autoFocus
          style={{
            minHeight: 92,
            borderRadius: 12,
            borderCurve: 'continuous',
            backgroundColor: theme.groupedBackground,
            color: theme.text,
            fontSize: 16,
            lineHeight: 22,
            padding: 12,
            textAlignVertical: 'top',
          }}
        />
        <Text
          style={{
            color: theme.muted,
            fontSize: 12,
            textAlign: 'right',
            fontVariant: ['tabular-nums'],
          }}>
          {reason.length}/300
        </Text>
        {verifyMutation.error ? (
          <Text selectable style={{ color: theme.tones.red.fg, fontSize: 14 }}>
            {verifyMutation.error.message}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <NativeButton
            testID="keep-order"
            label="Cancel"
            variant="secondary"
            style={{ flex: 1 }}
            disabled={verifyMutation.isPending}
            onPress={() => setRejectModalOpen(false)}
          />
          <NativeButton
            testID="confirm-reject"
            label="Reject Payment"
            variant="danger"
            style={{ flex: 1 }}
            pending={verifyMutation.isPending}
            disabled={trimmedReason.length === 0 || verifyMutation.isPending}
            onPress={() => verifyMutation.mutate({ decision: 'reject', reason: trimmedReason })}
          />
        </View>
      </CompactSheetModal>
    </>
  )
}

function ShippingModal({
  action,
  order,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  action: FulfillmentActionSpec
  order: OrderDetail
  pending: boolean
  error: string | null
  onClose: () => void
  onSubmit: (trackingNumber: string, trackingUrl: string) => void
}) {
  const theme = useTheme()
  const [trackingNumber, setTrackingNumber] = useState(order.trackingNumber ?? '')
  const [trackingUrl, setTrackingUrl] = useState(order.trackingUrl ?? '')
  const [urlError, setUrlError] = useState<string | null>(null)

  const submit = () => {
    const cleanUrl = trackingUrl.trim()
    if (cleanUrl && !isSafeHttpUrl(cleanUrl)) {
      setUrlError('Tracking link must start with https:// or http://')
      return
    }
    setUrlError(null)
    onSubmit(trackingNumber.trim(), cleanUrl)
  }

  return (
    <CompactSheetModal visible={Boolean(action)} title="Out for Delivery" onClose={onClose}>
      <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>
        Optional tracking details will be sent to the customer for {order.orderNumber}.
      </Text>
      <TextInput
        accessibilityLabel="Tracking number"
        placeholder="Tracking number (optional)"
        placeholderTextColor={theme.muted as string}
        value={trackingNumber}
        onChangeText={setTrackingNumber}
        maxLength={120}
        autoCapitalize="characters"
        style={{
          minHeight: 46,
          borderRadius: 12,
          backgroundColor: theme.groupedBackground,
          color: theme.text,
          fontSize: 16,
          paddingHorizontal: 14,
        }}
      />
      <TextInput
        accessibilityLabel="Tracking URL"
        placeholder="https://tracking.example.com/... (optional)"
        placeholderTextColor={theme.muted as string}
        value={trackingUrl}
        onChangeText={(value) => {
          setTrackingUrl(value)
          if (urlError) setUrlError(null)
        }}
        maxLength={500}
        autoCapitalize="none"
        keyboardType="url"
        style={{
          minHeight: 46,
          borderRadius: 12,
          backgroundColor: theme.groupedBackground,
          color: theme.text,
          fontSize: 16,
          paddingHorizontal: 14,
        }}
      />
      {urlError || error ? (
        <Text style={{ color: theme.tones.red.fg, fontSize: 14 }}>{urlError ?? error}</Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <NativeButton
          label="Cancel"
          variant="secondary"
          style={{ flex: 1 }}
          disabled={pending}
          onPress={onClose}
        />
        <NativeButton
          label="Mark Shipped"
          style={{ flex: 1 }}
          pending={pending}
          disabled={pending}
          onPress={submit}
        />
      </View>
    </CompactSheetModal>
  )
}

function RefundModal({
  order,
  refundableMinor,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  order: OrderDetail
  refundableMinor: number
  pending: boolean
  error: string | null
  onClose: () => void
  onSubmit: (amountMinor: number, reason?: string) => void
}) {
  const theme = useTheme()
  const initialAmount =
    order.currency === 'KHR' ? String(refundableMinor) : (refundableMinor / 100).toFixed(2)
  const [amountText, setAmountText] = useState(initialAmount)
  const [reason, setReason] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)

  const submit = () => {
    const minor = parseMinorAmountInput(amountText, order.currency)
    if (minor === null || minor > refundableMinor) {
      setValidationError(
        `Enter an amount between ${formatMinor(1, order.currency)} and ${formatMinor(refundableMinor, order.currency)}.`
      )
      return
    }
    setValidationError(null)
    Alert.alert(
      'Confirm refund?',
      `Refund ${formatMinor(minor, order.currency)} for ${order.orderNumber}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Issue Refund',
          style: 'destructive',
          onPress: () => onSubmit(minor, reason.trim() || undefined),
        },
      ]
    )
  }

  return (
    <CompactSheetModal visible title="Issue Refund" onClose={onClose}>
      <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>
        Maximum refundable balance:{' '}
        <Text style={{ color: theme.text, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
          {formatMinor(refundableMinor, order.currency)}
        </Text>
      </Text>
      <TextInput
        accessibilityLabel={`Refund amount in ${order.currency}`}
        placeholder={order.currency === 'KHR' ? 'Amount in KHR' : 'Amount in USD (e.g. 12.50)'}
        placeholderTextColor={theme.muted as string}
        value={amountText}
        onChangeText={(value) => {
          setAmountText(value)
          if (validationError) setValidationError(null)
        }}
        keyboardType={order.currency === 'KHR' ? 'number-pad' : 'decimal-pad'}
        style={{
          minHeight: 46,
          borderRadius: 12,
          backgroundColor: theme.groupedBackground,
          color: theme.text,
          fontSize: 17,
          fontVariant: ['tabular-nums'],
          paddingHorizontal: 14,
        }}
      />
      <TextInput
        accessibilityLabel="Refund reason"
        placeholder="Reason (optional)"
        placeholderTextColor={theme.muted as string}
        value={reason}
        onChangeText={setReason}
        maxLength={300}
        style={{
          minHeight: 46,
          borderRadius: 12,
          backgroundColor: theme.groupedBackground,
          color: theme.text,
          fontSize: 16,
          paddingHorizontal: 14,
        }}
      />
      {validationError || error ? (
        <Text style={{ color: theme.tones.red.fg, fontSize: 14 }}>
          {validationError ?? error}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <NativeButton
          label="Cancel"
          variant="secondary"
          style={{ flex: 1 }}
          disabled={pending}
          onPress={onClose}
        />
        <NativeButton
          label="Issue Refund"
          variant="danger"
          style={{ flex: 1 }}
          pending={pending}
          disabled={pending}
          onPress={submit}
        />
      </View>
    </CompactSheetModal>
  )
}

function CompactSheetModal({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
        style={{
          flex: 1,
          justifyContent: 'flex-end',
          backgroundColor: 'rgba(0,0,0,0.42)',
        }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View
          style={{
            backgroundColor: theme.card,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            borderCurve: 'continuous',
            padding: 20,
            paddingBottom: Math.max(insets.bottom, 20),
            gap: 12,
          }}>
          <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700', lineHeight: 24 }}>
            {title}
          </Text>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
