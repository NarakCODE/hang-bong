"use client"

import * as React from "react"
import {
  DEFAULT_USD_TO_KHR_RATE,
  type PaywayEnvironment,
  type PaywayMethod,
} from "@hangbong/contracts"

import { Checkbox } from "@workspace/ui/components/ui/checkbox"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { Switch } from "@workspace/ui/components/ui/switch"
import { toast } from "@workspace/ui/components/ui/toast"
import { DashboardInlineError } from "@/components/dashboard/dashboard-skeletons"
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_DROPDOWN_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { runServerAction, useQueryStatus, useStorePaywayConfig } from "@/hooks"
import { useSerializedAutoSave } from "@/hooks/use-auto-save"
import { impersonationCall } from "@/hooks/use-server-call"
import { upsertStorePaywayConfig } from "@/lib/api/finance"

const PAYWAY_METHOD_OPTIONS: ReadonlyArray<{
  value: PaywayMethod
  label: string
}> = [
  { value: "khqr", label: "KHQR" },
  { value: "abapay", label: "ABA PAY" },
  { value: "cards", label: "Cards" },
  { value: "cod", label: "Cash on delivery" },
  { value: "wallet", label: "Store wallet" },
]

export function SettingsPaywaySection({
  storeId,
  impersonationSessionId,
  readOnly = false,
}: {
  storeId: string
  impersonationSessionId?: string
  readOnly?: boolean
}) {
  const paywayQuery = useStorePaywayConfig(storeId, {
    enabled: Boolean(storeId),
    impersonationSessionId,
  })
  const status = useQueryStatus(paywayQuery)
  const config = paywayQuery.data

  const [environment, setEnvironment] =
    React.useState<PaywayEnvironment>("sandbox")
  const [merchantId, setMerchantId] = React.useState("")
  const [apiKey, setApiKey] = React.useState("")
  const [enabledMethods, setEnabledMethods] = React.useState<PaywayMethod[]>([
    "khqr",
    "abapay",
    "cod",
  ])
  const [usdToKhrRate, setUsdToKhrRate] = React.useState(
    String(DEFAULT_USD_TO_KHR_RATE)
  )
  const [allowDeposits, setAllowDeposits] = React.useState(false)
  const [defaultDepositPercent, setDefaultDepositPercent] = React.useState("30")
  const [rateError, setRateError] = React.useState<string | null>(null)
  const [depositError, setDepositError] = React.useState<string | null>(null)
  const syncedVersionRef = React.useRef<string | null>(null)
  const lastAttemptedKeyRef = React.useRef<string | null>(null)
  const prevSyncedConfigRef = React.useRef<{
    environment: PaywayEnvironment
    enabledMethods: PaywayMethod[]
    usdToKhrRate: string
    allowDeposits: boolean
    defaultDepositPercent: string
  } | null>(null)
  const latestSecretSnapshotRef = React.useRef<{
    environment: PaywayEnvironment
    merchantId: string
    apiKey: string
    enabledMethods: PaywayMethod[]
    usdToKhrRate: string
    allowDeposits: boolean
    defaultDepositPercent: string
  } | null>(null)
  const autoSave = useSerializedAutoSave(550)

  React.useEffect(() => {
    if (!config) return
    const versionKey = `${config.storeId}:${config.updatedAt}`
    if (syncedVersionRef.current === versionKey) return
    syncedVersionRef.current = versionKey
    const nextMethods: PaywayMethod[] =
      config.enabledMethods.length > 0
        ? config.enabledMethods
        : ["khqr", "abapay", "cod"]
    const nextRate = String(config.usdToKhrRate)
    const nextDeposit = String(config.defaultDepositPercent)
    const prevSynced = prevSyncedConfigRef.current
    const serverKey = JSON.stringify({
      environment: config.environment,
      enabledMethods: nextMethods,
      usdToKhrRate: config.usdToKhrRate,
      allowDeposits: config.allowDeposits,
      defaultDepositPercent: config.allowDeposits ? config.defaultDepositPercent : 30,
    })
    prevSyncedConfigRef.current = {
      environment: config.environment,
      enabledMethods: nextMethods,
      usdToKhrRate: nextRate,
      allowDeposits: config.allowDeposits,
      defaultDepositPercent: nextDeposit,
    }
    if (!prevSynced) {
      lastAttemptedKeyRef.current = serverKey
    }
    setEnvironment((prev) =>
      !prevSynced || prev === prevSynced.environment ? config.environment : prev
    )
    setEnabledMethods((prev) =>
      !prevSynced ||
      JSON.stringify(prev) === JSON.stringify(prevSynced.enabledMethods)
        ? nextMethods
        : prev
    )
    setUsdToKhrRate((prev) =>
      !prevSynced || prev === prevSynced.usdToKhrRate ? nextRate : prev
    )
    setAllowDeposits((prev) =>
      !prevSynced || prev === prevSynced.allowDeposits
        ? config.allowDeposits
        : prev
    )
    setDefaultDepositPercent((prev) =>
      !prevSynced || prev === prevSynced.defaultDepositPercent ? nextDeposit : prev
    )
  }, [config])

  const parsedRate = Number.parseInt(usdToKhrRate.trim(), 10)
  const previewRate =
    Number.isFinite(parsedRate) && parsedRate >= 100
      ? parsedRate
      : DEFAULT_USD_TO_KHR_RATE

  const commitPayway = React.useCallback(
    async (
      snapshot: {
        environment: PaywayEnvironment
        merchantId: string
        apiKey: string
        enabledMethods: PaywayMethod[]
        usdToKhrRate: string
        allowDeposits: boolean
        defaultDepositPercent: string
      },
      options?: { notifyCredentials?: boolean; strictValidationToast?: boolean }
    ) => {
      if (!storeId || readOnly) return
      if (snapshot.enabledMethods.length === 0) {
        if (options?.strictValidationToast) {
          toast.warning({ heading: "Select at least one payment method" })
        }
        return
      }
      const rateNum = Number.parseInt(snapshot.usdToKhrRate.trim(), 10)
      if (!Number.isFinite(rateNum) || rateNum < 100 || rateNum > 100_000) {
        setRateError("Enter 100 to 100,000 KHR.")
        if (options?.strictValidationToast) {
          toast.warning({
            heading: "Exchange rate must be between 100 and 100,000 KHR",
          })
        }
        return
      }
      setRateError(null)

      const depositNum = Number.parseInt(
        snapshot.defaultDepositPercent.trim(),
        10
      )
      if (
        snapshot.allowDeposits &&
        (!Number.isFinite(depositNum) || depositNum < 1 || depositNum > 99)
      ) {
        setDepositError("Enter 1% to 99%.")
        if (options?.strictValidationToast) {
          toast.warning({
            heading: "Default deposit percentage must be between 1 and 99",
          })
        }
        return
      }
      setDepositError(null)

      const submittedMerchantId = snapshot.merchantId.trim()
      const submittedApiKey = snapshot.apiKey.trim()
      const hasSecrets = Boolean(submittedMerchantId || submittedApiKey)
      const nonSecretKey = JSON.stringify({
        environment: snapshot.environment,
        enabledMethods: snapshot.enabledMethods,
        usdToKhrRate: rateNum,
        allowDeposits: snapshot.allowDeposits,
        defaultDepositPercent: snapshot.allowDeposits ? depositNum : 30,
      })
      if (!hasSecrets && nonSecretKey === lastAttemptedKeyRef.current) {
        return
      }

      const prevAttemptedKey = lastAttemptedKeyRef.current
      lastAttemptedKeyRef.current = nonSecretKey
      const result = await runServerAction(() =>
        upsertStorePaywayConfig(
          storeId,
          {
            environment: snapshot.environment,
            merchantId: submittedMerchantId || undefined,
            apiKey: submittedApiKey || undefined,
            enabledMethods: snapshot.enabledMethods,
            usdToKhrRate: rateNum,
            allowDeposits: snapshot.allowDeposits,
            defaultDepositPercent: snapshot.allowDeposits ? depositNum : 30,
          },
          impersonationCall(impersonationSessionId)
        )
      )
      if (!result.ok) {
        lastAttemptedKeyRef.current = prevAttemptedKey
        toast.warning({ heading: result.message })
        return
      }
      if (submittedMerchantId) {
        setMerchantId((prev) =>
          prev.trim() === submittedMerchantId ? "" : prev
        )
      }
      if (submittedApiKey) {
        setApiKey((prev) => (prev.trim() === submittedApiKey ? "" : prev))
      }
      syncedVersionRef.current = null
      await paywayQuery.refresh()
      if (hasSecrets && options?.notifyCredentials !== false) {
        toast.success({ heading: "ABA PayWay credentials saved" })
      }
    },
    [impersonationSessionId, paywayQuery, readOnly, storeId]
  )

  const commitPaywayRef = React.useRef(commitPayway)
  const flushAutoSaveRef = React.useRef(autoSave.flush)

  React.useEffect(() => {
    commitPaywayRef.current = commitPayway
    flushAutoSaveRef.current = autoSave.flush
  }, [autoSave.flush, commitPayway])

  React.useEffect(() => {
    latestSecretSnapshotRef.current =
      merchantId.trim() || apiKey.trim()
        ? {
            environment,
            merchantId,
            apiKey,
            enabledMethods,
            usdToKhrRate,
            allowDeposits,
            defaultDepositPercent,
          }
        : null
  }, [
    allowDeposits,
    apiKey,
    defaultDepositPercent,
    enabledMethods,
    environment,
    merchantId,
    usdToKhrRate,
  ])

  React.useEffect(() => {
    return () => {
      const pendingSecrets = latestSecretSnapshotRef.current
      if (pendingSecrets) {
        latestSecretSnapshotRef.current = null
        flushAutoSaveRef.current(() =>
          commitPaywayRef.current(pendingSecrets, { notifyCredentials: true })
        )
      }
    }
  }, [])

  const buildNonSecretSnapshot = (
    overrides?: Partial<{
      environment: PaywayEnvironment
      enabledMethods: PaywayMethod[]
      usdToKhrRate: string
      allowDeposits: boolean
      defaultDepositPercent: string
    }>
  ) => ({
    environment: overrides?.environment ?? environment,
    merchantId: "",
    apiKey: "",
    enabledMethods: overrides?.enabledMethods ?? enabledMethods,
    usdToKhrRate: overrides?.usdToKhrRate ?? usdToKhrRate,
    allowDeposits: overrides?.allowDeposits ?? allowDeposits,
    defaultDepositPercent:
      overrides?.defaultDepositPercent ?? defaultDepositPercent,
  })

  const buildFullSnapshot = () => ({
    environment,
    merchantId,
    apiKey,
    enabledMethods,
    usdToKhrRate,
    allowDeposits,
    defaultDepositPercent,
  })

  const toggleMethod = (method: PaywayMethod, checked: boolean) => {
    const nextMethods = checked
      ? enabledMethods.includes(method)
        ? enabledMethods
        : [...enabledMethods, method]
      : enabledMethods.filter((item) => item !== method)
    if (nextMethods.length === 0) {
      toast.warning({ heading: "At least one payment method must stay enabled" })
      return
    }
    setEnabledMethods(nextMethods)
    autoSave.flush(() =>
      commitPayway(buildNonSecretSnapshot({ enabledMethods: nextMethods }), {
        strictValidationToast: true,
      })
    )
  }

  const fieldClass = SETTINGS_CONTROL_CLASS
  const busy = readOnly || status.loading

  return (
    <div className="flex flex-col gap-8">
      {status.error ? (
        <DashboardInlineError
          message={status.error}
          onRetry={() => void status.retry()}
          retrying={status.refreshing}
        />
      ) : null}

      <SettingsGroup
        title="ABA PayWay"
        footer="Credentials save automatically when you leave the field, stay encrypted at rest, and are never shown again. Leave Merchant ID or API key blank to keep the saved secret."
      >
        <SettingsRow
          title="Environment"
          description="Use Sandbox with test credentials before going live."
          action={
            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                size="small"
                aria-label="ABA PayWay environment"
                className={SETTINGS_DROPDOWN_CLASS}
                disabled={busy}
              >
                {environment === "production" ? "Production" : "Sandbox"}
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={180}>
                <Dropdown.RadioGroup
                  value={environment}
                  onValueChange={(next) => {
                    const nextEnv = next as PaywayEnvironment
                    setEnvironment(nextEnv)
                    autoSave.flush(() =>
                      commitPayway(
                        buildNonSecretSnapshot({ environment: nextEnv }),
                        { strictValidationToast: true }
                      )
                    )
                  }}
                >
                  <Dropdown.RadioItem value="sandbox">Sandbox</Dropdown.RadioItem>
                  <Dropdown.RadioItem value="production">
                    Production
                  </Dropdown.RadioItem>
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>
          }
        />

        <SettingsRow
          title="Merchant ID"
          htmlFor="settings-payway-merchant-id"
          description={
            config?.hasMerchantId
              ? config.merchantIdMask
                ? `Saved as ${config.merchantIdMask}. Leave blank to keep it.`
                : "A merchant ID is already saved. Leave blank to keep it."
              : "From the ABA PayWay merchant portal."
          }
          action={
            <Input
              id="settings-payway-merchant-id"
              aria-label="Merchant ID"
              placeholder={
                config?.hasMerchantId
                  ? "Leave blank to keep the saved ID"
                  : "Merchant ID"
              }
              value={merchantId}
              disabled={busy}
              onChange={(event) => setMerchantId(event.target.value)}
              onBlur={() => {
                if (merchantId.trim()) {
                  latestSecretSnapshotRef.current = null
                  autoSave.flush(() =>
                    commitPayway(buildFullSnapshot(), { notifyCredentials: true })
                  )
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && merchantId.trim()) {
                  event.preventDefault()
                  latestSecretSnapshotRef.current = null
                  autoSave.flush(() =>
                    commitPayway(buildFullSnapshot(), { notifyCredentials: true })
                  )
                }
              }}
              inputClassName="font-mono"
              className={fieldClass}
            />
          }
        />

        <SettingsRow
          title="API key"
          htmlFor="settings-payway-api-key"
          description={
            config?.hasApiKey
              ? "An API key is already saved. Leave blank to keep it."
              : "Stored encrypted. It is not shown again after you save."
          }
          action={
            <Input
              id="settings-payway-api-key"
              aria-label="API key"
              type="password"
              placeholder={
                config?.hasApiKey
                  ? "Leave blank to keep the saved key"
                  : "API key"
              }
              value={apiKey}
              disabled={busy}
              onChange={(event) => setApiKey(event.target.value)}
              onBlur={() => {
                if (apiKey.trim()) {
                  latestSecretSnapshotRef.current = null
                  autoSave.flush(() =>
                    commitPayway(buildFullSnapshot(), { notifyCredentials: true })
                  )
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && apiKey.trim()) {
                  event.preventDefault()
                  latestSecretSnapshotRef.current = null
                  autoSave.flush(() =>
                    commitPayway(buildFullSnapshot(), { notifyCredentials: true })
                  )
                }
              }}
              inputClassName="font-mono"
              className={fieldClass}
            />
          }
        />

        <SettingsRow
          title="Payment methods"
          description="Shoppers only see the methods you leave on."
          align="start"
          action={
            <div className="flex w-full flex-col gap-1.5 sm:w-72">
              {PAYWAY_METHOD_OPTIONS.map((method) => (
                <Checkbox
                  key={method.value}
                  checked={enabledMethods.includes(method.value)}
                  disabled={busy}
                  onCheckedChange={(checked) =>
                    toggleMethod(method.value, checked === true)
                  }
                >
                  {method.label}
                </Checkbox>
              ))}
            </div>
          }
        />

        <SettingsRow
          title="USD to KHR rate"
          htmlFor="settings-payway-fx-rate"
          description={
            <span className="tabular-nums">
              $1.00 = {previewRate.toLocaleString("en-US")}៛. Used when a
              shopper pays in KHR.
            </span>
          }
          action={
            <Input
              id="settings-payway-fx-rate"
              aria-label="USD to KHR exchange rate"
              type="number"
              min={100}
              max={100000}
              step={50}
              value={usdToKhrRate}
              disabled={busy}
              onChange={(event) => {
                const nextRate = event.target.value
                if (rateError) setRateError(null)
                setUsdToKhrRate(nextRate)
                autoSave.schedule(() =>
                  commitPayway(buildNonSecretSnapshot({ usdToKhrRate: nextRate }))
                )
              }}
              onBlur={() =>
                autoSave.flush(() => commitPayway(buildNonSecretSnapshot()))
              }
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  autoSave.flush(() => commitPayway(buildNonSecretSnapshot()))
                }
              }}
              inputClassName="font-mono tabular-nums"
              error={Boolean(rateError)}
              errorMessage={rateError ?? undefined}
              className={fieldClass}
            />
          }
        />

        <SettingsRow
          title="Partial deposits"
          description="Let shoppers pay part of the order now and the rest later."
          action={
            <Switch
              aria-label="Allow partial deposits"
              checked={allowDeposits}
              disabled={busy}
              onCheckedChange={(checked) => {
                setAllowDeposits(checked)
                if (!checked) setDepositError(null)
                autoSave.flush(() =>
                  commitPayway(buildNonSecretSnapshot({ allowDeposits: checked }), {
                    strictValidationToast: true,
                  })
                )
              }}
            />
          }
        />

        {allowDeposits ? (
          <SettingsRow
            title="Default deposit"
            htmlFor="settings-payway-deposit-percent"
            description="Between 1% and 99% of the order total."
            action={
              <Input
                id="settings-payway-deposit-percent"
                aria-label="Default deposit percentage"
                type="number"
                min={1}
                max={99}
                value={defaultDepositPercent}
                disabled={busy}
                onChange={(event) => {
                  const nextPercent = event.target.value
                  if (depositError) setDepositError(null)
                  setDefaultDepositPercent(nextPercent)
                  autoSave.schedule(() =>
                    commitPayway(
                      buildNonSecretSnapshot({
                        defaultDepositPercent: nextPercent,
                      })
                    )
                  )
                }}
                onBlur={() =>
                  autoSave.flush(() => commitPayway(buildNonSecretSnapshot()))
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    autoSave.flush(() => commitPayway(buildNonSecretSnapshot()))
                  }
                }}
                inputClassName="font-mono tabular-nums"
                error={Boolean(depositError)}
                errorMessage={depositError ?? undefined}
                className={fieldClass}
              />
            }
          />
        ) : null}
      </SettingsGroup>
    </div>
  )
}
