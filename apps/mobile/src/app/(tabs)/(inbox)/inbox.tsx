import {
  CHANNEL_PROVIDERS,
  CONVERSATION_STATUSES,
  hasStorePermission,
  type ChannelProvider,
  type ConversationStatus,
  type InboxConversationItem,
} from '@hangbong/contracts'
import { useInfiniteQuery } from '@tanstack/react-query'
import { router, Stack, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native'

import { AppIcon, triggerHaptic } from '@/components/auth-ui'
import {
  CHANNEL_META,
  CONVERSATION_STATUS_META,
  ConversationRow,
  InboxEmptyCard,
  ListSeparator,
} from '@/components/inbox-parts'
import { NativeSegmented } from '@/components/native-segmented'
import { StateView } from '@/components/ui'
import {
  inboxApi,
  INBOX_KEYS,
  isConversationPaused,
  type InboxSegment,
} from '@/lib/inbox-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])
  return debounced
}

export default function InboxScreen() {
  const theme = useTheme()
  const { token, store, stores, storesError, reloadStores } = useSession()
  const [focused, setFocused] = useState(true)
  const [segment, setSegment] = useState<InboxSegment>('all')
  const [provider, setProvider] = useState<ChannelProvider | undefined>(undefined)
  const [status, setStatus] = useState<ConversationStatus | undefined>(undefined)
  const [searchText, setSearchText] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const debouncedSearch = useDebounced(searchText.trim(), 300)

  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, [])
  )

  const canView = store ? hasStorePermission(store.role, 'inbox:view') : false

  const filters = useMemo(
    () => ({
      provider,
      status,
      search: debouncedSearch || undefined,
    }),
    [provider, status, debouncedSearch]
  )

  const query = useInfiniteQuery({
    queryKey: store ? INBOX_KEYS.conversations(store.id, filters) : ['inbox', 'none'],
    enabled: Boolean(store && token && canView),
    initialPageParam: undefined as string | undefined,
    refetchInterval: focused ? 15_000 : false,
    queryFn: ({ pageParam, signal }) =>
      inboxApi.listConversations(
        store!.id,
        token,
        {
          ...filters,
          cursor: pageParam,
          limit: 30,
        },
        signal
      ),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined,
  })

  const allConversations = useMemo(() => {
    const seen = new Set<string>()
    const merged: InboxConversationItem[] = []
    for (const page of query.data?.pages ?? []) {
      for (const item of page.data) {
        if (seen.has(item.id)) continue
        seen.add(item.id)
        merged.push(item)
      }
    }
    return merged
  }, [query.data])

  const unreadTotal = query.data?.pages[0]?.meta.unreadTotal ?? 0

  const visibleConversations = useMemo(() => {
    if (segment === 'unread') {
      return allConversations.filter((conv) => conv.unreadCount > 0)
    }
    if (segment === 'paused') {
      return allConversations.filter((conv) => isConversationPaused(conv))
    }
    return allConversations
  }, [allConversations, segment])

  const hasApiFilter = Boolean(provider || status || debouncedSearch)
  const hasAnyFilter = hasApiFilter || segment !== 'all'

  const clearFilters = () => {
    triggerHaptic('light')
    setSegment('all')
    setProvider(undefined)
    setStatus(undefined)
    setSearchText('')
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      await query.refetch()
    } finally {
      setRefreshing(false)
    }
  }

  const headerNode = (
    <>
      <Stack.Screen
        options={{
          title: 'Inbox',
          headerLargeTitleEnabled: true,
          headerTransparent: process.env.EXPO_OS === 'ios',
        }}
      />
      <Stack.SearchBar
        placeholder="Search customers or messages..."
        autoCapitalize="none"
        onChangeText={(event) => setSearchText(event.nativeEvent.text)}
        onCancelButtonPress={() => setSearchText('')}
      />
      {process.env.EXPO_OS === 'ios' && store && canView ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Menu
            icon="line.3.horizontal.decrease.circle"
            tintColor={provider || status ? (theme.accent as string) : undefined}>
            <Stack.Toolbar.Menu inline title="Channel">
              <Stack.Toolbar.MenuAction
                isOn={provider === undefined}
                onPress={() => setProvider(undefined)}>
                All Channels
              </Stack.Toolbar.MenuAction>
              {CHANNEL_PROVIDERS.map((ch) => (
                <Stack.Toolbar.MenuAction
                  key={ch}
                  icon={CHANNEL_META[ch].icon}
                  isOn={provider === ch}
                  onPress={() => setProvider(ch)}>
                  {CHANNEL_META[ch].label}
                </Stack.Toolbar.MenuAction>
              ))}
            </Stack.Toolbar.Menu>
            <Stack.Toolbar.Menu inline title="Status">
              <Stack.Toolbar.MenuAction
                isOn={status === undefined}
                onPress={() => setStatus(undefined)}>
                Any Status
              </Stack.Toolbar.MenuAction>
              {CONVERSATION_STATUSES.map((st) => (
                <Stack.Toolbar.MenuAction
                  key={st}
                  icon={CONVERSATION_STATUS_META[st].icon}
                  isOn={status === st}
                  onPress={() => setStatus(st)}>
                  {CONVERSATION_STATUS_META[st].label}
                </Stack.Toolbar.MenuAction>
              ))}
            </Stack.Toolbar.Menu>
            {provider || status ? (
              <Stack.Toolbar.MenuAction
                icon="xmark.circle"
                destructive
                onPress={() => {
                  setProvider(undefined)
                  setStatus(undefined)
                }}>
                Clear Filters
              </Stack.Toolbar.MenuAction>
            ) : null}
          </Stack.Toolbar.Menu>
        </Stack.Toolbar>
      ) : null}
    </>
  )

  if (!stores && !storesError) {
    return (
      <>
        {headerNode}
        <StateView loading />
      </>
    )
  }

  if (storesError && !stores) {
    return (
      <>
        {headerNode}
        <StateView
          title="Could not load stores"
          message={storesError.message}
          action={{ label: 'Try again', onPress: reloadStores }}
        />
      </>
    )
  }

  if (!store) {
    return (
      <>
        {headerNode}
        <StateView
          title="No store yet"
          message="Create a store to start receiving customer messages from Telegram and social channels."
          action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
        />
      </>
    )
  }

  if (!canView) {
    return (
      <>
        {headerNode}
        <StateView
          title="No inbox access"
          message={`Your role (${store.role.replaceAll('_', ' ')}) does not have permission to view conversations.`}
        />
      </>
    )
  }

  const listHeader = (
    <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 12 }}>
      <NativeSegmented
        options={[
          { value: 'all', label: 'All' },
          { value: 'unread', label: unreadTotal > 0 ? `Unread (${unreadTotal})` : 'Unread' },
          { value: 'paused', label: 'Handover' },
        ]}
        value={segment}
        onChange={(next) => {
          triggerHaptic('light')
          setSegment(next)
        }}
      />

      {process.env.EXPO_OS !== 'ios' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}>
          <FilterChip
            label="All channels"
            active={provider === undefined}
            onPress={() => setProvider(undefined)}
          />
          {CHANNEL_PROVIDERS.map((ch) => (
            <FilterChip
              key={ch}
              label={CHANNEL_META[ch].shortLabel}
              active={provider === ch}
              onPress={() => setProvider(provider === ch ? undefined : ch)}
            />
          ))}
        </ScrollView>
      ) : null}

      {provider || status ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          {provider ? (
            <ActiveFilterChip
              label={CHANNEL_META[provider].label}
              onClear={() => setProvider(undefined)}
            />
          ) : null}
          {status ? (
            <ActiveFilterChip
              label={CONVERSATION_STATUS_META[status].label}
              onClear={() => setStatus(undefined)}
            />
          ) : null}
        </View>
      ) : null}

      {query.error && allConversations.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void query.refetch()}
          style={{
            backgroundColor: theme.tones.red.bg,
            borderRadius: 10,
            borderCurve: 'continuous',
            paddingHorizontal: 12,
            paddingVertical: 8,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}>
          <Text style={{ color: theme.tones.red.fg, fontSize: 13, flex: 1 }}>
            Could not refresh. Showing saved conversations.
          </Text>
          <Text style={{ color: theme.tones.red.fg, fontSize: 13, fontWeight: '600' }}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  )

  return (
    <>
      {headerNode}
      <FlatList
        data={visibleConversations}
        keyExtractor={(item) => item.id}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingBottom: 112,
        }}
        ListHeaderComponent={listHeader}
        ItemSeparatorComponent={ListSeparator}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={theme.muted as string}
          />
        }
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) {
            void query.fetchNextPage()
          }
        }}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => (
          <ConversationRow
            conversation={item}
            token={token}
            onPress={() =>
              router.push({ pathname: '/inbox/[id]', params: { id: item.id } })
            }
          />
        )}
        ListFooterComponent={
          query.isFetchingNextPage ? (
            <View style={{ paddingVertical: 18 }}>
              <ActivityIndicator color={theme.accent as string} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          query.isLoading ? (
            <View style={{ paddingVertical: 56 }}>
              <StateView loading />
            </View>
          ) : query.error ? (
            <InboxEmptyCard
              icon="exclamationmark.triangle.fill"
              iconColor={theme.tones.red.fg}
              iconBg={theme.tones.red.bg}
              iconRing="rgba(215, 0, 21, 0.16)"
              shadowColor="rgba(215, 0, 21, 0.14)"
              title="Could not load inbox"
              message={query.error.message}
              primaryAction={{ label: 'Try Again', onPress: () => void query.refetch() }}
            />
          ) : hasAnyFilter ? (
            <InboxEmptyCard
              icon={
                segment === 'unread'
                  ? 'checkmark.circle.fill'
                  : segment === 'paused'
                    ? 'pause.circle.fill'
                    : 'magnifyingglass'
              }
              iconColor={
                segment === 'unread'
                  ? theme.tones.green.fg
                  : segment === 'paused'
                    ? theme.tones.amber.fg
                    : undefined
              }
              iconBg={
                segment === 'unread'
                  ? theme.tones.green.bg
                  : segment === 'paused'
                    ? theme.tones.amber.bg
                    : undefined
              }
              title={
                segment === 'unread'
                  ? 'All caught up'
                  : segment === 'paused'
                    ? 'No handover chats'
                    : 'No matching conversations'
              }
              message={
                debouncedSearch
                  ? `No results for "${debouncedSearch}".`
                  : segment !== 'all' && query.hasNextPage
                    ? 'Nothing matched in loaded threads. Load older chats or clear filters.'
                    : 'Try adjusting your channel, status, or search filter.'
              }
              primaryAction={{ label: 'Clear Filters', onPress: clearFilters }}
              secondaryAction={
                segment !== 'all' && query.hasNextPage
                  ? {
                      label: 'Load Older',
                      pending: query.isFetchingNextPage,
                      onPress: () => void query.fetchNextPage(),
                    }
                  : undefined
              }
            />
          ) : (
            <InboxEmptyCard
              icon="bubble.left.and.bubble.right.fill"
              title="No conversations yet"
              message="Customer messages from Telegram, Messenger, and Instagram will appear here."
              primaryAction={{
                label: 'Connect Channels',
                onPress: () => {
                  triggerHaptic('light')
                  router.push('/settings/channels')
                },
              }}
            />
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
      style={{
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 999,
        backgroundColor: active ? theme.accent : theme.chip,
      }}>
      <Text
        style={{
          color: active ? theme.onAccent : theme.text,
          fontSize: 13,
          fontWeight: '600',
        }}>
        {label}
      </Text>
    </Pressable>
  )
}

function ActiveFilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Remove ${label} filter`}
      onPress={() => {
        triggerHaptic('light')
        onClear()
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: theme.card,
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 6,
      }}>
      <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '600' }}>{label}</Text>
      <AppIcon name="xmark.circle.fill" fallbackText="×" color={theme.muted} size={14} />
    </Pressable>
  )
}
