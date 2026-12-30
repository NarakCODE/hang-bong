import { FieldGroup, Host, ListItem, RNHostView, Text as UIText } from '@expo/ui'
import {
  hasStorePermission,
  type ChannelConnectionDto,
  type ChannelProvider,
  type ConnectionStatus,
} from '@hangbong/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as Linking from 'expo-linking'
import { router, Stack } from 'expo-router'
import { type SFSymbol } from 'expo-symbols'
import { useState } from 'react'
import { Alert, Share, View } from 'react-native'

import { AppIcon, triggerHaptic } from '@/components/auth-ui'
import { StateView, StatusChip } from '@/components/ui'
import { settingsApi } from '@/lib/settings-api'
import { useSession } from '@/lib/session'
import type { Tone } from '@/lib/theme'
import { useTheme } from '@/lib/theme'

function providerMeta(provider: ChannelProvider): {
  label: string
  icon: SFSymbol
  color: string
  fallback: string
} {
  switch (provider) {
    case 'telegram':
      return { label: 'Telegram', icon: 'paperplane.fill', color: '#229ed9', fallback: 'T' }
    case 'messenger':
      return {
        label: 'Messenger',
        icon: 'bubble.left.and.bubble.right.fill',
        color: '#0084ff',
        fallback: 'M',
      }
    case 'instagram':
      return { label: 'Instagram', icon: 'camera.fill', color: '#e1306c', fallback: 'IG' }
    case 'whatsapp':
      return { label: 'WhatsApp', icon: 'phone.bubble.fill', color: '#34c759', fallback: 'W' }
  }
}

function connectionTone(status: ConnectionStatus): {
  label: string
  subtitle: string
  tone: Tone
} {
  switch (status) {
    case 'active':
      return { label: 'Connected', subtitle: 'Connected', tone: 'green' }
    case 'pending':
      return { label: 'Pending', subtitle: 'Setup pending', tone: 'amber' }
    case 'degraded':
      return { label: 'Degraded', subtitle: 'Needs attention', tone: 'amber' }
    case 'reauth_required':
      return { label: 'Reconnect', subtitle: 'Needs attention', tone: 'red' }
    case 'disconnected':
      return { label: 'Offline', subtitle: 'Not connected', tone: 'gray' }
  }
}

function ChannelIconBadge({ provider }: { provider: ChannelProvider }) {
  const meta = providerMeta(provider)
  return (
    <View
      style={{
        width: 30,
        height: 30,
        borderRadius: 8,
        borderCurve: 'continuous',
        backgroundColor: meta.color,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <AppIcon name={meta.icon} color="#ffffff" size={16} fallbackText={meta.fallback} />
    </View>
  )
}

export default function ChannelsSettingsScreen() {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token, store } = useSession()
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const canViewChannels = Boolean(store && hasStorePermission(store.role, 'inbox:view'))
  const canManageBot = Boolean(store && hasStorePermission(store.role, 'settings:bot'))
  const canManageChannels = Boolean(store && hasStorePermission(store.role, 'settings:channels'))

  const storeQuery = useQuery({
    queryKey: ['store-detail', store?.id],
    enabled: Boolean(token && store?.id),
    queryFn: () => settingsApi.getStore(token!, store!.id),
  })

  const channelsQuery = useQuery({
    queryKey: ['store-channels', store?.id],
    enabled: Boolean(token && store?.id && canViewChannels),
    queryFn: () => settingsApi.listChannels(token!, store!.id),
  })

  const reconnectMutation = useMutation({
    mutationFn: () => settingsApi.reconnectBot(token!, store!.id),
    onSuccess: (res) => {
      triggerHaptic('success')
      setErrorMessage(null)
      setStatusMessage(
        res.botUsername
          ? `Telegram bot @${res.botUsername} webhook re-synced.`
          : 'Telegram bot webhook re-synced.'
      )
      void queryClient.invalidateQueries({ queryKey: ['store-detail', store?.id] })
      void queryClient.invalidateQueries({ queryKey: ['store-channels', store?.id] })
    },
    onError: (err) => {
      triggerHaptic('error')
      setStatusMessage(null)
      setErrorMessage(err instanceof Error ? err.message : 'Could not reconnect bot webhook.')
    },
  })

  const disconnectBotMutation = useMutation({
    mutationFn: () => settingsApi.disconnectBot(token!, store!.id),
    onSuccess: () => {
      triggerHaptic('success')
      setErrorMessage(null)
      setStatusMessage('Telegram bot disconnected.')
      void queryClient.invalidateQueries({ queryKey: ['store-detail', store?.id] })
      void queryClient.invalidateQueries({ queryKey: ['store-channels', store?.id] })
    },
    onError: (err) => {
      triggerHaptic('error')
      setStatusMessage(null)
      setErrorMessage(err instanceof Error ? err.message : 'Could not disconnect bot.')
    },
  })

  const ownerLinkMutation = useMutation({
    mutationFn: () => settingsApi.createOwnerLink(token!, store!.id),
    onSuccess: (res) => {
      triggerHaptic('success')
      setErrorMessage(null)
      Alert.alert(
        'Link Telegram Alerts',
        'Open Telegram to link your account for order alerts. This link expires in 10 minutes.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Share',
            onPress: () => void Share.share({ message: res.url, url: res.url }),
          },
          {
            text: 'Open Telegram',
            onPress: () => void Linking.openURL(res.url),
          },
        ]
      )
    },
    onError: (err) => {
      triggerHaptic('error')
      setErrorMessage(err instanceof Error ? err.message : 'Could not create Telegram link.')
    },
  })

  const disconnectChannelMutation = useMutation({
    mutationFn: (connectionId: string) =>
      settingsApi.disconnectChannel(token!, store!.id, connectionId),
    onSuccess: () => {
      triggerHaptic('success')
      setErrorMessage(null)
      setStatusMessage('Channel disconnected.')
      void queryClient.invalidateQueries({ queryKey: ['store-channels', store?.id] })
    },
    onError: (err) => {
      triggerHaptic('error')
      setStatusMessage(null)
      setErrorMessage(err instanceof Error ? err.message : 'Could not disconnect channel.')
    },
  })

  if (!store) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Channels' }} />
        <StateView
          title="No store selected"
          message="Create or select a store to view connected channels."
          action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
        />
      </View>
    )
  }

  if (storeQuery.isPending || (canViewChannels && channelsQuery.isPending)) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Channels' }} />
        <StateView loading title="Loading channels..." />
      </View>
    )
  }

  if (storeQuery.error || !storeQuery.data) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Channels' }} />
        <StateView
          title="Could not load channels"
          message={storeQuery.error instanceof Error ? storeQuery.error.message : 'Please try again.'}
          action={{
            label: 'Retry',
            onPress: () => {
              void storeQuery.refetch()
              if (canViewChannels) void channelsQuery.refetch()
            },
          }}
        />
      </View>
    )
  }

  const detail = storeQuery.data
  const connections: ChannelConnectionDto[] = channelsQuery.data?.connections ?? []
  const entitlements = channelsQuery.data?.entitlements
  const flags = channelsQuery.data?.flags
  const metaConnections = connections.filter((c) => c.provider !== 'telegram')
  const messengerConn = metaConnections.find((c) => c.provider === 'messenger')
  const instagramConn = metaConnections.find((c) => c.provider === 'instagram')

  const confirmDisconnectBot = () => {
    Alert.alert(
      'Disconnect Telegram Bot',
      'Orders and messages through this bot will stop until it is reconnected in the web dashboard.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: () => disconnectBotMutation.mutate(),
        },
      ]
    )
  }

  const confirmDisconnectChannel = (connection: ChannelConnectionDto) => {
    const label = connection.displayName ?? connection.handle ?? providerMeta(connection.provider).label
    Alert.alert(
      `Disconnect ${label}`,
      'Incoming messages from this channel will stop until reconnected from the web dashboard.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Disconnect',
          style: 'destructive',
          onPress: () => disconnectChannelMutation.mutate(connection.id),
        },
      ]
    )
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Channels' }} />
      <Host style={{ flex: 1 }}>
        <FieldGroup>
          <FieldGroup.Section title="Telegram Bot">
            <ListItem
              leading={
                <RNHostView matchContents>
                  <ChannelIconBadge provider="telegram" />
                </RNHostView>
              }
              supportingText={
                detail.botConnected
                  ? detail.webhookConfigured
                    ? 'Connected'
                    : 'Webhook pending'
                  : 'Not connected'
              }
              trailing={
                <RNHostView matchContents>
                  <StatusChip
                    label={detail.botConnected ? 'Active' : 'Offline'}
                    tone={detail.botConnected ? 'green' : 'gray'}
                  />
                </RNHostView>
              }>
              {detail.botUsername ? `@${detail.botUsername}` : 'Telegram Bot'}
            </ListItem>

            {detail.telegramChannelId ? (
              <ListItem
                trailing={
                  <UIText textStyle={{ color: theme.muted, fontSize: 15 }}>
                    {detail.telegramChannelId}
                  </UIText>
                }>
                Channel ID
              </ListItem>
            ) : null}

            {canManageBot && detail.botConnected ? (
              <>
                <ListItem
                  testID="channels-reconnect-bot"
                  onPress={reconnectMutation.isPending ? undefined : () => reconnectMutation.mutate()}
                  leading={
                    <RNHostView matchContents>
                      <AppIcon
                        name="arrow.clockwise"
                        size={18}
                        color={theme.accent}
                        fallbackText="↻"
                      />
                    </RNHostView>
                  }>
                  <UIText textStyle={{ color: theme.accent }}>
                    {reconnectMutation.isPending ? 'Re-syncing Webhook...' : 'Reconnect & Sync'}
                  </UIText>
                </ListItem>
                <ListItem
                  testID="channels-owner-link"
                  onPress={ownerLinkMutation.isPending ? undefined : () => ownerLinkMutation.mutate()}
                  leading={
                    <RNHostView matchContents>
                      <AppIcon
                        name="bell.badge.fill"
                        size={18}
                        color={theme.accent}
                        fallbackText="!"
                      />
                    </RNHostView>
                  }>
                  <UIText textStyle={{ color: theme.accent }}>
                    {ownerLinkMutation.isPending ? 'Creating Link...' : 'Link Order Alerts'}
                  </UIText>
                </ListItem>
                <ListItem
                  testID="channels-disconnect-bot"
                  onPress={disconnectBotMutation.isPending ? undefined : confirmDisconnectBot}
                  leading={
                    <RNHostView matchContents>
                      <AppIcon
                        name="xmark.circle"
                        size={18}
                        color={theme.systemRed}
                        fallbackText="×"
                      />
                    </RNHostView>
                  }>
                  <UIText textStyle={{ color: theme.systemRed }}>
                    {disconnectBotMutation.isPending ? 'Disconnecting...' : 'Disconnect Bot'}
                  </UIText>
                </ListItem>
              </>
            ) : null}

            <FieldGroup.SectionFooter>
              <UIText>
                {errorMessage ??
                  statusMessage ??
                  'Bot tokens are never entered or shown in the mobile app. Connect new bots from the web dashboard.'}
              </UIText>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="Meta Channels">
            {!canViewChannels ? (
              <ListItem supportingText="Restricted for your role">
                Messenger & Instagram
              </ListItem>
            ) : channelsQuery.error ? (
              <ListItem
                onPress={() => void channelsQuery.refetch()}
                supportingText="Tap to retry">
                Could not load channels
              </ListItem>
            ) : metaConnections.length === 0 ? (
              <>
                <ListItem
                  leading={
                    <RNHostView matchContents>
                      <ChannelIconBadge provider="messenger" />
                    </RNHostView>
                  }
                  supportingText="Not connected"
                  trailing={
                    <RNHostView matchContents>
                      <StatusChip label="Offline" tone="gray" />
                    </RNHostView>
                  }>
                  Messenger
                </ListItem>
                <ListItem
                  leading={
                    <RNHostView matchContents>
                      <ChannelIconBadge provider="instagram" />
                    </RNHostView>
                  }
                  supportingText="Not connected"
                  trailing={
                    <RNHostView matchContents>
                      <StatusChip label="Offline" tone="gray" />
                    </RNHostView>
                  }>
                  Instagram
                </ListItem>
              </>
            ) : (
              <>
                {metaConnections.map((connection) => {
                  const pMeta = providerMeta(connection.provider)
                  const sMeta = connectionTone(connection.status)
                  return (
                    <ListItem
                      key={connection.id}
                      onPress={
                        canManageChannels && connection.status !== 'disconnected'
                          ? () => confirmDisconnectChannel(connection)
                          : undefined
                      }
                      leading={
                        <RNHostView matchContents>
                          <ChannelIconBadge provider={connection.provider} />
                        </RNHostView>
                      }
                      supportingText={sMeta.subtitle}
                      trailing={
                        <RNHostView matchContents>
                          <StatusChip label={sMeta.label} tone={sMeta.tone} />
                        </RNHostView>
                      }>
                      {connection.displayName ?? connection.handle ?? pMeta.label}
                    </ListItem>
                  )
                })}
                {!messengerConn ? (
                  <ListItem
                    leading={
                      <RNHostView matchContents>
                        <ChannelIconBadge provider="messenger" />
                      </RNHostView>
                    }
                    supportingText="Not connected">
                    Messenger
                  </ListItem>
                ) : null}
                {!instagramConn ? (
                  <ListItem
                    leading={
                      <RNHostView matchContents>
                        <ChannelIconBadge provider="instagram" />
                      </RNHostView>
                    }
                    supportingText="Not connected">
                    Instagram
                  </ListItem>
                ) : null}
              </>
            )}
            <FieldGroup.SectionFooter>
              <UIText>
                {entitlements
                  ? `Up to ${entitlements.maxConnectionsPerProvider} connection(s) per provider.${
                      flags && (!flags.messengerEnabled || !flags.instagramEnabled)
                        ? ' Some Meta channels are disabled on this server.'
                        : ''
                    }${
                      metaConnections.length === 0
                        ? ' Connect Pages or Instagram accounts from the web dashboard.'
                        : canManageChannels
                          ? ' Tap a connected account to disconnect.'
                          : ''
                    }`
                  : 'Connect Facebook Pages or Instagram accounts from the web dashboard.'}
              </UIText>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        </FieldGroup>
      </Host>
    </>
  )
}
