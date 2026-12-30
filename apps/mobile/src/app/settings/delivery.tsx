import { Host, Switch } from '@expo/ui'
import {
  createDeliveryZoneBodySchema,
  formatMinor,
  hasStorePermission,
  type Currency,
  type DeliveryFeeCollectionMode,
  type DeliveryProviderDto,
  type DeliveryRateDto,
  type DeliveryZoneDto,
  type StoreDeliverySettingsDto,
} from '@hangbong/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router, Stack } from 'expo-router'
import { useState } from 'react'
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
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
import { inputStringToMinor, minorToInputString, settingsApi } from '@/lib/settings-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

type Tab = 'general' | 'zones' | 'couriers'

export default function DeliverySettingsScreen() {
  const theme = useTheme()
  const { token, store } = useSession()
  const [tab, setTab] = useState<Tab>('general')

  const canEdit = Boolean(store && hasStorePermission(store.role, 'settings:delivery'))

  const query = useQuery({
    queryKey: ['delivery-settings', store?.id],
    enabled: Boolean(token && store?.id),
    queryFn: () => settingsApi.getDeliverySettings(token!, store!.id),
  })

  if (!store) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Delivery' }} />
        <StateView
          title="No store selected"
          message="Create or select a store to manage delivery settings."
          action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
        />
      </View>
    )
  }

  if (query.isPending) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Delivery' }} />
        <StateView loading title="Loading delivery settings..." />
      </View>
    )
  }

  if (query.error || !query.data) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Delivery' }} />
        <StateView
          title="Could not load delivery"
          message={query.error instanceof Error ? query.error.message : 'Please try again.'}
          action={{ label: 'Retry', onPress: () => void query.refetch() }}
        />
      </View>
    )
  }

  const bundle = query.data
  const activeZones = bundle.zones.filter((z) => !z.archivedAt)
  const activeProviders = bundle.providers.filter((p) => !p.archivedAt)

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      <Stack.Screen options={{ title: 'Delivery' }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
        }
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 24 }}>
        <NativeSegmented<Tab>
          options={[
            { value: 'general', label: 'General' },
            { value: 'zones', label: `Zones (${activeZones.length})` },
            { value: 'couriers', label: `Couriers (${activeProviders.length})` },
          ]}
          value={tab}
          onChange={(next) => {
            triggerHaptic('light')
            setTab(next)
          }}
        />

        {tab === 'general' ? (
          <GeneralTab
            key={`${bundle.settings.storeId}-${bundle.settings.updatedAt}`}
            settings={bundle.settings}
            canEdit={canEdit}
          />
        ) : null}

        {tab === 'zones' ? (
          <ZonesTab
            storeId={store.id}
            currency={bundle.settings.fallbackCurrency}
            zones={activeZones}
            canEdit={canEdit}
          />
        ) : null}

        {tab === 'couriers' ? (
          <CouriersTab
            storeId={store.id}
            currency={bundle.settings.fallbackCurrency}
            providers={activeProviders}
            zones={activeZones}
            canEdit={canEdit}
          />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function GeneralTab({
  settings,
  canEdit,
}: {
  settings: StoreDeliverySettingsDto
  canEdit: boolean
}) {
  const queryClient = useQueryClient()
  const { token } = useSession()

  const [pickupEnabled, setPickupEnabled] = useState(settings.pickupEnabled)
  const [pickupInstructions, setPickupInstructions] = useState(settings.pickupInstructions)
  const [allowOverride, setAllowOverride] = useState(settings.allowStaffManualOverride)
  const [fallbackFee, setFallbackFee] = useState(
    minorToInputString(settings.fallbackFlatFeeMinor, settings.fallbackCurrency)
  )
  const [feedback, setFeedback] = useState<{ text: string; tone: 'success' | 'error' } | null>(null)

  const mutation = useMutation({
    mutationFn: async () => {
      const feeMinor = inputStringToMinor(fallbackFee, settings.fallbackCurrency)
      if (feeMinor === null) {
        throw new Error('Enter a valid non-negative default delivery fee.')
      }
      return settingsApi.patchDeliverySettings(token!, settings.storeId, {
        pickupEnabled,
        pickupInstructions: pickupInstructions.trim(),
        allowStaffManualOverride: allowOverride,
        fallbackFlatFeeMinor: feeMinor,
      })
    },
    onSuccess: () => {
      triggerHaptic('success')
      setFeedback({ text: 'Delivery settings saved.', tone: 'success' })
      void queryClient.invalidateQueries({ queryKey: ['delivery-settings', settings.storeId] })
      void queryClient.invalidateQueries({ queryKey: ['store-detail', settings.storeId] })
    },
    onError: (err) => {
      triggerHaptic('error')
      setFeedback({
        text: err instanceof Error ? err.message : 'Could not save delivery settings.',
        tone: 'error',
      })
    },
  })

  const dirty =
    pickupEnabled !== settings.pickupEnabled ||
    pickupInstructions.trim() !== settings.pickupInstructions ||
    allowOverride !== settings.allowStaffManualOverride ||
    inputStringToMinor(fallbackFee, settings.fallbackCurrency) !== settings.fallbackFlatFeeMinor

  return (
    <View style={{ gap: 20 }}>
      <GroupedSection
        header="Fulfillment Options"
        footer={
          feedback?.text ??
          (canEdit
            ? `Fallback fee applies when no courier rate or zone matches. Currency: ${settings.fallbackCurrency}.`
            : 'Read-only access. Owners and managers can edit delivery settings.')
        }
        footerTone={feedback?.tone ?? 'muted'}>
        <ToggleRow
          title="Store Pickup"
          subtitle="Allow direct pickup"
          value={pickupEnabled}
          disabled={!canEdit}
          onValueChange={(next) => {
            setPickupEnabled(next)
            setFeedback(null)
          }}
        />
        {pickupEnabled ? (
          <>
            <GroupedDivider />
            <GroupedInputRow
              label="Pickup Info"
              value={pickupInstructions}
              editable={canEdit}
              onChangeText={(val) => {
                setPickupInstructions(val)
                setFeedback(null)
              }}
              placeholder="Hours & address instructions"
            />
          </>
        ) : null}
        <GroupedDivider />
        <ToggleRow
          title="Staff Fee Override"
          subtitle="Custom fee per order"
          value={allowOverride}
          disabled={!canEdit}
          onValueChange={(next) => {
            setAllowOverride(next)
            setFeedback(null)
          }}
        />
        <GroupedDivider />
        <GroupedInputRow
          label="Flat Fee"
          value={fallbackFee}
          editable={canEdit}
          keyboardType={settings.fallbackCurrency === 'KHR' ? 'number-pad' : 'decimal-pad'}
          onChangeText={(val) => {
            setFallbackFee(val)
            setFeedback(null)
          }}
          placeholder="0"
        />
      </GroupedSection>

      {canEdit ? (
        <NativeButton
          label="Save Delivery Settings"
          testID="delivery-general-save"
          onPress={() => mutation.mutate()}
          pending={mutation.isPending}
          disabled={!dirty}
        />
      ) : null}
    </View>
  )
}

function ZonesTab({
  storeId,
  currency,
  zones,
  canEdit,
}: {
  storeId: string
  currency: Currency
  zones: DeliveryZoneDto[]
  canEdit: boolean
}) {
  const theme = useTheme()
  const [editing, setEditing] = useState<DeliveryZoneDto | 'new' | null>(null)

  return (
    <View style={{ gap: 24 }}>
      {canEdit && zones.length > 0 ? (
        <NativeButton
          label="Add Delivery Zone"
          testID="add-delivery-zone"
          variant="secondary"
          onPress={() => {
            triggerHaptic('light')
            setEditing('new')
          }}
        />
      ) : null}

      {zones.length === 0 ? (
        <GroupedSection header="Delivery Zones">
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
              <AppIcon name="map.fill" fallbackText="Map" color={theme.accent} size={30} />
            </View>
            <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700', textAlign: 'center' }}>
              No zones configured
            </Text>
            <Text
              style={{
                color: theme.muted,
                fontSize: 14,
                lineHeight: 20,
                textAlign: 'center',
                maxWidth: 280,
              }}>
              Set custom delivery fees and free-shipping thresholds by area.
            </Text>
            {canEdit ? (
              <View style={{ alignSelf: 'stretch', marginTop: 4 }}>
                <NativeButton
                  label="Add Delivery Zone"
                  testID="add-delivery-zone"
                  onPress={() => {
                    triggerHaptic('light')
                    setEditing('new')
                  }}
                />
              </View>
            ) : null}
          </View>
        </GroupedSection>
      ) : (
        <GroupedSection header="Delivery Zones">
          {zones.map((zone, idx) => {
            const zCurrency = zone.currency ?? currency
            return (
              <View key={zone.id}>
                {idx > 0 ? <GroupedDivider inset={64} /> : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    triggerHaptic('light')
                    setEditing(zone)
                  }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    gap: 12,
                    opacity: pressed ? 0.65 : 1,
                  })}>
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      borderCurve: 'continuous',
                      backgroundColor: 'rgba(0, 122, 255, 0.12)',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <AppIcon name="mappin.and.ellipse" fallbackText="Z" color={theme.accent} size={18} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text
                        style={{
                          color: theme.text,
                          fontSize: 16,
                          fontWeight: '600',
                          lineHeight: 22,
                        }}
                        numberOfLines={1}>
                        {zone.name}
                      </Text>
                      {!zone.active ? <StatusChip label="Paused" tone="gray" /> : null}
                    </View>
                    {zone.nameKm ? (
                      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 22 }} numberOfLines={1}>
                        {zone.nameKm}
                      </Text>
                    ) : null}
                    {zone.freeShippingThresholdMinor !== null ? (
                      <Text
                        style={{
                          color: theme.muted,
                          fontSize: 12,
                          fontVariant: ['tabular-nums'],
                        }}>
                        Free over {formatMinor(zone.freeShippingThresholdMinor, zCurrency)}
                      </Text>
                    ) : null}
                  </View>
                  <Text
                    style={{
                      color: theme.text,
                      fontSize: 17,
                      fontWeight: '700',
                      fontVariant: ['tabular-nums'],
                      lineHeight: zCurrency === 'KHR' ? 28 : 22,
                    }}>
                    {formatMinor(zone.feeMinor, zCurrency)}
                  </Text>
                  <AppIcon name="chevron.right" fallbackText=">" color={theme.muted} size={13} />
                </Pressable>
              </View>
            )
          })}
        </GroupedSection>
      )}

      {editing ? (
        <Modal
          visible
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setEditing(null)}>
          <ZoneEditorModal
            key={editing === 'new' ? 'new-zone' : editing.id}
            storeId={storeId}
            currency={currency}
            zone={editing === 'new' ? null : editing}
            canEdit={canEdit}
            onClose={() => setEditing(null)}
          />
        </Modal>
      ) : null}
    </View>
  )
}

function ZoneEditorModal({
  storeId,
  currency,
  zone,
  canEdit,
  onClose,
}: {
  storeId: string
  currency: Currency
  zone: DeliveryZoneDto | null
  canEdit: boolean
  onClose: () => void
}) {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token } = useSession()
  const zCurrency = zone?.currency ?? currency

  const [name, setName] = useState(zone?.name ?? '')
  const [nameKm, setNameKm] = useState(zone?.nameKm ?? '')
  const [fee, setFee] = useState(minorToInputString(zone?.feeMinor ?? 0, zCurrency))
  const [freeThreshold, setFreeThreshold] = useState(
    zone?.freeShippingThresholdMinor != null
      ? minorToInputString(zone.freeShippingThresholdMinor, zCurrency)
      : ''
  )
  const [active, setActive] = useState(zone?.active ?? true)
  const [error, setError] = useState<string | null>(null)

  const saveMutation = useMutation({
    mutationFn: async () => {
      const feeMinor = inputStringToMinor(fee, zCurrency)
      if (feeMinor === null) throw new Error('Enter a valid non-negative delivery fee.')
      const freeMinor =
        freeThreshold.trim().length > 0 ? inputStringToMinor(freeThreshold, zCurrency) : null
      if (freeThreshold.trim().length > 0 && freeMinor === null) {
        throw new Error('Enter a valid free-shipping threshold.')
      }
      const payload = {
        name: name.trim(),
        nameKm: nameKm.trim(),
        feeMinor,
        freeShippingThresholdMinor: freeMinor,
        active,
        sortOrder: zone?.sortOrder ?? 0,
      }
      const parsed = createDeliveryZoneBodySchema.safeParse(payload)
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? 'Check zone details.')
      }
      return zone
        ? settingsApi.patchDeliveryZone(token!, storeId, zone.id, parsed.data)
        : settingsApi.createDeliveryZone(token!, storeId, parsed.data)
    },
    onSuccess: () => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['delivery-settings', storeId] })
      onClose()
    },
    onError: (err) => {
      triggerHaptic('error')
      setError(err instanceof Error ? err.message : 'Could not save zone.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => settingsApi.deleteDeliveryZone(token!, storeId, zone!.id),
    onSuccess: () => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['delivery-settings', storeId] })
      onClose()
    },
    onError: (err) => {
      triggerHaptic('error')
      setError(err instanceof Error ? err.message : 'Could not delete zone.')
    },
  })

  const confirmDelete = () => {
    if (!zone) return
    Alert.alert(`Delete ${zone.name}?`, 'This delivery zone will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteMutation.mutate() },
    ])
  }

  return (
    <ModalShell
      title={zone ? (canEdit ? 'Edit Zone' : 'Zone Details') : 'New Zone'}
      onClose={onClose}>
      <GroupedSection header="Zone Details" footer={error} footerTone="error">
        <GroupedInputRow
          label="Name"
          value={name}
          editable={canEdit}
          onChangeText={(val) => {
            setName(val)
            setError(null)
          }}
          placeholder="Phnom Penh"
        />
        <GroupedDivider />
        <GroupedInputRow
          label="Khmer"
          value={nameKm}
          editable={canEdit}
          onChangeText={setNameKm}
          placeholder="ភ្នំពេញ (optional)"
        />
        <GroupedDivider />
        <GroupedInputRow
          label={`Fee (${zCurrency})`}
          value={fee}
          editable={canEdit}
          keyboardType={zCurrency === 'KHR' ? 'number-pad' : 'decimal-pad'}
          onChangeText={(val) => {
            setFee(val)
            setError(null)
          }}
          placeholder="0"
        />
        <GroupedDivider />
        <GroupedInputRow
          label="Free Over"
          value={freeThreshold}
          editable={canEdit}
          keyboardType={zCurrency === 'KHR' ? 'number-pad' : 'decimal-pad'}
          onChangeText={(val) => {
            setFreeThreshold(val)
            setError(null)
          }}
          placeholder="Optional"
        />
        <GroupedDivider />
        <ToggleRow
          title="Active"
          value={active}
          disabled={!canEdit}
          onValueChange={setActive}
        />
      </GroupedSection>

      {canEdit ? (
        <View style={{ gap: 10 }}>
          <NativeButton
            label={zone ? 'Save Zone' : 'Create Zone'}
            onPress={() => saveMutation.mutate()}
            pending={saveMutation.isPending}
            disabled={name.trim().length === 0}
          />
          {zone ? (
            <NativeButton
              label="Delete Zone"
              variant="danger"
              onPress={confirmDelete}
              pending={deleteMutation.isPending}
            />
          ) : null}
        </View>
      ) : (
        <Text style={{ color: theme.muted, fontSize: 13, paddingHorizontal: 16 }}>
          Read-only access.
        </Text>
      )}
    </ModalShell>
  )
}

function CouriersTab({
  storeId,
  currency,
  providers,
  zones,
  canEdit,
}: {
  storeId: string
  currency: Currency
  providers: DeliveryProviderDto[]
  zones: DeliveryZoneDto[]
  canEdit: boolean
}) {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token } = useSession()
  const [newProviderOpen, setNewProviderOpen] = useState(false)
  const [rateEditor, setRateEditor] = useState<{
    provider: DeliveryProviderDto
    rate: DeliveryRateDto | null
  } | null>(null)

  const deleteProviderMutation = useMutation({
    mutationFn: (providerId: string) =>
      settingsApi.deleteDeliveryProvider(token!, storeId, providerId),
    onSuccess: () => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['delivery-settings', storeId] })
    },
    onError: (err) => {
      triggerHaptic('error')
      Alert.alert('Could not remove courier', err instanceof Error ? err.message : 'Try again.')
    },
  })

  const confirmDeleteProvider = (provider: DeliveryProviderDto) => {
    Alert.alert(`Remove ${provider.name}?`, 'This courier and its rates will be archived.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => deleteProviderMutation.mutate(provider.id),
      },
    ])
  }

  return (
    <View style={{ gap: 24 }}>
      {canEdit && providers.length > 0 ? (
        <NativeButton
          label="Add Courier"
          variant="secondary"
          onPress={() => {
            triggerHaptic('light')
            setNewProviderOpen(true)
          }}
        />
      ) : null}

      {providers.length === 0 ? (
        <GroupedSection header="Couriers & Rates">
          <View style={{ paddingHorizontal: 24, paddingVertical: 32, alignItems: 'center', gap: 12 }}>
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 18,
                borderCurve: 'continuous',
                backgroundColor: 'rgba(88, 86, 214, 0.14)',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <AppIcon name="shippingbox.fill" fallbackText="Box" color="#5856d6" size={30} />
            </View>
            <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700', textAlign: 'center' }}>
              No couriers added
            </Text>
            <Text
              style={{
                color: theme.muted,
                fontSize: 14,
                lineHeight: 20,
                textAlign: 'center',
                maxWidth: 280,
              }}>
              Add riders or couriers like Vireak Buntham and J&T Express.
            </Text>
            {canEdit ? (
              <View style={{ alignSelf: 'stretch', marginTop: 4 }}>
                <NativeButton
                  label="Add Courier"
                  onPress={() => {
                    triggerHaptic('light')
                    setNewProviderOpen(true)
                  }}
                />
              </View>
            ) : null}
          </View>
        </GroupedSection>
      ) : (
        providers.map((provider) => {
          const activeRates = provider.rates.filter((r) => !r.archivedAt)
          return (
            <GroupedSection key={provider.id} header={provider.name}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  gap: 10,
                }}>
                <View style={{ flex: 1, gap: 2 }}>
                  {provider.nameKm ? (
                    <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 22 }}>
                      {provider.nameKm}
                    </Text>
                  ) : null}
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                    <StatusChip
                      label={provider.active ? 'Active' : 'Paused'}
                      tone={provider.active ? 'green' : 'gray'}
                    />
                    {provider.supportsCod ? <StatusChip label="COD" tone="blue" /> : null}
                  </View>
                </View>
                {canEdit ? (
                  <Pressable onPress={() => confirmDeleteProvider(provider)} hitSlop={8}>
                    <AppIcon name="trash" fallbackText="Delete" color={theme.systemRed} size={18} />
                  </Pressable>
                ) : null}
              </View>

              {activeRates.map((rate) => (
                <View key={rate.id}>
                  <GroupedDivider />
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      triggerHaptic('light')
                      setRateEditor({ provider, rate })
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
                      <Text style={{ color: theme.text, fontSize: 16, lineHeight: 22 }}>
                        {rate.name}
                      </Text>
                      <Text style={{ color: theme.muted, fontSize: 13 }}>
                        {rate.feeCollectionMode === 'pay_to_courier'
                          ? 'Pay to courier'
                          : 'Included in order'}
                        {rate.estimatedEta ? ` · ${rate.estimatedEta}` : ''}
                      </Text>
                    </View>
                    <Text
                      style={{
                        color: theme.text,
                        fontSize: 15,
                        fontWeight: '600',
                        fontVariant: ['tabular-nums'],
                      }}>
                      {formatMinor(rate.feeMinor, rate.currency)}
                    </Text>
                    <AppIcon name="chevron.right" fallbackText=">" color={theme.muted} size={13} />
                  </Pressable>
                </View>
              ))}

              {canEdit ? (
                <>
                  <GroupedDivider />
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      triggerHaptic('light')
                      setRateEditor({ provider, rate: null })
                    }}
                    style={({ pressed }) => ({
                      paddingHorizontal: 16,
                      paddingVertical: 12,
                      opacity: pressed ? 0.6 : 1,
                    })}>
                    <Text style={{ color: theme.accent, fontSize: 16 }}>+ Add Rate</Text>
                  </Pressable>
                </>
              ) : null}
            </GroupedSection>
          )
        })
      )}

      {newProviderOpen ? (
        <Modal
          visible
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setNewProviderOpen(false)}>
          <NewProviderModal storeId={storeId} onClose={() => setNewProviderOpen(false)} />
        </Modal>
      ) : null}

      {rateEditor ? (
        <Modal
          visible
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setRateEditor(null)}>
          <RateEditorModal
            key={rateEditor.rate?.id ?? `new-rate-${rateEditor.provider.id}`}
            storeId={storeId}
            currency={currency}
            provider={rateEditor.provider}
            rate={rateEditor.rate}
            zones={zones}
            canEdit={canEdit}
            onClose={() => setRateEditor(null)}
          />
        </Modal>
      ) : null}
    </View>
  )
}

function NewProviderModal({ storeId, onClose }: { storeId: string; onClose: () => void }) {
  const queryClient = useQueryClient()
  const { token } = useSession()
  const [name, setName] = useState('')
  const [nameKm, setNameKm] = useState('')
  const [supportsCod, setSupportsCod] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: () =>
      settingsApi.createDeliveryProvider(token!, storeId, {
        code: 'custom',
        name: name.trim(),
        nameKm: nameKm.trim(),
        description: '',
        supportsCod,
        sortOrder: 0,
        active: true,
      }),
    onSuccess: () => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['delivery-settings', storeId] })
      onClose()
    },
    onError: (err) => {
      triggerHaptic('error')
      setError(err instanceof Error ? err.message : 'Could not create courier.')
    },
  })

  return (
    <ModalShell title="Add Courier" onClose={onClose}>
      <GroupedSection header="Courier Details" footer={error} footerTone="error">
        <GroupedInputRow
          label="Name"
          value={name}
          onChangeText={(val) => {
            setName(val)
            setError(null)
          }}
          placeholder="Store Rider / J&T"
        />
        <GroupedDivider />
        <GroupedInputRow
          label="Khmer"
          value={nameKm}
          onChangeText={setNameKm}
          placeholder="Optional Khmer name"
        />
        <GroupedDivider />
        <ToggleRow title="Supports COD" value={supportsCod} onValueChange={setSupportsCod} />
      </GroupedSection>
      <NativeButton
        label="Create Courier"
        onPress={() => mutation.mutate()}
        pending={mutation.isPending}
        disabled={name.trim().length === 0}
      />
    </ModalShell>
  )
}

function RateEditorModal({
  storeId,
  currency,
  provider,
  rate,
  zones,
  canEdit,
  onClose,
}: {
  storeId: string
  currency: Currency
  provider: DeliveryProviderDto
  rate: DeliveryRateDto | null
  zones: DeliveryZoneDto[]
  canEdit: boolean
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const { token } = useSession()
  const rCurrency = rate?.currency ?? currency

  const [name, setName] = useState(rate?.name ?? '')
  const [fee, setFee] = useState(minorToInputString(rate?.feeMinor ?? 0, rCurrency))
  const [eta, setEta] = useState(rate?.estimatedEta ?? '')
  const [collectionMode, setCollectionMode] = useState<DeliveryFeeCollectionMode>(
    rate?.feeCollectionMode ?? 'included_in_order'
  )
  const [zoneId, setZoneId] = useState<string | null>(rate?.zoneId ?? null)
  const [active, setActive] = useState(rate?.active ?? true)
  const [error, setError] = useState<string | null>(null)

  const saveMutation = useMutation({
    mutationFn: async () => {
      const feeMinor = inputStringToMinor(fee, rCurrency)
      if (feeMinor === null) throw new Error('Enter a valid delivery fee.')
      const body = {
        name: name.trim(),
        nameKm: rate?.nameKm ?? '',
        zoneId,
        currency: rCurrency,
        feeMinor,
        feeCollectionMode: collectionMode,
        estimatedEta: eta.trim(),
        sortOrder: rate?.sortOrder ?? 0,
        active,
      }
      return rate
        ? settingsApi.patchDeliveryRate(token!, storeId, rate.id, body)
        : settingsApi.createDeliveryRate(token!, storeId, provider.id, body)
    },
    onSuccess: () => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['delivery-settings', storeId] })
      onClose()
    },
    onError: (err) => {
      triggerHaptic('error')
      setError(err instanceof Error ? err.message : 'Could not save rate.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => settingsApi.deleteDeliveryRate(token!, storeId, rate!.id),
    onSuccess: () => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['delivery-settings', storeId] })
      onClose()
    },
    onError: (err) => {
      triggerHaptic('error')
      setError(err instanceof Error ? err.message : 'Could not remove rate.')
    },
  })

  const confirmDelete = () => {
    if (!rate) return
    Alert.alert(`Remove ${rate.name}?`, 'This rate will be archived.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => deleteMutation.mutate() },
    ])
  }

  return (
    <ModalShell title={rate ? 'Edit Rate' : `New Rate · ${provider.name}`} onClose={onClose}>
      <GroupedSection header="Rate Details" footer={error} footerTone="error">
        <GroupedInputRow
          label="Name"
          value={name}
          editable={canEdit}
          onChangeText={(val) => {
            setName(val)
            setError(null)
          }}
          placeholder="Same-day city"
        />
        <GroupedDivider />
        <GroupedInputRow
          label={`Fee (${rCurrency})`}
          value={fee}
          editable={canEdit}
          keyboardType={rCurrency === 'KHR' ? 'number-pad' : 'decimal-pad'}
          onChangeText={(val) => {
            setFee(val)
            setError(null)
          }}
          placeholder="0"
        />
        <GroupedDivider />
        <GroupedInputRow
          label="ETA"
          value={eta}
          editable={canEdit}
          onChangeText={setEta}
          placeholder="Same day - 1 day"
        />
        <GroupedDivider />
        <View style={{ padding: 12 }}>
          <NativeSegmented<DeliveryFeeCollectionMode>
            options={[
              { value: 'included_in_order', label: 'Included' },
              { value: 'pay_to_courier', label: 'Pay Courier' },
            ]}
            value={collectionMode}
            onChange={(next) => {
              if (!canEdit) return
              setCollectionMode(next)
            }}
          />
        </View>
        <GroupedDivider />
        <ToggleRow title="Active" value={active} disabled={!canEdit} onValueChange={setActive} />
      </GroupedSection>

      {zones.length > 0 && canEdit ? (
        <GroupedSection header="Link to Zone (Optional)">
          <ZonePickRow
            label="Any Zone"
            selected={zoneId === null}
            onPress={() => setZoneId(null)}
          />
          {zones.map((z) => (
            <View key={z.id}>
              <GroupedDivider />
              <ZonePickRow
                label={z.name}
                selected={zoneId === z.id}
                onPress={() => setZoneId(z.id)}
              />
            </View>
          ))}
        </GroupedSection>
      ) : null}

      {canEdit ? (
        <View style={{ gap: 10 }}>
          <NativeButton
            label={rate ? 'Save Rate' : 'Create Rate'}
            onPress={() => saveMutation.mutate()}
            pending={saveMutation.isPending}
            disabled={name.trim().length === 0}
          />
          {rate ? (
            <NativeButton
              label="Remove Rate"
              variant="danger"
              onPress={confirmDelete}
              pending={deleteMutation.isPending}
            />
          ) : null}
        </View>
      ) : null}
    </ModalShell>
  )
}

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  const theme = useTheme()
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
        <Text style={{ color: theme.text, fontSize: 17, fontWeight: '600' }} numberOfLines={1}>
          {title}
        </Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 24 }}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function ToggleRow({
  title,
  subtitle,
  value,
  disabled,
  onValueChange,
}: {
  title: string
  subtitle?: string
  value: boolean
  disabled?: boolean
  onValueChange: (next: boolean) => void
}) {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 11,
        gap: 12,
      }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: theme.text, fontSize: 16, lineHeight: 22 }}>{title}</Text>
        {subtitle ? (
          <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>{subtitle}</Text>
        ) : null}
      </View>
      <Host matchContents>
        <Switch value={value} disabled={disabled} onValueChange={onValueChange} />
      </Host>
    </View>
  )
}

function ZonePickRow({
  label,
  selected,
  onPress,
}: {
  label: string
  selected: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 12,
      }}>
      <Text style={{ color: theme.text, fontSize: 16, lineHeight: 22 }}>{label}</Text>
      {selected ? <AppIcon name="checkmark" fallbackText="✓" color={theme.accent} size={16} /> : null}
    </Pressable>
  )
}
