import { type NotificationListMeta } from '@hangbong/contracts'
import { FieldGroup, Host, Icon, ListItem, RNHostView } from '@expo/ui'
import { useQuery } from '@tanstack/react-query'
import { router, Stack } from 'expo-router'

import { triggerHaptic } from '@/components/auth-ui'
import { IconBadge } from '@/components/ui'
import { api } from '@/lib/api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

function roleLabel(role?: string | null): string {
  if (!role) return 'No store selected'
  return role.replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase())
}

export default function MoreScreen() {
  const theme = useTheme()
  const { token, user, store } = useSession()
  const approved = user?.approvalStatus === 'approved'

  const notificationsMetaQuery = useQuery({
    queryKey: ['notifications', 'unread-count'],
    enabled: Boolean(token && approved),
    staleTime: 30_000,
    queryFn: ({ signal }) =>
      api<{ data: unknown[]; meta: NotificationListMeta }>(
        '/api/v1/notifications?limit=1&unreadOnly=true',
        { token, signal }
      ).then((res) => res.meta),
  })

  const unreadCount = notificationsMetaQuery.data?.unreadCount ?? 0

  const openRoute = (href: Parameters<typeof router.push>[0]) => {
    triggerHaptic('light')
    router.push(href)
  }

  return (
    <>
      <Host style={{ flex: 1 }}>
        <FieldGroup>
          {store ? (
            <FieldGroup.Section title="Current Store">
              <ListItem
                testID="more-current-store"
                onPress={() => openRoute('/account')}
                leading={
                  <RNHostView matchContents>
                    <IconBadge name="storefront.fill" color="#007AFF" fallback="S" />
                  </RNHostView>
                }
                supportingText={`${roleLabel(store.role)} · Switch store`}
                trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
                {store.name}
              </ListItem>
            </FieldGroup.Section>
          ) : null}

          <FieldGroup.Section title="Operations & Growth">
            <ListItem
              testID="more-customers"
              onPress={() => openRoute('/customers')}
              leading={
                <RNHostView matchContents>
                  <IconBadge name="person.2.fill" color="#007AFF" fallback="C" />
                </RNHostView>
              }
              supportingText="Labels & history"
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Customers
            </ListItem>
            <ListItem
              testID="more-notifications"
              onPress={() => openRoute('/notifications')}
              leading={
                <RNHostView matchContents>
                  <IconBadge
                    name={unreadCount > 0 ? 'bell.badge.fill' : 'bell.fill'}
                    color={unreadCount > 0 ? '#FF3B30' : '#FF9500'}
                    fallback="N"
                  />
                </RNHostView>
              }
              supportingText={unreadCount > 0 ? `${unreadCount} unread alerts` : 'All caught up'}
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Notifications
            </ListItem>
            <ListItem
              testID="more-finance"
              onPress={() => openRoute('/finance')}
              leading={
                <RNHostView matchContents>
                  <IconBadge name="chart.bar.fill" color="#34C759" fallback="$" />
                </RNHostView>
              }
              supportingText="Sales & PayWay"
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Finance
            </ListItem>
            <ListItem
              testID="more-broadcasts"
              onPress={() => openRoute('/broadcasts')}
              leading={
                <RNHostView matchContents>
                  <IconBadge name="megaphone.fill" color="#FF9500" fallback="B" />
                </RNHostView>
              }
              supportingText="Telegram campaigns"
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Broadcasts
            </ListItem>
          </FieldGroup.Section>

          <FieldGroup.Section title="Store Settings">
            <ListItem
              testID="more-settings-store"
              onPress={() => openRoute('/settings/store')}
              leading={
                <RNHostView matchContents>
                  <IconBadge name="gearshape.fill" color="#8E8E93" fallback="*" />
                </RNHostView>
              }
              supportingText="Name, link & currency"
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Store Settings
            </ListItem>
            <ListItem
              testID="more-settings-payments"
              onPress={() => openRoute('/settings/payments')}
              leading={
                <RNHostView matchContents>
                  <IconBadge name="qrcode" color="#007AFF" fallback="Q" />
                </RNHostView>
              }
              supportingText="KHQR, PayWay & COD"
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Payments
            </ListItem>
            <ListItem
              testID="more-settings-delivery"
              onPress={() => openRoute('/settings/delivery')}
              leading={
                <RNHostView matchContents>
                  <IconBadge name="shippingbox.fill" color="#FF9500" fallback="D" />
                </RNHostView>
              }
              supportingText="Pickup, zones & fees"
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Delivery
            </ListItem>
            <ListItem
              testID="more-settings-channels"
              onPress={() => openRoute('/settings/channels')}
              leading={
                <RNHostView matchContents>
                  <IconBadge name="paperplane.fill" color="#5856D6" fallback="T" />
                </RNHostView>
              }
              supportingText="Telegram & Meta"
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Channels
            </ListItem>
            <ListItem
              testID="more-settings-team"
              onPress={() => openRoute('/settings/team')}
              leading={
                <RNHostView matchContents>
                  <IconBadge name="person.3.fill" color="#30B0C7" fallback="R" />
                </RNHostView>
              }
              supportingText="Members & invites"
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Team
            </ListItem>
            <ListItem
              testID="more-settings-billing"
              onPress={() => openRoute('/settings/billing')}
              leading={
                <RNHostView matchContents>
                  <IconBadge name="creditcard.fill" color="#636366" fallback="P" />
                </RNHostView>
              }
              supportingText="Usage & invoices"
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Plan & Billing
            </ListItem>
          </FieldGroup.Section>

          <FieldGroup.Section title="Account & Stores">
            <ListItem
              testID="more-account"
              onPress={() => openRoute('/account')}
              leading={
                <RNHostView matchContents>
                  <IconBadge name="person.crop.circle.fill" color="#007AFF" fallback="A" />
                </RNHostView>
              }
              supportingText={user?.displayName ?? 'Profile & stores'}
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Account & Store Switcher
            </ListItem>
            <ListItem
              testID="more-security"
              onPress={() => openRoute('/security')}
              leading={
                <RNHostView matchContents>
                  <IconBadge name="lock.shield.fill" color="#34C759" fallback="S" />
                </RNHostView>
              }
              supportingText={user?.mfaEnabled ? '2FA enabled' : 'Password & 2FA'}
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Security
            </ListItem>
            <ListItem
              testID="more-create-store"
              onPress={() => openRoute('/stores/new')}
              leading={
                <RNHostView matchContents>
                  <IconBadge name="plus.circle.fill" color="#5856D6" fallback="+" />
                </RNHostView>
              }
              supportingText="New storefront"
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Create Store
            </ListItem>
          </FieldGroup.Section>
        </FieldGroup>
      </Host>
      <Stack.Screen options={{ title: 'More', headerLargeTitleEnabled: true }} />
    </>
  )
}
