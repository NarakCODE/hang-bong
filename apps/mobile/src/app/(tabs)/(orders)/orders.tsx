import { formatMinor, hasStorePermission } from '@hangbong/contracts'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { router, Stack } from 'expo-router'
import { type SFSymbol } from 'expo-symbols'
import { useMemo, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native'

import { AppIcon, GroupedSection, triggerHaptic } from '@/components/auth-ui'
import { NativeButton } from '@/components/native-button'
import { StateView, StatusChip } from '@/components/ui'
import { mediaSource } from '@/lib/api'
import { customerName, formatWhen, ORDER_STATUS, paymentMethodLabel } from '@/lib/format'
import { matchesOrderSearch, ordersApi, type OrderDetail } from '@/lib/orders-api'
import { useSession } from '@/lib/session'
import { useTheme, type Tone } from '@/lib/theme'
import type { OrderStatus } from '@/lib/types'

type FilterOption = { label: string; status?: OrderStatus }

const PRIMARY_FILTERS: FilterOption[] = [
  { label: 'All' },
  { label: 'To Verify', status: 'awaiting_verification' },
  { label: 'Unpaid', status: 'pending_payment' },
  { label: 'Paid', status: 'paid' },
  { label: 'Preparing', status: 'preparing' },
  { label: 'Done', status: 'completed' },
]

const MORE_FILTERS: FilterOption[] = [
  { label: 'Out for delivery', status: 'shipped' },
  { label: 'Ready for pickup', status: 'ready_for_pickup' },
  { label: 'Partially paid', status: 'partially_paid' },
  { label: 'Rejected', status: 'rejected' },
  { label: 'Cancelled', status: 'cancelled' },
  { label: 'Partially refunded', status: 'partially_refunded' },
  { label: 'Refunded', status: 'refunded' },
]

const ALL_FILTERS = [...PRIMARY_FILTERS, ...MORE_FILTERS]

function customerInitials(order: OrderDetail): string {
  const first = order.customer?.firstName?.trim()
  const last = order.customer?.lastName?.trim()
  if (first && last) return `${first[0] ?? ''}${last[0] ?? ''}`.toUpperCase()
  const name = customerName(order).replace(/^@/, '').trim()
  if (!name) return 'C'
  const parts = name.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase()
  return name.slice(0, 2).toUpperCase()
}

function avatarToneFor(order: OrderDetail): Tone {
  if (order.status === 'awaiting_verification') return 'amber'
  if (order.status === 'paid' || order.status === 'completed') return 'green'
  if (
    order.status === 'preparing' ||
    order.status === 'shipped' ||
    order.status === 'ready_for_pickup'
  ) {
    return 'blue'
  }
  if (order.status === 'rejected') return 'red'
  return 'gray'
}

export default function OrdersScreen() {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const { token, user, reloadUser, store, stores, storesError, reloadStores } = useSession()
  const [status, setStatus] = useState<OrderStatus | undefined>()
  const [searchQuery, setSearchQuery] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const canViewOrders = store ? hasStorePermission(store.role, 'orders:view') : false

  const ordersQuery = useInfiniteQuery({
    queryKey: ['orders', store?.id, status ?? 'all'],
    enabled: Boolean(store && canViewOrders && user?.approvalStatus === 'approved'),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      ordersApi.list(store!.id, token, { status, cursor: pageParam, limit: 30 }, signal),
    getNextPageParam: (page) => page.meta.nextCursor,
    refetchInterval: 30_000,
  })

  const loadedOrders = useMemo(
    () => ordersQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [ordersQuery.data]
  )

  const trimmedQuery = searchQuery.trim()
  const filteredOrders = useMemo(
    () =>
      trimmedQuery
        ? loadedOrders.filter((order) => matchesOrderSearch(order, trimmedQuery))
        : loadedOrders,
    [loadedOrders, trimmedQuery]
  )

  const activeExtraFilter = useMemo(
    () => MORE_FILTERS.find((item) => item.status === status) ?? null,
    [status]
  )

  const refresh = async () => {
    setRefreshing(true)
    await ordersQuery.refetch()
    setRefreshing(false)
  }

  const selectFilter = (next?: OrderStatus) => {
    triggerHaptic('light')
    setStatus(next)
  }

  const headerAndToolbar = (
    <>
      <Stack.Screen
        options={{
          title: 'Orders',
          headerLargeTitle: true,
        }}
      />
      {store && canViewOrders ? (
        <Stack.SearchBar
          placeholder="Order #, customer, or phone"
          hideWhenScrolling={false}
          onChangeText={(event) => setSearchQuery(event.nativeEvent.text)}
          onCancelButtonPress={() => setSearchQuery('')}
        />
      ) : null}
      {process.env.EXPO_OS === 'ios' && store && canViewOrders ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Menu icon="line.3.horizontal.decrease.circle">
            <Stack.Toolbar.Menu inline>
              {PRIMARY_FILTERS.map((filter) => (
                <Stack.Toolbar.MenuAction
                  key={filter.label}
                  isOn={status === filter.status}
                  onPress={() => selectFilter(filter.status)}>
                  {filter.label}
                </Stack.Toolbar.MenuAction>
              ))}
            </Stack.Toolbar.Menu>
            <Stack.Toolbar.Menu inline>
              {MORE_FILTERS.map((filter) => (
                <Stack.Toolbar.MenuAction
                  key={filter.label}
                  isOn={status === filter.status}
                  onPress={() => selectFilter(filter.status)}>
                  {filter.label}
                </Stack.Toolbar.MenuAction>
              ))}
            </Stack.Toolbar.Menu>
          </Stack.Toolbar.Menu>
        </Stack.Toolbar>
      ) : null}
    </>
  )

  if (user && user.approvalStatus !== 'approved') {
    const rejected = user.approvalStatus === 'rejected'
    return (
      <>
        {headerAndToolbar}
        <ScrollView
          style={{ backgroundColor: theme.groupedBackground }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ padding: 16, gap: 16 }}>
          <GroupedSection header="Merchant Review">
            <View style={{ padding: 16, gap: 10 }}>
              <StatusChip
                label={rejected ? 'Approval declined' : 'Pending approval'}
                tone={rejected ? 'red' : 'amber'}
              />
              <Text
                style={{
                  color: theme.text,
                  fontSize: 18,
                  fontWeight: '700',
                  lineHeight: 25,
                }}>
                {rejected ? 'Your account needs review' : 'Waiting for merchant approval'}
              </Text>
              <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 22 }}>
                {rejected
                  ? (user.reviewNote ?? 'Check the Home tab to request a new review.')
                  : 'Orders will appear here automatically once your account is approved.'}
              </Text>
            </View>
          </GroupedSection>
          <NativeButton label="Refresh Status" variant="secondary" onPress={reloadUser} />
        </ScrollView>
      </>
    )
  }

  if (!store) {
    return (
      <>
        {headerAndToolbar}
        <ScrollView
          style={{ backgroundColor: theme.groupedBackground }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ flexGrow: 1 }}>
          {storesError ? (
            <StateView
              title="Could not load your stores"
              message={storesError.message}
              action={{ label: 'Try again', onPress: reloadStores }}
            />
          ) : stores ? (
            <StateView
              title="No store yet"
              message="Create your first store to receive and manage orders."
              action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
            />
          ) : (
            <StateView loading />
          )}
        </ScrollView>
      </>
    )
  }

  if (!canViewOrders) {
    return (
      <>
        {headerAndToolbar}
        <ScrollView
          style={{ backgroundColor: theme.groupedBackground }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ flexGrow: 1 }}>
          <StateView
            title="Orders unavailable"
            message={`Your role (${store.role.replaceAll('_', ' ')}) does not include permission to view store orders.`}
          />
        </ScrollView>
      </>
    )
  }

  const activeFilterLabel =
    ALL_FILTERS.find((item) => item.status === status)?.label ?? 'All'

  return (
    <>
      {headerAndToolbar}
      <FlatList
        style={{ backgroundColor: theme.groupedBackground }}
        data={filteredOrders}
        keyExtractor={(order) => order.id}
        renderItem={({ item, index }) => (
          <OrderRow
            order={item}
            isFirst={index === 0}
            isLast={index === filteredOrders.length - 1}
          />
        )}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: 16,
          paddingBottom: 112,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={theme.muted as string}
          />
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (ordersQuery.hasNextPage && !ordersQuery.isFetching) {
            void ordersQuery.fetchNextPage()
          }
        }}
        ListHeaderComponent={
          <View style={{ gap: 12, paddingTop: 8, paddingBottom: 16 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                paddingHorizontal: 4,
              }}>
              <Text
                numberOfLines={1}
                style={{
                  flex: 1,
                  color: theme.muted,
                  fontSize: 13,
                  fontWeight: '600',
                  lineHeight: 19,
                }}>
                {store.name}
              </Text>
              <Text
                style={{
                  color: theme.muted,
                  fontSize: 13,
                  lineHeight: 19,
                  fontVariant: ['tabular-nums'],
                }}>
                {trimmedQuery
                  ? `${filteredOrders.length} of ${loadedOrders.length} loaded`
                  : `${loadedOrders.length}${ordersQuery.hasNextPage ? '+' : ''} ${
                      loadedOrders.length === 1 ? 'order' : 'orders'
                    }`}
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: -16 }}
              contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 2 }}>
              {PRIMARY_FILTERS.map((filter) => {
                const selected = filter.status === status
                return (
                  <FilterPill
                    key={filter.label}
                    testID={`filter-${filter.status ?? 'all'}`}
                    label={filter.label}
                    selected={selected}
                    isDark={isDark}
                    onPress={() => selectFilter(filter.status)}
                  />
                )
              })}
              {activeExtraFilter ? (
                <FilterPill
                  testID={`filter-${activeExtraFilter.status}`}
                  label={activeExtraFilter.label}
                  selected
                  isDark={isDark}
                  onPress={() => selectFilter(undefined)}
                />
              ) : null}
            </ScrollView>

            {ordersQuery.error && loadedOrders.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void ordersQuery.refetch()}
                style={{
                  backgroundColor: theme.tones.red.bg,
                  borderRadius: 12,
                  borderCurve: 'continuous',
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                }}>
                <Text
                  style={{
                    color: theme.tones.red.fg,
                    fontSize: 13,
                    fontWeight: '500',
                    lineHeight: 19,
                  }}>
                  Could not refresh orders. Showing last loaded results. Tap to retry.
                </Text>
              </Pressable>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          ordersQuery.isPending ? (
            <OrdersEmptyCard loading />
          ) : ordersQuery.error ? (
            <OrdersEmptyCard
              icon="exclamationmark.triangle.fill"
              tone="red"
              title="Could not load orders"
              message={ordersQuery.error.message}
              primaryAction={{ label: 'Try Again', onPress: () => void ordersQuery.refetch() }}
            />
          ) : trimmedQuery ? (
            <OrdersEmptyCard
              icon="magnifyingglass"
              tone="blue"
              title="No matching orders"
              message={`No loaded orders matched "${trimmedQuery}"${
                status ? ` in ${activeFilterLabel}` : ''
              }.${ordersQuery.hasNextPage ? ' Load more orders to search further back.' : ''}`}
              primaryAction={
                ordersQuery.hasNextPage
                  ? {
                      label: ordersQuery.isFetchingNextPage ? 'Loading...' : 'Load More Orders',
                      onPress: () => {
                        if (!ordersQuery.isFetchingNextPage) void ordersQuery.fetchNextPage()
                      },
                    }
                  : { label: 'Clear Search', onPress: () => setSearchQuery('') }
              }
              secondaryAction={
                ordersQuery.hasNextPage
                  ? { label: 'Clear Search', onPress: () => setSearchQuery('') }
                  : status
                    ? { label: 'Clear Filters', onPress: () => selectFilter(undefined) }
                    : undefined
              }
            />
          ) : status ? (
            <OrdersEmptyCard
              icon="line.3.horizontal.decrease.circle.fill"
              tone="blue"
              title={`No ${activeFilterLabel.toLowerCase()} orders`}
              message="Nothing matches this status right now. Clear the filter to view all orders."
              primaryAction={{ label: 'Clear Filters', onPress: () => selectFilter(undefined) }}
            />
          ) : (
            <OrdersEmptyCard
              icon="bag.fill"
              tone="blue"
              title="No orders yet"
              message="Orders from your Telegram shop and storefront will land here with payment slips ready to verify."
              primaryAction={{
                label: 'Open Channels',
                onPress: () => {
                  triggerHaptic('light')
                  router.push('/settings/channels')
                },
              }}
              secondaryAction={{
                label: 'Go to Home',
                onPress: () => {
                  triggerHaptic('light')
                  router.push('/')
                },
              }}
            />
          )
        }
        ListFooterComponent={
          ordersQuery.isFetchingNextPage ? (
            <View style={{ paddingVertical: 16 }}>
              <ActivityIndicator color={theme.accent as string} />
            </View>
          ) : trimmedQuery && ordersQuery.hasNextPage && filteredOrders.length > 0 ? (
            <View style={{ paddingTop: 12 }}>
              <NativeButton
                label="Load More to Search Older Orders"
                variant="secondary"
                onPress={() => void ordersQuery.fetchNextPage()}
              />
            </View>
          ) : undefined
        }
      />
    </>
  )
}

const SOFT_SHADOW: Record<Tone, string> = {
  gray: 'rgba(142, 142, 147, 0.22)',
  blue: 'rgba(0, 122, 255, 0.18)',
  green: 'rgba(52, 199, 89, 0.20)',
  amber: 'rgba(255, 149, 0, 0.20)',
  red: 'rgba(255, 59, 48, 0.18)',
}

function OrdersEmptyCard({
  icon,
  tone = 'blue',
  title,
  message,
  loading,
  primaryAction,
  secondaryAction,
}: {
  icon?: SFSymbol
  tone?: Tone
  title?: string
  message?: string
  loading?: boolean
  primaryAction?: { label: string; onPress: () => void }
  secondaryAction?: { label: string; onPress: () => void }
}) {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'

  if (loading) {
    return (
      <View style={{ paddingVertical: 64, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={theme.accent as string} />
      </View>
    )
  }

  return (
    <View
      style={{
        backgroundColor: theme.card,
        borderRadius: 16,
        borderCurve: 'continuous',
        paddingHorizontal: 24,
        paddingVertical: 32,
        alignItems: 'center',
        gap: 12,
        marginTop: 8,
        ...(isDark
          ? null
          : { boxShadow: '0 2px 12px rgba(0, 0, 0, 0.04)' }),
      }}>
      {icon ? (
        <View
          style={{
            width: 64,
            height: 64,
            borderRadius: 20,
            borderCurve: 'continuous',
            backgroundColor: theme.tones[tone].bg,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 4,
            ...(isDark ? null : { boxShadow: `0 8px 18px ${SOFT_SHADOW[tone]}` }),
          }}>
          <AppIcon name={icon} fallbackText="•" color={theme.tones[tone].fg} size={28} />
        </View>
      ) : null}

      {title ? (
        <Text
          style={{
            color: theme.text,
            fontSize: 18,
            fontWeight: '700',
            lineHeight: 25,
            textAlign: 'center',
          }}>
          {title}
        </Text>
      ) : null}

      {message ? (
        <Text
          selectable
          style={{
            color: theme.muted,
            fontSize: 15,
            lineHeight: 22,
            textAlign: 'center',
            maxWidth: 300,
          }}>
          {message}
        </Text>
      ) : null}

      {primaryAction || secondaryAction ? (
        <View style={{ width: '100%', gap: 8, paddingTop: 8 }}>
          {primaryAction ? (
            <NativeButton label={primaryAction.label} onPress={primaryAction.onPress} />
          ) : null}
          {secondaryAction ? (
            <NativeButton
              label={secondaryAction.label}
              variant="secondary"
              onPress={secondaryAction.onPress}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

function FilterPill({
  label,
  selected,
  isDark,
  onPress,
  testID,
}: {
  label: string
  selected: boolean
  isDark: boolean
  onPress: () => void
  testID?: string
}) {
  const theme = useTheme()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 36,
        justifyContent: 'center',
        borderRadius: 999,
        paddingHorizontal: 16,
        backgroundColor: selected ? theme.accent : theme.card,
        opacity: pressed ? 0.72 : 1,
        transform: [{ scale: pressed ? 0.97 : 1 }],
        ...(selected && !isDark
          ? { boxShadow: '0 2px 8px rgba(0, 122, 255, 0.24)' }
          : !isDark
            ? { boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)' }
            : null),
      })}>
      <Text
        style={{
          color: selected ? theme.onAccent : theme.text,
          fontSize: 14,
          fontWeight: '600',
          lineHeight: 20,
        }}>
        {label}
      </Text>
    </Pressable>
  )
}

function OrderRow({
  order,
  isFirst,
  isLast,
}: {
  order: OrderDetail
  isFirst: boolean
  isLast: boolean
}) {
  const theme = useTheme()
  const { token } = useSession()
  const status = ORDER_STATUS[order.status]
  const count = order.items.reduce((sum, item) => sum + item.quantity, 0)
  const hasDuplicateSlip = Boolean(order.latestProof && order.latestProof.duplicateSlipCount > 0)
  const avatarTone = avatarToneFor(order)
  const avatarSource = order.customer?.avatarUrl
    ? mediaSource(order.customer.avatarUrl, token)
    : null

  return (
    <View
      style={{
        backgroundColor: theme.card,
        borderTopLeftRadius: isFirst ? 14 : 0,
        borderTopRightRadius: isFirst ? 14 : 0,
        borderBottomLeftRadius: isLast ? 14 : 0,
        borderBottomRightRadius: isLast ? 14 : 0,
        borderCurve: 'continuous',
        overflow: 'hidden',
      }}>
      <Pressable
        testID={`order-${order.orderNumber}`}
        accessibilityRole="button"
        accessibilityLabel={`${customerName(order)}, ${order.orderNumber}, ${formatMinor(
          order.totalMinor,
          order.currency
        )}, ${status.label}`}
        onPress={() => {
          triggerHaptic('light')
          router.push({ pathname: '/orders/[id]', params: { id: order.id } })
        }}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 16,
          paddingVertical: 14,
          gap: 12,
          backgroundColor: pressed ? theme.chip : theme.card,
        })}>
        {avatarSource ? (
          <Image
            source={avatarSource}
            contentFit="cover"
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: theme.tones[avatarTone].bg,
            }}
          />
        ) : (
          <View
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: theme.tones[avatarTone].bg,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: theme.tones[avatarTone].fg,
                fontSize: 13,
                fontWeight: '700',
              }}>
              {customerInitials(order)}
            </Text>
          </View>
        )}

        <View style={{ flex: 1, gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                color: theme.text,
                fontSize: 16,
                fontWeight: '600',
                lineHeight: 23,
              }}>
              {customerName(order)}
            </Text>
            <Text
              style={{
                color: theme.text,
                fontSize: 17,
                fontWeight: '700',
                lineHeight: 25,
                textAlign: 'right',
                fontVariant: ['tabular-nums'],
              }}>
              {formatMinor(order.totalMinor, order.currency)}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                color: theme.muted,
                fontSize: 13,
                lineHeight: 19,
                fontVariant: ['tabular-nums'],
              }}>
              {order.orderNumber} · {count} {count === 1 ? 'item' : 'items'} ·{' '}
              {order.fulfillmentMode === 'pickup' ? 'Pickup' : paymentMethodLabel(order.paymentMethod)}
            </Text>
            <Text
              style={{
                color: theme.muted,
                fontSize: 12,
                lineHeight: 17,
                fontVariant: ['tabular-nums'],
              }}>
              {formatWhen(order.createdAt)}
            </Text>
          </View>

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <StatusChip label={status.label} tone={status.tone} />
              {hasDuplicateSlip ? (
                <Text
                  style={{
                    color: theme.tones.red.fg,
                    fontSize: 12,
                    fontWeight: '600',
                  }}>
                  Duplicate slip
                </Text>
              ) : null}
            </View>
            <AppIcon name="chevron.right" fallbackText=">" color={theme.muted} size={12} />
          </View>
        </View>
      </Pressable>
      {!isLast ? (
        <View
          style={{
            height: StyleSheet.hairlineWidth,
            backgroundColor: theme.border,
            marginLeft: 66,
          }}
        />
      ) : null}
    </View>
  )
}
