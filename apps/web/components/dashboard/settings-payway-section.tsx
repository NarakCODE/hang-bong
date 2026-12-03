"use client"

import * as React from "react"
import {
  DEFAULT_USD_TO_KHR_RATE,
  type PaywayEnvironment,
  type PaywayMethod,
} from "@hangbong/contracts"

import { Button } from "@workspace/ui/components/ui/button"
import { Checkbox } from "@workspace/ui/components/ui/checkbox"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { Switch } from "@workspace/ui/components/ui/switch"
import { toast } from "@workspace/ui/components/ui/toast"
import { DashboardInlineError } from "@/components/dashboard/dashboard-skeletons"
import { SettingsGroup, SettingsRow } from "@/components/dashboard/settings-group"
import { runServerAction, useQueryStatus, useServerQuery } from "@/hooks"
import { impersonationCall } from "@/hooks/use-server-call"
import {
  getStorePaywayConfig,
  upsertStorePaywayConfig,
} from "@/lib/api/finance"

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
  const paywayQuery = useServerQuery({
    key: `payway-config:${storeId}:${impersonationSessionId ?? ""}`,
    enabled: Boolean(storeId),
    query: () =>
      getStorePaywayConfig(
        storeId,
        impersonationCall(impersonationSessionId)
      ),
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
  const [saving, setSaving] = React.useState(false)
  const savingRef = React.useRef(false)
  const syncedVersionRef = React.useRef<string | null>(null)

  React.useEffect(() => {
    if (!config) return
    const versionKey = `${config.storeId}:${config.updatedAt}`
    if (syncedVersionRef.current === versionKey) return
    syncedVersionRef.current = versionKey
    setEnvironment(config.environment)
    setEnabledMethods(
      config.enabledMethods.length > 0
        ? config.enabledMethods
        : ["khqr", "abapay", "cod"]
    )
    setUsdToKhrRate(String(config.usdToKhrRate))
    setAllowDeposits(config.allowDeposits)
    setDefaultDepositPercent(String(config.defaultDepositPercent))
  }, [config])

  const parsedRate = Number.parseInt(usdToKhrRate.trim(), 10)
  const previewRate =
    Number.isFinite(parsedRate) && parsedRate >= 100
      ? parsedRate
      : DEFAULT_USD_TO_KHR_RATE

  const toggleMethod = (method: PaywayMethod, checked: boolean) => {
    setEnabledMethods((prev) => {
      if (checked) {
        return prev.includes(method) ? prev : [...prev, method]
      }
      return prev.filter((item) => item !== method)
    })
  }

  const handleSavePayway = async () => {
    if (savingRef.current || !storeId || readOnly) return
    if (enabledMethods.length === 0) {
      toast.warning({ heading: "Select at least one payment method" })
      return
    }
    const rateNum = Number.parseInt(usdToKhrRate.trim(), 10)
    if (!Number.isFinite(rateNum) || rateNum < 100 || rateNum > 100_000) {
      toast.warning({
        heading: "Exchange rate must be between 100 and 100,000 KHR",
      })
      return
    }
    const depositNum = Number.parseInt(defaultDepositPercent.trim(), 10)
    if (
      allowDeposits &&
      (!Number.isFinite(depositNum) || depositNum < 1 || depositNum > 99)
    ) {
      toast.warning({
        heading: "Default deposit percentage must be between 1 and 99",
      })
      return
    }

    savingRef.current = true
    setSaving(true)
    try {
      const result = await runServerAction(() =>
        upsertStorePaywayConfig(
          storeId,
          {
            environment,
            merchantId: merchantId.trim() || undefined,
            apiKey: apiKey.trim() || undefined,
            enabledMethods,
            usdToKhrRate: rateNum,
            allowDeposits,
            defaultDepositPercent: allowDeposits ? depositNum : 30,
          },
          impersonationCall(impersonationSessionId)
        )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      setMerchantId("")
      setApiKey("")
      syncedVersionRef.current = null
      await paywayQuery.refresh()
      toast.success({ heading: "ABA PayWay settings saved" })
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const fieldClass = "w-full sm:w-72"
  const busy = readOnly || status.loading

  return (
    <div className="flex flex-col gap-3">
      {status.error ? (
        <DashboardInlineError
          message={status.error}
          onRetry={() => void status.retry()}
          retrying={status.refreshing}
        />
      ) : null}

      <SettingsGroup
        title="ABA PayWay"
        footer="Credentials are encrypted at rest and never shown again after saving. Leave Merchant ID or API key blank to keep the saved secret."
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
                className="w-full min-w-28 justify-between sm:w-40"
                disabled={busy}
              >
                {environment === "production" ? "Production" : "Sandbox"}
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={160}>
                <Dropdown.RadioGroup
                  value={environment}
                  onValueChange={(next) =>
                    setEnvironment(next as PaywayEnvironment)
                  }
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
              onChange={(event) => setUsdToKhrRate(event.target.value)}
              inputClassName="font-mono tabular-nums"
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
              onCheckedChange={setAllowDeposits}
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
                onChange={(event) =>
                  setDefaultDepositPercent(event.target.value)
                }
                inputClassName="font-mono tabular-nums"
                className={fieldClass}
              />
            }
          />
        ) : null}

        <div className="flex justify-end py-4">
          <Button
            type="button"
            mode="secondary"
            size="small"
            iconStart="check"
            loading={{ isLoading: saving }}
            disabled={busy || saving}
            onClick={() => void handleSavePayway()}
          >
            Save PayWay settings
          </Button>
        </div>
      </SettingsGroup>
    </div>
  )
}
