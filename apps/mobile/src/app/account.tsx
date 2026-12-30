import { FieldGroup, Host, Icon, ListItem, RNHostView, Text as UIText } from '@expo/ui'
import { Image } from 'expo-image'
import { router, Stack } from 'expo-router'
import { Alert, Text, View } from 'react-native'

import { AppIcon, triggerHaptic } from '@/components/auth-ui'
import { API_URL, mediaSource } from '@/lib/api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

function initials(name?: string | null): string {
  if (!name) return 'HB'
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'HB'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase()
}

function approvalLabel(status: string): string {
  if (status === 'approved') return 'Verified Merchant'
  if (status === 'rejected') return 'Needs Attention'
  return 'Pending Review'
}

export default function AccountScreen() {
  const theme = useTheme()
  const { token, user, stores, store, selectStore, signOut } = useSession()

  const confirmSignOut = () => {
    triggerHaptic('light')
    Alert.alert('Sign Out', 'You will need to sign in again to manage orders.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: () => void signOut(),
      },
    ])
  }

  return (
    <>
      <Host style={{ flex: 1 }}>
        <FieldGroup>
          {user ? (
            <FieldGroup.Section>
              <ListItem
                testID="account-profile-header"
                onPress={() => router.push({ pathname: '/security', params: { section: 'profile' } })}
                leading={
                  <RNHostView matchContents>
                    {user.avatarUrl ? (
                      <Image
                        source={mediaSource(user.avatarUrl, token)}
                        contentFit="cover"
                        style={{ width: 48, height: 48, borderRadius: 24 }}
                      />
                    ) : (
                      <View
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: 24,
                          backgroundColor: theme.accent,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                        <Text style={{ color: theme.onAccent, fontSize: 17, fontWeight: '700' }}>
                          {initials(user.displayName)}
                        </Text>
                      </View>
                    )}
                  </RNHostView>
                }
                supportingText={`${user.email ?? 'No email linked'} · ${approvalLabel(user.approvalStatus)}`}
                trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
                {user.displayName}
              </ListItem>
            </FieldGroup.Section>
          ) : null}

          <FieldGroup.Section title="Account & Security">
            <ListItem
              testID="security-profile"
              onPress={() => router.push({ pathname: '/security', params: { section: 'profile' } })}
              leading={
                <RNHostView matchContents>
                  <AppIcon name="person.circle.fill" fallbackText="P" size={22} color={theme.accent} />
                </RNHostView>
              }
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Profile Details
            </ListItem>
            <ListItem
              testID="security-password"
              onPress={() =>
                router.push({ pathname: '/security', params: { section: 'password' } })
              }
              leading={
                <RNHostView matchContents>
                  <AppIcon name="key.fill" fallbackText="K" size={22} color={theme.accent} />
                </RNHostView>
              }
              supportingText={user?.hasPassword ? 'Configured' : 'Not set'}
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              {user?.hasPassword ? 'Change Password' : 'Set Password'}
            </ListItem>
            <ListItem
              testID="security-mfa"
              onPress={() => router.push({ pathname: '/security', params: { section: 'mfa' } })}
              leading={
                <RNHostView matchContents>
                  <AppIcon
                    name="lock.shield.fill"
                    fallbackText="2FA"
                    size={22}
                    color={user?.mfaEnabled ? theme.systemGreen : theme.accent}
                  />
                </RNHostView>
              }
              supportingText={user?.mfaEnabled ? 'On' : 'Off'}
              trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
              Two-Factor Authentication
            </ListItem>
            {user && !user.email ? (
              <ListItem
                testID="security-email"
                onPress={() => router.push({ pathname: '/security', params: { section: 'email' } })}
                leading={
                  <RNHostView matchContents>
                    <AppIcon
                      name="envelope.badge.fill"
                      fallbackText="E"
                      size={22}
                      color={theme.systemOrange}
                    />
                  </RNHostView>
                }
                supportingText="Recommended"
                trailing={<Icon name="chevron.right" size={14} color={theme.muted} />}>
                Link Email Address
              </ListItem>
            ) : null}
          </FieldGroup.Section>

          {stores && stores.length > 0 ? (
            <FieldGroup.Section title="Your Stores">
              {stores.map((item) => {
                const selected = item.id === store?.id
                return (
                  <ListItem
                    key={item.id}
                    testID={`store-${item.slug}`}
                    onPress={() => {
                      triggerHaptic('light')
                      selectStore(item.id)
                      router.back()
                    }}
                    supportingText={item.role}
                    trailing={
                      selected ? (
                        <RNHostView matchContents>
                          <AppIcon name="checkmark" fallbackText="✓" size={16} color={theme.accent} />
                        </RNHostView>
                      ) : null
                    }>
                    {item.name}
                  </ListItem>
                )
              })}
            </FieldGroup.Section>
          ) : null}

          <FieldGroup.Section>
            <ListItem testID="sign-out" onPress={confirmSignOut}>
              <UIText textStyle={{ color: theme.systemRed }}>Sign Out</UIText>
            </ListItem>
            <FieldGroup.SectionFooter>
              <UIText>{`Server: ${API_URL}`}</UIText>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        </FieldGroup>
      </Host>

      <Stack.Screen options={{ title: 'Account' }} />
      {process.env.EXPO_OS === 'ios' ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button variant="done" onPress={() => router.back()}>
            Done
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
    </>
  )
}
