import {
  formatMinor,
  hasStorePermission,
  type Currency,
  type SettlementSummaryRow,
} from '@hangbong/contracts'
import { useMutation, useQuery } from '@tanstack/react-query'
import { router, Stack } from 'expo-router'
import { useMemo, useState } from 'react'
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  Text,
  useColorScheme,
  View,
} from 'react-native'

import {
  AppIcon,
  GroupedDivider,
  GroupedSection,
  triggerHaptic,
} from '@/components/auth-ui'
import { NativeButton } from '@/components/native-button'
import { NativeSegmented } from '@/components/native-segmented'
import { StateView, StatusChip } from '@/components/ui'
import { paymentMethodLabel } from '@/lib/format'
import { dateRangeForDays, financeApi } from '@/lib/growth-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

type FinanceTab = 'summary' | 'settlements' | 'config'
type RangeDays = 7 | 30 | 90

function formatCompactDateRange(from: string, to: string): string {
  const start = new Date(`${from}T00:00:00Z`)
  const end = new Date(`${to}T00:00:00Z`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return `${from} – ${to}`
  }
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear()
  const fmtStart = start.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  })
  const fmtEnd = end.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  })
  return `${fmtStart} – ${fmtEnd}`
}

export default function FinanceScreen() {
  const theme = useTheme()
  const { token, store } = useSession()
  const [tab, setTab] = useState<FinanceTab>('summary')
  const [days, setDays] = useState<RangeDays>(30)
  const [methodFilter, setMethodFilter] = useState<string | undefined>(undefined)
  const [refreshing, setRefreshing] = useState(false)

  const canView = store ? hasStorePermission(store.role, 'finance:view') : false
  const canExport = store ? hasStorePermission(store.role, 'finance:export') : false
  const canEditPayments = store ? hasStorePermission(store.role, 'settings:payment') : false

  const range = useMemo(() => dateRangeForDays(days), [days])

  const reconciliationQuery = useQuery({
    queryKey: ['finance', 'reconciliation', store?.id, range.from, range.to],
    enabled: Boolean(store && canView),
    queryFn: ({ signal }) => financeApi.reconciliation(store!.id, token, range, signal),
  })

  const configQuery = useQuery({
    queryKey: ['finance', 'payway-config', store?.id],
    enabled: Boolean(store && canView),
    queryFn: ({ signal }) => financeApi.paywayConfig(store!.id, token, signal),
  })

  const exportMutation = useMutation({
    mutationFn: () => financeApi.exportCsv(store!.id, token, range),
    onSuccess: async ({ filename, csv }) => {
      triggerHaptic('success')
      await Share.share({
        title: filename,
        message: csv,
      })
    },
    onError: (error) => {
      triggerHaptic('error')
      Alert.alert('Export failed', error.message)
    },
  })

  const data = reconciliationQuery.data
  const rows = useMemo(() => data?.rows ?? [], [data])

  const methodTotals = useMemo(() => {
    const map = new Map<
      string,
      {
        paymentMethod: string
        currency: Currency
        grossMinor: number
        refundMinor: number
        netMinor: number
        txCount: number
      }
    >()
    for (const row of rows) {
      const key = `${row.paymentMethod}:${row.currency}`
      const existing = map.get(key) ?? {
        paymentMethod: row.paymentMethod,
        currency: row.currency,
        grossMinor: 0,
        refundMinor: 0,
        netMinor: 0,
        txCount: 0,
      }
      existing.grossMinor += row.grossMinor
      existing.refundMinor += row.refundMinor
      existing.netMinor += row.netMinor
      existing.txCount += row.txCount
      map.set(key, existing)
    }
    return Array.from(map.values()).sort((a, b) => b.netMinor - a.netMinor)
  }, [rows])

  const availableMethods = useMemo(
    () => Array.from(new Set(rows.map((r) => r.paymentMethod))),
    [rows]
  )

  const filteredRows = useMemo(
    () => (methodFilter ? rows.filter((r) => r.paymentMethod === methodFilter) : rows),
    [rows, methodFilter]
  )

  if (!store) {
    return (
      <>
        <Stack.Screen options={{ title: 'Finance' }} />
        <StateView
          title="No store selected"
          message="Create or select a store to view financial reconciliation."
          action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
        />
      </>
    )
  }

  if (!canView) {
    return (
      <>
        <Stack.Screen options={{ title: 'Finance' }} />
        <StateView
          title="Access restricted"
          message="Your role does not include permission to view store finances."
        />
      </>
    )
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Finance',
          headerLargeTitle: true,
          headerTransparent: process.env.EXPO_OS === 'ios',
          headerRight:
            process.env.EXPO_OS === 'ios' || !canExport
              ? undefined
              : () => (
                  <Pressable
                    accessibilityRole="button"
                    disabled={exportMutation.isPending}
                    onPress={() => exportMutation.mutate()}
                    style={({ pressed }) => ({
                      paddingHorizontal: 8,
                      opacity: pressed || exportMutation.isPending ? 0.5 : 1,
                    })}>
                    <Text style={{ color: theme.accent, fontSize: 15, fontWeight: '600' }}>
                      Export
                    </Text>
                  </Pressable>
                ),
        }}
      />
      {process.env.EXPO_OS === 'ios' && canExport ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            icon="square.and.arrow.up"
            disabled={exportMutation.isPending}
            onPress={() => {
              triggerHaptic('light')
              exportMutation.mutate()
            }}
          />
        </Stack.Toolbar>
      ) : null}

      <ScrollView
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 48 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true)
              await Promise.all([reconciliationQuery.refetch(), configQuery.refetch()])
              setRefreshing(false)
            }}
          />
        }>
        <View style={{ gap: 12 }}>
          <NativeSegmented
            options={[
              { value: 'summary', label: 'Summary' },
              { value: 'settlements', label: 'Settlements' },
              { value: 'config', label: 'PayWay' },
            ]}
            value={tab}
            onChange={(next) => {
              triggerHaptic('light')
              setTab(next)
            }}
          />

          {tab !== 'config' ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                {([7, 30, 90] as RangeDays[]).map((option) => {
                  const active = days === option
                  return (
                    <Pressable
                      key={option}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        triggerHaptic('light')
                        setDays(option)
                        setMethodFilter(undefined)
                      }}
                      style={({ pressed }) => ({
                        minHeight: 34,
                        justifyContent: 'center',
                        paddingHorizontal: 14,
                        borderRadius: 999,
                        backgroundColor: active ? theme.accent : theme.card,
                        opacity: pressed ? 0.7 : 1,
                      })}>
                      <Text
                        style={{
                          color: active ? theme.onAccent : theme.text,
                          fontSize: 13,
                          fontWeight: '600',
                          fontVariant: ['tabular-nums'],
                        }}>
                        {option}D
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
              <Text
                numberOfLines={1}
                style={{
                  flexShrink: 1,
                  textAlign: 'right',
                  color: theme.muted,
                  fontSize: 12,
                  fontWeight: '500',
                  fontVariant: ['tabular-nums'],
                }}>
                {formatCompactDateRange(range.from, range.to)}
              </Text>
            </View>
          ) : null}
        </View>

        {tab === 'config' ? (
          <PayWayConfigView
            loading={configQuery.isLoading}
            error={configQuery.error}
            onRetry={() => void configQuery.refetch()}
            config={configQuery.data}
            canEdit={canEditPayments}
          />
        ) : reconciliationQuery.isLoading ? (
          <StateView loading />
        ) : reconciliationQuery.error ? (
          <StateView
            title="Could not load finance data"
            message={reconciliationQuery.error.message}
            action={{ label: 'Retry', onPress: () => void reconciliationQuery.refetch() }}
          />
        ) : data && tab === 'summary' ? (
          <View style={{ gap: 24 }}>
            <View style={{ gap: 16 }}>
              <CurrencyKpiCard currency="USD" totals={data.totalsByCurrency.USD} />
              <CurrencyKpiCard currency="KHR" totals={data.totalsByCurrency.KHR} />
            </View>

            <GroupedSection
              header="By Payment Method"
              footer="Showing settled revenue and refunds from store payment reconciliation. Separate expense logging is not yet exposed by the API.">
              {methodTotals.length === 0 ? (
                <View
                  style={{
                    paddingVertical: 24,
                    paddingHorizontal: 16,
                    alignItems: 'center',
                    gap: 8,
                  }}>
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 14,
                      borderCurve: 'continuous',
                      backgroundColor: theme.tones.blue.bg,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <AppIcon
                      name="creditcard.fill"
                      fallbackText="$"
                      color={theme.tones.blue.fg}
                      size={20}
                    />
                  </View>
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600' }}>
                    No settled transactions
                  </Text>
                  <Text
                    style={{
                      color: theme.muted,
                      fontSize: 13,
                      lineHeight: 19,
                      textAlign: 'center',
                    }}>
                    Payments settled in {formatCompactDateRange(range.from, range.to)} will appear
                    by method here.
                  </Text>
                </View>
              ) : (
                methodTotals.map((item, idx) => (
                  <View key={`${item.paymentMethod}-${item.currency}`}>
                    {idx > 0 ? <GroupedDivider /> : null}
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingHorizontal: 16,
                        paddingVertical: 12,
                        gap: 12,
                      }}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600' }}>
                          {paymentMethodLabel(item.paymentMethod)}
                        </Text>
                        <Text
                          style={{
                            color: theme.muted,
                            fontSize: 12,
                            lineHeight: item.currency === 'KHR' ? 22 : 18,
                            fontVariant: ['tabular-nums'],
                          }}>
                          {item.currency} · {item.txCount} {item.txCount === 1 ? 'tx' : 'txs'} ·
                          Refunds {formatMinor(item.refundMinor, item.currency)}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        <Text
                          style={{
                            color: theme.text,
                            fontSize: 16,
                            lineHeight: item.currency === 'KHR' ? 28 : 22,
                            fontWeight: '700',
                            fontVariant: ['tabular-nums'],
                            textAlign: 'right',
                          }}>
                          {formatMinor(item.netMinor, item.currency)}
                        </Text>
                        <Text
                          style={{
                            color: theme.muted,
                            fontSize: 12,
                            lineHeight: item.currency === 'KHR' ? 22 : 18,
                            fontVariant: ['tabular-nums'],
                            textAlign: 'right',
                          }}>
                          Gross {formatMinor(item.grossMinor, item.currency)}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))
              )}
            </GroupedSection>
          </View>
        ) : data && tab === 'settlements' ? (
          <View style={{ gap: 14 }}>
            {availableMethods.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setMethodFilter(undefined)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: !methodFilter ? theme.accent : theme.card,
                  }}>
                  <Text
                    style={{
                      color: !methodFilter ? theme.onAccent : theme.text,
                      fontSize: 13,
                      fontWeight: '600',
                    }}>
                    All Methods
                  </Text>
                </Pressable>
                {availableMethods.map((method) => {
                  const active = methodFilter === method
                  return (
                    <Pressable
                      key={method}
                      accessibilityRole="button"
                      onPress={() => setMethodFilter((prev) => (prev === method ? undefined : method))}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderRadius: 999,
                        backgroundColor: active ? theme.accent : theme.card,
                      }}>
                      <Text
                        style={{
                          color: active ? theme.onAccent : theme.text,
                          fontSize: 13,
                          fontWeight: '600',
                        }}>
                        {paymentMethodLabel(method)}
                      </Text>
                    </Pressable>
                  )
                })}
              </ScrollView>
            ) : null}

            <GroupedSection header={`Daily Settlements (${filteredRows.length})`}>
              {filteredRows.length === 0 ? (
                <View
                  style={{
                    paddingVertical: 24,
                    paddingHorizontal: 16,
                    alignItems: 'center',
                    gap: 8,
                  }}>
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 14,
                      borderCurve: 'continuous',
                      backgroundColor: theme.tones.gray.bg,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <AppIcon
                      name="calendar.badge.clock"
                      fallbackText="0"
                      color={theme.tones.gray.fg}
                      size={20}
                    />
                  </View>
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600' }}>
                    No daily settlements
                  </Text>
                  <Text
                    style={{
                      color: theme.muted,
                      fontSize: 13,
                      lineHeight: 19,
                      textAlign: 'center',
                    }}>
                    No daily settlement rows found for this selection.
                  </Text>
                </View>
              ) : (
                filteredRows.map((row: SettlementSummaryRow, idx) => (
                  <View key={`${row.settlementDate}-${row.paymentMethod}-${row.currency}-${idx}`}>
                    {idx > 0 ? <GroupedDivider /> : null}
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingHorizontal: 16,
                        paddingVertical: 12,
                        gap: 12,
                      }}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={{
                            color: theme.text,
                            fontSize: 15,
                            fontWeight: '600',
                            fontVariant: ['tabular-nums'],
                          }}>
                          {row.settlementDate}
                        </Text>
                        <Text
                          style={{
                            color: theme.muted,
                            fontSize: 12,
                            fontVariant: ['tabular-nums'],
                          }}>
                          {paymentMethodLabel(row.paymentMethod)} · {row.txCount}{' '}
                          {row.txCount === 1 ? 'tx' : 'txs'}
                        </Text>
                      </View>

                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        <Text
                          style={{
                            color: theme.text,
                            fontSize: 15,
                            lineHeight: row.currency === 'KHR' ? 26 : 21,
                            fontWeight: '700',
                            fontVariant: ['tabular-nums'],
                            textAlign: 'right',
                          }}>
                          {formatMinor(row.netMinor, row.currency)}
                        </Text>
                        <Text
                          style={{
                            color: row.refundMinor > 0 ? theme.systemRed : theme.muted,
                            fontSize: 11,
                            lineHeight: row.currency === 'KHR' ? 20 : 16,
                            fontVariant: ['tabular-nums'],
                            textAlign: 'right',
                          }}>
                          Gross {formatMinor(row.grossMinor, row.currency)}
                          {row.refundMinor > 0
                            ? ` · -${formatMinor(row.refundMinor, row.currency)}`
                            : ''}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))
              )}
            </GroupedSection>
          </View>
        ) : null}
      </ScrollView>
    </>
  )
}

function CurrencyKpiCard({
  currency,
  totals,
}: {
  currency: Currency
  totals: { grossMinor: number; refundMinor: number; netMinor: number; txCount: number }
}) {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const isUsd = currency === 'USD'
  const badgeTone = isUsd ? theme.tones.blue : theme.tones.amber

  return (
    <View
      style={{
        backgroundColor: theme.card,
        borderRadius: 20,
        borderCurve: 'continuous',
        padding: 20,
        gap: 16,
        boxShadow: isDark
          ? undefined
          : isUsd
            ? '0 6px 20px rgba(0, 122, 255, 0.08)'
            : '0 6px 20px rgba(161, 92, 0, 0.07)',
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              borderCurve: 'continuous',
              backgroundColor: badgeTone.bg,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <AppIcon
              name={isUsd ? 'dollarsign.circle.fill' : 'banknote.fill'}
              fallbackText={isUsd ? '$' : '៛'}
              color={badgeTone.fg}
              size={20}
            />
          </View>
          <View style={{ gap: 2, flex: 1 }}>
            <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 17, fontWeight: '500' }}>
              {currency} Net Settlement
            </Text>
            <Text
              style={{
                color: theme.text,
                fontSize: 32,
                lineHeight: currency === 'KHR' ? 56 : 40,
                paddingVertical: 2,
                fontWeight: '700',
                fontVariant: ['tabular-nums'],
              }}>
              {formatMinor(totals.netMinor, currency)}
            </Text>
          </View>
        </View>
        <StatusChip
          label={`${totals.txCount} ${totals.txCount === 1 ? 'tx' : 'txs'}`}
          tone={totals.txCount > 0 ? 'green' : 'gray'}
        />
      </View>

      <View
        style={{
          flexDirection: 'row',
          gap: 12,
          paddingTop: 14,
          borderTopWidth: 0.5,
          borderTopColor: theme.border,
        }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 16 }}>Gross Sales</Text>
          <Text
            style={{
              color: totals.grossMinor > 0 ? theme.systemGreen : theme.text,
              fontSize: 17,
              lineHeight: currency === 'KHR' ? 30 : 24,
              paddingVertical: 1,
              fontWeight: '700',
              fontVariant: ['tabular-nums'],
            }}>
            {formatMinor(totals.grossMinor, currency)}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 2, alignItems: 'flex-end' }}>
          <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 16 }}>Refunds</Text>
          <Text
            style={{
              color: totals.refundMinor > 0 ? theme.systemRed : theme.muted,
              fontSize: 17,
              lineHeight: currency === 'KHR' ? 30 : 24,
              paddingVertical: 1,
              fontWeight: '700',
              fontVariant: ['tabular-nums'],
              textAlign: 'right',
            }}>
            {formatMinor(totals.refundMinor, currency)}
          </Text>
        </View>
      </View>
    </View>
  )
}

function PayWayConfigView({
  loading,
  error,
  onRetry,
  config,
  canEdit,
}: {
  loading: boolean
  error: Error | null
  onRetry: () => void
  config: Awaited<ReturnType<typeof financeApi.paywayConfig>> | undefined
  canEdit: boolean
}) {
  const theme = useTheme()
  if (loading) return <StateView loading />
  if (error || !config) {
    return (
      <StateView
        title="Could not load payment config"
        message={error?.message ?? 'Try again shortly.'}
        action={{ label: 'Retry', onPress: onRetry }}
      />
    )
  }

  return (
    <View style={{ gap: 20 }}>
      <GroupedSection header="ABA PayWay Status">
        <InfoRow label="Status">
          <StatusChip
            label={config.configured ? 'Configured' : 'Not Configured'}
            tone={config.configured ? 'green' : 'amber'}
          />
        </InfoRow>
        <GroupedDivider />
        <InfoRow label="Environment" value={config.environment === 'production' ? 'Production' : 'Sandbox'} />
        <GroupedDivider />
        <InfoRow label="Merchant ID" value={config.merchantIdMask ?? 'Not set'} mono />
        <GroupedDivider />
        <InfoRow
          label="Exchange Rate"
          value={`$1 = ${config.usdToKhrRate.toLocaleString('en-US')}៛`}
          mono
        />
        <GroupedDivider />
        <InfoRow
          label="Deposits"
          value={config.allowDeposits ? `On (${config.defaultDepositPercent}%)` : 'Off'}
        />
      </GroupedSection>

      <GroupedSection header="Enabled Methods">
        <View style={{ padding: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {config.enabledMethods.length === 0 ? (
            <Text style={{ color: theme.muted, fontSize: 14 }}>No methods enabled.</Text>
          ) : (
            config.enabledMethods.map((method) => (
              <StatusChip key={method} label={paymentMethodLabel(method)} tone="blue" />
            ))
          )}
        </View>
      </GroupedSection>

      {canEdit ? (
        <NativeButton
          label="Manage Payment Settings"
          variant="secondary"
          onPress={() => {
            triggerHaptic('light')
            router.push('/settings/payments')
          }}
        />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 }}>
          <AppIcon name="lock.fill" fallbackText="i" color={theme.muted} size={13} />
          <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18, flex: 1 }}>
            Only store owners can change payment gateway credentials.
          </Text>
        </View>
      )}
    </View>
  )
}

function InfoRow({
  label,
  value,
  mono,
  children,
}: {
  label: string
  value?: string
  mono?: boolean
  children?: React.ReactNode
}) {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: 46,
        paddingHorizontal: 16,
        gap: 12,
      }}>
      <Text style={{ color: theme.text, fontSize: 15 }}>{label}</Text>
      {children ?? (
        <Text
          style={{
            color: theme.muted,
            fontSize: 15,
            lineHeight: 26,
            paddingVertical: 4,
            fontVariant: mono ? ['tabular-nums'] : undefined,
            textAlign: 'right',
          }}>
          {value}
        </Text>
      )}
    </View>
  )
}
