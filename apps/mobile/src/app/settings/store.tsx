import { hasStorePermission, patchStoreBodySchema, type Currency } from '@hangbong/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as Linking from 'expo-linking'
import { router, Stack } from 'expo-router'
import { useState } from 'react'
import { KeyboardAvoidingView, RefreshControl, ScrollView, Share, Text, View } from 'react-native'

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
import { buildStorefrontUrl, settingsApi, type StoreDetail } from '@/lib/settings-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

export default function StoreSettingsScreen() {
  const theme = useTheme()
  const { token, store } = useSession()

  const query = useQuery({
    queryKey: ['store-detail', store?.id],
    enabled: Boolean(token && store?.id),
    queryFn: () => settingsApi.getStore(token!, store!.id),
  })

  if (!store) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Store Settings' }} />
        <StateView
          title="No store selected"
          message="Create or select a store to manage its settings."
          action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
        />
      </View>
    )
  }

  if (query.isPending) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Store Settings' }} />
        <StateView loading title="Loading store settings..." />
      </View>
    )
  }

  if (query.error || !query.data) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Store Settings' }} />
        <StateView
          title="Could not load store"
          message={query.error instanceof Error ? query.error.message : 'Please try again.'}
          action={{ label: 'Retry', onPress: () => void query.refetch() }}
        />
      </View>
    )
  }

  const canEdit = hasStorePermission(store.role, 'settings:payment')

  return (
    <StoreSettingsForm
      key={`${query.data.id}-${query.data.updatedAt}`}
      detail={query.data}
      canEdit={canEdit}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    />
  )
}

function StoreSettingsForm({
  detail,
  canEdit,
  refreshing,
  onRefresh,
}: {
  detail: StoreDetail
  canEdit: boolean
  refreshing: boolean
  onRefresh: () => void
}) {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token, reloadStores } = useSession()

  const [name, setName] = useState(detail.name)
  const [slug, setSlug] = useState(detail.slug)
  const [currency, setCurrency] = useState<Currency>(detail.currency)
  const [location, setLocation] = useState(detail.location ?? '')
  const [supportHandle, setSupportHandle] = useState(detail.supportHandle ?? '')
  const [telegramChannelId, setTelegramChannelId] = useState(detail.telegramChannelId ?? '')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  const storefrontUrl = buildStorefrontUrl(detail.slug)

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: name.trim(),
        slug: slug.trim().toLowerCase(),
        currency,
        location: location.trim() || null,
        supportHandle: supportHandle.trim() || null,
        telegramChannelId: telegramChannelId.trim() || null,
      }
      const parsed = patchStoreBodySchema.safeParse(payload)
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0]
        throw new Error(firstIssue?.message ?? 'Check the store fields and try again.')
      }
      return settingsApi.patchStore(token!, detail.id, parsed.data)
    },
    onSuccess: (updated) => {
      triggerHaptic('success')
      setValidationError(null)
      setSavedMessage('Store details saved.')
      queryClient.setQueryData(['store-detail', detail.id], updated)
      void queryClient.invalidateQueries({ queryKey: ['stores'] })
      void queryClient.invalidateQueries({ queryKey: ['delivery-settings', detail.id] })
      reloadStores()
    },
    onError: (err) => {
      triggerHaptic('error')
      setSavedMessage(null)
      setValidationError(err instanceof Error ? err.message : 'Could not save changes.')
    },
  })

  const dirty =
    name.trim() !== detail.name ||
    slug.trim().toLowerCase() !== detail.slug ||
    currency !== detail.currency ||
    (location.trim() || null) !== (detail.location ?? null) ||
    (supportHandle.trim() || null) !== (detail.supportHandle ?? null) ||
    (telegramChannelId.trim() || null) !== (detail.telegramChannelId ?? null)

  const statusTone =
    detail.status === 'active' ? 'green' : detail.status === 'suspended' ? 'red' : 'amber'
  const statusLabel =
    detail.status === 'active' ? 'Active' : detail.status === 'suspended' ? 'Suspended' : 'Draft'

  const footer =
    validationError ??
    savedMessage ??
    (canEdit
      ? 'Changing currency reprices catalog variants and delivery fees using the store exchange rate.'
      : 'Read-only access. Only the store owner can edit store details.')
  const footerTone = validationError ? 'error' : savedMessage ? 'success' : 'muted'

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      <Stack.Screen options={{ title: 'Store Settings' }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 24 }}>
        <GroupedSection header="Overview">
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 16,
              paddingVertical: 16,
              gap: 12,
            }}>
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                borderCurve: 'continuous',
                backgroundColor: 'rgba(0, 122, 255, 0.14)',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <AppIcon name="storefront.fill" fallbackText="S" color={theme.accent} size={22} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text
                style={{ color: theme.text, fontSize: 18, fontWeight: '700', lineHeight: 24 }}
                numberOfLines={1}>
                {detail.name}
              </Text>
              <Text style={{ color: theme.muted, fontSize: 13 }} numberOfLines={1}>
                {detail.businessType.replaceAll('_', ' ')} · {detail.entitlement.plan.toUpperCase()}
              </Text>
            </View>
            <StatusChip label={statusLabel} tone={statusTone} />
          </View>
        </GroupedSection>

        <GroupedSection
          header="Storefront Link"
          footer="Touch and hold the link to copy, or tap Share to copy or send it to customers.">
          <View style={{ padding: 16, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  borderCurve: 'continuous',
                  backgroundColor: 'rgba(0, 122, 255, 0.14)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <AppIcon name="link" fallbackText="URL" color={theme.accent} size={15} />
              </View>
              <Text
                selectable
                style={{
                  flex: 1,
                  color: theme.text,
                  fontSize: 15,
                  lineHeight: 22,
                }}
                numberOfLines={2}>
                {storefrontUrl}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <NativeButton
                  label="Share Link"
                  variant="secondary"
                  onPress={() => {
                    triggerHaptic('light')
                    void Share.share({ message: storefrontUrl, url: storefrontUrl })
                  }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <NativeButton
                  label="Open"
                  variant="secondary"
                  onPress={() => {
                    triggerHaptic('light')
                    void Linking.openURL(storefrontUrl)
                  }}
                />
              </View>
            </View>
          </View>
        </GroupedSection>

        <GroupedSection header="Identity" footer={footer} footerTone={footerTone}>
          <GroupedInputRow
            label="Name"
            testID="store-name-input"
            value={name}
            editable={canEdit}
            onChangeText={(value) => {
              setName(value)
              setSavedMessage(null)
              setValidationError(null)
            }}
            placeholder="Your store name"
            autoCapitalize="words"
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Slug"
            testID="store-slug-input"
            value={slug}
            editable={canEdit}
            onChangeText={(value) => {
              setSlug(value.toLowerCase())
              setSavedMessage(null)
              setValidationError(null)
            }}
            placeholder="my-shop"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Location"
            testID="store-location-input"
            value={location}
            editable={canEdit}
            onChangeText={(value) => {
              setLocation(value)
              setSavedMessage(null)
              setValidationError(null)
            }}
            placeholder="Phnom Penh, Cambodia"
          />
        </GroupedSection>

        <GroupedSection header="Currency">
          <View style={{ padding: 12, gap: 8 }}>
            {canEdit ? (
              <NativeSegmented<Currency>
                options={[
                  { value: 'USD', label: 'USD ($)' },
                  { value: 'KHR', label: 'KHR (៛)' },
                ]}
                value={currency}
                onChange={(next) => {
                  triggerHaptic('light')
                  setCurrency(next)
                  setSavedMessage(null)
                  setValidationError(null)
                }}
              />
            ) : (
              <View style={{ paddingHorizontal: 4, paddingVertical: 4 }}>
                <Text style={{ color: theme.text, fontSize: 17 }}>
                  {currency === 'USD' ? 'USD ($)' : 'KHR (៛)'}
                </Text>
              </View>
            )}
          </View>
        </GroupedSection>

        <GroupedSection
          header="Support & Telegram Channel"
          footer="Channel ID accepts @channelusername or numeric ID (-100...).">
          <GroupedInputRow
            label="Support"
            testID="store-support-input"
            value={supportHandle}
            editable={canEdit}
            onChangeText={(value) => {
              setSupportHandle(value)
              setSavedMessage(null)
              setValidationError(null)
            }}
            placeholder="@yoursupport"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Channel"
            testID="store-channel-input"
            value={telegramChannelId}
            editable={canEdit}
            onChangeText={(value) => {
              setTelegramChannelId(value)
              setSavedMessage(null)
              setValidationError(null)
            }}
            placeholder="@yourchannel or -100..."
            autoCapitalize="none"
            autoCorrect={false}
          />
        </GroupedSection>

        {canEdit ? (
          <NativeButton
            label="Save Changes"
            testID="store-settings-save"
            onPress={() => mutation.mutate()}
            pending={mutation.isPending}
            disabled={!dirty || name.trim().length === 0 || slug.trim().length < 2}
          />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
