import {
  CUSTOMER_LABEL_COLORS,
  formatMinor,
  hasStorePermission,
  type CustomerDetailDto,
  type CustomerLabelColor,
  type CustomerLabelDto,
  type UpdateCustomerBody,
} from '@hangbong/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Image } from 'expo-image'
import * as Linking from 'expo-linking'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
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
import { mediaSource } from '@/lib/api'
import { formatWhen } from '@/lib/format'
import {
  CHANNEL_META,
  customerDisplayName,
  customerInitials,
  customersApi,
  formatRelativeTime,
  formatSpentSummary,
  labelChipColors,
  paymentStatusMeta,
  safeTelegramUrl,
  safeTelUrl,
} from '@/lib/growth-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

export default function CustomerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token, store } = useSession()

  const canView = store ? hasStorePermission(store.role, 'customers:view') : false
  const canEdit = store ? hasStorePermission(store.role, 'customers:edit') : false

  const [refreshing, setRefreshing] = useState(false)
  const [draft, setDraft] = useState<{
    firstName: string
    lastName: string
    phone: string
    notes: string
  } | null>(null)

  const [labelModalOpen, setLabelModalOpen] = useState(false)
  const [newLabelName, setNewLabelName] = useState('')
  const [newLabelColor, setNewLabelColor] = useState<CustomerLabelColor>('blue')

  const detailQuery = useQuery({
    queryKey: ['customer', store?.id, id],
    enabled: Boolean(store && id && canView),
    queryFn: ({ signal }) => customersApi.detail(store!.id, id, token, signal),
  })

  const labelsQuery = useQuery({
    queryKey: ['customer-labels', store?.id],
    enabled: Boolean(store && canView),
    queryFn: ({ signal }) => customersApi.listLabels(store!.id, token, signal),
  })

  const customer = detailQuery.data
  const dirty = draft !== null
  const firstName = draft?.firstName ?? customer?.firstName ?? ''
  const lastName = draft?.lastName ?? customer?.lastName ?? ''
  const phone = draft?.phone ?? customer?.phone ?? ''
  const notes = draft?.notes ?? customer?.notes ?? ''

  const updateDraft = (patch: Partial<{ firstName: string; lastName: string; phone: string; notes: string }>) => {
    setDraft((prev) => ({
      firstName: prev?.firstName ?? customer?.firstName ?? '',
      lastName: prev?.lastName ?? customer?.lastName ?? '',
      phone: prev?.phone ?? customer?.phone ?? '',
      notes: prev?.notes ?? customer?.notes ?? '',
      ...patch,
    }))
  }

  const invalidateCustomer = () => {
    void queryClient.invalidateQueries({ queryKey: ['customer', store?.id, id] })
    void queryClient.invalidateQueries({ queryKey: ['customers', store?.id] })
    void queryClient.invalidateQueries({ queryKey: ['customer-labels', store?.id] })
  }

  const updateMutation = useMutation({
    mutationFn: (body: UpdateCustomerBody) => customersApi.update(store!.id, id, token, body),
    onSuccess: (updated) => {
      triggerHaptic('success')
      queryClient.setQueryData(['customer', store?.id, id], updated)
      setDraft(null)
      invalidateCustomer()
    },
    onError: (error) => {
      triggerHaptic('error')
      Alert.alert('Could not update customer', error.message)
    },
  })

  const createLabelMutation = useMutation({
    mutationFn: (input: { name: string; color: CustomerLabelColor }) =>
      customersApi.createLabel(store!.id, token, input),
    onSuccess: async (created) => {
      triggerHaptic('success')
      setNewLabelName('')
      setLabelModalOpen(false)
      if (customer) {
        const nextIds = Array.from(new Set([...customer.labels.map((l) => l.id), created.id]))
        updateMutation.mutate({ labelIds: nextIds })
      } else {
        invalidateCustomer()
      }
    },
    onError: (error) => {
      triggerHaptic('error')
      Alert.alert('Could not create label', error.message)
    },
  })

  const deleteLabelMutation = useMutation({
    mutationFn: (labelId: string) => customersApi.deleteLabel(store!.id, labelId, token),
    onSuccess: () => {
      triggerHaptic('success')
      invalidateCustomer()
    },
    onError: (error) => {
      triggerHaptic('error')
      Alert.alert('Could not delete label', error.message)
    },
  })

  if (!store) {
    return (
      <>
        <Stack.Screen options={{ title: 'Customer' }} />
        <StateView
          title="No store selected"
          message="Select a store to view customer details."
          action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
        />
      </>
    )
  }

  if (!canView) {
    return (
      <>
        <Stack.Screen options={{ title: 'Customer' }} />
        <StateView
          title="Access restricted"
          message="Your role does not include permission to view customer details."
        />
      </>
    )
  }

  if (!customer) {
    return (
      <>
        <Stack.Screen options={{ title: 'Customer' }} />
        {detailQuery.error ? (
          <StateView
            title="Could not load customer"
            message={detailQuery.error.message}
            action={{ label: 'Retry', onPress: () => void detailQuery.refetch() }}
          />
        ) : (
          <StateView loading />
        )}
      </>
    )
  }

  const name = customerDisplayName(customer)
  const telUrl = safeTelUrl(customer.phone)
  const tgContact = customer.channels.find((ch) => ch.provider === 'telegram')
  const tgUrl = safeTelegramUrl(tgContact?.username ?? customer.primaryChannel?.username)
  const allLabels = labelsQuery.data ?? []
  const assignedIds = new Set(customer.labels.map((l) => l.id))

  const handleToggleLabel = (label: CustomerLabelDto) => {
    if (!canEdit || updateMutation.isPending) return
    triggerHaptic('light')
    const next = new Set(assignedIds)
    if (next.has(label.id)) next.delete(label.id)
    else next.add(label.id)
    updateMutation.mutate({ labelIds: Array.from(next) })
  }

  const handleConfirmDeleteLabel = (label: CustomerLabelDto) => {
    if (!canEdit) return
    Alert.alert(
      'Delete Label',
      `Remove "${label.name}" from all customers in this store?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteLabelMutation.mutate(label.id),
        },
      ]
    )
  }

  const handleSaveProfile = () => {
    if (!canEdit || updateMutation.isPending) return
    const nextFirst = firstName.trim() || null
    const nextLast = lastName.trim() || null
    const nextPhone = phone.trim() || null
    const nextNotes = notes.trim() || null

    const body: UpdateCustomerBody = {}
    if (nextFirst !== (customer.firstName ?? null)) body.firstName = nextFirst
    if (nextLast !== (customer.lastName ?? null)) body.lastName = nextLast
    if (nextPhone !== (customer.phone ?? null)) body.phone = nextPhone
    if (nextNotes !== (customer.notes ?? null)) body.notes = nextNotes

    if (Object.keys(body).length === 0) {
      setDraft(null)
      return
    }
    updateMutation.mutate(body)
  }

  const handleToggleArchive = () => {
    if (!canEdit) return
    const willArchive = !customer.archivedAt
    Alert.alert(
      willArchive ? 'Archive Customer' : 'Restore Customer',
      willArchive
        ? `${name} will be hidden from the active list and excluded from broadcasts.`
        : `${name} will appear in your active customer list again.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: willArchive ? 'Archive' : 'Restore',
          style: willArchive ? 'destructive' : 'default',
          onPress: () => updateMutation.mutate({ archived: willArchive }),
        },
      ]
    )
  }

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1 }}>
      <Stack.Screen options={{ title: name }} />

      <ScrollView
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: 44 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true)
              await Promise.all([detailQuery.refetch(), labelsQuery.refetch()])
              setRefreshing(false)
            }}
          />
        }>
        <ProfileHeader customer={customer} name={name} token={token} />

        {(telUrl || tgUrl || customer.conversationId) ? (
          <GroupedSection header="Contact">
            {customer.conversationId ? (
              <ActionRow
                icon="bubble.left.and.bubble.right.fill"
                fallback="Chat"
                label="Message in Inbox"
                value={
                  customer.primaryChannel
                    ? CHANNEL_META[customer.primaryChannel.provider].label
                    : undefined
                }
                color={theme.accent}
                onPress={() => {
                  triggerHaptic('light')
                  router.push({
                    pathname: '/inbox/[id]',
                    params: { id: customer.conversationId! },
                  })
                }}
              />
            ) : null}

            {customer.conversationId && (telUrl || tgUrl) ? <GroupedDivider inset={48} /> : null}

            {telUrl ? (
              <ActionRow
                icon="phone.fill"
                fallback="Tel"
                label="Call Customer"
                value={customer.phone ?? undefined}
                color={theme.systemGreen}
                onPress={() => {
                  triggerHaptic('light')
                  void Linking.openURL(telUrl)
                }}
              />
            ) : null}

            {telUrl && tgUrl ? <GroupedDivider inset={48} /> : null}

            {tgUrl ? (
              <ActionRow
                icon="paperplane.fill"
                fallback="TG"
                label="Open Telegram"
                value={`@${(tgContact?.username ?? customer.primaryChannel?.username ?? '').replace(/^@/, '')}`}
                color={theme.accent}
                onPress={() => {
                  triggerHaptic('light')
                  void Linking.openURL(tgUrl)
                }}
              />
            ) : null}
          </GroupedSection>
        ) : null}

        <GroupedSection
          header="Labels"
          footer={
            canEdit
              ? 'Tap a label to assign or remove it. Long-press a label to delete it from the store.'
              : 'Read-only access. Ask a store manager to edit customer labels.'
          }>
          <View style={{ padding: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {allLabels.map((label) => {
              const selected = assignedIds.has(label.id)
              const colors = labelChipColors(label.color, theme)
              return (
                <Pressable
                  key={label.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  disabled={!canEdit || updateMutation.isPending}
                  onPress={() => handleToggleLabel(label)}
                  onLongPress={canEdit ? () => handleConfirmDeleteLabel(label) : undefined}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 999,
                    backgroundColor: selected ? colors.activeBg : colors.bg,
                    opacity: pressed ? 0.72 : !canEdit && !selected ? 0.55 : 1,
                  })}>
                  {selected ? (
                    <AppIcon name="checkmark" fallbackText="v" color={colors.activeFg} size={11} />
                  ) : null}
                  <Text
                    style={{
                      fontSize: 13,
                      lineHeight: 18,
                      fontWeight: '600',
                      color: selected ? colors.activeFg : colors.fg,
                    }}>
                    {label.name}
                  </Text>
                </Pressable>
              )
            })}

            {canEdit ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  triggerHaptic('light')
                  setLabelModalOpen(true)
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 999,
                  backgroundColor: theme.chip,
                  opacity: pressed ? 0.7 : 1,
                })}>
                <AppIcon name="plus" fallbackText="+" color={theme.accent} size={12} />
                <Text style={{ fontSize: 13, lineHeight: 18, fontWeight: '600', color: theme.accent }}>
                  New Label
                </Text>
              </Pressable>
            ) : allLabels.length === 0 ? (
              <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>
                No labels created yet.
              </Text>
            ) : null}
          </View>
        </GroupedSection>

        <GroupedSection
          header="Profile & Notes"
          footer={
            canEdit
              ? undefined
              : 'Read-only access. Profile edits require customer edit permission.'
          }>
          <GroupedInputRow
            label="First"
            value={firstName}
            editable={canEdit}
            placeholder="First name"
            onChangeText={(text) => updateDraft({ firstName: text })}
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Last"
            value={lastName}
            editable={canEdit}
            placeholder="Last name"
            onChangeText={(text) => updateDraft({ lastName: text })}
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Phone"
            value={phone}
            editable={canEdit}
            keyboardType="phone-pad"
            placeholder="+855..."
            onChangeText={(text) => updateDraft({ phone: text })}
          />
          <GroupedDivider />
          <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 6 }}>
            <Text style={{ color: theme.muted, fontSize: 13 }}>Notes</Text>
            <TextInput
              accessibilityLabel="Customer notes"
              value={notes}
              editable={canEdit}
              multiline
              maxLength={2000}
              placeholder="Delivery preferences, sizing, VIP notes..."
              placeholderTextColor={theme.muted as string}
              onChangeText={(text) => updateDraft({ notes: text })}
              style={{
                minHeight: 76,
                fontSize: 15,
                lineHeight: 22,
                color: canEdit ? theme.text : theme.muted,
                textAlignVertical: 'top',
              }}
            />
          </View>
        </GroupedSection>

        {canEdit && dirty ? (
          <NativeButton
            label="Save Changes"
            pending={updateMutation.isPending}
            onPress={handleSaveProfile}
          />
        ) : null}

        <GroupedSection header={`Recent Orders (${customer.recentOrders.length})`}>
          {customer.recentOrders.length === 0 ? (
            <View style={{ padding: 16 }}>
              <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>
                This customer has not placed any orders yet.
              </Text>
            </View>
          ) : (
            customer.recentOrders.map((order, index) => {
              const meta = paymentStatusMeta(order.paymentStatus)
              return (
                <View key={order.id}>
                  {index > 0 ? <GroupedDivider /> : null}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      triggerHaptic('light')
                      router.push({ pathname: '/orders/[id]', params: { id: order.id } })
                    }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingHorizontal: 16,
                      paddingVertical: 12,
                      gap: 10,
                      opacity: pressed ? 0.65 : 1,
                    })}>
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text
                          style={{
                            color: theme.text,
                            fontSize: 15,
                            fontWeight: '600',
                            fontVariant: ['tabular-nums'],
                          }}>
                          {order.orderNumber}
                        </Text>
                        <StatusChip label={meta.label} tone={meta.tone} />
                      </View>
                      <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 17 }}>
                        {formatWhen(order.createdAt)} · {order.fulfillmentStatus.replaceAll('_', ' ')}
                      </Text>
                    </View>
                    <Text
                      style={{
                        color: theme.text,
                        fontSize: 15,
                        fontWeight: '600',
                        fontVariant: ['tabular-nums'],
                        textAlign: 'right',
                      }}>
                      {formatMinor(order.totalMinor, order.currency)}
                    </Text>
                    <AppIcon name="chevron.right" fallbackText=">" color={theme.muted} size={13} />
                  </Pressable>
                </View>
              )
            })
          )}
        </GroupedSection>

        {canEdit ? (
          <GroupedSection>
            <Pressable
              accessibilityRole="button"
              disabled={updateMutation.isPending}
              onPress={handleToggleArchive}
              style={({ pressed }) => ({
                minHeight: 48,
                paddingHorizontal: 16,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed || updateMutation.isPending ? 0.6 : 1,
              })}>
              <Text
                style={{
                  color: customer.archivedAt ? theme.accent : theme.systemRed,
                  fontSize: 16,
                  fontWeight: '600',
                }}>
                {customer.archivedAt ? 'Restore Customer' : 'Archive Customer'}
              </Text>
            </Pressable>
          </GroupedSection>
        ) : null}
      </ScrollView>

      <Modal
        visible={labelModalOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setLabelModalOpen(false)}>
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
            <Pressable onPress={() => setLabelModalOpen(false)} hitSlop={8}>
              <Text style={{ color: theme.accent, fontSize: 16 }}>Cancel</Text>
            </Pressable>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '600' }}>New Label</Text>
            <Pressable
              disabled={!newLabelName.trim() || createLabelMutation.isPending}
              onPress={() =>
                createLabelMutation.mutate({ name: newLabelName.trim(), color: newLabelColor })
              }
              hitSlop={8}
              style={{ opacity: !newLabelName.trim() || createLabelMutation.isPending ? 0.4 : 1 }}>
              <Text style={{ color: theme.accent, fontSize: 16, fontWeight: '600' }}>Save</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16, gap: 20 }}>
            <GroupedSection header="Label Name">
              <GroupedInputRow
                value={newLabelName}
                onChangeText={setNewLabelName}
                placeholder="VIP, Wholesale, Phnom Penh..."
                maxLength={40}
                autoFocus
              />
            </GroupedSection>

            <GroupedSection header="Color">
              <View style={{ padding: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {CUSTOMER_LABEL_COLORS.map((color) => {
                  const active = newLabelColor === color
                  const palette = labelChipColors(color, theme)
                  return (
                    <Pressable
                      key={color}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        triggerHaptic('light')
                        setNewLabelColor(color)
                      }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 999,
                        backgroundColor: active ? palette.activeBg : palette.bg,
                      }}>
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: '600',
                          color: active ? palette.activeFg : palette.fg,
                          textTransform: 'capitalize',
                        }}>
                        {color}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
            </GroupedSection>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  )
}

function ProfileHeader({
  customer,
  name,
  token,
}: {
  customer: CustomerDetailDto
  name: string
  token: string | null
}) {
  const theme = useTheme()
  const spent = formatSpentSummary(customer.totalSpentUsdMinor, customer.totalSpentKhrMinor)

  return (
    <View
      style={{
        backgroundColor: theme.card,
        borderRadius: 16,
        borderCurve: 'continuous',
        padding: 16,
        gap: 16,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        {customer.avatarUrl ? (
          <Image
            source={mediaSource(customer.avatarUrl, token)}
            contentFit="cover"
            style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: theme.chip }}
          />
        ) : (
          <View
            style={{
              width: 60,
              height: 60,
              borderRadius: 30,
              backgroundColor: theme.tones.blue.bg,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text style={{ color: theme.tones.blue.fg, fontSize: 22, fontWeight: '700' }}>
              {customerInitials(name)}
            </Text>
          </View>
        )}

        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text
            style={{
              color: theme.text,
              fontSize: 20,
              lineHeight: 29,
              fontWeight: '700',
            }}>
            {name}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            {customer.channels.map((ch) => {
              const meta = CHANNEL_META[ch.provider]
              return <StatusChip key={ch.id} label={meta.label} tone={meta.tone} />
            })}
            {customer.archivedAt ? <StatusChip label="Archived" tone="gray" /> : null}
          </View>
        </View>
      </View>

      <View
        style={{
          flexDirection: 'row',
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.border,
          paddingTop: 14,
          gap: 12,
        }}>
        <StatBlock label="Orders" value={String(customer.orderCount)} />
        <StatBlock label="Total Spent" value={spent} />
        <StatBlock
          label="Last Active"
          value={customer.lastInteractionAt ? formatRelativeTime(customer.lastInteractionAt) : '—'}
        />
      </View>
    </View>
  )
}

function StatBlock({ label, value }: { label: string; value: string }) {
  const theme = useTheme()
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 16 }}>{label}</Text>
      <Text
        numberOfLines={2}
        style={{
          color: theme.text,
          fontSize: 15,
          lineHeight: 21,
          fontWeight: '700',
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
  value,
  color,
  onPress,
}: {
  icon: Parameters<typeof AppIcon>[0]['name']
  fallback: string
  label: string
  value?: string
  color: Parameters<typeof AppIcon>[0]['color']
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 48,
        paddingHorizontal: 16,
        gap: 12,
        opacity: pressed ? 0.6 : 1,
      })}>
      <AppIcon name={icon} fallbackText={fallback} color={color} size={18} />
      <Text style={{ flex: 1, color: theme.text, fontSize: 16, lineHeight: 22 }}>{label}</Text>
      {value ? (
        <Text
          numberOfLines={1}
          style={{ color: theme.muted, fontSize: 14, maxWidth: 150, textAlign: 'right' }}>
          {value}
        </Text>
      ) : null}
      <AppIcon name="chevron.right" fallbackText=">" color={theme.muted} size={13} />
    </Pressable>
  )
}
