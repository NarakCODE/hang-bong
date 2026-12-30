import {
  BUSINESS_TYPE_LIST,
  ERROR_CODES,
  type BusinessType,
  type Currency,
} from '@hangbong/contracts'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { router, Stack } from 'expo-router'
import { useState } from 'react'
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Switch,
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
import { api, ApiError } from '@/lib/api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'
import type { Store } from '@/lib/types'

const CURRENCY_OPTIONS: { value: Currency; label: string }[] = [
  { value: 'USD', label: 'USD ($)' },
  { value: 'KHR', label: 'KHR (៛)' },
]

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

type CreatedStoreResponse = {
  data: {
    id: string
    name: string
    slug: string
    currency: Currency
  }
}

export default function NewStoreScreen() {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token, reloadStores, selectStore } = useSession()

  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [currency, setCurrency] = useState<Currency>('USD')
  const [businessType, setBusinessType] = useState<BusinessType>('general_retail')
  const [location, setLocation] = useState('')
  const [seedCategories, setSeedCategories] = useState(true)

  const trimmedName = name.trim()
  const normalizedSlug = slug.trim().toLowerCase()
  const slugInvalid =
    normalizedSlug.length > 0 &&
    (normalizedSlug.length < 2 || normalizedSlug.length > 48 || !SLUG_RE.test(normalizedSlug))
  const canSubmit = trimmedName.length >= 1 && trimmedName.length <= 80 && !slugInvalid

  const createMutation = useMutation({
    mutationFn: () => {
      const body = {
        name: trimmedName,
        ...(normalizedSlug ? { slug: normalizedSlug } : {}),
        ...(location.trim() ? { location: location.trim() } : {}),
        currency,
        businessType,
        seedCategories,
      }
      return api<CreatedStoreResponse>('/api/v1/stores', {
        method: 'POST',
        token,
        body,
      }).then((res) => res.data)
    },
    onSuccess: async (created) => {
      triggerHaptic('success')
      queryClient.setQueryData<Store[]>(['stores'], (prev) => {
        const entry: Store = {
          id: created.id,
          name: created.name,
          slug: created.slug,
          role: 'owner',
        }
        if (!prev) return [entry]
        if (prev.some((s) => s.id === entry.id)) return prev
        return [entry, ...prev]
      })
      selectStore(created.id)
      reloadStores()
      await queryClient.invalidateQueries({ queryKey: ['stores'] })
      router.back()
    },
    onError: () => triggerHaptic('error'),
  })

  const needsPasswordSetup =
    createMutation.error instanceof ApiError &&
    createMutation.error.code === ERROR_CODES.PASSWORD_SETUP_REQUIRED

  const basicsFooter = createMutation.error?.message
    ? createMutation.error.message
    : slugInvalid
      ? 'Slug must be 2–48 lowercase letters, numbers, or hyphens.'
      : 'Leave slug empty to generate one automatically from your store name.'
  const basicsFooterTone = createMutation.error || slugInvalid ? 'error' : 'muted'

  const showToolbar = process.env.EXPO_OS === 'ios'

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      <Stack.Screen
        options={{
          title: 'New Store',
          headerLeft: showToolbar
            ? undefined
            : () => (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={10}
                  onPress={() => router.back()}>
                  <Text style={{ color: theme.accent, fontSize: 16 }}>Cancel</Text>
                </Pressable>
              ),
        }}
      />
      {showToolbar ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, paddingBottom: 44, gap: 20 }}>
        <GroupedSection header="Store Basics" footer={basicsFooter} footerTone={basicsFooterTone}>
          <GroupedInputRow
            label="Name"
            testID="store-name"
            value={name}
            onChangeText={setName}
            placeholder="Sokha Boutique"
            autoCapitalize="words"
            maxLength={80}
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Slug"
            testID="store-slug"
            value={slug}
            onChangeText={(value) => setSlug(value.toLowerCase())}
            placeholder="Optional"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={48}
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Location"
            testID="store-location"
            value={location}
            onChangeText={setLocation}
            placeholder="Phnom Penh (optional)"
            maxLength={120}
          />
        </GroupedSection>

        <View style={{ gap: 8 }}>
          <Text
            style={{
              color: theme.muted,
              fontSize: 13,
              textTransform: 'uppercase',
              letterSpacing: 0.2,
              paddingHorizontal: 16,
            }}>
            Currency
          </Text>
          <NativeSegmented
            options={CURRENCY_OPTIONS}
            value={currency}
            onChange={setCurrency}
          />
        </View>

        <GroupedSection
          header="Starter Setup"
          footer="Adds recommended categories tailored to your business type.">
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              minHeight: 48,
              paddingHorizontal: 16,
              gap: 12,
            }}>
            <Text style={{ color: theme.text, fontSize: 17, lineHeight: 22 }}>
              Add starter categories
            </Text>
            <Switch
              testID="store-seed-categories"
              value={seedCategories}
              onValueChange={(next) => {
                triggerHaptic('light')
                setSeedCategories(next)
              }}
            />
          </View>
        </GroupedSection>

        <GroupedSection header="Business Type">
          {BUSINESS_TYPE_LIST.map((preset, index) => {
            const selected = preset.id === businessType
            return (
              <View key={preset.id}>
                {index > 0 ? <GroupedDivider /> : null}
                <Pressable
                  testID={`business-type-${preset.id}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    triggerHaptic('light')
                    setBusinessType(preset.id)
                  }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    gap: 12,
                    opacity: pressed ? 0.65 : 1,
                  })}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: theme.text,
                        fontSize: 16,
                        fontWeight: selected ? '600' : '400',
                        lineHeight: 22,
                      }}>
                      {preset.label}
                    </Text>
                    <Text
                      numberOfLines={2}
                      style={{
                        color: theme.muted,
                        fontSize: 13,
                        lineHeight: 18,
                      }}>
                      {preset.description}
                    </Text>
                  </View>
                  {selected ? (
                    <AppIcon
                      name="checkmark"
                      fallbackText="✓"
                      color={theme.accent}
                      size={16}
                    />
                  ) : null}
                </Pressable>
              </View>
            )
          })}
        </GroupedSection>

        <View style={{ gap: 10 }}>
          <NativeButton
            label="Create Store"
            testID="create-store-submit"
            onPress={() => createMutation.mutate()}
            pending={createMutation.isPending}
            disabled={!canSubmit}
          />
          {needsPasswordSetup ? (
            <NativeButton
              label="Set Password First"
              variant="secondary"
              onPress={() => router.push({ pathname: '/security', params: { section: 'password' } })}
            />
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
