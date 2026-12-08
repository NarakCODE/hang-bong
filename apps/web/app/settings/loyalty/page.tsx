"use client"

import * as React from "react"
import { CheckmarkCircle01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { Switch } from "@workspace/ui/components/ui/switch"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  SETTINGS_CONTROL_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { hasStorePermission } from "@/lib/hangbong-types"
import type { StoreLoyaltyConfig } from "@/lib/static-mvp-helpers"

const DEFAULT_LOYALTY_CONFIG: StoreLoyaltyConfig = {
  enabled: false,
  earnPointsPerUsd: 10,
  redeemMinorPerPoint: 1,
  vipSpendThresholdMinor: 25000,
  cashbackPercent: 3,
}

export default function SettingsLoyaltyPage() {
  const { role, locale } = useHangBong()
  const [loyaltyConfig, setLoyaltyConfig] = React.useState<StoreLoyaltyConfig>(
    DEFAULT_LOYALTY_CONFIG
  )
  const isKm = locale === "km"
  const canEdit =
    hasStorePermission(role, "catalog:edit") ||
    hasStorePermission(role, "settings:payment")

  const [enabled, setEnabled] = React.useState(loyaltyConfig.enabled)
  const [earnPoints, setEarnPoints] = React.useState(
    String(loyaltyConfig.earnPointsPerUsd)
  )
  const [redeemMinor, setRedeemMinor] = React.useState(
    String(loyaltyConfig.redeemMinorPerPoint)
  )
  const [vipThresholdUsd, setVipThresholdUsd] = React.useState(
    (loyaltyConfig.vipSpendThresholdMinor / 100).toFixed(2)
  )
  const [cashbackPct, setCashbackPct] = React.useState(
    String(loyaltyConfig.cashbackPercent)
  )

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault()
    if (!canEdit) return
    const parsedEarn = Math.max(0, Number.parseInt(earnPoints, 10) || 0)
    const parsedRedeem = Math.max(0, Number.parseInt(redeemMinor, 10) || 0)
    const parsedVipUsd = Number.parseFloat(vipThresholdUsd)
    const vipSpendThresholdMinor = Number.isFinite(parsedVipUsd)
      ? Math.max(0, Math.round(parsedVipUsd * 100))
      : loyaltyConfig.vipSpendThresholdMinor
    const cashbackPercent = Math.min(
      50,
      Math.max(0, Number.parseFloat(cashbackPct) || 0)
    )

    setLoyaltyConfig((prev) => ({
      ...prev,
      enabled,
      earnPointsPerUsd: parsedEarn,
      redeemMinorPerPoint: parsedRedeem,
      vipSpendThresholdMinor,
      cashbackPercent,
    }))
    toast.success({
      heading: isKm ? "បានរក្សាទុកច្បាប់ភក្ដីភាព" : "Loyalty rules updated",
    })
  }

  return (
    <form id="settings-loyalty" onSubmit={handleSave} className="flex flex-col gap-6">
      <SettingsGroup>
        <SettingsRow
          title={isKm ? "បើកកម្មវិធីភក្ដីភាព" : "Enable loyalty program"}
          htmlFor="settings-loyalty-enabled"
          description={
            isKm
              ? "ផ្តល់ពិន្ទុដល់អតិថិជនពេលបញ្ជាទិញបានបង់ប្រាក់។"
              : "Award points automatically when orders are paid."
          }
          action={
            <Switch
              id="settings-loyalty-enabled"
              aria-label="Enable loyalty program"
              checked={enabled}
              disabled={!canEdit}
              onCheckedChange={setEnabled}
            />
          }
        />

        <SettingsRow
          title="Points per $1 spent"
          htmlFor="settings-loyalty-earn"
          description="Points earned per $1.00 spent."
          action={
            <Input
              id="settings-loyalty-earn"
              type="number"
              min={0}
              value={earnPoints}
              disabled={!canEdit}
              onChange={(event) => setEarnPoints(event.target.value)}
              inputClassName="tabular-nums"
              className={SETTINGS_CONTROL_CLASS}
            />
          }
        />

        <SettingsRow
          title="Point value (USD cents)"
          htmlFor="settings-loyalty-redeem"
          description="Credit value in cents per redeemed point."
          action={
            <Input
              id="settings-loyalty-redeem"
              type="number"
              min={0}
              value={redeemMinor}
              disabled={!canEdit}
              onChange={(event) => setRedeemMinor(event.target.value)}
              inputClassName="tabular-nums"
              className={SETTINGS_CONTROL_CLASS}
            />
          }
        />

        <SettingsRow
          title="VIP spend threshold (USD)"
          htmlFor="settings-loyalty-vip"
          description="Lifetime spend required for VIP status."
          action={
            <Input
              id="settings-loyalty-vip"
              type="number"
              min={0}
              step="0.01"
              value={vipThresholdUsd}
              disabled={!canEdit}
              onChange={(event) => setVipThresholdUsd(event.target.value)}
              inputClassName="tabular-nums"
              className={SETTINGS_CONTROL_CLASS}
            />
          }
        />

        <SettingsRow
          title="VIP cashback (%)"
          htmlFor="settings-loyalty-cashback"
          description="Cashback rate on VIP orders (0–50%)."
          action={
            <Input
              id="settings-loyalty-cashback"
              type="number"
              min={0}
              max={50}
              step="0.5"
              value={cashbackPct}
              disabled={!canEdit}
              onChange={(event) => setCashbackPct(event.target.value)}
              inputClassName="tabular-nums"
              className={SETTINGS_CONTROL_CLASS}
            />
          }
        />

        {canEdit ? (
          <div className="flex justify-end px-4 py-3.5 sm:px-5">
            <Button
              type="submit"
              mode="primary"
              size="small"
              iconStart={
                <HugeiconsIcon
                  icon={CheckmarkCircle01Icon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
            >
              {isKm ? "រក្សាទុកច្បាប់" : "Save loyalty rules"}
            </Button>
          </div>
        ) : null}
      </SettingsGroup>
    </form>
  )
}
