import { Host, Switch } from '@expo/ui'
import {
  hasStorePermission,
  invitationBodySchema,
  type StoreRole,
} from '@hangbong/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { router, Stack } from 'expo-router'
import { useState } from 'react'
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  Text,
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
import { NativeSegmented } from '@/components/native-segmented'
import { StateView, StatusChip } from '@/components/ui'
import { mediaSource } from '@/lib/api'
import { settingsApi, type StoreInvitationDto, type StoreMemberDto } from '@/lib/settings-api'
import { useSession } from '@/lib/session'
import type { Tone } from '@/lib/theme'
import { useTheme } from '@/lib/theme'

type Tab = 'members' | 'invites'

const ROLE_META: Record<StoreRole, { label: string; description: string; tone: Tone }> = {
  owner: { label: 'Owner', description: 'Full store, billing, and team control', tone: 'blue' },
  manager: {
    label: 'Manager',
    description: 'Orders, catalog, delivery, and staff invites',
    tone: 'green',
  },
  cashier: {
    label: 'Cashier',
    description: 'Verify payments, fulfill orders, reply to chats',
    tone: 'amber',
  },
  fulfillment: {
    label: 'Fulfillment',
    description: 'Pack orders, adjust stock, reply to chats',
    tone: 'gray',
  },
  catalog_editor: {
    label: 'Catalog Editor',
    description: 'Edit products, categories, and storefront',
    tone: 'gray',
  },
}

function assignableRoles(actorRole: StoreRole): StoreRole[] {
  if (actorRole === 'owner') {
    return ['owner', 'manager', 'cashier', 'fulfillment', 'catalog_editor']
  }
  if (actorRole === 'manager') {
    return ['cashier', 'fulfillment', 'catalog_editor']
  }
  return []
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'HB'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase()
}

function formatExpiry(iso: string): string {
  const date = new Date(iso)
  const expired = date.getTime() <= Date.now()
  const formatted = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  return expired ? `Expired ${formatted}` : `Expires ${formatted}`
}

export default function TeamSettingsScreen() {
  const theme = useTheme()
  const { token, store } = useSession()
  const [tab, setTab] = useState<Tab>('members')
  const [inviteOpen, setInviteOpen] = useState(false)
  const [editingMember, setEditingMember] = useState<StoreMemberDto | null>(null)

  const canViewTeam = Boolean(store && hasStorePermission(store.role, 'team:view'))
  const canInvite = Boolean(store && hasStorePermission(store.role, 'team:invite_below_manager'))

  const membersQuery = useQuery({
    queryKey: ['team-members', store?.id],
    enabled: Boolean(token && store?.id && canViewTeam),
    queryFn: () => settingsApi.listMembers(token!, store!.id),
  })

  const invitationsQuery = useQuery({
    queryKey: ['team-invitations', store?.id],
    enabled: Boolean(token && store?.id && canViewTeam),
    queryFn: () => settingsApi.listInvitations(token!, store!.id),
  })

  if (!store) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Team' }} />
        <StateView
          title="No store selected"
          message="Create or select a store to view team members."
          action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
        />
      </View>
    )
  }

  if (!canViewTeam) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Team' }} />
        <StateView
          title="Restricted"
          message="Only store owners and managers can view team members and invitations."
        />
      </View>
    )
  }

  if (membersQuery.isPending || invitationsQuery.isPending) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Team' }} />
        <StateView loading title="Loading team..." />
      </View>
    )
  }

  const error = membersQuery.error ?? invitationsQuery.error
  if (error) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Team' }} />
        <StateView
          title="Could not load team"
          message={error instanceof Error ? error.message : 'Please try again.'}
          action={{
            label: 'Retry',
            onPress: () => {
              void membersQuery.refetch()
              void invitationsQuery.refetch()
            },
          }}
        />
      </View>
    )
  }

  const members = membersQuery.data ?? []
  const pendingInvites = (invitationsQuery.data ?? []).filter((inv) => !inv.acceptedAt)
  const roles = assignableRoles(store.role)

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      <Stack.Screen options={{ title: 'Team' }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={
          <RefreshControl
            refreshing={membersQuery.isRefetching || invitationsQuery.isRefetching}
            onRefresh={() => {
              void membersQuery.refetch()
              void invitationsQuery.refetch()
            }}
          />
        }
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 24 }}>
        <NativeSegmented<Tab>
          options={[
            { value: 'members', label: `Members (${members.length})` },
            { value: 'invites', label: `Invites (${pendingInvites.length})` },
          ]}
          value={tab}
          onChange={(next) => {
            triggerHaptic('light')
            setTab(next)
          }}
        />

        {canInvite && (tab === 'members' || pendingInvites.length > 0) ? (
          <NativeButton
            label="Invite Teammate"
            testID="team-invite-button"
            variant="secondary"
            onPress={() => {
              triggerHaptic('light')
              setInviteOpen(true)
            }}
          />
        ) : null}

        {tab === 'members' ? (
          <MembersList
            storeId={store.id}
            actorRole={store.role}
            members={members}
            canManage={canInvite}
            onSelectMember={(member) => setEditingMember(member)}
          />
        ) : (
          <InvitationsList
            storeId={store.id}
            actorRole={store.role}
            invitations={pendingInvites}
            canManage={canInvite}
            onInvite={() => {
              triggerHaptic('light')
              setInviteOpen(true)
            }}
          />
        )}
      </ScrollView>

      {inviteOpen && roles.length > 0 ? (
        <Modal
          visible
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setInviteOpen(false)}>
          <InviteModal
            storeId={store.id}
            roles={roles}
            onClose={() => setInviteOpen(false)}
          />
        </Modal>
      ) : null}

      {editingMember && roles.length > 0 ? (
        <Modal
          visible
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setEditingMember(null)}>
          <MemberRoleModal
            storeId={store.id}
            member={editingMember}
            roles={roles}
            onClose={() => setEditingMember(null)}
          />
        </Modal>
      ) : null}
    </KeyboardAvoidingView>
  )
}

function MembersList({
  storeId,
  actorRole,
  members,
  canManage,
  onSelectMember,
}: {
  storeId: string
  actorRole: StoreRole
  members: StoreMemberDto[]
  canManage: boolean
  onSelectMember: (member: StoreMemberDto) => void
}) {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token } = useSession()

  const toggleAlertsMutation = useMutation({
    mutationFn: ({ memberId, receiveOrderAlerts }: { memberId: string; receiveOrderAlerts: boolean }) =>
      settingsApi.patchMember(token!, storeId, memberId, { receiveOrderAlerts }),
    onSuccess: () => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['team-members', storeId] })
    },
    onError: (err) => {
      triggerHaptic('error')
      Alert.alert('Update failed', err instanceof Error ? err.message : 'Please try again.')
    },
  })

  if (members.length === 0) {
    return (
      <GroupedSection header="Team Members">
        <View style={{ padding: 20, alignItems: 'center' }}>
          <Text style={{ color: theme.muted, fontSize: 15 }}>No team members found.</Text>
        </View>
      </GroupedSection>
    )
  }

  return (
    <GroupedSection
      header="Team Members"
      footer="Toggle alerts to control Telegram order notifications. Removing an existing member is not yet available in the API; tap a member to update their role.">
      {members.map((member, idx) => {
        const meta = ROLE_META[member.role]
        const canEditThisMember =
          canManage &&
          (actorRole === 'owner' || (member.role !== 'owner' && member.role !== 'manager'))

        return (
          <View key={member.id}>
            {idx > 0 ? <GroupedDivider inset={68} /> : null}
            <Pressable
              accessibilityRole="button"
              disabled={!canEditThisMember}
              onPress={() => {
                triggerHaptic('light')
                onSelectMember(member)
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 14,
                paddingVertical: 12,
                gap: 12,
                opacity: pressed && canEditThisMember ? 0.72 : 1,
              })}>
              {member.avatarUrl ? (
                <Image
                  source={mediaSource(member.avatarUrl, token)}
                  contentFit="cover"
                  style={{ width: 40, height: 40, borderRadius: 20 }}
                />
              ) : (
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    backgroundColor: theme.chip,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Text style={{ color: theme.text, fontSize: 14, fontWeight: '700' }}>
                    {initials(member.displayName || member.email)}
                  </Text>
                </View>
              )}

              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text
                    style={{
                      color: theme.text,
                      fontSize: 16,
                      fontWeight: '600',
                      lineHeight: 22,
                    }}
                    numberOfLines={1}>
                    {member.displayName || member.email || 'Team member'}
                  </Text>
                  <StatusChip label={meta.label} tone={meta.tone} />
                </View>
                <Text style={{ color: theme.muted, fontSize: 13 }} numberOfLines={1}>
                  {member.email || 'No email'}
                  {member.telegramLinked && member.telegramUsername
                    ? ` · @${member.telegramUsername}`
                    : ''}
                </Text>
              </View>

              {canManage ? (
                <Host matchContents>
                  <Switch
                    value={member.receiveOrderAlerts}
                    disabled={toggleAlertsMutation.isPending}
                    onValueChange={(next) =>
                      toggleAlertsMutation.mutate({ memberId: member.id, receiveOrderAlerts: next })
                    }
                  />
                </Host>
              ) : null}
            </Pressable>
          </View>
        )
      })}
    </GroupedSection>
  )
}

function InvitationsList({
  storeId,
  actorRole,
  invitations,
  canManage,
  onInvite,
}: {
  storeId: string
  actorRole: StoreRole
  invitations: StoreInvitationDto[]
  canManage: boolean
  onInvite: () => void
}) {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token } = useSession()

  const resendMutation = useMutation({
    mutationFn: (invitationId: string) => settingsApi.resendInvitation(token!, storeId, invitationId),
    onSuccess: (res) => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['team-invitations', storeId] })
      if (res.emailSent) {
        Alert.alert('Invitation Resent', `A new invitation email was sent to ${res.email}.`)
      } else {
        Alert.alert(
          'Invitation Renewed',
          `Email delivery is not configured. Share the invite link directly with ${res.email}.`,
          [
            { text: 'Done', style: 'cancel' },
            {
              text: 'Share Link',
              onPress: () => void Share.share({ message: res.inviteUrl, url: res.inviteUrl }),
            },
          ]
        )
      }
    },
    onError: (err) => {
      triggerHaptic('error')
      Alert.alert('Could not resend', err instanceof Error ? err.message : 'Please try again.')
    },
  })

  const revokeMutation = useMutation({
    mutationFn: (invitationId: string) => settingsApi.cancelInvitation(token!, storeId, invitationId),
    onSuccess: () => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['team-invitations', storeId] })
    },
    onError: (err) => {
      triggerHaptic('error')
      Alert.alert('Could not revoke', err instanceof Error ? err.message : 'Please try again.')
    },
  })

  const confirmRevoke = (inv: StoreInvitationDto) => {
    Alert.alert(
      'Revoke Invitation',
      `Cancel the pending invitation for ${inv.email}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Revoke', style: 'destructive', onPress: () => revokeMutation.mutate(inv.id) },
      ]
    )
  }

  if (invitations.length === 0) {
    return (
      <GroupedSection header="Pending Invitations">
        <View style={{ paddingHorizontal: 24, paddingVertical: 32, alignItems: 'center', gap: 12 }}>
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 18,
              borderCurve: 'continuous',
              backgroundColor: 'rgba(0, 122, 255, 0.14)',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <AppIcon name="envelope.badge.fill" fallbackText="Mail" color={theme.accent} size={30} />
          </View>
          <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700', textAlign: 'center' }}>
            No pending invitations
          </Text>
          <Text
            style={{
              color: theme.muted,
              fontSize: 14,
              lineHeight: 20,
              textAlign: 'center',
              maxWidth: 280,
            }}>
            Invite teammates to help verify payments, reply to chats, or manage catalog stock.
          </Text>
          {canManage ? (
            <View style={{ alignSelf: 'stretch', marginTop: 4 }}>
              <NativeButton label="Invite Teammate" testID="team-invite-button" onPress={onInvite} />
            </View>
          ) : null}
        </View>
      </GroupedSection>
    )
  }

  return (
    <GroupedSection header="Pending Invitations">
      {invitations.map((inv, idx) => {
        const meta = ROLE_META[inv.role]
        const canTouch =
          canManage && (actorRole === 'owner' || (inv.role !== 'owner' && inv.role !== 'manager'))

        return (
          <View key={inv.id}>
            {idx > 0 ? <GroupedDivider /> : null}
            <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Text
                  selectable
                  style={{ flex: 1, color: theme.text, fontSize: 16, fontWeight: '600' }}
                  numberOfLines={1}>
                  {inv.email}
                </Text>
                <StatusChip label={meta.label} tone={meta.tone} />
              </View>
              <Text
                style={{
                  color: theme.muted,
                  fontSize: 13,
                  fontVariant: ['tabular-nums'],
                }}>
                {formatExpiry(inv.expiresAt)}
              </Text>
              {canTouch ? (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <NativeButton
                      label="Resend"
                      variant="secondary"
                      pending={resendMutation.isPending && resendMutation.variables === inv.id}
                      onPress={() => resendMutation.mutate(inv.id)}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <NativeButton
                      label="Revoke"
                      variant="danger"
                      pending={revokeMutation.isPending && revokeMutation.variables === inv.id}
                      onPress={() => confirmRevoke(inv)}
                    />
                  </View>
                </View>
              ) : null}
            </View>
          </View>
        )
      })}
    </GroupedSection>
  )
}

function InviteModal({
  storeId,
  roles,
  onClose,
}: {
  storeId: string
  roles: StoreRole[]
  onClose: () => void
}) {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token } = useSession()

  const [email, setEmail] = useState('')
  const [role, setRole] = useState<StoreRole>(roles.includes('cashier') ? 'cashier' : roles[0]!)
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: async () => {
      const parsed = invitationBodySchema.safeParse({ email: email.trim().toLowerCase(), role })
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? 'Enter a valid email address.')
      }
      return settingsApi.createInvitation(token!, storeId, parsed.data)
    },
    onSuccess: (res) => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['team-invitations', storeId] })
      onClose()
      if (res.emailSent) {
        Alert.alert('Invitation Sent', `An invite email has been sent to ${res.email}.`)
      } else {
        Alert.alert(
          'Invitation Created',
          `Email delivery is not configured on this server. Share this invitation link with ${res.email}.`,
          [
            { text: 'Done', style: 'cancel' },
            {
              text: 'Share Link',
              onPress: () => void Share.share({ message: res.inviteUrl, url: res.inviteUrl }),
            },
          ]
        )
      }
    },
    onError: (err) => {
      triggerHaptic('error')
      setError(err instanceof Error ? err.message : 'Could not send invitation.')
    },
  })

  return (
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
          borderBottomWidth: 0.5,
          borderBottomColor: theme.border,
          backgroundColor: theme.card,
        }}>
        <Pressable onPress={onClose} hitSlop={10}>
          <Text style={{ color: theme.accent, fontSize: 17 }}>Close</Text>
        </Pressable>
        <Text style={{ color: theme.text, fontSize: 17, fontWeight: '600' }}>Invite Teammate</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}>
        <GroupedSection header="Email Address" footer={error} footerTone="error">
          <GroupedInputRow
            label="Email"
            testID="invite-email-input"
            value={email}
            onChangeText={(val) => {
              setEmail(val)
              setError(null)
            }}
            placeholder="teammate@store.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </GroupedSection>

        <GroupedSection header="Role">
          {roles.map((r, idx) => {
            const meta = ROLE_META[r]
            const selected = r === role
            return (
              <View key={r}>
                {idx > 0 ? <GroupedDivider /> : null}
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => {
                    triggerHaptic('light')
                    setRole(r)
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    gap: 12,
                  }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>
                      {meta.label}
                    </Text>
                    <Text style={{ color: theme.muted, fontSize: 13 }}>{meta.description}</Text>
                  </View>
                  {selected ? (
                    <AppIcon name="checkmark" fallbackText="✓" color={theme.accent} size={16} />
                  ) : null}
                </Pressable>
              </View>
            )
          })}
        </GroupedSection>

        <NativeButton
          label="Send Invitation"
          testID="invite-send-button"
          onPress={() => mutation.mutate()}
          pending={mutation.isPending}
          disabled={!email.trim().includes('@')}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function MemberRoleModal({
  storeId,
  member,
  roles,
  onClose,
}: {
  storeId: string
  member: StoreMemberDto
  roles: StoreRole[]
  onClose: () => void
}) {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token } = useSession()
  const [role, setRole] = useState<StoreRole>(member.role)
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: () => settingsApi.patchMember(token!, storeId, member.id, { role }),
    onSuccess: () => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['team-members', storeId] })
      onClose()
    },
    onError: (err) => {
      triggerHaptic('error')
      setError(err instanceof Error ? err.message : 'Could not update role.')
    },
  })

  return (
    <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingVertical: 14,
          borderBottomWidth: 0.5,
          borderBottomColor: theme.border,
          backgroundColor: theme.card,
        }}>
        <Pressable onPress={onClose} hitSlop={10}>
          <Text style={{ color: theme.accent, fontSize: 17 }}>Close</Text>
        </Pressable>
        <Text style={{ color: theme.text, fontSize: 17, fontWeight: '600' }} numberOfLines={1}>
          {member.displayName || 'Update Role'}
        </Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}>
        <GroupedSection
          header="Assign Role"
          footer={error ?? member.email}
          footerTone={error ? 'error' : 'muted'}>
          {roles.map((r, idx) => {
            const meta = ROLE_META[r]
            const selected = r === role
            return (
              <View key={r}>
                {idx > 0 ? <GroupedDivider /> : null}
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => {
                    triggerHaptic('light')
                    setRole(r)
                    setError(null)
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    gap: 12,
                  }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>
                      {meta.label}
                    </Text>
                    <Text style={{ color: theme.muted, fontSize: 13 }}>{meta.description}</Text>
                  </View>
                  {selected ? (
                    <AppIcon name="checkmark" fallbackText="✓" color={theme.accent} size={16} />
                  ) : null}
                </Pressable>
              </View>
            )
          })}
        </GroupedSection>

        <NativeButton
          label="Save Role"
          onPress={() => mutation.mutate()}
          pending={mutation.isPending}
          disabled={role === member.role}
        />
      </ScrollView>
    </View>
  )
}
