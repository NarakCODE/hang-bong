import type { NotificationItem } from '@hangbong/contracts'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { router, Stack, type Href } from 'expo-router'
import { useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native'

import { AppIcon, triggerHaptic } from '@/components/auth-ui'
import { NativeSegmented } from '@/components/native-segmented'
import { StateView } from '@/components/ui'
import {
  extractRouteFromNotification,
  formatRelativeTime,
  notificationsApi,
  notificationVisual,
} from '@/lib/growth-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

type TabFilter = 'all' | 'unread'

export default function NotificationsScreen() {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const queryClient = useQueryClient()
  const { token, stores, store, selectStore } = useSession()
  const [filter, setFilter] = useState<TabFilter>('all')
  const [refreshing, setRefreshing] = useState(false)

  const query = useInfiniteQuery({
    queryKey: ['notifications', filter],
    enabled: Boolean(token),
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam, signal }) =>
      notificationsApi.list(
        token,
        {
          limit: 25,
          beforeSeq: pageParam,
          unreadOnly: filter === 'unread',
        },
        signal
      ),
    getNextPageParam: (lastPage) => {
      if (!lastPage.meta.hasMore || !lastPage.meta.nextCursor) return undefined
      const parsed = Number(lastPage.meta.nextCursor)
      return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined
    },
  })

  const items = useMemo(
    () => query.data?.pages.flatMap((page) => page.data) ?? [],
    [query.data]
  )
  const meta = query.data?.pages[0]?.meta
  const unreadCount = meta?.unreadCount ?? 0
  const latestSeq = meta?.latestSeq ?? 0

  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(token, id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
    onError: (error) => {
      Alert.alert('Could not update notification', error.message)
    },
  })

  const markAllMutation = useMutation({
    mutationFn: () => notificationsApi.markAllRead(token, { upToSeq: latestSeq }),
    onSuccess: () => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
    onError: (error) => {
      triggerHaptic('error')
      Alert.alert('Could not mark all read', error.message)
    },
  })

  const handleOpenNotification = (item: NotificationItem) => {
    triggerHaptic('light')
    if (!item.readAt && !markReadMutation.isPending) {
      markReadMutation.mutate(item.id)
    }

    if (item.storeId && item.storeId !== store?.id && stores?.some((s) => s.id === item.storeId)) {
      selectStore(item.storeId)
    }

    const target = extractRouteFromNotification(item)
    if (!target) return
    if (target.params) {
      router.push({ pathname: target.pathname as never, params: target.params } as Href)
    } else {
      router.push(target.pathname as Href)
    }
  }

  const canMarkAll = unreadCount > 0 && latestSeq > 0 && !markAllMutation.isPending

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Notifications',
          headerLargeTitle: true,
          headerTransparent: process.env.EXPO_OS === 'ios',
          headerRight:
            process.env.EXPO_OS === 'ios'
              ? undefined
              : () => (
                  <Pressable
                    accessibilityRole="button"
                    disabled={!canMarkAll}
                    onPress={() => markAllMutation.mutate()}
                    style={({ pressed }) => ({
                      opacity: !canMarkAll ? 0.4 : pressed ? 0.6 : 1,
                      paddingHorizontal: 8,
                    })}>
                    <Text style={{ color: theme.accent, fontSize: 15, fontWeight: '600' }}>
                      Read All
                    </Text>
                  </Pressable>
                ),
        }}
      />
      {process.env.EXPO_OS === 'ios' ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            disabled={!canMarkAll}
            onPress={() => markAllMutation.mutate()}>
            Read All
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}

      <FlatList
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}
        contentInsetAdjustmentBehavior="automatic"
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: 32, flexGrow: items.length === 0 ? 1 : undefined }}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 14, gap: 8 }}>
            <NativeSegmented
              options={[
                { value: 'all', label: 'All' },
                { value: 'unread', label: unreadCount > 0 ? `Unread (${unreadCount})` : 'Unread' },
              ]}
              value={filter}
              onChange={(next) => {
                triggerHaptic('light')
                setFilter(next)
              }}
            />
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true)
              await query.refetch()
              setRefreshing(false)
            }}
          />
        }
        ItemSeparatorComponent={() => (
          <View
            style={{
              height: StyleSheet.hairlineWidth,
              backgroundColor: theme.border,
              marginLeft: 72,
            }}
          />
        )}
        renderItem={({ item, index }) => {
          const isFirst = index === 0
          const isLast = index === items.length - 1
          const visual = notificationVisual(item.type, item.severity)
          const unread = !item.readAt
          const navigable = Boolean(extractRouteFromNotification(item))
          return (
            <Pressable
              testID={`notification-row-${item.id}`}
              accessibilityRole="button"
              onPress={() => handleOpenNotification(item)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'flex-start',
                marginHorizontal: 16,
                paddingHorizontal: 14,
                paddingVertical: 14,
                gap: 12,
                backgroundColor: unread
                  ? isDark
                    ? 'rgba(10, 132, 255, 0.11)'
                    : 'rgba(0, 122, 255, 0.045)'
                  : theme.card,
                borderTopLeftRadius: isFirst ? 14 : 0,
                borderTopRightRadius: isFirst ? 14 : 0,
                borderBottomLeftRadius: isLast ? 14 : 0,
                borderBottomRightRadius: isLast ? 14 : 0,
                borderCurve: 'continuous',
                borderLeftWidth: unread ? 3 : 0,
                borderLeftColor: unread ? theme.accent : 'transparent',
                opacity: pressed ? 0.65 : 1,
              })}>
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  borderCurve: 'continuous',
                  backgroundColor: theme.tones[visual.tone].bg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: 2,
                }}>
                <AppIcon
                  name={visual.icon}
                  fallbackText={visual.fallback}
                  color={theme.tones[visual.tone].fg}
                  size={17}
                />
              </View>

              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                  <Text
                    style={{
                      flex: 1,
                      color: unread ? theme.text : theme.muted,
                      fontSize: 15,
                      lineHeight: 22,
                      fontWeight: unread ? '700' : '500',
                    }}>
                    {item.title}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                    <Text
                      style={{
                        color: theme.muted,
                        fontSize: 12,
                        lineHeight: 16,
                        fontVariant: ['tabular-nums'],
                      }}>
                      {formatRelativeTime(item.createdAt)}
                    </Text>
                    {unread ? (
                      <View
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: theme.accent,
                        }}
                      />
                    ) : null}
                  </View>
                </View>

                <Text
                  style={{
                    color: unread ? theme.text : theme.muted,
                    fontSize: 14,
                    lineHeight: 21,
                    opacity: unread ? 0.9 : 0.85,
                  }}>
                  {item.body}
                </Text>

                {navigable ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 }}>
                    <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '600' }}>
                      Open details
                    </Text>
                    <AppIcon
                      name="chevron.right"
                      fallbackText=">"
                      color={theme.accent}
                      size={10}
                    />
                  </View>
                ) : null}
              </View>
            </Pressable>
          )
        }}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) {
            void query.fetchNextPage()
          }
        }}
        ListFooterComponent={
          query.isFetchingNextPage ? (
            <View style={{ paddingVertical: 18 }}>
              <ActivityIndicator color={theme.accent as string} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          query.isLoading ? (
            <StateView loading />
          ) : query.error ? (
            <StateView
              title="Could not load notifications"
              message={query.error.message}
              action={{ label: 'Retry', onPress: () => void query.refetch() }}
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
                  backgroundColor:
                    filter === 'unread' ? theme.tones.green.bg : theme.tones.gray.bg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow:
                    filter === 'unread'
                      ? '0 8px 24px rgba(48, 209, 88, 0.14)'
                      : '0 8px 24px rgba(142, 142, 147, 0.12)',
                }}>
                <AppIcon
                  name={filter === 'unread' ? 'checkmark.circle.fill' : 'bell.slash.fill'}
                  fallbackText={filter === 'unread' ? 'OK' : '0'}
                  color={filter === 'unread' ? theme.tones.green.fg : theme.tones.gray.fg}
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
                  {filter === 'unread' ? 'All caught up' : 'No notifications yet'}
                </Text>
                <Text
                  style={{
                    color: theme.muted,
                    fontSize: 14,
                    lineHeight: 21,
                    textAlign: 'center',
                  }}>
                  {filter === 'unread'
                    ? 'You have no unread notifications right now.'
                    : 'Order updates, payment proofs, and team alerts will appear here.'}
                </Text>
              </View>
            </View>
          )
        }
      />
    </>
  )
}
