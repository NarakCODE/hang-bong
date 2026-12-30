import {
  CONVERSATION_STATUSES,
  hasStorePermission,
  type ConversationStatus,
  type InboxMessage,
} from '@hangbong/contracts'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AppIcon, triggerHaptic } from '@/components/auth-ui'
import {
  CHANNEL_META,
  CONVERSATION_STATUS_META,
  DaySeparator,
  InboxEmptyCard,
  MessageBubble,
  QuickRepliesSheet,
} from '@/components/inbox-parts'
import { StateView } from '@/components/ui'
import {
  dayKey,
  formatDayLabel,
  generateClientUuid,
  inboxApi,
  inboxCustomerName,
  INBOX_KEYS,
  isConversationPaused,
  textHasKhmer,
  type InboxConversationDetail,
} from '@/lib/inbox-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

type ThreadRow =
  | { kind: 'message'; key: string; message: InboxMessage }
  | { kind: 'day'; key: string; label: string }

export default function ConversationThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const conversationId = typeof id === 'string' ? id : ''
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const { token, store } = useSession()

  const [focused, setFocused] = useState(true)
  const [draft, setDraft] = useState('')
  const [quickRepliesOpen, setQuickRepliesOpen] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [retryingId, setRetryingId] = useState<string | null>(null)
  const lastMarkedSeqRef = useRef(0)
  const pendingSendRef = useRef<{ text: string; key: string } | null>(null)

  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, [])
  )

  const canView = store ? hasStorePermission(store.role, 'inbox:view') : false
  const canReply = store ? hasStorePermission(store.role, 'inbox:reply') : false
  const canViewCustomer = store ? hasStorePermission(store.role, 'customers:view') : false

  const detailQuery = useQuery({
    queryKey:
      store && conversationId
        ? INBOX_KEYS.conversation(store.id, conversationId)
        : ['inbox', 'none', 'detail'],
    enabled: Boolean(store && token && conversationId && canView),
    refetchInterval: focused ? 15_000 : false,
    queryFn: ({ signal }) => inboxApi.getConversation(store!.id, conversationId, token, signal),
  })

  const messagesQuery = useInfiniteQuery({
    queryKey:
      store && conversationId
        ? INBOX_KEYS.messages(store.id, conversationId)
        : ['inbox', 'none', 'messages'],
    enabled: Boolean(store && token && conversationId && canView),
    initialPageParam: undefined as number | undefined,
    refetchInterval: focused ? 15_000 : false,
    queryFn: ({ pageParam, signal }) =>
      inboxApi.listMessages(
        store!.id,
        conversationId,
        token,
        {
          beforeSeq: pageParam,
          limit: 50,
        },
        signal
      ),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasMore ? (lastPage.meta.nextBeforeSeq ?? undefined) : undefined,
  })

  const quickRepliesQuery = useQuery({
    queryKey: store ? INBOX_KEYS.quickReplies(store.id) : ['inbox', 'none', 'quick-replies'],
    enabled: Boolean(store && token && canView && quickRepliesOpen),
    staleTime: 60_000,
    queryFn: ({ signal }) => inboxApi.listQuickReplies(store!.id, token, signal),
  })

  const conversation = detailQuery.data?.conversation
  const customerStats = detailQuery.data?.customerStats
  const isPaused = conversation ? isConversationPaused(conversation) : false
  const windowClosed = conversation?.messagingWindow?.canSend === false
  const title = conversation ? inboxCustomerName(conversation.customer) : 'Conversation'
  const latestSeq =
    messagesQuery.data?.pages[0]?.meta.latestSeq ?? conversation?.lastMessageSeq ?? 0

  const invalidateInbox = useCallback(() => {
    if (!store) return
    void queryClient.invalidateQueries({ queryKey: INBOX_KEYS.conversations(store.id) })
    void queryClient.invalidateQueries({
      queryKey: INBOX_KEYS.conversation(store.id, conversationId),
    })
    void queryClient.invalidateQueries({
      queryKey: INBOX_KEYS.messages(store.id, conversationId),
    })
  }, [queryClient, store, conversationId])

  const markReadMutation = useMutation({
    mutationFn: (seq?: number) => inboxApi.markRead(store!.id, conversationId, token, seq),
    onSuccess: (result) => {
      if (!store) return
      lastMarkedSeqRef.current = Math.max(lastMarkedSeqRef.current, result.lastReadSeq)
      queryClient.setQueryData<InboxConversationDetail | undefined>(
        INBOX_KEYS.conversation(store.id, conversationId),
        (prev) =>
          prev
            ? {
                ...prev,
                conversation: {
                  ...prev.conversation,
                  unreadCount: 0,
                  lastReadSeq: result.lastReadSeq,
                },
              }
            : prev
      )
      void queryClient.invalidateQueries({ queryKey: INBOX_KEYS.conversations(store.id) })
    },
  })

  // Auto-mark conversation read when opened or when new inbound messages arrive while focused.
  const markReadMutate = markReadMutation.mutate
  const markReadPending = markReadMutation.isPending
  useEffect(() => {
    if (!focused || !store || !canReply || !conversation || markReadPending) return
    const needsMark =
      conversation.unreadCount > 0 || latestSeq > (conversation.lastReadSeq ?? 0)
    if (!needsMark || latestSeq <= lastMarkedSeqRef.current) return
    lastMarkedSeqRef.current = latestSeq
    markReadMutate(latestSeq)
  }, [focused, store, canReply, conversation, latestSeq, markReadPending, markReadMutate])

  const patchMutation = useMutation({
    mutationFn: (body: { status?: ConversationStatus; automationPaused?: boolean }) =>
      inboxApi.patchConversation(store!.id, conversationId, token, body),
    onSuccess: (updated) => {
      triggerHaptic('success')
      setActionError(null)
      if (!store) return
      queryClient.setQueryData<InboxConversationDetail | undefined>(
        INBOX_KEYS.conversation(store.id, conversationId),
        (prev) => (prev ? { ...prev, conversation: updated } : prev)
      )
      void queryClient.invalidateQueries({ queryKey: INBOX_KEYS.conversations(store.id) })
    },
    onError: (err) => {
      triggerHaptic('error')
      setActionError(err instanceof Error ? err.message : 'Could not update conversation.')
    },
  })

  const sendMutation = useMutation({
    mutationFn: async ({ text }: { text: string; clearDraft: boolean }) => {
      const trimmed = text.trim()
      if (!trimmed) throw new Error('Message cannot be empty.')
      if (pendingSendRef.current?.text !== trimmed) {
        pendingSendRef.current = { text: trimmed, key: generateClientUuid() }
      }
      const key = pendingSendRef.current.key
      return inboxApi.sendMessage(
        store!.id,
        conversationId,
        token,
        {
          type: 'text',
          body: trimmed,
          clientMessageId: key,
        },
        key
      )
    },
    onSuccess: (result, variables) => {
      triggerHaptic('success')
      setActionError(null)
      pendingSendRef.current = null
      if (variables.clearDraft) setDraft('')
      if (!store) return
      queryClient.setQueryData<InboxConversationDetail | undefined>(
        INBOX_KEYS.conversation(store.id, conversationId),
        (prev) =>
          prev
            ? {
                ...prev,
                conversation: {
                  ...prev.conversation,
                  ...result.conversation,
                  unreadCount: 0,
                },
              }
            : prev
      )
      invalidateInbox()
    },
    onError: (err) => {
      triggerHaptic('error')
      setActionError(err instanceof Error ? err.message : 'Could not send message.')
    },
  })

  const retryMutation = useMutation({
    mutationFn: async ({
      message,
      confirmDuplicate,
    }: {
      message: InboxMessage
      confirmDuplicate?: boolean
    }) => {
      setRetryingId(message.id)
      return inboxApi.retryMessage(
        store!.id,
        conversationId,
        message.id,
        token,
        generateClientUuid(),
        confirmDuplicate ? { confirmDuplicate: true } : undefined
      )
    },
    onSuccess: () => {
      triggerHaptic('success')
      setActionError(null)
      invalidateInbox()
    },
    onError: (err) => {
      triggerHaptic('error')
      setActionError(err instanceof Error ? err.message : 'Could not retry message.')
    },
    onSettled: () => setRetryingId(null),
  })

  const handleRetryMessage = (message: InboxMessage) => {
    if (message.deliveryStatus === 'unknown') {
      Alert.alert(
        'Retry uncertain message?',
        'This message may have already reached the customer. Retrying could send a duplicate.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Send again',
            style: 'destructive',
            onPress: () => retryMutation.mutate({ message, confirmDuplicate: true }),
          },
        ]
      )
      return
    }
    retryMutation.mutate({ message })
  }

  const handleSend = () => {
    const trimmed = draft.trim()
    if (!trimmed || sendMutation.isPending || !canReply || windowClosed) return
    sendMutation.mutate({ text: trimmed, clearDraft: true })
  }

  // Build inverted thread list (newest message at index 0, with day headers placed visually above each day's oldest message).
  const threadRows = useMemo<ThreadRow[]>(() => {
    const byId = new Map<string, InboxMessage>()
    for (const page of messagesQuery.data?.pages ?? []) {
      for (const msg of page.data) {
        byId.set(msg.id, msg)
      }
    }
    const descending = Array.from(byId.values()).sort((a, b) => b.seq - a.seq)
    const rows: ThreadRow[] = []
    for (let i = 0; i < descending.length; i += 1) {
      const msg = descending[i]!
      rows.push({ kind: 'message', key: msg.id, message: msg })
      const currentDay = dayKey(msg.createdAt)
      const older = descending[i + 1]
      if (!older || dayKey(older.createdAt) !== currentDay) {
        rows.push({
          kind: 'day',
          key: `day-${currentDay}-${msg.id}`,
          label: formatDayLabel(msg.createdAt),
        })
      }
    }
    return rows
  }, [messagesQuery.data])

  const openCustomer = () => {
    if (!conversation || !canViewCustomer) return
    router.push({ pathname: '/customers/[id]', params: { id: conversation.customerId } })
  }

  const headerNode = (
    <>
      <Stack.Screen
        options={{
          title,
          headerLargeTitleEnabled: false,
        }}
      />
      {process.env.EXPO_OS === 'ios' && conversation ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Menu icon="ellipsis.circle">
            {canReply ? (
              <Stack.Toolbar.MenuAction
                icon={isPaused ? 'play.circle' : 'pause.circle'}
                onPress={() => patchMutation.mutate({ automationPaused: !isPaused })}>
                {isPaused ? 'Resume AI Bot' : 'Pause AI (Handover)'}
              </Stack.Toolbar.MenuAction>
            ) : null}
            {canReply ? (
              <Stack.Toolbar.MenuAction
                icon="checkmark.circle"
                onPress={() => markReadMutation.mutate(latestSeq || undefined)}>
                Mark as Read
              </Stack.Toolbar.MenuAction>
            ) : null}
            {canReply ? (
              <Stack.Toolbar.Menu inline title="Status">
                {CONVERSATION_STATUSES.map((st) => (
                  <Stack.Toolbar.MenuAction
                    key={st}
                    icon={CONVERSATION_STATUS_META[st].icon}
                    isOn={conversation.status === st}
                    onPress={() => patchMutation.mutate({ status: st })}>
                    {CONVERSATION_STATUS_META[st].label}
                  </Stack.Toolbar.MenuAction>
                ))}
              </Stack.Toolbar.Menu>
            ) : null}
            {canViewCustomer ? (
              <Stack.Toolbar.MenuAction icon="person.circle" onPress={openCustomer}>
                View Customer
              </Stack.Toolbar.MenuAction>
            ) : null}
            <Stack.Toolbar.MenuAction
              icon="arrow.clockwise"
              onPress={() => {
                void detailQuery.refetch()
                void messagesQuery.refetch()
              }}>
              Refresh
            </Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
        </Stack.Toolbar>
      ) : null}
    </>
  )

  if (!store) {
    return (
      <>
        {headerNode}
        <StateView
          title="No store selected"
          message="Select or create a store to open conversations."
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

  if (!conversation && detailQuery.isLoading) {
    return (
      <>
        {headerNode}
        <StateView loading />
      </>
    )
  }

  if (!conversation && detailQuery.error) {
    return (
      <>
        {headerNode}
        <StateView
          title="Could not load conversation"
          message={detailQuery.error.message}
          action={{ label: 'Try again', onPress: () => void detailQuery.refetch() }}
        />
      </>
    )
  }

  if (!conversation) {
    return (
      <>
        {headerNode}
        <StateView title="Conversation not found" />
      </>
    )
  }

  const channelMeta = CHANNEL_META[conversation.channel]
  const canSendNow = draft.trim().length > 0 && !sendMutation.isPending && canReply && !windowClosed
  const defaultReplyLang = conversation.customer.languageCode === 'km' ? 'km' : 'en'

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={process.env.EXPO_OS === 'ios' ? insets.top + 44 : 0}
      style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      {headerNode}

      {/* Compact contextual header bar */}
      <View
        style={{
          backgroundColor: theme.card,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.border,
          paddingHorizontal: 14,
          paddingVertical: 8,
          gap: 6,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              flex: 1,
              minWidth: 0,
            }}>
            <AppIcon
              name={channelMeta.icon}
              fallbackText={channelMeta.fallback}
              color={channelMeta.color}
              size={13}
            />
            <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 13 }}>
              {channelMeta.label}
              {customerStats && customerStats.totalOrders > 0
                ? ` · ${customerStats.totalOrders} order${customerStats.totalOrders === 1 ? '' : 's'}`
                : ''}
            </Text>
          </View>

          {canViewCustomer ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={openCustomer}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
              <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '600' }}>Customer</Text>
            </Pressable>
          ) : null}

          {process.env.EXPO_OS !== 'ios' && canReply ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              disabled={patchMutation.isPending}
              onPress={() => patchMutation.mutate({ automationPaused: !isPaused })}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
              <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '600' }}>
                {isPaused ? 'Resume AI' : 'Pause AI'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {isPaused ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: theme.tones.amber.bg,
              borderRadius: 10,
              borderCurve: 'continuous',
              paddingHorizontal: 10,
              paddingVertical: 7,
              gap: 8,
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <AppIcon
                name="pause.circle.fill"
                fallbackText="Paused"
                color={theme.tones.amber.fg}
                size={15}
              />
              <Text style={{ color: theme.tones.amber.fg, fontSize: 13, fontWeight: '600' }}>
                AI paused · Human handover
              </Text>
            </View>
            {canReply ? (
              <Pressable
                accessibilityRole="button"
                disabled={patchMutation.isPending}
                hitSlop={8}
                onPress={() => patchMutation.mutate({ automationPaused: false })}
                style={({ pressed }) => ({
                  opacity: patchMutation.isPending ? 0.5 : pressed ? 0.6 : 1,
                })}>
                <Text style={{ color: theme.tones.amber.fg, fontSize: 13, fontWeight: '700' }}>
                  Resume AI
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {windowClosed ? (
          <View
            style={{
              backgroundColor: theme.tones.red.bg,
              borderRadius: 10,
              borderCurve: 'continuous',
              paddingHorizontal: 10,
              paddingVertical: 7,
            }}>
            <Text style={{ color: theme.tones.red.fg, fontSize: 13, lineHeight: 18 }}>
              {conversation.messagingWindow?.blockReason ||
                'Messaging window is closed. Wait for the customer to message again.'}
            </Text>
          </View>
        ) : null}
      </View>

      {threadRows.length === 0 ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          {messagesQuery.isLoading ? (
            <StateView loading />
          ) : messagesQuery.error ? (
            <InboxEmptyCard
              icon="exclamationmark.triangle.fill"
              iconColor={theme.tones.red.fg}
              iconBg={theme.tones.red.bg}
              iconRing="rgba(215, 0, 21, 0.16)"
              shadowColor="rgba(215, 0, 21, 0.14)"
              title="Could not load messages"
              message={messagesQuery.error.message}
              primaryAction={{ label: 'Try Again', onPress: () => void messagesQuery.refetch() }}
            />
          ) : (
            <InboxEmptyCard
              icon="bubble.left.and.bubble.right.fill"
              title="No messages yet"
              message="Start the conversation below or send a quick reply."
            />
          )}
        </View>
      ) : (
        <FlatList
          inverted
          data={threadRows}
          keyExtractor={(item) => item.key}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={process.env.EXPO_OS === 'ios' ? 'interactive' : 'on-drag'}
          contentContainerStyle={{
            flexGrow: 1,
            paddingVertical: 10,
          }}
          onEndReached={() => {
            if (messagesQuery.hasNextPage && !messagesQuery.isFetchingNextPage) {
              void messagesQuery.fetchNextPage()
            }
          }}
          onEndReachedThreshold={0.35}
          ListFooterComponent={
            messagesQuery.isFetchingNextPage ? (
              <View style={{ paddingVertical: 14 }}>
                <ActivityIndicator color={theme.accent as string} />
              </View>
            ) : undefined
          }
          renderItem={({ item }) =>
            item.kind === 'day' ? (
              <DaySeparator label={item.label} />
            ) : (
              <MessageBubble
                storeId={store.id}
                message={item.message}
                token={token}
                canReply={canReply}
                retrying={retryingId === item.message.id}
                onRetry={handleRetryMessage}
              />
            )
          }
        />
      )}

      {actionError ? (
        <View
          style={{
            backgroundColor: theme.tones.red.bg,
            paddingHorizontal: 14,
            paddingVertical: 8,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
          }}>
          <Text
            selectable
            accessibilityLiveRegion="polite"
            style={{ color: theme.tones.red.fg, fontSize: 13, flex: 1 }}>
            {actionError}
          </Text>
          <Pressable hitSlop={8} onPress={() => setActionError(null)}>
            <AppIcon
              name="xmark.circle.fill"
              fallbackText="Dismiss"
              color={theme.tones.red.fg}
              size={16}
            />
          </Pressable>
        </View>
      ) : null}

      {/* Composer */}
      <View
        style={{
          backgroundColor: theme.background,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.border,
          paddingHorizontal: 12,
          paddingTop: 10,
          paddingBottom: Math.max(insets.bottom, 10),
          boxShadow: isDark ? undefined : '0 -2px 10px rgba(15, 23, 42, 0.04)',
        }}>
        {!canReply ? (
          <View style={{ paddingVertical: 8, alignItems: 'center' }}>
            <Text style={{ color: theme.muted, fontSize: 14 }}>
              View-only access. Ask an owner for reply permission.
            </Text>
          </View>
        ) : windowClosed ? (
          <View style={{ paddingVertical: 8, alignItems: 'center' }}>
            <Text style={{ color: theme.muted, fontSize: 14 }}>
              Replies are unavailable while the channel window is closed.
            </Text>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <Pressable
              testID="open-quick-replies"
              accessibilityRole="button"
              accessibilityLabel="Quick replies"
              hitSlop={4}
              onPress={() => {
                triggerHaptic('light')
                setQuickRepliesOpen(true)
              }}
              style={({ pressed }) => ({
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: isDark
                  ? 'rgba(10, 132, 255, 0.18)'
                  : 'rgba(0, 122, 255, 0.10)',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 1,
                opacity: pressed ? 0.72 : 1,
                transform: [{ scale: pressed ? 0.94 : 1 }],
              })}>
              <AppIcon
                name="text.bubble"
                fallbackText="QR"
                color={theme.accent}
                size={18}
              />
            </Pressable>

            <TextInput
              testID="composer-input"
              value={draft}
              onChangeText={setDraft}
              placeholder="Message..."
              placeholderTextColor={theme.muted as string}
              multiline
              maxLength={4000}
              accessibilityLabel="Message composer"
              style={{
                flex: 1,
                minHeight: 40,
                maxHeight: 116,
                borderRadius: 20,
                borderCurve: 'continuous',
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: isDark
                  ? 'rgba(255, 255, 255, 0.12)'
                  : 'rgba(15, 23, 42, 0.08)',
                backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#f2f2f7',
                paddingHorizontal: 16,
                paddingTop: 10,
                paddingBottom: 10,
                fontSize: 16,
                lineHeight: textHasKhmer(draft) ? 24 : 20,
                color: theme.text,
              }}
            />

            <Pressable
              testID="send-message"
              accessibilityRole="button"
              accessibilityLabel="Send message"
              disabled={!canSendNow}
              hitSlop={4}
              onPress={handleSend}
              style={({ pressed }) => ({
                width: 36,
                height: 36,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 2,
                boxShadow:
                  !isDark && canSendNow ? '0 2px 8px rgba(0, 122, 255, 0.28)' : undefined,
                opacity: pressed ? 0.78 : 1,
                transform: [{ scale: pressed ? 0.92 : 1 }],
              })}>
              {sendMutation.isPending ? (
                <ActivityIndicator size="small" color={theme.accent as string} />
              ) : (
                <AppIcon
                  name="arrow.up.circle.fill"
                  fallbackText="Send"
                  color={canSendNow ? theme.accent : theme.muted}
                  size={36}
                />
              )}
            </Pressable>
          </View>
        )}
      </View>

      <QuickRepliesSheet
        visible={quickRepliesOpen}
        onDismiss={() => setQuickRepliesOpen(false)}
        replies={quickRepliesQuery.data}
        loading={quickRepliesQuery.isLoading}
        error={quickRepliesQuery.error}
        onRetry={() => void quickRepliesQuery.refetch()}
        defaultLanguage={defaultReplyLang}
        canSendImmediately={canReply && !windowClosed}
        sending={sendMutation.isPending}
        onInsert={(text) => {
          setDraft((prev) => (prev.trim() ? `${prev.trimEnd()}\n${text}` : text))
          setQuickRepliesOpen(false)
        }}
        onSend={(text) => {
          setQuickRepliesOpen(false)
          if (!sendMutation.isPending && canReply && !windowClosed) {
            sendMutation.mutate({ text, clearDraft: false })
          }
        }}
      />
    </KeyboardAvoidingView>
  )
}
