"use client"

import * as React from "react"
import type { Currency, DeliveryZoneDto } from "@hangbong/contracts"
import {
  RiAddLine,
  RiCheckLine,
  RiDeleteBinLine,
  RiPencilLine,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Input } from "@workspace/ui/components/base/input/input"
import { NumberInput } from "@workspace/ui/components/base/input/number-input"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { toast } from "@/lib/toast"
import { DashboardInlineError } from "@/components/dashboard/dashboard-skeletons"
import {
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { ZoneCoverageSelector } from "@/components/dashboard/zone-coverage-selector"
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
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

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
  const [coverageProvinceCodes, setCoverageProvinceCodes] = React.useState<
    string[]
  >([])
  const [coverageDistrictCodes, setCoverageDistrictCodes] = React.useState<
    string[]
  >([])
  const [coverageCommuneCodes, setCoverageCommuneCodes] = React.useState<
    string[]
  >([])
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
    setThresholdInput(
      formatMinorInput(zone.freeShippingThresholdMinor, currency)
    )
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
      toast.warning("Delivery zone name is required")
      return
    }
    const feeMinor = parseMinorInput(feeInput, currency)
    if (feeMinor === null || !Number.isFinite(feeMinor) || feeMinor < 0) {
      toast.warning("Enter a valid non-negative delivery fee")
      return
    }
    const thresholdMinor = parseMinorInput(thresholdInput, currency)
    if (thresholdMinor !== null && !Number.isFinite(thresholdMinor)) {
      toast.warning(
        "Free shipping threshold must be a valid non-negative amount"
      )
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
        toast.warning(result.message)
        return
      }
      setDialogOpen(false)
      await invalidateDelivery()
      toast.success(
        editingZone ? "Delivery zone updated" : "Delivery zone added"
      )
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
        toast.warning(result.message)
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
        toast.warning(result.message)
        return
      }
      setDeleteTarget(null)
      await invalidateDelivery()
      toast.success("Delivery zone removed")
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
              variant="secondary"
              size="small"
              leadingIcon={RiAddLine}
              type="button"
              disabled={status.loading}
              onClick={openCreateDialog}
            >
              Add zone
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
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading delivery zones"
            className="divide-y divide-separator-border"
          >
            {Array.from({ length: 2 }).map((_, index) => (
              <div
                key={index}
                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-5 sm:py-4"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: index === 0 ? "152px" : "128px" }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: index === 0 ? "220px" : "184px" }}
                  />
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Skeleton
                    className="rounded-full"
                    style={{ width: "36px", height: "20px" }}
                  />
                  <Skeleton
                    className="rounded-md"
                    style={{ width: "32px", height: "32px" }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : zones.length === 0 ? (
          <div className="px-4 py-6 sm:px-5">
            <EmptyState
              figure="no-files"
              size="section"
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
                    <span className="text-text-tertiary tabular-nums">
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
                    isSelected={zone.active}
                    onChange={(checked) =>
                      void handleToggleActive(zone, checked)
                    }
                    isDisabled={
                      readOnly ||
                      togglingZoneId !== null ||
                      togglingZoneId === zone.id
                    }
                  />
                  <IconButton
                    size="xs"
                    icon={RiPencilLine}
                    type="button"
                    aria-label={`Edit ${zone.name}`}
                    disabled={readOnly}
                    onClick={() => openEditDialog(zone)}
                  />
                  <IconButton
                    size="xs"
                    icon={RiDeleteBinLine}
                    type="button"
                    aria-label={`Delete ${zone.name}`}
                    disabled={readOnly}
                    onClick={() => setDeleteTarget(zone)}
                    tone="danger"
                  />
                </>
              }
            />
          ))
        )}
      </SettingsGroup>

      <Modal
        isOpen={dialogOpen}
        onOpenChange={(nextOpen) => {
          if (!savingZoneRef.current) setDialogOpen(nextOpen)
        }}
      >
        <ModalHeader
          title={editingZone ? "Edit delivery zone" : "Add delivery zone"}
          description={
            <>
              Set the delivery fee and optional free-shipping threshold in{" "}
              {currency}.
            </>
          }
        />
        <form
          id="delivery-zone-form"
          onSubmit={(e) => void handleSaveZone(e)}
          className="flex min-h-0 flex-1 flex-col gap-2"
        >
          <ModalBody className="flex flex-col gap-4">
            <Input
              id="zone-name"
              label="Zone name"
              placeholder="Phnom Penh central"
              value={name}
              isRequired
              autoFocus
              onChange={(value) => setName(value)}
            />
            <Input
              id="zone-name-km"
              label="Khmer name"
              placeholder="ភ្នំពេញកណ្តាល"
              value={nameKm}
              onChange={(value) => setNameKm(value)}
              hint="Optional"
            />
            <NumberInput
              id="zone-fee"
              label={`Delivery fee (${currency})`}
              step={currency === "KHR" ? "100" : "0.01"}
              min={0}
              placeholder={currency === "KHR" ? "6000" : "1.50"}
              value={feeInput}
              isRequired
              onChange={(value) => setFeeInput(value)}
              inputClassName="font-mono tabular-nums"
            />
            <NumberInput
              id="zone-free-threshold"
              label={`Free shipping over (${currency})`}
              step={currency === "KHR" ? "100" : "0.01"}
              min={0}
              placeholder={currency === "KHR" ? "80000" : "25.00"}
              value={thresholdInput}
              onChange={(value) => setThresholdInput(value)}
              hint="Optional"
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
              <span className="text-body-medium text-text-primary">
                Active at checkout
              </span>
              <Switch
                aria-label="Active at checkout"
                isSelected={zoneActive}
                onChange={setZoneActive}
              />
            </div>
          </ModalBody>
        </form>
        <ModalFooter>
          <Button
            variant="secondary"
            size="small"
            type="button"
            disabled={savingZone}
            onClick={() => setDialogOpen(false)}
          >
            Cancel
          </Button>
          <LoadingButton
            size="small"
            leadingIcon={RiCheckLine}
            isLoading={savingZone}
            type="submit"
            form="delivery-zone-form"
          >
            {editingZone ? "Save zone" : "Add zone"}
          </LoadingButton>
        </ModalFooter>
      </Modal>

      <ConfirmModal
        variant="danger"
        isOpen={Boolean(deleteTarget)}
        onOpenChange={(nextOpen) => {
          if (!deletingZoneRef.current && !nextOpen) setDeleteTarget(null)
        }}
        isLoading={deletingZone}
        title={
          deleteTarget
            ? `Delete ${deleteTarget.name}?`
            : "Delete delivery zone?"
        }
        description="Removes this delivery zone from checkout. Existing orders retain their recorded fee."
        confirmLabel="Delete zone"
        cancelLabel="Cancel"
        onConfirm={() => void handleConfirmDeleteZone()}
      />
    </>
  )
}
