import { FieldGroup, Host, ListItem, RNHostView, Text as UIText } from '@expo/ui'
import { formatMinor, hasStorePermission, type StoreSubscriptionStatus } from '@hangbong/contracts'
import { useQuery } from '@tanstack/react-query'
import { router, Stack } from 'expo-router'
import { type SFSymbol } from 'expo-symbols'
import { Text, View } from 'react-native'

import { AppIcon } from '@/components/auth-ui'

import { StateView, StatusChip } from '@/components/ui'
import { settingsApi } from '@/lib/settings-api'
import { useSession } from '@/lib/session'
import type { Tone } from '@/lib/theme'
import { useTheme } from '@/lib/theme'

function subStatusMeta(status: StoreSubscriptionStatus): { label: string; tone: Tone } {
  switch (status) {
    case 'active':
      return { label: 'Active', tone: 'green' }
    case 'trialing':
      return { label: 'Trial', tone: 'blue' }
    case 'past_due':
      return { label: 'Past Due', tone: 'amber' }
    case 'expired':
      return { label: 'Expired', tone: 'red' }
    case 'cancelled':
      return { label: 'Cancelled', tone: 'gray' }
  }
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Never'
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function SettingsIconBadge({
  name,
  color,
  fallback,
}: {
  name: SFSymbol
  color: string
  fallback: string
}) {
  return (
    <View
      style={{
        width: 30,
        height: 30,
        borderRadius: 8,
        borderCurve: 'continuous',
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <AppIcon name={name} color="#ffffff" size={17} fallbackText={fallback} />
    </View>
  )
}

function UsageProgressBar({ used, max }: { used: number; max: number }) {
  const theme = useTheme()
  const ratio = max > 0 ? Math.min(1, Math.max(0, used / max)) : 0
  const fillColor =
    ratio >= 1 ? theme.systemRed : ratio >= 0.8 ? theme.systemOrange : theme.accent

  return (
    <View style={{ alignItems: 'flex-end', gap: 6 }}>
      <Text
        style={{
          color: ratio >= 1 ? theme.systemRed : theme.text,
          fontSize: 17,
          fontWeight: '700',
          fontVariant: ['tabular-nums'],
        }}>
        {used} / {max}
      </Text>
      <View
        style={{
          width: 96,
          height: 6,
          borderRadius: 999,
          backgroundColor: theme.chip,
          overflow: 'hidden',
        }}>
        <View
          style={{
            height: '100%',
            width: `${Math.round(ratio * 100)}%`,
            borderRadius: 999,
            backgroundColor: fillColor,
          }}
        />
      </View>
    </View>
  )
}

function usageCaption(used: number, max: number): string {
  if (max <= 0) return `${used} active`
  const pct = Math.min(100, Math.round((used / max) * 100))
  return pct >= 100 ? 'Limit reached' : `${pct}% used`
}

export default function BillingSettingsScreen() {
  const theme = useTheme()
  const { token, store } = useSession()
  const canViewBilling = Boolean(store && hasStorePermission(store.role, 'settings:billing'))

  const billingQuery = useQuery({
    queryKey: ['billing-overview', store?.id],
    enabled: Boolean(token && store?.id && canViewBilling),
    queryFn: () => settingsApi.getBillingOverview(token!, store!.id),
  })

  if (!store) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Plan & Billing' }} />
        <StateView
          title="No store selected"
          message="Create or select a store to view its subscription plan."
          action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
        />
      </View>
    )
  }

  if (!canViewBilling) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Plan & Billing' }} />
        <StateView
          title="Owner access required"
          message="Only the store owner can view subscription billing and usage limits."
        />
      </View>
    )
  }

  if (billingQuery.isPending) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Plan & Billing' }} />
        <StateView loading title="Loading plan & billing..." />
      </View>
    )
  }

  if (billingQuery.error || !billingQuery.data) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Plan & Billing' }} />
        <StateView
          title="Could not load billing"
          message={
            billingQuery.error instanceof Error ? billingQuery.error.message : 'Please try again.'
          }
          action={{ label: 'Retry', onPress: () => void billingQuery.refetch() }}
        />
      </View>
    )
  }

  const data = billingQuery.data
  const status = subStatusMeta(data.subscription.status)
  const currentPlan = data.plans.find((plan) => plan.code === data.subscription.planCode)
  const maxProducts = data.entitlement.maxProducts
  const maxStaff = currentPlan?.maxStaff ?? 0
  const maxStores = currentPlan?.maxStores ?? 0
  const cycleLabel = data.subscription.billingCycle === 'yearly' ? 'Yearly' : 'Monthly'
  const khqrLabel = data.entitlement.khqrTier === 'tier2' ? 'Dynamic KHQR' : 'Static KHQR'

  return (
    <>
      <Stack.Screen options={{ title: 'Plan & Billing' }} />
      <Host style={{ flex: 1 }}>
        <FieldGroup>
          <FieldGroup.Section title="Current Plan">
            <ListItem
              leading={
                <RNHostView matchContents>
                  <SettingsIconBadge name="creditcard.fill" color="#007aff" fallback="$" />
                </RNHostView>
              }
              supportingText={`${cycleLabel} · ${khqrLabel}`}
              trailing={
                <RNHostView matchContents>
                  <StatusChip label={status.label} tone={status.tone} />
                </RNHostView>
              }>
              {currentPlan?.name ?? data.subscription.planCode.toUpperCase()}
            </ListItem>
            <ListItem
              trailing={
                <UIText textStyle={{ color: theme.muted, fontSize: 15 }}>
                  {formatDate(data.subscription.currentPeriodStart)}
                </UIText>
              }>
              Started
            </ListItem>
            <ListItem
              supportingText={
                data.subscription.daysRemaining !== null
                  ? `${data.subscription.daysRemaining}d remaining`
                  : undefined
              }
              trailing={
                <UIText
                  textStyle={{
                    color: data.subscription.isExpiringSoon ? theme.systemOrange : theme.muted,
                    fontSize: 15,
                  }}>
                  {formatDate(data.subscription.currentPeriodEnd)}
                </UIText>
              }>
              {data.subscription.status === 'trialing' ? 'Trial Ends' : 'Expires'}
            </ListItem>
            {data.subscription.graceEndsAt ? (
              <ListItem
                trailing={
                  <UIText textStyle={{ color: theme.systemOrange, fontSize: 15 }}>
                    {formatDate(data.subscription.graceEndsAt)}
                  </UIText>
                }>
                Grace Ends
              </ListItem>
            ) : null}
            <FieldGroup.SectionFooter>
              <UIText>
                Upgrades and slip verification are managed on the web dashboard. No automatic
                charges are made in the app.
              </UIText>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="Usage Limits">
            <ListItem
              leading={
                <RNHostView matchContents>
                  <SettingsIconBadge name="shippingbox.fill" color="#5856d6" fallback="P" />
                </RNHostView>
              }
              supportingText={usageCaption(data.usage.productsCount, maxProducts)}
              trailing={
                <RNHostView matchContents>
                  <UsageProgressBar used={data.usage.productsCount} max={maxProducts} />
                </RNHostView>
              }>
              Products
            </ListItem>
            <ListItem
              leading={
                <RNHostView matchContents>
                  <SettingsIconBadge name="person.2.fill" color="#34c759" fallback="S" />
                </RNHostView>
              }
              supportingText={usageCaption(data.usage.staffCount, maxStaff)}
              trailing={
                maxStaff > 0 ? (
                  <RNHostView matchContents>
                    <UsageProgressBar used={data.usage.staffCount} max={maxStaff} />
                  </RNHostView>
                ) : (
                  <UIText textStyle={{ color: theme.text, fontSize: 17, fontWeight: '700' }}>
                    {String(data.usage.staffCount)}
                  </UIText>
                )
              }>
              Staff
            </ListItem>
            <ListItem
              leading={
                <RNHostView matchContents>
                  <SettingsIconBadge name="storefront.fill" color="#ff9500" fallback="M" />
                </RNHostView>
              }
              supportingText={usageCaption(data.usage.storesCount, maxStores)}
              trailing={
                maxStores > 0 ? (
                  <RNHostView matchContents>
                    <UsageProgressBar used={data.usage.storesCount} max={maxStores} />
                  </RNHostView>
                ) : (
                  <UIText textStyle={{ color: theme.text, fontSize: 17, fontWeight: '700' }}>
                    {String(data.usage.storesCount)}
                  </UIText>
                )
              }>
              Stores
            </ListItem>
          </FieldGroup.Section>

          {data.pendingUpgradeRequest ? (
            <FieldGroup.Section title="Pending Request">
              <ListItem
                leading={
                  <RNHostView matchContents>
                    <SettingsIconBadge name="clock.fill" color="#ff9500" fallback="!" />
                  </RNHostView>
                }
                supportingText={`${data.pendingUpgradeRequest.billingCycle} · ${data.pendingUpgradeRequest.contact}`}>
                {`Upgrade to ${data.pendingUpgradeRequest.planCode.toUpperCase()}`}
              </ListItem>
            </FieldGroup.Section>
          ) : null}

          <FieldGroup.Section title="Available Plans">
            {data.plans.map((plan) => {
              const isCurrent = plan.code === data.subscription.planCode
              const priceLabel =
                plan.monthlyPriceUsdMinor === 0
                  ? 'Free'
                  : `${formatMinor(plan.monthlyPriceUsdMinor, 'USD')}/mo`
              return (
                <ListItem
                  key={plan.code}
                  supportingText={`${plan.maxProducts} products · ${plan.maxStaff} staff`}
                  trailing={
                    <RNHostView matchContents>
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <Text
                          style={{
                            color: theme.text,
                            fontSize: 16,
                            fontWeight: '700',
                            fontVariant: ['tabular-nums'],
                          }}>
                          {priceLabel}
                        </Text>
                        {isCurrent ? <StatusChip label="Current" tone="green" /> : null}
                      </View>
                    </RNHostView>
                  }>
                  {plan.name}
                </ListItem>
              )
            })}
            <FieldGroup.SectionFooter>
              <UIText>{`Reference rate: 1 USD = ${data.usdToKhrRate.toLocaleString('en-US')}៛`}</UIText>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          {data.invoices.length > 0 ? (
            <FieldGroup.Section title="Recent Invoices">
              {data.invoices.slice(0, 5).map((invoice) => {
                const invTone: Tone =
                  invoice.status === 'paid'
                    ? 'green'
                    : invoice.status === 'awaiting_verification'
                      ? 'amber'
                      : invoice.status === 'rejected'
                        ? 'red'
                        : 'gray'
                return (
                  <ListItem
                    key={invoice.id}
                    leading={
                      <RNHostView matchContents>
                        <AppIcon
                          name="doc.text.fill"
                          size={18}
                          color={theme.muted}
                          fallbackText="Inv"
                        />
                      </RNHostView>
                    }
                    supportingText={`${invoice.planName} · ${formatDate(invoice.createdAt)}`}
                    trailing={
                      <RNHostView matchContents>
                        <View style={{ alignItems: 'flex-end', gap: 4 }}>
                          <Text
                            style={{
                              color: theme.text,
                              fontSize: 16,
                              fontWeight: '700',
                              fontVariant: ['tabular-nums'],
                            }}>
                            {formatMinor(invoice.amountMinor, invoice.currency)}
                          </Text>
                          <StatusChip label={invoice.status.replaceAll('_', ' ')} tone={invTone} />
                        </View>
                      </RNHostView>
                    }>
                    {invoice.invoiceNumber}
                  </ListItem>
                )
              })}
            </FieldGroup.Section>
          ) : null}
        </FieldGroup>
      </Host>
    </>
  )
}
