import { Host, Switch } from '@expo/ui'
import {
  createStoreQrAccountBodySchema,
  hasStorePermission,
  paymentConfigSchema,
  PAYWAY_METHODS,
  tierForMode,
  type Currency,
  type PaymentConfig,
  type PaymentMode,
  type PaywayEnvironment,
  type PaywayMethod,
  type StorePaywayConfigDto,
  type StoreQrAccountDto,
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
import {
  inputStringToMinor,
  minorToInputString,
  settingsApi,
  type StoreDetail,
} from '@/lib/settings-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

import { type SFSymbol } from 'expo-symbols'

type Tab = 'methods' | 'bank-qr'

const METHOD_META: Record<
  PaywayMethod,
  { label: string; hint: string; icon: SFSymbol; color: string; fallback: string }
> = {
  khqr: {
    label: 'KHQR',
    hint: 'Bakong QR checkout',
    icon: 'qrcode',
    color: '#007aff',
    fallback: 'QR',
  },
  abapay: {
    label: 'ABA Pay',
    hint: 'ABA Mobile deeplink',
    icon: 'building.columns.fill',
    color: '#005f86',
    fallback: 'ABA',
  },
  cards: {
    label: 'Cards',
    hint: 'Visa & Mastercard',
    icon: 'creditcard.fill',
    color: '#5856d6',
    fallback: 'CC',
  },
  cod: {
    label: 'Cash on Delivery',
    hint: 'Pay courier on arrival',
    icon: 'banknote.fill',
    color: '#34c759',
    fallback: '$',
  },
  wallet: {
    label: 'Store Wallet',
    hint: 'Prepaid store balance',
    icon: 'wallet.pass.fill',
    color: '#ff9500',
    fallback: 'W',
  },
}

const MODE_LABELS: { value: PaymentMode; label: string }[] = [
  { value: 'static_qr', label: 'Static QR' },
  { value: 'emvco_khqr', label: 'EMVCo' },
  { value: 'dynamic_qr_api', label: 'Dynamic' },
]

export default function PaymentsSettingsScreen() {
  const theme = useTheme()
  const { token, store } = useSession()
  const [tab, setTab] = useState<Tab>('methods')

  const canEdit = Boolean(store && hasStorePermission(store.role, 'settings:payment'))
  const canViewPayway = Boolean(store && hasStorePermission(store.role, 'finance:view'))

  const storeQuery = useQuery({
    queryKey: ['store-detail', store?.id],
    enabled: Boolean(token && store?.id),
    queryFn: () => settingsApi.getStore(token!, store!.id),
  })

  const paywayQuery = useQuery({
    queryKey: ['payway-config', store?.id],
    enabled: Boolean(token && store?.id && canViewPayway),
    queryFn: () => settingsApi.getPaywayConfig(token!, store!.id),
  })

  const qrQuery = useQuery({
    queryKey: ['qr-accounts', store?.id],
    enabled: Boolean(token && store?.id),
    queryFn: () => settingsApi.listQrAccounts(token!, store!.id),
  })

  if (!store) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Payments' }} />
        <StateView
          title="No store selected"
          message="Create or select a store to configure payment methods."
          action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
        />
      </View>
    )
  }

  const loading = storeQuery.isPending || qrQuery.isPending || (canViewPayway && paywayQuery.isPending)
  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Payments' }} />
        <StateView loading title="Loading payment settings..." />
      </View>
    )
  }

  const error = storeQuery.error ?? qrQuery.error
  if (error || !storeQuery.data) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Payments' }} />
        <StateView
          title="Could not load payments"
          message={error instanceof Error ? error.message : 'Please try again.'}
          action={{
            label: 'Retry',
            onPress: () => {
              void storeQuery.refetch()
              void qrQuery.refetch()
              if (canViewPayway) void paywayQuery.refetch()
            },
          }}
        />
      </View>
    )
  }

  const refreshing = storeQuery.isRefetching || qrQuery.isRefetching || paywayQuery.isRefetching
  const onRefresh = () => {
    void storeQuery.refetch()
    void qrQuery.refetch()
    if (canViewPayway) void paywayQuery.refetch()
  }

  const accounts = qrQuery.data ?? []

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      <Stack.Screen options={{ title: 'Payments' }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 24 }}>
        <NativeSegmented<Tab>
          options={[
            { value: 'methods', label: 'Methods' },
            { value: 'bank-qr', label: `Bank QR (${accounts.filter((q) => !q.archivedAt).length})` },
          ]}
          value={tab}
          onChange={(next) => {
            triggerHaptic('light')
            setTab(next)
          }}
        />

        {tab === 'methods' ? (
          <MethodsTab
            detail={storeQuery.data}
            payway={paywayQuery.data ?? null}
            paywayError={canViewPayway ? paywayQuery.error : null}
            canViewPayway={canViewPayway}
            canEdit={canEdit}
            activeManualQrCount={accounts.filter((a) => a.active && !a.archivedAt).length}
            onOpenBankQr={() => setTab('bank-qr')}
          />
        ) : (
          <ManualQrTab
            storeId={store.id}
            currency={storeQuery.data.currency}
            accounts={accounts.filter((a) => !a.archivedAt)}
            canEdit={canEdit}
          />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function MethodsTab({
  detail,
  payway,
  paywayError,
  canViewPayway,
  canEdit,
  activeManualQrCount,
  onOpenBankQr,
}: {
  detail: StoreDetail
  payway: StorePaywayConfigDto | null
  paywayError: Error | null
  canViewPayway: boolean
  canEdit: boolean
  activeManualQrCount: number
  onOpenBankQr: () => void
}) {
  const theme = useTheme()
  const { token } = useSession()

  return (
    <View style={{ gap: 20 }}>
      {canViewPayway && payway ? (
        <PaywaySection
          key={`${payway.storeId}-${payway.updatedAt}`}
          storeId={detail.id}
          config={payway}
          canEdit={canEdit}
          activeManualQrCount={activeManualQrCount}
          onOpenBankQr={onOpenBankQr}
        />
      ) : (
        <GroupedSection
          header="Payment Methods"
          footer={
            paywayError
              ? paywayError.message
              : 'Your role cannot view checkout method configuration.'
          }
          footerTone={paywayError ? 'error' : 'muted'}>
          <ListRow
            title="Manual Bank QR"
            subtitle={`${activeManualQrCount} active account(s)`}
            onPress={onOpenBankQr}
            showChevron
          />
        </GroupedSection>
      )}

      <KhqrConfigSection
        key={`${detail.id}-${detail.updatedAt}-${detail.currency}`}
        detail={detail}
        canEdit={canEdit}
      />

      {detail.paymentConfig.staticQrImageUrl ? (
        <GroupedSection
          header="Saved Static KHQR"
          footer="Kept on a white background in dark mode so customer phones can scan it reliably.">
          <View style={{ alignItems: 'center', padding: 16 }}>
            <View
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 12,
                padding: 12,
              }}>
              <Image
                source={mediaSource(detail.paymentConfig.staticQrImageUrl, token)}
                contentFit="contain"
                style={{ width: 180, height: 180 }}
                accessibilityLabel="Store static KHQR code"
              />
            </View>
          </View>
        </GroupedSection>
      ) : null}

      {!canEdit ? (
        <Text style={{ color: theme.muted, fontSize: 13, paddingHorizontal: 16 }}>
          Read-only access. Only the store owner can change payment settings.
        </Text>
      ) : null}
    </View>
  )
}

function PaywaySection({
  storeId,
  config,
  canEdit,
  activeManualQrCount,
  onOpenBankQr,
}: {
  storeId: string
  config: StorePaywayConfigDto
  canEdit: boolean
  activeManualQrCount: number
  onOpenBankQr: () => void
}) {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token } = useSession()

  const [enabledMethods, setEnabledMethods] = useState<PaywayMethod[]>(config.enabledMethods)
  const [environment, setEnvironment] = useState<PaywayEnvironment>(config.environment)
  const [usdToKhrRate, setUsdToKhrRate] = useState(String(config.usdToKhrRate))
  const [allowDeposits, setAllowDeposits] = useState(config.allowDeposits)
  const [depositPercent, setDepositPercent] = useState(String(config.defaultDepositPercent))
  const [feedback, setFeedback] = useState<{ text: string; tone: 'success' | 'error' } | null>(null)

  const toggleMethod = (method: PaywayMethod, next: boolean) => {
    setFeedback(null)
    if (next) {
      setEnabledMethods((prev) => (prev.includes(method) ? prev : [...prev, method]))
    } else {
      if (enabledMethods.length <= 1) {
        triggerHaptic('error')
        setFeedback({ text: 'At least one payment method must stay enabled.', tone: 'error' })
        return
      }
      setEnabledMethods((prev) => prev.filter((item) => item !== method))
    }
  }

  const mutation = useMutation({
    mutationFn: async () => {
      const rate = Math.round(Number(usdToKhrRate.trim()))
      const pct = Math.round(Number(depositPercent.trim()))
      if (!Number.isInteger(rate) || rate < 100 || rate > 100_000) {
        throw new Error('Exchange rate must be between 100 and 100,000 KHR per USD.')
      }
      if (!Number.isInteger(pct) || pct < 1 || pct > 99) {
        throw new Error('Deposit percent must be between 1 and 99.')
      }
      if (enabledMethods.length === 0) {
        throw new Error('Enable at least one payment method.')
      }
      return settingsApi.putPaywayConfig(token!, storeId, {
        environment,
        enabledMethods,
        usdToKhrRate: rate,
        allowDeposits,
        defaultDepositPercent: pct,
      })
    },
    onSuccess: (updated) => {
      triggerHaptic('success')
      setFeedback({ text: 'Payment methods saved.', tone: 'success' })
      queryClient.setQueryData(['payway-config', storeId], updated)
    },
    onError: (err) => {
      triggerHaptic('error')
      setFeedback({
        text: err instanceof Error ? err.message : 'Could not save payment methods.',
        tone: 'error',
      })
    },
  })

  const dirty =
    environment !== config.environment ||
    allowDeposits !== config.allowDeposits ||
    usdToKhrRate.trim() !== String(config.usdToKhrRate) ||
    depositPercent.trim() !== String(config.defaultDepositPercent) ||
    [...enabledMethods].sort().join(',') !== [...config.enabledMethods].sort().join(',')

  return (
    <View style={{ gap: 24 }}>
      <GroupedSection
        header="Checkout Payment Methods"
        footer={
          feedback?.text ??
          'ABA PayWay credentials stay stored securely on the server.'
        }
        footerTone={feedback?.tone ?? 'muted'}>
        {PAYWAY_METHODS.map((method, idx) => {
          const meta = METHOD_META[method]
          const checked = enabledMethods.includes(method)
          return (
            <View key={method}>
              {idx > 0 ? <GroupedDivider inset={58} /> : null}
              <SwitchRow
                title={meta.label}
                subtitle={meta.hint}
                icon={meta.icon}
                iconColor={meta.color}
                iconFallback={meta.fallback}
                value={checked}
                disabled={!canEdit}
                onValueChange={(next) => toggleMethod(method, next)}
              />
            </View>
          )
        })}
        <GroupedDivider inset={58} />
        <ListRow
          title="Manual Bank QR"
          subtitle={`${activeManualQrCount} active account(s)`}
          icon="qrcode.viewfinder"
          iconColor="#0a84ff"
          iconFallback="QR"
          onPress={onOpenBankQr}
          showChevron
        />
      </GroupedSection>

      <GroupedSection
        header="ABA PayWay Gateway"
        footer={
          config.configured
            ? `Credentials stored${config.merchantIdMask ? ` (${config.merchantIdMask})` : ''}. Update API keys only in the web dashboard.`
            : 'No PayWay API keys configured yet. Add credentials in the web dashboard to enable live card/ABA PayWay checkouts.'
        }>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingVertical: 12,
          }}>
          <Text style={{ color: theme.text, fontSize: 16 }}>Gateway Status</Text>
          <StatusChip
            label={config.configured ? 'Configured' : 'Not Configured'}
            tone={config.configured ? 'green' : 'gray'}
          />
        </View>
        <GroupedDivider />
        <View style={{ padding: 12 }}>
          <NativeSegmented<PaywayEnvironment>
            options={[
              { value: 'sandbox', label: 'Sandbox' },
              { value: 'production', label: 'Production' },
            ]}
            value={environment}
            onChange={(next) => {
              if (!canEdit) return
              triggerHaptic('light')
              setEnvironment(next)
              setFeedback(null)
            }}
          />
        </View>
        <GroupedDivider />
        <GroupedInputRow
          label="USD/KHR"
          value={usdToKhrRate}
          editable={canEdit}
          keyboardType="number-pad"
          onChangeText={(val) => {
            setUsdToKhrRate(val.replace(/\D/g, ''))
            setFeedback(null)
          }}
          placeholder="4100"
        />
        <GroupedDivider />
        <SwitchRow
          title="Allow Deposits"
          subtitle="Let buyers pay a partial deposit upfront"
          value={allowDeposits}
          disabled={!canEdit}
          onValueChange={(next) => {
            setAllowDeposits(next)
            setFeedback(null)
          }}
        />
        {allowDeposits ? (
          <>
            <GroupedDivider />
            <GroupedInputRow
              label="Deposit %"
              value={depositPercent}
              editable={canEdit}
              keyboardType="number-pad"
              onChangeText={(val) => {
                setDepositPercent(val.replace(/\D/g, ''))
                setFeedback(null)
              }}
              placeholder="30"
            />
          </>
        ) : null}
      </GroupedSection>

      {canEdit ? (
        <NativeButton
          label="Save Payment Methods"
          testID="save-payway-config"
          onPress={() => mutation.mutate()}
          pending={mutation.isPending}
          disabled={!dirty}
        />
      ) : null}
    </View>
  )
}

function KhqrConfigSection({ detail, canEdit }: { detail: StoreDetail; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const { token } = useSession()
  const initial = detail.paymentConfig

  const [mode, setMode] = useState<PaymentMode>(initial.mode)
  const [accountKind, setAccountKind] = useState<'individual' | 'merchant'>(initial.accountKind)
  const [bakongAccountId, setBakongAccountId] = useState(initial.bakongAccountId)
  const [merchantName, setMerchantName] = useState(initial.merchantName)
  const [merchantCity, setMerchantCity] = useState(initial.merchantCity)
  const [acquiringBank, setAcquiringBank] = useState(initial.acquiringBank ?? '')
  const [deliveryFee, setDeliveryFee] = useState(
    minorToInputString(initial.deliveryFeeMinor, detail.currency)
  )
  const [feedback, setFeedback] = useState<{ text: string; tone: 'success' | 'error' } | null>(null)

  const mutation = useMutation({
    mutationFn: async () => {
      const feeMinor = inputStringToMinor(deliveryFee, detail.currency)
      if (feeMinor === null) {
        throw new Error('Enter a valid non-negative fallback delivery fee.')
      }
      const next: PaymentConfig = {
        ...initial,
        mode,
        tier: tierForMode(mode),
        accountKind,
        bakongAccountId: bakongAccountId.trim(),
        merchantName: merchantName.trim(),
        merchantCity: merchantCity.trim(),
        acquiringBank: acquiringBank.trim() || undefined,
        currency: detail.currency,
        deliveryFeeMinor: feeMinor,
      }
      const parsed = paymentConfigSchema.safeParse(next)
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? 'Check KHQR fields and try again.')
      }
      return settingsApi.patchPaymentConfig(token!, detail.id, parsed.data)
    },
    onSuccess: (updated) => {
      triggerHaptic('success')
      setFeedback({ text: 'KHQR settings saved.', tone: 'success' })
      queryClient.setQueryData(['store-detail', detail.id], updated)
      void queryClient.invalidateQueries({ queryKey: ['delivery-settings', detail.id] })
    },
    onError: (err) => {
      triggerHaptic('error')
      setFeedback({
        text: err instanceof Error ? err.message : 'Could not save KHQR settings.',
        tone: 'error',
      })
    },
  })

  const currentFeeMinor = inputStringToMinor(deliveryFee, detail.currency)
  const dirty =
    mode !== initial.mode ||
    accountKind !== initial.accountKind ||
    bakongAccountId.trim() !== initial.bakongAccountId ||
    merchantName.trim() !== initial.merchantName ||
    merchantCity.trim() !== initial.merchantCity ||
    (acquiringBank.trim() || undefined) !== (initial.acquiringBank || undefined) ||
    currentFeeMinor !== initial.deliveryFeeMinor

  return (
    <View style={{ gap: 20 }}>
      <GroupedSection
        header="KHQR Setup"
        footer={feedback?.text ?? `Currency: ${detail.currency}.`}
        footerTone={feedback?.tone ?? 'muted'}>
        <View style={{ padding: 12 }}>
          <NativeSegmented<PaymentMode>
            options={MODE_LABELS}
            value={mode}
            onChange={(next) => {
              if (!canEdit) return
              triggerHaptic('light')
              setMode(next)
              setFeedback(null)
            }}
          />
        </View>
        <GroupedDivider />
        <View style={{ padding: 12 }}>
          <NativeSegmented<'individual' | 'merchant'>
            options={[
              { value: 'individual', label: 'Individual' },
              { value: 'merchant', label: 'Merchant' },
            ]}
            value={accountKind}
            onChange={(next) => {
              if (!canEdit) return
              triggerHaptic('light')
              setAccountKind(next)
              setFeedback(null)
            }}
          />
        </View>
        <GroupedDivider />
        <GroupedInputRow
          label="Bakong ID"
          value={bakongAccountId}
          editable={canEdit}
          onChangeText={(val) => {
            setBakongAccountId(val)
            setFeedback(null)
          }}
          placeholder="name@bank"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <GroupedDivider />
        <GroupedInputRow
          label="Merchant"
          value={merchantName}
          editable={canEdit}
          onChangeText={(val) => {
            setMerchantName(val)
            setFeedback(null)
          }}
          placeholder="Store display name"
        />
        <GroupedDivider />
        <GroupedInputRow
          label="City"
          value={merchantCity}
          editable={canEdit}
          onChangeText={(val) => {
            setMerchantCity(val)
            setFeedback(null)
          }}
          placeholder="Phnom Penh"
        />
        <GroupedDivider />
        <GroupedInputRow
          label="Bank"
          value={acquiringBank}
          editable={canEdit}
          onChangeText={(val) => {
            setAcquiringBank(val)
            setFeedback(null)
          }}
          placeholder="Optional"
        />
        <GroupedDivider />
        <GroupedInputRow
          label="Default Fee"
          value={deliveryFee}
          editable={canEdit}
          keyboardType={detail.currency === 'KHR' ? 'number-pad' : 'decimal-pad'}
          onChangeText={(val) => {
            setDeliveryFee(val)
            setFeedback(null)
          }}
          placeholder="0"
        />
      </GroupedSection>

      {canEdit ? (
        <NativeButton
          label="Save KHQR Settings"
          testID="save-khqr-config"
          onPress={() => mutation.mutate()}
          pending={mutation.isPending}
          disabled={!dirty}
        />
      ) : null}
    </View>
  )
}

function ManualQrTab({
  storeId,
  currency,
  accounts,
  canEdit,
}: {
  storeId: string
  currency: Currency
  accounts: StoreQrAccountDto[]
  canEdit: boolean
}) {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token } = useSession()
  const [editing, setEditing] = useState<StoreQrAccountDto | 'new' | null>(null)

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      settingsApi.patchQrAccount(token!, storeId, id, { active }),
    onSuccess: () => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['qr-accounts', storeId] })
    },
    onError: (err) => {
      triggerHaptic('error')
      Alert.alert('Update failed', err instanceof Error ? err.message : 'Please try again.')
    },
  })

  return (
    <View style={{ gap: 24 }}>
      {canEdit && accounts.length > 0 ? (
        <NativeButton
          label="Add Bank QR Account"
          testID="add-qr-account"
          variant="secondary"
          onPress={() => {
            triggerHaptic('light')
            setEditing('new')
          }}
        />
      ) : null}

      {accounts.length === 0 ? (
        <GroupedSection
          header="Manual Bank QR Accounts"
          footer="Buyers scan these QR codes and upload payment slips for review.">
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
              <AppIcon name="qrcode" fallbackText="QR" color={theme.accent} size={30} />
            </View>
            <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700', textAlign: 'center' }}>
              No bank QR accounts yet
            </Text>
            <Text
              style={{
                color: theme.muted,
                fontSize: 14,
                lineHeight: 20,
                textAlign: 'center',
                maxWidth: 280,
              }}>
              {canEdit
                ? 'Add your bank QR code so buyers can pay by transfer and upload a slip.'
                : 'No bank QR accounts have been configured for this store.'}
            </Text>
            {canEdit ? (
              <View style={{ alignSelf: 'stretch', marginTop: 4 }}>
                <NativeButton
                  label="Add Bank QR Account"
                  testID="add-qr-account"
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
        <GroupedSection
          header="Manual Bank QR Accounts"
          footer="QR images stay dark on a white background even in dark mode so phones can scan them.">
          {accounts.map((account, idx) => (
            <View key={account.id}>
              {idx > 0 ? <GroupedDivider inset={80} /> : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  triggerHaptic('light')
                  setEditing(account)
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  gap: 12,
                  opacity: pressed ? 0.72 : 1,
                })}>
                <View
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: 8,
                    padding: 4,
                  }}>
                  <Image
                    source={mediaSource(account.qrImageUrl, token)}
                    contentFit="contain"
                    style={{ width: 46, height: 46 }}
                    accessibilityLabel={`${account.bankName} QR code`}
                  />
                </View>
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
                      {account.bankName}
                    </Text>
                    <StatusChip label={account.currency} tone="gray" />
                    {account.isDefault ? <StatusChip label="Default" tone="blue" /> : null}
                  </View>
                  <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }} numberOfLines={1}>
                    {account.accountName}
                    {account.accountNumberMasked ? ` · ${account.accountNumberMasked}` : ''}
                  </Text>
                </View>
                <Host matchContents>
                  <Switch
                    value={account.active}
                    disabled={!canEdit || toggleActiveMutation.isPending}
                    onValueChange={(next) =>
                      toggleActiveMutation.mutate({ id: account.id, active: next })
                    }
                  />
                </Host>
              </Pressable>
            </View>
          ))}
        </GroupedSection>
      )}

      <QrAccountModal
        storeId={storeId}
        defaultCurrency={currency}
        account={editing}
        canEdit={canEdit}
        onClose={() => setEditing(null)}
      />
    </View>
  )
}

function QrAccountModal({
  storeId,
  defaultCurrency,
  account,
  canEdit,
  onClose,
}: {
  storeId: string
  defaultCurrency: Currency
  account: StoreQrAccountDto | 'new' | null
  canEdit: boolean
  onClose: () => void
}) {
  if (!account) return null
  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}>
      <QrAccountModalBody
        key={account === 'new' ? 'new' : account.id}
        storeId={storeId}
        defaultCurrency={defaultCurrency}
        account={account === 'new' ? null : account}
        canEdit={canEdit}
        onClose={onClose}
      />
    </Modal>
  )
}

function QrAccountModalBody({
  storeId,
  defaultCurrency,
  account,
  canEdit,
  onClose,
}: {
  storeId: string
  defaultCurrency: Currency
  account: StoreQrAccountDto | null
  canEdit: boolean
  onClose: () => void
}) {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token } = useSession()

  const [bankName, setBankName] = useState(account?.bankName ?? '')
  const [accountName, setAccountName] = useState(account?.accountName ?? '')
  const [accountNumber, setAccountNumber] = useState(account?.accountNumberMasked ?? '')
  const [currency, setCurrency] = useState<Currency>(account?.currency ?? defaultCurrency)
  const [qrImageUrl, setQrImageUrl] = useState(account?.qrImageUrl ?? '')
  const [instructions, setInstructions] = useState(account?.instructions ?? '')
  const [isDefault, setIsDefault] = useState(account?.isDefault ?? false)
  const [active, setActive] = useState(account?.active ?? true)
  const [error, setError] = useState<string | null>(null)

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        bankName: bankName.trim(),
        accountName: accountName.trim(),
        accountNumberMasked: accountNumber.trim() || null,
        currency,
        qrImageUrl: qrImageUrl.trim(),
        instructions: instructions.trim(),
        isDefault,
        active,
        sortOrder: account?.sortOrder ?? 0,
      }
      const parsed = createStoreQrAccountBodySchema.safeParse(payload)
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? 'Check bank QR details and try again.')
      }
      return account
        ? settingsApi.patchQrAccount(token!, storeId, account.id, parsed.data)
        : settingsApi.createQrAccount(token!, storeId, parsed.data)
    },
    onSuccess: () => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['qr-accounts', storeId] })
      onClose()
    },
    onError: (err) => {
      triggerHaptic('error')
      setError(err instanceof Error ? err.message : 'Could not save QR account.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => settingsApi.deleteQrAccount(token!, storeId, account!.id),
    onSuccess: () => {
      triggerHaptic('success')
      void queryClient.invalidateQueries({ queryKey: ['qr-accounts', storeId] })
      onClose()
    },
    onError: (err) => {
      triggerHaptic('error')
      setError(err instanceof Error ? err.message : 'Could not delete QR account.')
    },
  })

  const confirmDelete = () => {
    if (!account) return
    Alert.alert(
      `Remove ${account.bankName}?`,
      'This bank QR account will be archived and hidden from checkout.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => deleteMutation.mutate() },
      ]
    )
  }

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
        <Text style={{ color: theme.text, fontSize: 17, fontWeight: '600' }}>
          {account ? (canEdit ? 'Edit Bank QR' : 'Bank QR Details') : 'New Bank QR'}
        </Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 24 }}>
        {qrImageUrl.trim().length > 0 ? (
          <View style={{ alignItems: 'center' }}>
            <View
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 16,
                padding: 14,
              }}>
              <Image
                source={mediaSource(qrImageUrl.trim(), token)}
                contentFit="contain"
                style={{ width: 200, height: 200 }}
                accessibilityLabel="QR code preview"
              />
            </View>
          </View>
        ) : null}

        <GroupedSection
          header="Bank Account"
          footer={
            error ??
            'Upload new QR images from the HangBong web dashboard, or paste an https:// or /media/ image URL.'
          }
          footerTone={error ? 'error' : 'muted'}>
          <GroupedInputRow
            label="Bank"
            value={bankName}
            editable={canEdit}
            onChangeText={(val) => {
              setBankName(val)
              setError(null)
            }}
            placeholder="ABA Bank"
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Holder"
            value={accountName}
            editable={canEdit}
            onChangeText={(val) => {
              setAccountName(val)
              setError(null)
            }}
            placeholder="Account name"
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Number"
            value={accountNumber}
            editable={canEdit}
            onChangeText={(val) => {
              setAccountNumber(val)
              setError(null)
            }}
            placeholder="000 123 456"
            keyboardType="numbers-and-punctuation"
          />
          <GroupedDivider />
          <View style={{ padding: 12 }}>
            <NativeSegmented<Currency>
              options={[
                { value: 'USD', label: 'USD ($)' },
                { value: 'KHR', label: 'KHR (៛)' },
              ]}
              value={currency}
              onChange={(next) => {
                if (!canEdit) return
                setCurrency(next)
                setError(null)
              }}
            />
          </View>
          <GroupedDivider />
          <GroupedInputRow
            label="QR URL"
            value={qrImageUrl}
            editable={canEdit}
            onChangeText={(val) => {
              setQrImageUrl(val)
              setError(null)
            }}
            placeholder="https://... or /media/..."
            autoCapitalize="none"
            autoCorrect={false}
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Notes"
            value={instructions}
            editable={canEdit}
            onChangeText={setInstructions}
            placeholder="Optional transfer instructions"
          />
        </GroupedSection>

        <GroupedSection header="Visibility">
          <SwitchRow
            title="Active"
            subtitle="Show at checkout"
            value={active}
            disabled={!canEdit}
            onValueChange={setActive}
          />
          <GroupedDivider />
          <SwitchRow
            title="Default"
            subtitle={`Preferred for ${currency} orders`}
            value={isDefault}
            disabled={!canEdit}
            onValueChange={setIsDefault}
          />
        </GroupedSection>

        {canEdit ? (
          <View style={{ gap: 10 }}>
            <NativeButton
              label={account ? 'Save Changes' : 'Add Bank QR'}
              onPress={() => saveMutation.mutate()}
              pending={saveMutation.isPending}
              disabled={
                bankName.trim().length === 0 ||
                accountName.trim().length === 0 ||
                qrImageUrl.trim().length === 0
              }
            />
            {account ? (
              <NativeButton
                label="Remove Bank QR"
                variant="danger"
                onPress={confirmDelete}
                pending={deleteMutation.isPending}
              />
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function SwitchRow({
  title,
  subtitle,
  icon,
  iconColor,
  iconFallback,
  value,
  disabled,
  onValueChange,
}: {
  title: string
  subtitle?: string
  icon?: SFSymbol
  iconColor?: string
  iconFallback?: string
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
      {icon && iconColor ? (
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            borderCurve: 'continuous',
            backgroundColor: iconColor,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <AppIcon
            name={icon}
            color="#ffffff"
            size={16}
            fallbackText={iconFallback ?? ''}
          />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ color: theme.text, fontSize: 16, lineHeight: 22 }} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Host matchContents>
        <Switch value={value} disabled={disabled} onValueChange={onValueChange} />
      </Host>
    </View>
  )
}

function ListRow({
  title,
  subtitle,
  icon,
  iconColor,
  iconFallback,
  onPress,
  showChevron,
}: {
  title: string
  subtitle?: string
  icon?: SFSymbol
  iconColor?: string
  iconFallback?: string
  onPress?: () => void
  showChevron?: boolean
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 12,
        gap: 12,
        opacity: pressed ? 0.65 : 1,
      })}>
      {icon && iconColor ? (
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            borderCurve: 'continuous',
            backgroundColor: iconColor,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <AppIcon
            name={icon}
            color="#ffffff"
            size={16}
            fallbackText={iconFallback ?? ''}
          />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ color: theme.text, fontSize: 16, lineHeight: 22 }} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {showChevron ? (
        <AppIcon name="chevron.right" fallbackText=">" color={theme.muted} size={13} />
      ) : null}
    </Pressable>
  )
}
