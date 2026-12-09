"use client"

import * as React from "react"
import type { Currency, DeliveryZoneDto } from "@hangbong/contracts"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { Switch } from "@workspace/ui/components/ui/switch"
import { toast } from "@workspace/ui/components/ui/toast"
import { DashboardInlineError } from "@/components/dashboard/dashboard-skeletons"
import { SettingsGroup, SettingsRow } from "@/components/dashboard/settings-group"
import { ZoneCoverageSelector } from "@/components/location/location-picker"
import {
  runServerAction,
  useDeliveryZones,
  useInvalidateDeliveryQueries,
  useQueryStatus,
} from "@/hooks"
import { impersonationCall } from "@/hooks/use-server-call"
import {
  createDeliveryZone,
  deleteDeliveryZone,
  updateDeliveryZone,
} from "@/lib/api/finance"
import { formatDeliveryZoneSummary } from "@/lib/finance-helpers"
import { HugeiconsIcon } from "@hugeicons/react";
import { EditIcon, Add01Icon, Delete02Icon } from "@hugeicons/core-free-icons";

function formatMinorInput(minor: number | null, currency: Currency): string {
  if (minor === null) return ""
  if (currency === "KHR") return String(minor)
  return (minor / 100).toFixed(2)
}

function parseMinorInput(raw: string, currency: Currency): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const num = Number(trimmed)
  if (!Number.isFinite(num) || num < 0) return Number.NaN
  return currency === "KHR" ? Math.round(num) : Math.round(num * 100)
}

export function SettingsDeliveryZonesSection({
  storeId,
  currency,
  impersonationSessionId,
  readOnly = false,
}: {
  storeId: string
  currency: Currency
  impersonationSessionId?: string
  readOnly?: boolean
}) {
  const zonesQuery = useDeliveryZones(storeId, {
    enabled: Boolean(storeId),
    impersonationSessionId,
  })
  const invalidateDelivery = useInvalidateDeliveryQueries(storeId, {
    impersonationSessionId,
  })
  const status = useQueryStatus(zonesQuery)
  const zones = zonesQuery.data ?? []

  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [editingZone, setEditingZone] = React.useState<DeliveryZoneDto | null>(
    null
  )
  const [name, setName] = React.useState("")
  const [nameKm, setNameKm] = React.useState("")
  const [feeInput, setFeeInput] = React.useState("")
  const [thresholdInput, setThresholdInput] = React.useState("")
  const [zoneActive, setZoneActive] = React.useState(true)
  const [coverageProvinceCodes, setCoverageProvinceCodes] = React.useState<string[]>([])
  const [coverageDistrictCodes, setCoverageDistrictCodes] = React.useState<string[]>([])
  const [coverageCommuneCodes, setCoverageCommuneCodes] = React.useState<string[]>([])
  const [savingZone, setSavingZone] = React.useState(false)
  const savingZoneRef = React.useRef(false)

  const [togglingZoneId, setTogglingZoneId] = React.useState<string | null>(
    null
  )
  const [deleteTarget, setDeleteTarget] =
    React.useState<DeliveryZoneDto | null>(null)
  const [deletingZone, setDeletingZone] = React.useState(false)
  const deletingZoneRef = React.useRef(false)

  const openCreateDialog = () => {
    setEditingZone(null)
    setName("")
    setNameKm("")
    setFeeInput(currency === "KHR" ? "6000" : "1.50")
    setThresholdInput("")
    setZoneActive(true)
    setCoverageProvinceCodes([])
    setCoverageDistrictCodes([])
    setCoverageCommuneCodes([])
    setDialogOpen(true)
  }

  const openEditDialog = (zone: DeliveryZoneDto) => {
    setEditingZone(zone)
    setName(zone.name)
    setNameKm(zone.nameKm)
    setFeeInput(formatMinorInput(zone.feeMinor, currency))
    setThresholdInput(formatMinorInput(zone.freeShippingThresholdMinor, currency))
    setZoneActive(zone.active)
    setCoverageProvinceCodes(zone.coverage?.provinceCodes ?? [])
    setCoverageDistrictCodes(zone.coverage?.districtCodes ?? [])
    setCoverageCommuneCodes(zone.coverage?.communeCodes ?? [])
    setDialogOpen(true)
  }

  const handleSaveZone = async (event: React.FormEvent) => {
    event.preventDefault()
    if (savingZoneRef.current || readOnly) return
    const trimmedName = name.trim()
    if (!trimmedName) {
      toast.warning({ heading: "Delivery zone name is required" })
      return
    }
    const feeMinor = parseMinorInput(feeInput, currency)
    if (feeMinor === null || !Number.isFinite(feeMinor) || feeMinor < 0) {
      toast.warning({ heading: "Enter a valid non-negative delivery fee" })
      return
    }
    const thresholdMinor = parseMinorInput(thresholdInput, currency)
    if (thresholdMinor !== null && !Number.isFinite(thresholdMinor)) {
      toast.warning({
        heading: "Free shipping threshold must be a valid non-negative amount",
      })
      return
    }

    savingZoneRef.current = true
    setSavingZone(true)
    try {
      const hasCoverage =
        coverageProvinceCodes.length > 0 ||
        coverageDistrictCodes.length > 0 ||
        coverageCommuneCodes.length > 0
      const payload = {
        name: trimmedName,
        nameKm: nameKm.trim(),
        feeMinor,
        freeShippingThresholdMinor: thresholdMinor,
        coverage: hasCoverage
          ? {
              provinceCodes: coverageProvinceCodes,
              districtCodes: coverageDistrictCodes,
              communeCodes: coverageCommuneCodes,
            }
          : null,
        active: zoneActive,
      }
      const result = await runServerAction(() =>
        editingZone
          ? updateDeliveryZone(
              storeId,
              editingZone.id,
              payload,
              impersonationCall(impersonationSessionId)
            )
          : createDeliveryZone(
              storeId,
              payload,
              impersonationCall(impersonationSessionId)
            )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      setDialogOpen(false)
      await invalidateDelivery()
      toast.success({
        heading: editingZone ? "Delivery zone updated" : "Delivery zone added",
      })
    } finally {
      savingZoneRef.current = false
      setSavingZone(false)
    }
  }

  const handleToggleActive = async (zone: DeliveryZoneDto, next: boolean) => {
    if (togglingZoneId || readOnly) return
    setTogglingZoneId(zone.id)
    try {
      const result = await runServerAction(() =>
        updateDeliveryZone(
          storeId,
          zone.id,
          { active: next },
          impersonationCall(impersonationSessionId)
        )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      await invalidateDelivery()
    } finally {
      setTogglingZoneId(null)
    }
  }

  const handleConfirmDeleteZone = async () => {
    if (!deleteTarget || deletingZoneRef.current || readOnly) return
    deletingZoneRef.current = true
    setDeletingZone(true)
    try {
      const result = await runServerAction(() =>
        deleteDeliveryZone(
          storeId,
          deleteTarget.id,
          impersonationCall(impersonationSessionId)
        )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      setDeleteTarget(null)
      await invalidateDelivery()
      toast.success({ heading: "Delivery zone removed" })
    } finally {
      deletingZoneRef.current = false
      setDeletingZone(false)
    }
  }

  return (
    <>
      <SettingsGroup
        title="Delivery zones"
        action={
          !readOnly ? (
            <Button
              type="button"
              mode="secondary"
              size="small"
              iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
              disabled={status.loading}
              onClick={openCreateDialog}
            >
              Add delivery zone
            </Button>
          ) : undefined
        }
        footer="Customers or carrier rates can link to geographical zones. Orders above a zone's free-shipping threshold automatically waive the fee."
      >
        {status.error ? (
          <div className="px-4 py-4 sm:px-5">
            <DashboardInlineError
              message={status.error}
              onRetry={() => void status.retry()}
              retrying={status.refreshing}
            />
          </div>
        ) : null}

        {status.loading && zones.length === 0 ? (
          <SkeletonGroup
            label="Loading delivery zones"
            className="divide-y divide-border-gray"
          >
            {Array.from({ length: 2 }).map((_, index) => (
              <div
                key={index}
                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-5 sm:py-4"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <SkeletonText variant="text-body-small-medium" width={index === 0 ? "152px" : "128px"} />
                  <SkeletonText variant="text-body-mini-regular" width={index === 0 ? "220px" : "184px"} />
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Skeleton width="36px" height="20px" className="rounded-full" />
                  <Skeleton width="32px" height="32px" className="rounded-md" />
                </div>
              </div>
            ))}
          </SkeletonGroup>
        ) : zones.length === 0 ? (
          <div className="px-4 py-6 sm:px-5">
            <EmptyState
              size="section"
              icon="truck"
              title="No delivery zones yet"
              description="Add a zone such as central Phnom Penh, with a fee and an optional free-shipping threshold."
            />
          </div>
        ) : (
          zones.map((zone) => (
            <SettingsRow
              key={zone.id}
              title={zone.name}
              description={
                <>
                  {zone.nameKm ? (
                    <span className="leading-relaxed">{zone.nameKm}. </span>
                  ) : null}
                  <span className="tabular-nums">
                    {formatDeliveryZoneSummary(zone, currency)}
                  </span>
                  {zone.coverage &&
                  zone.coverage.provinceCodes.length +
                    zone.coverage.districtCodes.length +
                    zone.coverage.communeCodes.length >
                    0 ? (
                    <span className="tabular-nums text-text-tertiary">
                      {` · ${
                        zone.coverage.provinceCodes.length +
                        zone.coverage.districtCodes.length +
                        zone.coverage.communeCodes.length
                      } mapped divisions`}
                    </span>
                  ) : null}
                </>
              }
              action={
                <>
                  <Switch
                    aria-label={`Toggle ${zone.name}`}
                    checked={zone.active}
                    isLoading={togglingZoneId === zone.id}
                    disabled={readOnly || togglingZoneId !== null}
                    onCheckedChange={(checked) =>
                      void handleToggleActive(zone, checked)
                    }
                  />
                  <Button
                    type="button"
                    mode="ghost"
                    size="micro"
                    aria-label={`Edit ${zone.name}`}
                    disabled={readOnly}
                    onClick={() => openEditDialog(zone)}
                  >
                    <HugeiconsIcon icon={EditIcon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    mode="ghost"
                    size="micro"
                    aria-label={`Delete ${zone.name}`}
                    disabled={readOnly}
                    className="text-red-emphasis"
                    onClick={() => setDeleteTarget(zone)}
                  >
                    <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                  </Button>
                </>
              }
            />
          ))
        )}
      </SettingsGroup>

      <Dialog
        open={dialogOpen}
        onOpenChange={(nextOpen) => {
          if (!savingZoneRef.current) setDialogOpen(nextOpen)
        }}
      >
        <Dialog.Content
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <Dialog.Header divider className="flex-row items-start justify-between">
            <div className="flex flex-col gap-1">
              <Dialog.Title className="text-title-mini-medium text-text-primary">
                {editingZone ? "Edit delivery zone" : "Add delivery zone"}
              </Dialog.Title>
              <Dialog.Description className="text-body-small-regular text-text-secondary">
                Set the delivery fee and optional free-shipping threshold in{" "}
                {currency}.
              </Dialog.Description>
            </div>
            <Dialog.CloseButton />
          </Dialog.Header>

          <form id="delivery-zone-form" onSubmit={(e) => void handleSaveZone(e)}>
            <Dialog.Body className="flex flex-col gap-4">
              <Input
                id="zone-name"
                label="Zone name"
                placeholder="Phnom Penh central"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                autoFocus
              />
              <Input
                id="zone-name-km"
                label="Khmer name"
                endLabel="Optional"
                placeholder="ភ្នំពេញកណ្តាល"
                value={nameKm}
                onChange={(event) => setNameKm(event.target.value)}
              />
              <Input
                id="zone-fee"
                label={`Delivery fee (${currency})`}
                type="number"
                step={currency === "KHR" ? "100" : "0.01"}
                min={0}
                placeholder={currency === "KHR" ? "6000" : "1.50"}
                value={feeInput}
                onChange={(event) => setFeeInput(event.target.value)}
                inputClassName="font-mono tabular-nums"
                required
              />
              <Input
                id="zone-free-threshold"
                label={`Free shipping over (${currency})`}
                endLabel="Optional"
                type="number"
                step={currency === "KHR" ? "100" : "0.01"}
                min={0}
                placeholder={currency === "KHR" ? "80000" : "25.00"}
                value={thresholdInput}
                onChange={(event) => setThresholdInput(event.target.value)}
                inputClassName="font-mono tabular-nums"
              />
              <ZoneCoverageSelector
                provinceCodes={coverageProvinceCodes}
                districtCodes={coverageDistrictCodes}
                communeCodes={coverageCommuneCodes}
                onChange={(next) => {
                  setCoverageProvinceCodes(next.provinceCodes)
                  setCoverageDistrictCodes(next.districtCodes)
                  setCoverageCommuneCodes(next.communeCodes)
                }}
                disabled={savingZone}
              />
              <div className="flex items-center justify-between gap-4 pt-1">
                <span className="text-body-small-medium text-text-primary">
                  Active at checkout
                </span>
                <Switch
                  aria-label="Active at checkout"
                  checked={zoneActive}
                  onCheckedChange={setZoneActive}
                />
              </div>
            </Dialog.Body>
          </form>

          <Dialog.Footer divider>
            <Button
              type="button"
              mode="ghost"
              disabled={savingZone}
              onClick={() => setDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="delivery-zone-form"
              mode="primary"
              iconStart="check"
              loading={{ isLoading: savingZone }}
            >
              {editingZone ? "Save zone" : "Add zone"}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(nextOpen) => {
          if (!deletingZoneRef.current && !nextOpen) setDeleteTarget(null)
        }}
        variant="destructive"
        isLoading={deletingZone}
        title={
          deleteTarget
            ? `Delete ${deleteTarget.name}?`
            : "Delete delivery zone?"
        }
        description="Removes this delivery zone from checkout. Existing orders retain their recorded fee."
        confirmText="Delete zone"
        cancelText="Cancel"
        onConfirm={() => void handleConfirmDeleteZone()}
      />
    </>
  )
}
