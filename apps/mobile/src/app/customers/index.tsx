import {
  hasStorePermission,
  type ChannelProvider,
  type CustomerLabelDto,
  type CustomerStatusFilter,
  type CustomerSummaryDto,
} from '@hangbong/contracts'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { router, Stack } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import { AppIcon, triggerHaptic } from '@/components/auth-ui'
import { NativeButton } from '@/components/native-button'
import { StateView } from '@/components/ui'
import { mediaSource } from '@/lib/api'
import {
  CHANNEL_META,
  customerDisplayName,
  customerInitials,
  customersApi,
  formatRelativeTime,
  formatSpentSummary,
  labelChipColors,
} from '@/lib/growth-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

const STATUS_FILTERS: { value: CustomerStatusFilter; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
  { value: 'all', label: 'All' },
]

const CHANNEL_FILTERS: { value: ChannelProvider; label: string }[] = [
  { value: 'telegram', label: 'Telegram' },
  { value: 'messenger', label: 'Messenger' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'whatsapp', label: 'WhatsApp' },
]

export default function CustomersScreen() {
  const theme = useTheme()
  const { token, store } = useSession()
  const [searchInput, setSearchInput] = useState('')
  const [queryText, setQueryText] = useState('')
  const [status, setStatus] = useState<CustomerStatusFilter>('active')
  const [provider, setProvider] = useState<ChannelProvider | undefined>(undefined)
  const [labelId, setLabelId] = useState<string | undefined>(undefined)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setQueryText(searchInput.trim()), 250)
    return () => clearTimeout(timer)
  }, [searchInput])

  const canView = store ? hasStorePermission(store.role, 'customers:view') : false

  const labelsQuery = useQuery({
    queryKey: ['customer-labels', store?.id],
    enabled: Boolean(store && canView),
    queryFn: ({ signal }) => customersApi.listLabels(store!.id, token, signal),
  })

  const customersQuery = useInfiniteQuery({
    queryKey: ['customers', store?.id, status, provider ?? 'all', labelId ?? 'all', queryText],
    enabled: Boolean(store && canView),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      customersApi.list(
        store!.id,
        token,
        {
          cursor: pageParam,
          limit: 25,
          status,
          provider,
          labelId,
          q: queryText || undefined,
        },
        signal
      ),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasMore && lastPage.meta.nextCursor ? lastPage.meta.nextCursor : undefined,
  })

  const customers = useMemo(
    () => customersQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [customersQuery.data]
  )
  const counts = customersQuery.data?.pages[0]?.meta.counts
  const labels = labelsQuery.data ?? []

  if (!store) {
    return (
      <>
        <Stack.Screen options={{ title: 'Customers' }} />
        <StateView
          title="No store selected"
          message="Create or select a store to view your customers."
          action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
        />
      </>
    )
  }

  if (!canView) {
    return (
      <>
        <Stack.Screen options={{ title: 'Customers' }} />
        <StateView
          title="Access restricted"
          message="Your role does not include permission to view store customers."
        />
      </>
    )
  }

  const hasFilters = Boolean(queryText || provider || labelId || status !== 'active')

  const header = (
    <View style={{ gap: 10, paddingTop: 4, paddingBottom: 12 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
        {STATUS_FILTERS.map((item) => {
          const active = status === item.value
          const count = counts?.[item.value]
          return (
            <FilterChip
              key={item.value}
              label={count !== undefined ? `${item.label} (${count})` : item.label}
              active={active}
              onPress={() => {
                triggerHaptic('light')
                setStatus(item.value)
              }}
            />
          )
        })}
        <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: theme.border, marginVertical: 4 }} />
        {CHANNEL_FILTERS.map((item) => {
          const active = provider === item.value
          return (
            <FilterChip
              key={item.value}
              label={item.label}
              active={active}
              onPress={() => {
                triggerHaptic('light')
                setProvider((prev) => (prev === item.value ? undefined : item.value))
              }}
            />
          )
        })}
      </ScrollView>

      {labels.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
          {labels.map((label: CustomerLabelDto) => {
            const active = labelId === label.id
            const colors = labelChipColors(label.color, theme)
            return (
              <Pressable
                key={label.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  triggerHaptic('light')
                  setLabelId((prev) => (prev === label.id ? undefined : label.id))
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 11,
                  paddingVertical: 6,
                  borderRadius: 999,
                  backgroundColor: active ? colors.activeBg : colors.bg,
                  opacity: pressed ? 0.72 : 1,
                })}>
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: active ? colors.activeFg : colors.fg,
                  }}
                />
                <Text
                  style={{
                    fontSize: 13,
                    lineHeight: 18,
                    fontWeight: '600',
                    color: active ? colors.activeFg : colors.fg,
                  }}>
                  {label.name}
                </Text>
              </Pressable>
            )
          })}
        </ScrollView>
      ) : null}
    </View>
  )

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Customers',
          headerLargeTitle: true,
          headerTransparent: process.env.EXPO_OS === 'ios',
        }}
      />
      <Stack.SearchBar
        placeholder="Search name, phone, @handle"
        onChangeText={(event) => setSearchInput(event.nativeEvent.text)}
        onCancelButtonPress={() => {
          setSearchInput('')
          setQueryText('')
        }}
      />

      <FlatList
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        data={customers}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingBottom: 32, flexGrow: customers.length === 0 ? 1 : undefined }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true)
              await Promise.all([customersQuery.refetch(), labelsQuery.refetch()])
              setRefreshing(false)
            }}
          />
        }
        ItemSeparatorComponent={() => (
          <View
            style={{
              height: StyleSheet.hairlineWidth,
              backgroundColor: theme.border,
              marginLeft: 76,
            }}
          />
        )}
        renderItem={({ item, index }) => {
          const isFirst = index === 0
          const isLast = index === customers.length - 1
          return (
            <CustomerRow
              customer={item}
              token={token}
              isFirst={isFirst}
              isLast={isLast}
            />
          )
        }}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (customersQuery.hasNextPage && !customersQuery.isFetchingNextPage) {
            void customersQuery.fetchNextPage()
          }
        }}
        ListFooterComponent={
          customersQuery.isFetchingNextPage ? (
            <View style={{ paddingVertical: 18 }}>
              <ActivityIndicator color={theme.accent as string} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          customersQuery.isLoading ? (
            <StateView loading />
          ) : customersQuery.error ? (
            <StateView
              title="Could not load customers"
              message={customersQuery.error.message}
              action={{ label: 'Retry', onPress: () => void customersQuery.refetch() }}
            />
          ) : (
            <View
              style={{
                flexGrow: 1,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 32,
                paddingVertical: 48,
                gap: 16,
              }}>
              <View
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 20,
                  borderCurve: 'continuous',
                  backgroundColor: theme.tones.blue.bg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 8px 24px rgba(0, 122, 255, 0.12)',
                }}>
                <AppIcon
                  name={hasFilters ? 'magnifyingglass' : 'person.2.fill'}
                  fallbackText={hasFilters ? '?' : 'C'}
                  color={theme.tones.blue.fg}
                  size={28}
                />
              </View>
              <View style={{ alignItems: 'center', gap: 6 }}>
                <Text
                  style={{
                    color: theme.text,
                    fontSize: 18,
                    lineHeight: 26,
                    fontWeight: '700',
                    textAlign: 'center',
                  }}>
                  {hasFilters ? 'No matching customers' : 'No customers yet'}
                </Text>
                <Text
                  style={{
                    color: theme.muted,
                    fontSize: 14,
                    lineHeight: 21,
                    textAlign: 'center',
                  }}>
                  {hasFilters
                    ? 'Try adjusting your search or clearing the active filters.'
                    : 'Customers appear here automatically once they message your store or place an order.'}
                </Text>
              </View>
              <View style={{ width: '100%', maxWidth: 260 }}>
                <NativeButton
                  label={hasFilters ? 'Clear Filters' : 'Open Orders'}
                  variant="secondary"
                  onPress={() => {
                    triggerHaptic('light')
                    if (hasFilters) {
                      setSearchInput('')
                      setQueryText('')
                      setStatus('active')
                      setProvider(undefined)
                      setLabelId(undefined)
                    } else {
                      router.push('/orders')
                    }
                  }}
                />
              </View>
            </View>
          )
        }
      />
    </>
  )
}

function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string
  active: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: 13,
        paddingVertical: 7,
        borderRadius: 999,
        backgroundColor: active ? theme.accent : theme.card,
        opacity: pressed ? 0.72 : 1,
      })}>
      <Text
        style={{
          fontSize: 13,
          lineHeight: 18,
          fontWeight: '600',
          color: active ? theme.onAccent : theme.text,
          fontVariant: ['tabular-nums'],
        }}>
        {label}
      </Text>
    </Pressable>
  )
}

function CustomerRow({
  customer,
  token,
  isFirst,
  isLast,
}: {
  customer: CustomerSummaryDto
  token: string | null
  isFirst: boolean
  isLast: boolean
}) {
  const theme = useTheme()
  const name = customerDisplayName(customer)
  const channel = customer.primaryChannel ? CHANNEL_META[customer.primaryChannel.provider] : null
  const handle = customer.primaryChannel?.username ? `@${customer.primaryChannel.username}` : null
  const secondary = [handle, customer.phone].filter(Boolean).join(' · ')
  const spent = formatSpentSummary(customer.totalSpentUsdMinor, customer.totalSpentKhrMinor)
  const avatarToneKey = (['blue', 'green', 'amber', 'gray'] as const)[
    Array.from(name).reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 4
  ]!
  const avatarTone = theme.tones[avatarToneKey]

  return (
    <Pressable
      testID={`customer-row-${customer.id}`}
      accessibilityRole="button"
      onPress={() => {
        triggerHaptic('light')
        router.push({ pathname: '/customers/[id]', params: { id: customer.id } })
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: 16,
        paddingHorizontal: 16,
        paddingVertical: 14,
        gap: 12,
        backgroundColor: theme.card,
        borderTopLeftRadius: isFirst ? 14 : 0,
        borderTopRightRadius: isFirst ? 14 : 0,
        borderBottomLeftRadius: isLast ? 14 : 0,
        borderBottomRightRadius: isLast ? 14 : 0,
        borderCurve: 'continuous',
        opacity: pressed ? 0.65 : 1,
      })}>
      {customer.avatarUrl ? (
        <Image
          source={mediaSource(customer.avatarUrl, token)}
          contentFit="cover"
          style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: theme.chip }}
        />
      ) : (
        <View
          style={{
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: avatarTone.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text style={{ color: avatarTone.fg, fontSize: 15, fontWeight: '700' }}>
            {customerInitials(name)}
          </Text>
        </View>
      )}

      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text
            numberOfLines={1}
            style={{
              flexShrink: 1,
              color: theme.text,
              fontSize: 16,
              lineHeight: 24,
              fontWeight: '600',
            }}>
            {name}
          </Text>
          {channel ? (
            <AppIcon
              name={channel.icon}
              fallbackText={channel.fallback}
              color={theme.tones[channel.tone].fg}
              size={13}
            />
          ) : null}
          {customer.archivedAt ? (
            <View
              style={{
                backgroundColor: theme.tones.gray.bg,
                borderRadius: 999,
                paddingHorizontal: 6,
                paddingVertical: 1,
              }}>
              <Text style={{ color: theme.tones.gray.fg, fontSize: 10, fontWeight: '600' }}>
                Archived
              </Text>
            </View>
          ) : null}
        </View>

        {secondary ? (
          <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 13, lineHeight: 19 }}>
            {secondary}
          </Text>
        ) : null}

        {customer.labels.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'nowrap', overflow: 'hidden', gap: 4, marginTop: 2 }}>
            {customer.labels.slice(0, 2).map((label) => {
              const colors = labelChipColors(label.color, theme)
              return (
                <View
                  key={label.id}
                  style={{
                    backgroundColor: colors.bg,
                    borderRadius: 999,
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                    flexShrink: 1,
                  }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: colors.fg,
                      fontSize: 11,
                      lineHeight: 16,
                      fontWeight: '600',
                    }}>
                    {label.name}
                  </Text>
                </View>
              )
            })}
            {customer.labels.length > 2 ? (
              <Text style={{ color: theme.muted, fontSize: 11, lineHeight: 20, flexShrink: 0 }}>
                +{customer.labels.length - 2}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>

      <View style={{ alignItems: 'flex-end', gap: 2, flexShrink: 0 }}>
        <Text
          style={{
            color: theme.text,
            fontSize: 16,
            lineHeight: customer.totalSpentKhrMinor > 0 ? 26 : 22,
            fontWeight: '700',
            fontVariant: ['tabular-nums'],
            textAlign: 'right',
          }}>
          {spent}
        </Text>
        <Text
          style={{
            color: theme.muted,
            fontSize: 12,
            lineHeight: 17,
            fontVariant: ['tabular-nums'],
            textAlign: 'right',
          }}>
          {customer.orderCount} {customer.orderCount === 1 ? 'order' : 'orders'}
        </Text>
        {customer.lastInteractionAt ? (
          <Text
            style={{
              color: theme.muted,
              fontSize: 11,
              lineHeight: 15,
              fontVariant: ['tabular-nums'],
            }}>
            {formatRelativeTime(customer.lastInteractionAt)}
          </Text>
        ) : null}
      </View>
    </Pressable>
  )
}
