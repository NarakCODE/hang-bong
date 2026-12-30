import {
  BROADCAST_AUDIENCE_MODES,
  BROADCAST_STATUSES,
  hasStorePermission,
  type BroadcastAudienceMode,
  type BroadcastDetailDto,
  type BroadcastDto,
  type BroadcastStatus,
  type CustomerLabelDto,
} from '@hangbong/contracts'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router, Stack } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  View,
  type ColorValue,
} from 'react-native'

import {
  AppIcon,
  GroupedDivider,
  GroupedInputRow,
  GroupedSection,
  triggerHaptic,
} from '@/components/auth-ui'
import { NativeButton } from '@/components/native-button'
import { StateView, StatusChip } from '@/components/ui'
import { formatWhen } from '@/lib/format'
import {
  AUDIENCE_MODE_META,
  BROADCAST_STATUS_META,
  broadcastsApi,
  customersApi,
  labelChipColors,
} from '@/lib/growth-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

function presetFutureIso(hoursFromNow: number): string {
  return new Date(Date.now() + hoursFromNow * 3_600_000).toISOString()
}

function tomorrowNineAmIso(): string {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  date.setHours(9, 0, 0, 0)
  return date.toISOString()
}

export default function BroadcastsScreen() {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token, store } = useSession()

  const canView = store ? hasStorePermission(store.role, 'broadcasts:view') : false
  const canSend = store ? hasStorePermission(store.role, 'broadcasts:send') : false
  const canViewCustomers = store ? hasStorePermission(store.role, 'customers:view') : false

  const [statusFilter, setStatusFilter] = useState<BroadcastStatus | undefined>(undefined)
  const [searchInput, setSearchInput] = useState('')
  const [queryText, setQueryText] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [composerOpen, setComposerOpen] = useState(false)
  const [editingBroadcast, setEditingBroadcast] = useState<BroadcastDetailDto | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => setQueryText(searchInput.trim()), 250)
    return () => clearTimeout(timer)
  }, [searchInput])

  const listQuery = useInfiniteQuery({
    queryKey: ['broadcasts', store?.id, statusFilter ?? 'all', queryText],
    enabled: Boolean(store && canView),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      broadcastsApi.list(
        store!.id,
        token,
        {
          cursor: pageParam,
          limit: 20,
          status: statusFilter,
          q: queryText || undefined,
        },
        signal
      ),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasMore && lastPage.meta.nextCursor ? lastPage.meta.nextCursor : undefined,
  })

  const labelsQuery = useQuery({
    queryKey: ['customer-labels', store?.id],
    enabled: Boolean(store && canViewCustomers && composerOpen),
    queryFn: ({ signal }) => customersApi.listLabels(store!.id, token, signal),
  })

  const broadcasts = useMemo(
    () => listQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [listQuery.data]
  )

  const openNewComposer = () => {
    triggerHaptic('light')
    setEditingBroadcast(null)
    setComposerOpen(true)
  }

  const openEditComposer = (detail: BroadcastDetailDto) => {
    triggerHaptic('light')
    setSelectedId(null)
    setEditingBroadcast(detail)
    setComposerOpen(true)
  }

  const invalidateBroadcasts = () => {
    void queryClient.invalidateQueries({ queryKey: ['broadcasts', store?.id] })
    if (selectedId) {
      void queryClient.invalidateQueries({ queryKey: ['broadcast', store?.id, selectedId] })
    }
  }

  if (!store) {
    return (
      <>
        <Stack.Screen options={{ title: 'Broadcasts' }} />
        <StateView
          title="No store selected"
          message="Create or select a store to manage Telegram broadcasts."
          action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
        />
      </>
    )
  }

  if (!canView) {
    return (
      <>
        <Stack.Screen options={{ title: 'Broadcasts' }} />
        <StateView
          title="Access restricted"
          message="Your role does not include permission to view store broadcasts."
        />
      </>
    )
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Broadcasts',
          headerLargeTitle: true,
          headerTransparent: process.env.EXPO_OS === 'ios',
          headerRight:
            process.env.EXPO_OS === 'ios' || !canSend
              ? undefined
              : () => (
                  <Pressable
                    accessibilityRole="button"
                    onPress={openNewComposer}
                    style={{ paddingHorizontal: 8 }}>
                    <Text style={{ color: theme.accent, fontSize: 15, fontWeight: '600' }}>
                      New
                    </Text>
                  </Pressable>
                ),
        }}
      />
      <Stack.SearchBar
        placeholder="Search broadcasts"
        onChangeText={(event) => setSearchInput(event.nativeEvent.text)}
        onCancelButtonPress={() => {
          setSearchInput('')
          setQueryText('')
        }}
      />
      {process.env.EXPO_OS === 'ios' && canSend ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon="square.and.pencil" onPress={openNewComposer} />
        </Stack.Toolbar>
      ) : null}

      <FlatList
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        data={broadcasts}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{
          paddingBottom: 32,
          flexGrow: broadcasts.length === 0 ? 1 : undefined,
        }}
        ListHeaderComponent={
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 14 }}>
            <StatusChipFilter
              label="All"
              active={!statusFilter}
              onPress={() => {
                triggerHaptic('light')
                setStatusFilter(undefined)
              }}
            />
            {BROADCAST_STATUSES.map((status) => (
              <StatusChipFilter
                key={status}
                label={BROADCAST_STATUS_META[status].label}
                active={statusFilter === status}
                onPress={() => {
                  triggerHaptic('light')
                  setStatusFilter((prev) => (prev === status ? undefined : status))
                }}
              />
            ))}
          </ScrollView>
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true)
              await listQuery.refetch()
              setRefreshing(false)
            }}
          />
        }
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        renderItem={({ item }) => (
          <BroadcastCard broadcast={item} onPress={() => setSelectedId(item.id)} />
        )}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (listQuery.hasNextPage && !listQuery.isFetchingNextPage) {
            void listQuery.fetchNextPage()
          }
        }}
        ListFooterComponent={
          listQuery.isFetchingNextPage ? (
            <View style={{ paddingVertical: 18 }}>
              <ActivityIndicator color={theme.accent as string} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          listQuery.isLoading ? (
            <StateView loading />
          ) : listQuery.error ? (
            <StateView
              title="Could not load broadcasts"
              message={listQuery.error.message}
              action={{ label: 'Retry', onPress: () => void listQuery.refetch() }}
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
                  name="megaphone.fill"
                  fallbackText="B"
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
                  {statusFilter || queryText ? 'No matching broadcasts' : 'No broadcasts yet'}
                </Text>
                <Text
                  style={{
                    color: theme.muted,
                    fontSize: 14,
                    lineHeight: 21,
                    textAlign: 'center',
                  }}>
                  {statusFilter || queryText
                    ? 'Try clearing your filter to view all broadcasts.'
                    : 'Send updates or promotions directly to your store Telegram customers.'}
                </Text>
              </View>
              {statusFilter || queryText ? (
                <View style={{ width: '100%', maxWidth: 260 }}>
                  <NativeButton
                    label="Clear Filters"
                    variant="secondary"
                    onPress={() => {
                      triggerHaptic('light')
                      setStatusFilter(undefined)
                      setSearchInput('')
                      setQueryText('')
                    }}
                  />
                </View>
              ) : canSend ? (
                <View style={{ width: '100%', maxWidth: 260 }}>
                  <NativeButton label="New Broadcast" onPress={openNewComposer} />
                </View>
              ) : null}
            </View>
          )
        }
      />

      {selectedId ? (
        <BroadcastDetailModal
          storeId={store.id}
          broadcastId={selectedId}
          token={token}
          canSend={canSend}
          onClose={() => setSelectedId(null)}
          onEdit={openEditComposer}
          onDeleted={() => {
            setSelectedId(null)
            invalidateBroadcasts()
          }}
        />
      ) : null}

      {composerOpen ? (
        <BroadcastComposerModal
          storeId={store.id}
          token={token}
          labels={labelsQuery.data ?? []}
          canViewLabels={canViewCustomers}
          editing={editingBroadcast}
          onClose={() => {
            setComposerOpen(false)
            setEditingBroadcast(null)
          }}
          onSaved={() => {
            setComposerOpen(false)
            setEditingBroadcast(null)
            invalidateBroadcasts()
          }}
        />
      ) : null}
    </>
  )
}

function StatusChipFilter({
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
          color: active ? theme.onAccent : theme.text,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: '600',
        }}>
        {label}
      </Text>
    </Pressable>
  )
}

function BroadcastCard({
  broadcast,
  onPress,
}: {
  broadcast: BroadcastDto
  onPress: () => void
}) {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const statusMeta = BROADCAST_STATUS_META[broadcast.status]
  const audienceMeta = AUDIENCE_MODE_META[broadcast.audienceMode]
  const total = Math.max(1, broadcast.totalRecipients)
  const sentRatio = Math.min(1, broadcast.sentCount / total)
  const failRatio = Math.min(1 - sentRatio, broadcast.failedCount / total)
  const timestamp = broadcast.scheduledAt
    ? `Scheduled ${formatWhen(broadcast.scheduledAt)}`
    : broadcast.completedAt
      ? `Sent ${formatWhen(broadcast.completedAt)}`
      : formatWhen(broadcast.createdAt)

  return (
    <Pressable
      testID={`broadcast-card-${broadcast.id}`}
      accessibilityRole="button"
      onPress={() => {
        triggerHaptic('light')
        onPress()
      }}
      style={({ pressed }) => ({
        marginHorizontal: 16,
        backgroundColor: theme.card,
        borderRadius: 16,
        borderCurve: 'continuous',
        padding: 16,
        gap: 12,
        boxShadow: isDark ? undefined : '0 4px 16px rgba(0, 0, 0, 0.04)',
        opacity: pressed ? 0.68 : 1,
      })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', flex: 1 }}>
          <StatusChip label={statusMeta.label} tone={statusMeta.tone} />
          <StatusChip label={audienceMeta.label} tone="gray" />
        </View>
        <Text style={{ color: theme.muted, fontSize: 11, fontVariant: ['tabular-nums'] }}>
          {timestamp}
        </Text>
      </View>

      <View style={{ gap: 4 }}>
        <Text
          numberOfLines={2}
          style={{ color: theme.text, fontSize: 16, lineHeight: 24, fontWeight: '700' }}>
          {broadcast.title}
        </Text>
        <Text numberOfLines={2} style={{ color: theme.muted, fontSize: 14, lineHeight: 21 }}>
          {broadcast.messageText}
        </Text>
      </View>

      <View style={{ gap: 8 }}>
        <View
          style={{
            height: 6,
            borderRadius: 999,
            backgroundColor: theme.chip,
            overflow: 'hidden',
            flexDirection: 'row',
          }}>
          {sentRatio > 0 ? (
            <View style={{ flex: sentRatio, backgroundColor: theme.systemGreen }} />
          ) : null}
          {failRatio > 0 ? (
            <View style={{ flex: failRatio, backgroundColor: theme.systemRed }} />
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
              {broadcast.totalRecipients.toLocaleString('en-US')}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 11, fontWeight: '500' }}>Audience</Text>
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={{ color: theme.systemGreen, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
              {broadcast.sentCount.toLocaleString('en-US')}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 11, fontWeight: '500' }}>Sent</Text>
          </View>
          <View style={{ flex: 1, gap: 1, alignItems: 'flex-end' }}>
            <Text
              style={{
                color: broadcast.failedCount > 0 ? theme.systemRed : theme.muted,
                fontSize: 17,
                fontWeight: '700',
                fontVariant: ['tabular-nums'],
                textAlign: 'right',
              }}>
              {broadcast.failedCount.toLocaleString('en-US')}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 11, fontWeight: '500', textAlign: 'right' }}>
              Failed
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  )
}

function BroadcastDetailModal({
  storeId,
  broadcastId,
  token,
  canSend,
  onClose,
  onEdit,
  onDeleted,
}: {
  storeId: string
  broadcastId: string
  token: string | null
  canSend: boolean
  onClose: () => void
  onEdit: (detail: BroadcastDetailDto) => void
  onDeleted: () => void
}) {
  const theme = useTheme()
  const detailQuery = useQuery({
    queryKey: ['broadcast', storeId, broadcastId],
    queryFn: ({ signal }) => broadcastsApi.detail(storeId, broadcastId, token, signal),
  })

  const deleteMutation = useMutation({
    mutationFn: () => broadcastsApi.remove(storeId, broadcastId, token),
    onSuccess: () => {
      triggerHaptic('success')
      onDeleted()
    },
    onError: (error) => {
      triggerHaptic('error')
      Alert.alert('Could not delete broadcast', error.message)
    },
  })

  const detail = detailQuery.data
  const canModify = canSend && detail?.status === 'scheduled'

  const confirmDelete = () => {
    if (!detail) return
    Alert.alert(
      'Delete Scheduled Broadcast',
      `Cancel and delete "${detail.title}"? No messages will be sent.`,
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteMutation.mutate(),
        },
      ]
    )
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingVertical: 14,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.border,
            backgroundColor: theme.card,
          }}>
          <Text style={{ color: theme.text, fontSize: 17, fontWeight: '600' }}>Broadcast</Text>
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={{ color: theme.accent, fontSize: 16, fontWeight: '600' }}>Done</Text>
          </Pressable>
        </View>

        {!detail ? (
          detailQuery.error ? (
            <StateView
              title="Could not load broadcast"
              message={detailQuery.error.message}
              action={{ label: 'Retry', onPress: () => void detailQuery.refetch() }}
            />
          ) : (
            <StateView loading />
          )
        ) : (
          <ScrollView contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 40 }}>
            <View
              style={{
                backgroundColor: theme.card,
                borderRadius: 16,
                borderCurve: 'continuous',
                padding: 16,
                gap: 10,
              }}>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                <StatusChip
                  label={BROADCAST_STATUS_META[detail.status].label}
                  tone={BROADCAST_STATUS_META[detail.status].tone}
                />
                <StatusChip
                  label={AUDIENCE_MODE_META[detail.audienceMode].label}
                  tone="gray"
                />
              </View>
              <Text style={{ color: theme.text, fontSize: 20, lineHeight: 28, fontWeight: '700' }}>
                {detail.title}
              </Text>
              <Text selectable style={{ color: theme.text, fontSize: 15, lineHeight: 23 }}>
                {detail.messageText}
              </Text>
              {detail.ctaLabel && detail.ctaUrl ? (
                <Text style={{ color: theme.accent, fontSize: 13, lineHeight: 19 }}>
                  Button: {detail.ctaLabel} → {detail.ctaUrl}
                </Text>
              ) : null}
              <Text style={{ color: theme.muted, fontSize: 12 }}>
                {detail.scheduledAt
                  ? `Scheduled for ${formatWhen(detail.scheduledAt)}`
                  : `Created ${formatWhen(detail.createdAt)}`}
              </Text>
            </View>

            <GroupedSection header="Delivery Metrics">
              <MetricRow label="Total Recipients" value={detail.totalRecipients} />
              <GroupedDivider />
              <MetricRow label="Sent" value={detail.sentCount} color={theme.systemGreen} />
              <GroupedDivider />
              <MetricRow
                label="Failed"
                value={detail.failedCount}
                color={detail.failedCount > 0 ? theme.systemRed : theme.muted}
              />
            </GroupedSection>

            {canModify ? (
              <View style={{ gap: 10 }}>
                <NativeButton
                  label="Edit Scheduled Broadcast"
                  variant="secondary"
                  onPress={() => onEdit(detail)}
                />
                <NativeButton
                  label="Delete Scheduled Broadcast"
                  variant="danger"
                  pending={deleteMutation.isPending}
                  onPress={confirmDelete}
                />
              </View>
            ) : null}

            <GroupedSection header={`Recipients (${detail.recipients.length})`}>
              {detail.recipients.length === 0 ? (
                <View style={{ padding: 16 }}>
                  <Text style={{ color: theme.muted, fontSize: 14 }}>No recipients recorded.</Text>
                </View>
              ) : (
                detail.recipients.map((recipient, idx) => {
                  const display =
                    [recipient.firstName, recipient.lastName].filter(Boolean).join(' ').trim() ||
                    (recipient.username ? `@${recipient.username}` : recipient.externalUserId)
                  const tone =
                    recipient.status === 'sent'
                      ? 'green'
                      : recipient.status === 'failed'
                        ? 'red'
                        : 'amber'
                  return (
                    <View key={recipient.id}>
                      {idx > 0 ? <GroupedDivider /> : null}
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          paddingHorizontal: 16,
                          paddingVertical: 11,
                          gap: 10,
                        }}>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <Text
                            numberOfLines={1}
                            style={{ color: theme.text, fontSize: 15, lineHeight: 22 }}>
                            {display}
                          </Text>
                          {recipient.errorMessage ? (
                            <Text
                              numberOfLines={2}
                              style={{ color: theme.systemRed, fontSize: 12, lineHeight: 17 }}>
                              {recipient.errorMessage}
                            </Text>
                          ) : recipient.username ? (
                            <Text style={{ color: theme.muted, fontSize: 12 }}>
                              @{recipient.username}
                            </Text>
                          ) : null}
                        </View>
                        <StatusChip label={recipient.status} tone={tone} />
                      </View>
                    </View>
                  )
                })
              )}
            </GroupedSection>
          </ScrollView>
        )}
      </View>
    </Modal>
  )
}

function MetricRow({
  label,
  value,
  color,
}: {
  label: string
  value: number
  color?: ColorValue
}) {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: 46,
        paddingHorizontal: 16,
      }}>
      <Text style={{ color: theme.text, fontSize: 15 }}>{label}</Text>
      <Text
        style={{
          color: color ?? theme.text,
          fontSize: 16,
          fontWeight: '700',
          fontVariant: ['tabular-nums'],
        }}>
        {value.toLocaleString('en-US')}
      </Text>
    </View>
  )
}

function BroadcastComposerModal({
  storeId,
  token,
  labels,
  canViewLabels,
  editing,
  onClose,
  onSaved,
}: {
  storeId: string
  token: string | null
  labels: CustomerLabelDto[]
  canViewLabels: boolean
  editing: BroadcastDetailDto | null
  onClose: () => void
  onSaved: () => void
}) {
  const theme = useTheme()
  const isEditing = Boolean(editing)

  const [title, setTitle] = useState(editing?.title ?? '')
  const [messageText, setMessageText] = useState(editing?.messageText ?? '')
  const [photoUrl, setPhotoUrl] = useState(editing?.photoUrl ?? '')
  const [ctaLabel, setCtaLabel] = useState(editing?.ctaLabel ?? '')
  const [ctaUrl, setCtaUrl] = useState(editing?.ctaUrl ?? '')
  const [audienceMode, setAudienceMode] = useState<BroadcastAudienceMode>(
    editing?.audienceMode ?? 'all_telegram'
  )
  const [includeLabelIds, setIncludeLabelIds] = useState<string[]>(editing?.includeLabelIds ?? [])
  const [excludeLabelIds, setExcludeLabelIds] = useState<string[]>(editing?.excludeLabelIds ?? [])
  const [scheduleEnabled, setScheduleEnabled] = useState(Boolean(editing?.scheduledAt))
  const [scheduledAt, setScheduledAt] = useState(
    editing?.scheduledAt ?? tomorrowNineAmIso()
  )

  const previewQuery = useQuery({
    queryKey: ['broadcast-preview', storeId, audienceMode, includeLabelIds, excludeLabelIds],
    enabled: audienceMode !== 'labels' || includeLabelIds.length > 0,
    queryFn: ({ signal }) =>
      broadcastsApi.previewAudience(
        storeId,
        token,
        { audienceMode, includeLabelIds, excludeLabelIds },
        signal
      ),
  })

  const recipientCount = previewQuery.data?.recipientCount ?? 0

  const saveMutation = useMutation({
    mutationFn: async () => {
      const trimmedPhoto = photoUrl.trim()
      const trimmedCtaLabel = ctaLabel.trim()
      const trimmedCtaUrl = ctaUrl.trim()
      if (isEditing && editing) {
        return broadcastsApi.update(storeId, editing.id, token, {
          title: title.trim(),
          messageText: messageText.trim(),
          photoUrl: trimmedPhoto || null,
          ctaLabel: trimmedCtaLabel || null,
          ctaUrl: trimmedCtaUrl || null,
          audienceMode,
          includeLabelIds,
          excludeLabelIds,
          scheduledAt: scheduledAt.trim(),
        })
      }
      return broadcastsApi.create(storeId, token, {
        title: title.trim(),
        messageText: messageText.trim(),
        photoUrl: trimmedPhoto || null,
        ctaLabel: trimmedCtaLabel || null,
        ctaUrl: trimmedCtaUrl || null,
        audienceMode,
        includeLabelIds,
        excludeLabelIds,
        scheduledAt: scheduleEnabled ? scheduledAt.trim() : null,
      })
    },
    onSuccess: () => {
      triggerHaptic('success')
      onSaved()
    },
    onError: (error) => {
      triggerHaptic('error')
      Alert.alert(isEditing ? 'Could not update broadcast' : 'Could not send broadcast', error.message)
    },
  })

  const toggleLabel = (id: string, target: 'include' | 'exclude') => {
    triggerHaptic('light')
    if (target === 'include') {
      setIncludeLabelIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      )
      setExcludeLabelIds((prev) => prev.filter((item) => item !== id))
    } else {
      setExcludeLabelIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      )
      setIncludeLabelIds((prev) => prev.filter((item) => item !== id))
    }
  }

  const handleSubmit = () => {
    if (!title.trim() || !messageText.trim()) {
      Alert.alert('Missing details', 'Please enter both a title and message text.')
      return
    }
    const maxLen = photoUrl.trim() ? 1000 : 2000
    if (messageText.trim().length > maxLen) {
      Alert.alert(
        'Message too long',
        `Maximum ${maxLen} characters${photoUrl.trim() ? ' for photo broadcasts' : ''}.`
      )
      return
    }
    if (Boolean(ctaLabel.trim()) !== Boolean(ctaUrl.trim())) {
      Alert.alert('Incomplete button', 'Provide both a button label and button URL, or leave both empty.')
      return
    }
    if (audienceMode === 'labels' && includeLabelIds.length === 0) {
      Alert.alert('Select a label', 'Choose at least one customer label to target.')
      return
    }
    if (isEditing || scheduleEnabled) {
      const parsed = new Date(scheduledAt.trim())
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now() + 15_000) {
        Alert.alert('Invalid schedule time', 'Choose a valid future date and time.')
        return
      }
      saveMutation.mutate()
      return
    }

    Alert.alert(
      'Send Broadcast Now?',
      `This will immediately queue this Telegram message to ${recipientCount.toLocaleString('en-US')} active ${recipientCount === 1 ? 'customer' : 'customers'}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send Now',
          style: 'default',
          onPress: () => saveMutation.mutate(),
        },
      ]
    )
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingVertical: 14,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.border,
            backgroundColor: theme.card,
          }}>
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={{ color: theme.accent, fontSize: 16 }}>Cancel</Text>
          </Pressable>
          <Text style={{ color: theme.text, fontSize: 17, fontWeight: '600' }}>
            {isEditing ? 'Edit Broadcast' : 'New Broadcast'}
          </Text>
          <View style={{ width: 52 }} />
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 44 }}>
          <GroupedSection
            header="Message"
            footer="Use {{first_name}} to personalize. Photo broadcasts allow up to 1,000 characters.">
            <GroupedInputRow
              label="Title"
              value={title}
              onChangeText={setTitle}
              placeholder="Weekend Flash Sale"
              maxLength={80}
            />
            <GroupedDivider />
            <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 4 }}>
              <TextInput
                accessibilityLabel="Broadcast message"
                value={messageText}
                onChangeText={setMessageText}
                multiline
                maxLength={photoUrl.trim() ? 1000 : 2000}
                placeholder="Hi {{first_name}}, we just dropped new items..."
                placeholderTextColor={theme.muted as string}
                style={{
                  minHeight: 110,
                  fontSize: 15,
                  lineHeight: 23,
                  color: theme.text,
                  textAlignVertical: 'top',
                }}
              />
              <Text
                style={{
                  alignSelf: 'flex-end',
                  color: theme.muted,
                  fontSize: 11,
                  fontVariant: ['tabular-nums'],
                }}>
                {messageText.length}/{photoUrl.trim() ? 1000 : 2000}
              </Text>
            </View>
          </GroupedSection>

          <GroupedSection header="Optional Media & Button">
            <GroupedInputRow
              label="Photo URL"
              value={photoUrl}
              onChangeText={setPhotoUrl}
              placeholder="https://..."
              autoCapitalize="none"
              keyboardType="url"
            />
            <GroupedDivider />
            <GroupedInputRow
              label="Button"
              value={ctaLabel}
              onChangeText={setCtaLabel}
              placeholder="Shop Now"
              maxLength={48}
            />
            <GroupedDivider />
            <GroupedInputRow
              label="Link"
              value={ctaUrl}
              onChangeText={setCtaUrl}
              placeholder="https://..."
              autoCapitalize="none"
              keyboardType="url"
            />
          </GroupedSection>

          <GroupedSection
            header="Audience"
            footer={
              audienceMode === 'labels' && includeLabelIds.length === 0
                ? 'Select at least one label to preview recipients.'
                : previewQuery.isLoading
                  ? 'Calculating reachable Telegram customers...'
                  : `Estimated reach: ${recipientCount.toLocaleString('en-US')} active Telegram ${recipientCount === 1 ? 'customer' : 'customers'}`
            }>
            {BROADCAST_AUDIENCE_MODES.map((mode, idx) => {
              const selected = audienceMode === mode
              const meta = AUDIENCE_MODE_META[mode]
              return (
                <View key={mode}>
                  {idx > 0 ? <GroupedDivider /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      triggerHaptic('light')
                      setAudienceMode(mode)
                    }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingHorizontal: 16,
                      paddingVertical: 11,
                      gap: 10,
                      opacity: pressed ? 0.6 : 1,
                    })}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600' }}>
                        {meta.label}
                      </Text>
                      <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 17 }}>
                        {meta.description}
                      </Text>
                    </View>
                    {selected ? (
                      <AppIcon name="checkmark" fallbackText="v" color={theme.accent} size={15} />
                    ) : null}
                  </Pressable>
                </View>
              )
            })}
          </GroupedSection>

          {canViewLabels && labels.length > 0 ? (
            <>
              <GroupedSection
                header={audienceMode === 'labels' ? 'Include Labels (Required)' : 'Include Labels'}>
                <View style={{ padding: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {labels.map((label) => {
                    const selected = includeLabelIds.includes(label.id)
                    const colors = labelChipColors(label.color, theme)
                    return (
                      <Pressable
                        key={label.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => toggleLabel(label.id, 'include')}
                        style={{
                          paddingHorizontal: 11,
                          paddingVertical: 6,
                          borderRadius: 999,
                          backgroundColor: selected ? colors.activeBg : colors.bg,
                        }}>
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: '600',
                            color: selected ? colors.activeFg : colors.fg,
                          }}>
                          {label.name}
                        </Text>
                      </Pressable>
                    )
                  })}
                </View>
              </GroupedSection>

              <GroupedSection header="Exclude Labels">
                <View style={{ padding: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {labels.map((label) => {
                    const selected = excludeLabelIds.includes(label.id)
                    const colors = labelChipColors(label.color, theme)
                    const excludeColors = labelChipColors('red', theme)
                    return (
                      <Pressable
                        key={label.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => toggleLabel(label.id, 'exclude')}
                        style={{
                          paddingHorizontal: 11,
                          paddingVertical: 6,
                          borderRadius: 999,
                          backgroundColor: selected ? excludeColors.activeBg : colors.bg,
                        }}>
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: '600',
                            color: selected ? excludeColors.activeFg : colors.fg,
                          }}>
                          {label.name}
                        </Text>
                      </Pressable>
                    )
                  })}
                </View>
              </GroupedSection>
            </>
          ) : null}

          {!isEditing ? (
            <GroupedSection header="Schedule">
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  minHeight: 48,
                  paddingHorizontal: 16,
                }}>
                <Text style={{ color: theme.text, fontSize: 16 }}>Schedule for later</Text>
                <Switch
                  value={scheduleEnabled}
                  onValueChange={(next) => {
                    triggerHaptic('light')
                    setScheduleEnabled(next)
                  }}
                />
              </View>
              {scheduleEnabled ? (
                <>
                  <GroupedDivider />
                  <View style={{ padding: 12, gap: 10 }}>
                    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                      <QuickScheduleChip
                        label="In 1 hour"
                        onPress={() => setScheduledAt(presetFutureIso(1))}
                      />
                      <QuickScheduleChip
                        label="Tomorrow 9 AM"
                        onPress={() => setScheduledAt(tomorrowNineAmIso())}
                      />
                      <QuickScheduleChip
                        label="In 3 days"
                        onPress={() => setScheduledAt(presetFutureIso(72))}
                      />
                    </View>
                    <TextInput
                      accessibilityLabel="Scheduled timestamp ISO"
                      value={scheduledAt}
                      onChangeText={setScheduledAt}
                      autoCapitalize="none"
                      style={{
                        fontSize: 14,
                        color: theme.text,
                        backgroundColor: theme.groupedBackground,
                        borderRadius: 10,
                        paddingHorizontal: 12,
                        paddingVertical: 9,
                        fontVariant: ['tabular-nums'],
                      }}
                    />
                  </View>
                </>
              ) : null}
            </GroupedSection>
          ) : (
            <GroupedSection header="Scheduled Time">
              <View style={{ padding: 12, gap: 10 }}>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <QuickScheduleChip
                    label="In 1 hour"
                    onPress={() => setScheduledAt(presetFutureIso(1))}
                  />
                  <QuickScheduleChip
                    label="Tomorrow 9 AM"
                    onPress={() => setScheduledAt(tomorrowNineAmIso())}
                  />
                  <QuickScheduleChip
                    label="In 3 days"
                    onPress={() => setScheduledAt(presetFutureIso(72))}
                  />
                </View>
                <TextInput
                  accessibilityLabel="Scheduled timestamp ISO"
                  value={scheduledAt}
                  onChangeText={setScheduledAt}
                  autoCapitalize="none"
                  style={{
                    fontSize: 14,
                    color: theme.text,
                    backgroundColor: theme.groupedBackground,
                    borderRadius: 10,
                    paddingHorizontal: 12,
                    paddingVertical: 9,
                    fontVariant: ['tabular-nums'],
                  }}
                />
              </View>
            </GroupedSection>
          )}

          <NativeButton
            label={
              isEditing
                ? 'Save Changes'
                : scheduleEnabled
                  ? 'Schedule Broadcast'
                  : `Send Now (${recipientCount.toLocaleString('en-US')})`
            }
            pending={saveMutation.isPending}
            disabled={!isEditing && !scheduleEnabled && recipientCount === 0 && !previewQuery.isLoading}
            onPress={handleSubmit}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  )
}

function QuickScheduleChip({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme()
  return (
    <Pressable
      onPress={() => {
        triggerHaptic('light')
        onPress()
      }}
      style={({ pressed }) => ({
        paddingHorizontal: 11,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: theme.chip,
        opacity: pressed ? 0.68 : 1,
      })}>
      <Text style={{ color: theme.text, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  )
}
