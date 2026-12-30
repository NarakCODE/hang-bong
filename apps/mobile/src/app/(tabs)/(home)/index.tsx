import {
  formatMinor,
  hasStorePermission,
  type Currency,
  type NotificationListMeta,
} from '@hangbong/contracts'
import { useMutation, useQuery } from '@tanstack/react-query'
import { router, Stack } from 'expo-router'
import { useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  useColorScheme,
  View,
} from 'react-native'

import { AppIcon, GroupedDivider, GroupedSection, triggerHaptic } from '@/components/auth-ui'
import { NativeButton } from '@/components/native-button'
import { NativeSegmented } from '@/components/native-segmented'
import { Button, SoftIconBadge, StateView, StatusChip } from '@/components/ui'
import { api } from '@/lib/api'
import { authApi } from '@/lib/auth-api'
import {
  customerName,
  formatCount,
  formatRelativeTime,
  ORDER_STATUS,
  paymentMethodLabel,
} from '@/lib/format'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'
import type { Order, OrderPage } from '@/lib/types'

type AnalyticsRange = 'today' | '7d' | '30d'

type StoreAnalytics = {
  range: AnalyticsRange
  paidRevenueMinor: number
  paidOrderCount: number
  totalOrderCount: number
  awaitingVerificationCount: number
  conversionRate: number
}

type StoreDetail = {
  id: string
  name: string
  slug: string
  currency: Currency
  status: 'draft' | 'active' | 'suspended'
}

const RANGE_OPTIONS: { value: AnalyticsRange; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
]

function rangeLabel(range: AnalyticsRange): string {
  if (range === 'today') return 'Today'
  if (range === '7d') return '7 Days'
  return '30 Days'
}

export default function HomeScreen() {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const { token, user, reloadUser, store, stores, storesError, reloadStores } = useSession()
  const [range, setRange] = useState<AnalyticsRange>('today')
  const [refreshing, setRefreshing] = useState(false)
  const [reviewSent, setReviewSent] = useState(false)

  const approved = user?.approvalStatus === 'approved'
  const canViewAnalytics = Boolean(
    approved && store && hasStorePermission(store.role, 'analytics:view')
  )
  const canViewOrders = Boolean(approved && store && hasStorePermission(store.role, 'orders:view'))
  const canCreateProduct = Boolean(
    approved && store && hasStorePermission(store.role, 'catalog:edit')
  )
  const canViewBroadcasts = Boolean(
    approved && store && hasStorePermission(store.role, 'broadcasts:view')
  )

  const notifyReview = useMutation({
    mutationFn: () => authApi.requestApprovalReview(token!),
    onSuccess: () => {
      triggerHaptic('success')
      setReviewSent(true)
    },
    onError: () => triggerHaptic('error'),
  })

  const storeDetailQuery = useQuery({
    queryKey: ['store-detail', store?.id],
    enabled: Boolean(token && approved && store),
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      api<{ data: StoreDetail }>(`/api/v1/stores/${store!.id}`, { token, signal }).then(
        (res) => res.data
      ),
  })

  const analyticsQuery = useQuery({
    queryKey: ['analytics', store?.id, range],
    enabled: Boolean(token && canViewAnalytics),
    refetchInterval: 30_000,
    queryFn: ({ signal }) =>
      api<{ data: StoreAnalytics }>(`/api/v1/stores/${store!.id}/analytics?range=${range}`, {
        token,
        signal,
      }).then((res) => res.data),
  })

  const recentOrdersQuery = useQuery({
    queryKey: ['orders', store?.id, 'recent'],
    enabled: Boolean(token && canViewOrders),
    refetchInterval: 30_000,
    queryFn: ({ signal }) =>
      api<OrderPage>(`/api/v1/stores/${store!.id}/orders?limit=5`, { token, signal }),
  })

  const notificationsMetaQuery = useQuery({
    queryKey: ['notifications', 'unread-count'],
    enabled: Boolean(token && approved),
    refetchInterval: 45_000,
    queryFn: ({ signal }) =>
      api<{ data: unknown[]; meta: NotificationListMeta }>(
        '/api/v1/notifications?limit=1&unreadOnly=true',
        { token, signal }
      ).then((res) => res.meta),
  })

  const unreadCount = notificationsMetaQuery.data?.unreadCount ?? 0
  const recentOrders = recentOrdersQuery.data?.data ?? []
  const currency: Currency =
    storeDetailQuery.data?.currency ?? recentOrders[0]?.currency ?? 'USD'
  const awaitingCount = analyticsQuery.data?.awaitingVerificationCount ?? 0
  const showToolbar = process.env.EXPO_OS === 'ios'

  const refresh = async () => {
    setRefreshing(true)
    await Promise.all([
      storeDetailQuery.refetch(),
      canViewAnalytics ? analyticsQuery.refetch() : Promise.resolve(),
      canViewOrders ? recentOrdersQuery.refetch() : Promise.resolve(),
      notificationsMetaQuery.refetch(),
    ])
    setRefreshing(false)
  }

  const headerTitle = store?.name ?? 'Home'

  const header = (
    <>
      <Stack.Screen
        options={{
          title: headerTitle,
          headerLargeTitleEnabled: true,
          headerRight: showToolbar
            ? undefined
            : () => (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'
                    }
                    hitSlop={10}
                    onPress={() => router.push('/notifications')}>
                    <AppIcon
                      name={unreadCount > 0 ? 'bell.badge' : 'bell'}
                      fallbackText={unreadCount > 0 ? `(${unreadCount})` : 'Alerts'}
                      color={theme.accent}
                      size={20}
                    />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Account"
                    hitSlop={10}
                    onPress={() => router.push('/account')}>
                    <AppIcon
                      name="person.circle"
                      fallbackText="Account"
                      color={theme.accent}
                      size={22}
                    />
                  </Pressable>
                </View>
              ),
        }}
      />
      {showToolbar ? (
        <Stack.Toolbar placement="right">
          {unreadCount > 0 ? (
            <Stack.Toolbar.Button
              accessibilityLabel={`Notifications, ${unreadCount} unread`}
              onPress={() => router.push('/notifications')}>
              <Stack.Toolbar.Icon sf="bell.badge" />
              <Stack.Toolbar.Label>Notifications</Stack.Toolbar.Label>
              <Stack.Toolbar.Badge>
                {unreadCount > 99 ? '99+' : String(unreadCount)}
              </Stack.Toolbar.Badge>
            </Stack.Toolbar.Button>
          ) : (
            <Stack.Toolbar.Button
              icon="bell"
              accessibilityLabel="Notifications"
              onPress={() => router.push('/notifications')}
            />
          )}
          <Stack.Toolbar.Button
            icon="person.circle"
            accessibilityLabel="Account"
            onPress={() => router.push('/account')}
          />
        </Stack.Toolbar>
      ) : null}
    </>
  )

  if (user && !approved) {
    const rejected = user.approvalStatus === 'rejected'
    const footer =
      notifyReview.error?.message ??
      (reviewSent ? 'Review request sent. Our team has been notified.' : null)
    return (
      <>
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.groupedBackground }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ padding: 16, paddingBottom: 112, gap: 24 }}>
          <GroupedSection
            header="Merchant Review"
            footer={footer}
            footerTone={notifyReview.error ? 'error' : reviewSent ? 'success' : 'muted'}>
            <View style={{ padding: 20, gap: 12 }}>
              <SoftIconBadge
                name={rejected ? 'exclamationmark.triangle.fill' : 'clock.badge.checkmark.fill'}
                color={rejected ? theme.tones.red.fg : theme.tones.amber.fg}
                backgroundColor={
                  rejected
                    ? isDark
                      ? 'rgba(255, 69, 58, 0.2)'
                      : 'rgba(215, 0, 21, 0.1)'
                    : isDark
                      ? 'rgba(255, 214, 10, 0.18)'
                      : 'rgba(161, 92, 0, 0.12)'
                }
                size={48}
                iconSize={24}
              />
              <StatusChip
                label={rejected ? 'Approval declined' : 'Pending merchant approval'}
                tone={rejected ? 'red' : 'amber'}
              />
              <Text style={{ color: theme.text, fontSize: 20, fontWeight: '700', lineHeight: 28 }}>
                {rejected ? 'Your account needs review' : 'Your account is being reviewed'}
              </Text>
              <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 22 }}>
                {rejected
                  ? (user.reviewNote ?? 'Please contact HangBong support or request a new review.')
                  : 'Once approved, your stores, orders, and inbox will unlock automatically.'}
              </Text>
            </View>
          </GroupedSection>
          <View style={{ gap: 8 }}>
            <NativeButton
              label="Request Approval Review"
              testID="request-approval-review"
              onPress={() => notifyReview.mutate()}
              pending={notifyReview.isPending}
              disabled={reviewSent}
            />
            <NativeButton
              label="Refresh Status"
              testID="refresh-approval-status"
              variant="secondary"
              onPress={reloadUser}
            />
          </View>
        </ScrollView>
        {header}
      </>
    )
  }

  if (!store) {
    return (
      <>
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.groupedBackground }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 96 }}>
          {storesError ? (
            <StateView
              icon="wifi.exclamationmark"
              iconColor={theme.tones.red.fg}
              iconBg={isDark ? 'rgba(255, 69, 58, 0.2)' : 'rgba(215, 0, 21, 0.1)'}
              title="Could not load your stores"
              message={storesError.message}
              action={{ label: 'Try Again', onPress: reloadStores }}
            />
          ) : stores ? (
            <StateView
              icon="storefront.fill"
              title="Launch your first store"
              message="Set up your HangBong shop to take Telegram orders, KHQR payments, and live chats."
              action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
            />
          ) : (
            <StateView loading />
          )}
        </ScrollView>
        {header}
      </>
    )
  }

  const quickActions: {
    key: string
    label: string
    icon: Parameters<typeof SoftIconBadge>[0]['name']
    fallback: string
    color: string
    bg: string
    onPress: () => void
  }[] = [
    ...(canCreateProduct
      ? [
          {
            key: 'new-product',
            label: 'New Product',
            icon: 'plus.app.fill' as const,
            fallback: '+',
            color: isDark ? '#0A84FF' : '#007AFF',
            bg: isDark ? 'rgba(10, 132, 255, 0.2)' : 'rgba(0, 122, 255, 0.12)',
            onPress: () => router.push('/products/new'),
          },
        ]
      : [
          {
            key: 'orders',
            label: 'Orders',
            icon: 'bag.fill' as const,
            fallback: 'Ord',
            color: isDark ? '#0A84FF' : '#007AFF',
            bg: isDark ? 'rgba(10, 132, 255, 0.2)' : 'rgba(0, 122, 255, 0.12)',
            onPress: () => router.push('/orders'),
          },
        ]),
    ...(canViewBroadcasts
      ? [
          {
            key: 'broadcast',
            label: 'Broadcast',
            icon: 'megaphone.fill' as const,
            fallback: 'Bc',
            color: isDark ? '#8E8CFF' : '#5856D6',
            bg: isDark ? 'rgba(125, 122, 255, 0.2)' : 'rgba(88, 86, 214, 0.12)',
            onPress: () => router.push('/broadcasts'),
          },
        ]
      : [
          {
            key: 'inbox',
            label: 'Inbox',
            icon: 'bubble.left.and.bubble.right.fill' as const,
            fallback: 'Msg',
            color: isDark ? '#8E8CFF' : '#5856D6',
            bg: isDark ? 'rgba(125, 122, 255, 0.2)' : 'rgba(88, 86, 214, 0.12)',
            onPress: () => router.push('/inbox'),
          },
        ]),
    {
      key: 'settings',
      label: 'Settings',
      icon: 'gearshape.fill',
      fallback: 'Set',
      color: isDark ? '#AEAEB2' : '#48484A',
      bg: isDark ? 'rgba(174, 174, 178, 0.18)' : 'rgba(118, 118, 128, 0.12)',
      onPress: () => router.push('/settings/store'),
    },
  ]

  const periodPillBg = isDark ? 'rgba(10, 132, 255, 0.2)' : 'rgba(0, 122, 255, 0.1)'
  const periodPillFg = isDark ? '#409CFF' : '#007AFF'

  return (
    <>
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, paddingBottom: 112, gap: 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
        {storeDetailQuery.data?.status === 'draft' ? (
          <Pressable
            testID="home-draft-banner"
            accessibilityRole="button"
            onPress={() => {
              triggerHaptic('light')
              router.push('/settings/channels')
            }}
            style={({ pressed }) => ({
              backgroundColor: theme.tones.amber.bg,
              borderRadius: 16,
              borderCurve: 'continuous',
              padding: 12,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              opacity: pressed ? 0.8 : 1,
              transform: [{ scale: pressed ? 0.99 : 1 }],
            })}>
            <SoftIconBadge
              name="sparkles"
              color={theme.tones.amber.fg}
              backgroundColor={isDark ? 'rgba(255, 214, 10, 0.2)' : 'rgba(161, 92, 0, 0.12)'}
              fallback="!"
              size={36}
              iconSize={18}
              shape="circle"
            />
            <View style={{ flex: 1, gap: 2 }}>
              <Text
                style={{
                  color: theme.tones.amber.fg,
                  fontSize: 15,
                  fontWeight: '600',
                  lineHeight: 20,
                }}>
                Store is in draft mode
              </Text>
              <Text
                style={{
                  color: theme.tones.amber.fg,
                  fontSize: 13,
                  lineHeight: 18,
                  opacity: 0.85,
                }}>
                Connect Telegram & payments to go live
              </Text>
            </View>
            <AppIcon
              name="chevron.right"
              fallbackText=">"
              color={theme.tones.amber.fg}
              size={14}
            />
          </Pressable>
        ) : null}

        {canViewAnalytics ? (
          <View style={{ gap: 12 }}>
            <NativeSegmented options={RANGE_OPTIONS} value={range} onChange={setRange} />

            {analyticsQuery.isPending ? (
              <View
                style={{
                  backgroundColor: theme.card,
                  borderRadius: 20,
                  borderCurve: 'continuous',
                  padding: 32,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <ActivityIndicator color={theme.accent as string} />
              </View>
            ) : analyticsQuery.error ? (
              <GroupedSection
                header="Overview"
                footer={analyticsQuery.error.message}
                footerTone="error">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void analyticsQuery.refetch()}
                  style={({ pressed }) => ({
                    padding: 16,
                    alignItems: 'center',
                    opacity: pressed ? 0.65 : 1,
                  })}>
                  <Text style={{ color: theme.accent, fontSize: 16, fontWeight: '600' }}>
                    Retry Analytics
                  </Text>
                </Pressable>
              </GroupedSection>
            ) : (
              <View style={{ gap: 12 }}>
                <View
                  style={{
                    backgroundColor: theme.card,
                    borderRadius: 20,
                    borderCurve: 'continuous',
                    padding: 20,
                    gap: 12,
                    borderWidth: isDark ? 1 : 0,
                    borderColor: isDark ? 'rgba(10, 132, 255, 0.22)' : 'transparent',
                    ...(isDark
                      ? null
                      : {
                          boxShadow: '0 8px 24px rgba(0, 122, 255, 0.10)',
                        }),
                  }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <SoftIconBadge
                        name={currency === 'KHR' ? 'banknote.fill' : 'dollarsign.circle.fill'}
                        color={periodPillFg}
                        backgroundColor={periodPillBg}
                        fallback={currency === 'KHR' ? '៛' : '$'}
                        size={36}
                        iconSize={19}
                        shape="squircle"
                      />
                      <Text
                        style={{
                          color: theme.muted,
                          fontSize: 14,
                          fontWeight: '600',
                          lineHeight: 20,
                        }}>
                        Paid Revenue
                      </Text>
                    </View>
                    <View
                      style={{
                        backgroundColor: periodPillBg,
                        borderRadius: 999,
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                      }}>
                      <Text
                        style={{
                          color: periodPillFg,
                          fontSize: 12,
                          fontWeight: '600',
                          lineHeight: 16,
                        }}>
                        {rangeLabel(range)}
                      </Text>
                    </View>
                  </View>

                  <Text
                    selectable
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={{
                      color: theme.text,
                      fontSize: 36,
                      fontWeight: '700',
                      lineHeight: currency === 'KHR' ? 56 : 44,
                      paddingVertical: currency === 'KHR' ? 2 : 0,
                      letterSpacing: -0.5,
                      fontVariant: ['tabular-nums'],
                    }}>
                    {formatMinor(analyticsQuery.data.paidRevenueMinor, currency)}
                  </Text>
                </View>

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <CompactKpiTile
                    label="Paid"
                    value={formatCount(analyticsQuery.data.paidOrderCount)}
                  />
                  <CompactKpiTile
                    label="Orders"
                    value={formatCount(analyticsQuery.data.totalOrderCount)}
                  />
                  <CompactKpiTile
                    label="Conversion"
                    value={`${analyticsQuery.data.conversionRate}%`}
                  />
                </View>
              </View>
            )}
          </View>
        ) : null}

        {canViewOrders && awaitingCount > 0 ? (
          <Pressable
            testID="home-pending-verification"
            accessibilityRole="button"
            onPress={() => {
              triggerHaptic('light')
              router.push('/orders')
            }}
            style={({ pressed }) => ({
              backgroundColor: theme.tones.amber.bg,
              borderRadius: 16,
              borderCurve: 'continuous',
              padding: 16,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              opacity: pressed ? 0.8 : 1,
              transform: [{ scale: pressed ? 0.99 : 1 }],
            })}>
            <SoftIconBadge
              name="exclamationmark.shield.fill"
              color={theme.tones.amber.fg}
              backgroundColor={isDark ? 'rgba(255, 214, 10, 0.2)' : 'rgba(161, 92, 0, 0.12)'}
              fallback="!"
              size={40}
              iconSize={20}
              shape="circle"
            />
            <View style={{ flex: 1, gap: 2 }}>
              <Text
                style={{
                  color: theme.tones.amber.fg,
                  fontSize: 15,
                  fontWeight: '700',
                  lineHeight: 21,
                  fontVariant: ['tabular-nums'],
                }}>
                {awaitingCount} {awaitingCount === 1 ? 'payment' : 'payments'} to verify
              </Text>
              <Text
                style={{
                  color: theme.tones.amber.fg,
                  fontSize: 13,
                  lineHeight: 18,
                  opacity: 0.85,
                }}>
                Review bank slips and approve orders
              </Text>
            </View>
            <AppIcon
              name="chevron.right"
              fallbackText=">"
              color={theme.tones.amber.fg}
              size={14}
            />
          </Pressable>
        ) : null}

        <View style={{ gap: 8 }}>
          <Text
            style={{
              color: theme.muted,
              fontSize: 13,
              fontWeight: '500',
              textTransform: 'uppercase',
              letterSpacing: 0.3,
              paddingHorizontal: 16,
            }}>
            Quick Actions
          </Text>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {quickActions.map((action) => (
              <Pressable
                key={action.key}
                testID={`quick-${action.key}`}
                accessibilityRole="button"
                onPress={() => {
                  triggerHaptic('light')
                  action.onPress()
                }}
                style={({ pressed }) => ({
                  flex: 1,
                  backgroundColor: theme.card,
                  borderRadius: 16,
                  borderCurve: 'continuous',
                  paddingVertical: 16,
                  paddingHorizontal: 8,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  opacity: pressed ? 0.78 : 1,
                  transform: [{ scale: pressed ? 0.96 : 1 }],
                  ...(isDark
                    ? null
                    : {
                        boxShadow: '0 2px 10px rgba(0, 0, 0, 0.03)',
                      }),
                })}>
                <SoftIconBadge
                  name={action.icon}
                  color={action.color}
                  backgroundColor={action.bg}
                  fallback={action.fallback}
                  size={40}
                  iconSize={19}
                  shape="squircle"
                />
                <Text
                  numberOfLines={1}
                  style={{
                    color: theme.text,
                    fontSize: 13,
                    fontWeight: '600',
                    lineHeight: 18,
                  }}>
                  {action.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {canViewOrders ? (
          <View style={{ gap: 8 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: 16,
              }}>
              <Text
                style={{
                  color: theme.muted,
                  fontSize: 13,
                  fontWeight: '500',
                  textTransform: 'uppercase',
                  letterSpacing: 0.3,
                }}>
                Recent Orders
              </Text>
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => router.push('/orders')}>
                <Text style={{ color: theme.accent, fontSize: 14, fontWeight: '600' }}>
                  See All
                </Text>
              </Pressable>
            </View>

            <GroupedSection>
              {recentOrdersQuery.isPending ? (
                <View style={{ padding: 28, alignItems: 'center' }}>
                  <ActivityIndicator color={theme.accent as string} />
                </View>
              ) : recentOrdersQuery.error ? (
                <View style={{ padding: 20, gap: 12, alignItems: 'center' }}>
                  <SoftIconBadge
                    name="exclamationmark.triangle.fill"
                    color={theme.tones.red.fg}
                    backgroundColor={isDark ? 'rgba(255, 69, 58, 0.2)' : 'rgba(215, 0, 21, 0.1)'}
                    size={44}
                    iconSize={20}
                  />
                  <Text
                    selectable
                    style={{ color: theme.muted, fontSize: 14, textAlign: 'center', lineHeight: 20 }}>
                    {recentOrdersQuery.error.message}
                  </Text>
                  <Button
                    label="Try Again"
                    variant="secondary"
                    onPress={() => void recentOrdersQuery.refetch()}
                    style={{ minHeight: 40, paddingHorizontal: 20 }}
                  />
                </View>
              ) : recentOrders.length === 0 ? (
                <View style={{ paddingHorizontal: 24, paddingVertical: 28, gap: 12, alignItems: 'center' }}>
                  <SoftIconBadge
                    name="bag.badge.plus"
                    color={periodPillFg}
                    backgroundColor={periodPillBg}
                    fallback="+"
                    size={56}
                    iconSize={24}
                    shape="squircle"
                    shadow
                  />
                  <View style={{ gap: 4, alignItems: 'center' }}>
                    <Text
                      style={{
                        color: theme.text,
                        fontSize: 17,
                        fontWeight: '600',
                        lineHeight: 22,
                      }}>
                      No orders yet
                    </Text>
                    <Text
                      style={{
                        color: theme.muted,
                        fontSize: 14,
                        textAlign: 'center',
                        lineHeight: 20,
                      }}>
                      New Telegram orders will appear here.
                    </Text>
                  </View>
                  <Button
                    label={canCreateProduct ? 'Add First Product' : 'Open Orders'}
                    variant="secondary"
                    onPress={() => {
                      triggerHaptic('light')
                      router.push(canCreateProduct ? '/products/new' : '/orders')
                    }}
                    style={{ minHeight: 44, paddingHorizontal: 20, marginTop: 4 }}
                  />
                </View>
              ) : (
                recentOrders.map((order, idx) => (
                  <View key={order.id}>
                    {idx > 0 ? <GroupedDivider /> : null}
                    <RecentOrderRow order={order} />
                  </View>
                ))
              )}
            </GroupedSection>
          </View>
        ) : null}
      </ScrollView>
      {header}
    </>
  )
}

function CompactKpiTile({ label, value }: { label: string; value: string }) {
  const theme = useTheme()
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.card,
        borderRadius: 16,
        borderCurve: 'continuous',
        paddingHorizontal: 12,
        paddingVertical: 14,
        gap: 4,
      }}>
      <Text
        selectable
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{
          color: theme.text,
          fontSize: 22,
          fontWeight: '700',
          lineHeight: 28,
          fontVariant: ['tabular-nums'],
        }}>
        {value}
      </Text>
      <Text
        numberOfLines={1}
        style={{
          color: theme.muted,
          fontSize: 12,
          fontWeight: '500',
          lineHeight: 16,
        }}>
        {label}
      </Text>
    </View>
  )
}

function RecentOrderRow({ order }: { order: Order }) {
  const theme = useTheme()
  const status = ORDER_STATUS[order.status]

  return (
    <Pressable
      testID={`recent-order-${order.orderNumber}`}
      accessibilityRole="button"
      onPress={() => {
        triggerHaptic('light')
        router.push({ pathname: '/orders/[id]', params: { id: order.id } })
      }}
      style={({ pressed }) => ({
        paddingHorizontal: 16,
        paddingVertical: 12,
        gap: 6,
        opacity: pressed ? 0.65 : 1,
      })}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}>
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            color: theme.text,
            fontSize: 16,
            fontWeight: '600',
            lineHeight: 22,
          }}>
          {customerName(order)}
        </Text>
        <Text
          style={{
            color: theme.text,
            fontSize: 16,
            fontWeight: '700',
            lineHeight: order.currency === 'KHR' ? 28 : 22,
            fontVariant: ['tabular-nums'],
          }}>
          {formatMinor(order.totalMinor, order.currency)}
        </Text>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}>
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            color: theme.muted,
            fontSize: 13,
            lineHeight: 18,
          }}>
          {order.orderNumber} · {paymentMethodLabel(order.paymentMethod)} ·{' '}
          {formatRelativeTime(order.createdAt)}
        </Text>
        <StatusChip label={status.label} tone={status.tone} />
      </View>
    </Pressable>
  )
}
