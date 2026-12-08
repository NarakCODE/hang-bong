"use client"

import * as React from "react"
import { Delete02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { StructuredLocationInputDto } from "@hangbong/contracts"

import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { ScrollArea } from "@workspace/ui/components/ui/scroll-area"
import { StoreLogo } from "@/components/brand/store-logo"
import {
  SETTINGS_CONTROL_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import {
  parseStoreSlug,
  useSettingsWorkspace,
} from "@/components/dashboard/settings-workspace-provider"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import {
  useCambodiaLocationState,
  type CambodiaDivisionOption,
} from "@/components/location/location-picker"
import type { Currency } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

interface LocationDivisionRowProps {
  id: string
  title: string
  description?: string
  placeholder: string
  items: readonly CambodiaDivisionOption[]
  selected: CambodiaDivisionOption | null
  disabled?: boolean
  loading?: boolean
  allowClear?: boolean
  clearLabel?: string
  onSelect: (code: string) => void
}

function LocationDivisionRow({
  id,
  title,
  description,
  placeholder,
  items,
  selected,
  disabled,
  loading,
  allowClear = false,
  clearLabel = "Clear selection",
  onSelect,
}: LocationDivisionRowProps) {
  const triggerLabel = loading ? "Loading..." : (selected?.label ?? placeholder)

  return (
    <SettingsRow
      title={title}
      description={description}
      action={
        <Dropdown.Root>
          <Dropdown.Trigger
            id={id}
            buttonWithChevron
            size="small"
            disabled={disabled || loading}
            aria-label={title}
            className={cn(SETTINGS_CONTROL_CLASS, "justify-between")}
          >
            <span
              className={cn(
                "truncate",
                containsKhmer(triggerLabel) && "leading-relaxed"
              )}
            >
              {triggerLabel}
            </span>
          </Dropdown.Trigger>
          <Dropdown.Content align="end" size={288}>
            <ScrollArea viewportClassName="max-h-64 [&>div]:block!">
              <Dropdown.RadioGroup
                value={selected?.code ?? ""}
                onValueChange={onSelect}
              >
                {allowClear && selected ? (
                  <Dropdown.RadioItem value="">{clearLabel}</Dropdown.RadioItem>
                ) : null}
                {items.map((item) => (
                  <Dropdown.RadioItem key={item.code} value={item.code}>
                    <span
                      className={cn(
                        containsKhmer(item.label) && "leading-relaxed"
                      )}
                    >
                      {item.label}
                    </span>
                  </Dropdown.RadioItem>
                ))}
              </Dropdown.RadioGroup>
            </ScrollArea>
          </Dropdown.Content>
        </Dropdown.Root>
      }
    />
  )
}

interface LocationSettingsRowsProps {
  idPrefix: string
  value: StructuredLocationInputDto | null
  formattedLocation: string
  locale?: "en" | "km"
  disabled?: boolean
  errorMessage?: string
  onChange: (next: StructuredLocationInputDto | null) => void
  onCommit: (next: StructuredLocationInputDto | null) => void
}

function LocationSettingsRows({
  idPrefix,
  value,
  formattedLocation,
  locale = "en",
  disabled = false,
  errorMessage,
  onChange,
  onCommit,
}: LocationSettingsRowsProps) {
  const {
    provinces,
    districts,
    communes,
    communesLoading,
    selectedProvince,
    selectedDistrict,
    selectedCommune,
    selectProvince,
    selectDistrict,
    selectCommune,
    updateStreet,
    updateCoordinates,
  } = useCambodiaLocationState(value, onChange, {
    locale,
    loadCommunes: true,
  })

  const [latDraftOverride, setLatDraftOverride] = React.useState<string | null>(
    null
  )
  const [lngDraftOverride, setLngDraftOverride] = React.useState<string | null>(
    null
  )
  const [coordError, setCoordError] = React.useState<string | null>(null)

  const committedLat = value?.coordinates?.lat ?? null
  const committedLng = value?.coordinates?.lng ?? null
  const latDraft =
    latDraftOverride ?? (committedLat != null ? String(committedLat) : "")
  const lngDraft =
    lngDraftOverride ?? (committedLng != null ? String(committedLng) : "")

  const commitCoordinates = (rawLat: string, rawLng: string) => {
    if (!selectedProvince) return
    const trimmedLat = rawLat.trim()
    const trimmedLng = rawLng.trim()
    if (!trimmedLat && !trimmedLng) {
      setCoordError(null)
      setLatDraftOverride(null)
      setLngDraftOverride(null)
      const next = updateCoordinates(null)
      onCommit(next)
      return
    }
    const lat = Number(trimmedLat)
    const lng = Number(trimmedLng)
    if (
      !trimmedLat ||
      !trimmedLng ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      setCoordError("Enter valid latitude (-90..90) and longitude (-180..180).")
      return
    }
    setCoordError(null)
    setLatDraftOverride(null)
    setLngDraftOverride(null)
    const next = updateCoordinates({
      lat: Math.round(lat * 1_000_000) / 1_000_000,
      lng: Math.round(lng * 1_000_000) / 1_000_000,
    })
    onCommit(next)
  }

  return (
    <>
      <LocationDivisionRow
        id={`${idPrefix}-province`}
        title="Province"
        description={
          formattedLocation
            ? `Shown on storefront: ${formattedLocation}`
            : "Province, district, commune, and optional map pin shown on your storefront."
        }
        placeholder="Select province"
        items={provinces}
        selected={selectedProvince}
        disabled={disabled}
        onSelect={(code) => {
          const next = selectProvince(code)
          if (next) onCommit(next)
        }}
      />

      {selectedProvince ? (
        <LocationDivisionRow
          id={`${idPrefix}-district`}
          title="District"
          placeholder="Select district"
          items={districts}
          selected={selectedDistrict}
          disabled={disabled}
          allowClear
          clearLabel="No district"
          onSelect={(code) => {
            const next = selectDistrict(code)
            if (next) onCommit(next)
          }}
        />
      ) : null}

      {selectedDistrict ? (
        <LocationDivisionRow
          id={`${idPrefix}-commune`}
          title="Commune"
          placeholder="Select commune"
          items={communes}
          selected={selectedCommune}
          disabled={disabled}
          loading={communesLoading}
          allowClear
          clearLabel="No commune"
          onSelect={(code) => {
            const next = selectCommune(code)
            if (next) onCommit(next)
          }}
        />
      ) : null}

      <SettingsRow
        title="Street"
        htmlFor={`${idPrefix}-street`}
        action={
          <Input
            id={`${idPrefix}-street`}
            aria-label="Street"
            placeholder="Street 240, house 12"
            value={value?.street ?? ""}
            disabled={disabled || !selectedProvince}
            onChange={(event) => {
              updateStreet(event.target.value)
            }}
            onBlur={() => {
              if (value?.provinceCode) onCommit(value)
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                if (value?.provinceCode) onCommit(value)
              }
            }}
            error={Boolean(errorMessage)}
            errorMessage={errorMessage}
            reserveFeedbackSpace={Boolean(errorMessage)}
            className={SETTINGS_CONTROL_CLASS}
          />
        }
      />

      <SettingsRow
        title="Coordinates"
        htmlFor={`${idPrefix}-lat`}
        description="Optional map pin."
        action={
          <div className={cn("flex flex-col gap-1.5", SETTINGS_CONTROL_CLASS)}>
            <div className="grid grid-cols-2 gap-2">
              <Input
                id={`${idPrefix}-lat`}
                aria-label="Latitude"
                placeholder="11.5564"
                inputMode="decimal"
                value={latDraft}
                disabled={disabled || !selectedProvince}
                onChange={(event) => {
                  setLatDraftOverride(event.target.value)
                  if (coordError) setCoordError(null)
                }}
                onBlur={() => commitCoordinates(latDraft, lngDraft)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    commitCoordinates(latDraft, lngDraft)
                  }
                }}
                error={Boolean(coordError)}
                inputClassName="tabular-nums font-mono"
              />
              <Input
                id={`${idPrefix}-lng`}
                aria-label="Longitude"
                placeholder="104.9282"
                inputMode="decimal"
                value={lngDraft}
                disabled={disabled || !selectedProvince}
                onChange={(event) => {
                  setLngDraftOverride(event.target.value)
                  if (coordError) setCoordError(null)
                }}
                onBlur={() => commitCoordinates(latDraft, lngDraft)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    commitCoordinates(latDraft, lngDraft)
                  }
                }}
                error={Boolean(coordError)}
                inputClassName="tabular-nums font-mono"
              />
            </div>
            {coordError ? (
              <p className="text-body-mini-regular text-red-emphasis">
                {coordError}
              </p>
            ) : null}
          </div>
        }
      />
    </>
  )
}

export default function SettingsStorePage() {
  const {
    activeStore,
    locale,
    impersonation,
    canManageStore,
    canManageSettings,
    storeUnavailable,
    name,
    setName,
    nameError,
    setNameError,
    slug,
    setSlug,
    slugError,
    setSlugError,
    location,
    locationDetail,
    setLocationDetail,
    locationError,
    storeCurrency,
    setStoreCurrency,
    supportHandle,
    setSupportHandle,
    supportHandleError,
    setSupportHandleError,
    scheduleStoreSave,
    flushStoreSave,
    handleFieldKeyDown,
    openDeleteStoreModal,
  } = useSettingsWorkspace()

  if (storeUnavailable || !canManageStore) return null

  return (
    <SettingsGroup id="settings-store">
      <div className="flex items-center gap-3 px-4 py-3.5 sm:px-5 sm:py-4">
        <StoreLogo
          src={activeStore.logoUrl}
          name={name || activeStore.name}
          size="lg"
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-body-small-medium text-text-primary">
            {name || activeStore.name}
          </span>
          <span className="truncate font-mono text-body-mini-regular text-text-secondary">
            {`shop.hangbong.app/${slug || "your-store"}`}
          </span>
        </div>
      </div>
      <SettingsRow
        title="Store name"
        htmlFor="settings-store-name"
        description="Shown on receipts and in the Mini App."
        action={
          <Input
            id="settings-store-name"
            aria-label="Store name"
            placeholder="Roast & Co. Coffee"
            value={name}
            onChange={(event) => {
              const nextName = event.target.value
              if (
                nameError &&
                nextName.trim().length > 0 &&
                nextName.trim().length <= 80
              ) {
                setNameError(null)
              }
              setName(nextName)
              scheduleStoreSave({ name: nextName })
            }}
            onBlur={() => flushStoreSave()}
            onKeyDown={handleFieldKeyDown}
            required
            error={Boolean(nameError)}
            errorMessage={nameError ?? undefined}
            className={SETTINGS_CONTROL_CLASS}
          />
        }
      />
      <SettingsRow
        title="Storefront slug"
        htmlFor="settings-store-slug"
        description="Public storefront URL."
        action={
          <Input
            id="settings-store-slug"
            aria-label="Storefront slug"
            placeholder="your-store"
            value={slug}
            onChange={(event) => {
              const nextSlug = event.target.value
              if (slugError && parseStoreSlug(nextSlug)) {
                setSlugError(null)
              }
              setSlug(nextSlug)
              scheduleStoreSave({ slug: nextSlug })
            }}
            onBlur={() => flushStoreSave()}
            onKeyDown={handleFieldKeyDown}
            inputClassName="font-mono"
            required
            error={Boolean(slugError)}
            errorMessage={slugError ?? undefined}
            className={SETTINGS_CONTROL_CLASS}
          />
        }
      />
      <LocationSettingsRows
        idPrefix="settings-store-location"
        value={locationDetail}
        formattedLocation={location}
        locale={locale}
        disabled={Boolean(impersonation)}
        errorMessage={locationError ?? undefined}
        onChange={(next) => {
          setLocationDetail(next)
        }}
        onCommit={(next) => {
          if (next) {
            flushStoreSave({ locationDetail: next }, false)
          }
        }}
      />
      <SettingsRow
        title="Support handle"
        htmlFor="settings-support-handle"
        description="Appears in order messages when a shopper needs help."
        action={
          <Input
            id="settings-support-handle"
            aria-label="Support handle"
            placeholder="@yourstore"
            value={supportHandle}
            onChange={(event) => {
              const nextHandle = event.target.value
              if (
                supportHandleError &&
                nextHandle.trim().replace(/^@/, "").length <= 64
              ) {
                setSupportHandleError(null)
              }
              setSupportHandle(nextHandle)
              scheduleStoreSave({ supportHandle: nextHandle })
            }}
            onBlur={() => flushStoreSave()}
            onKeyDown={handleFieldKeyDown}
            inputClassName="font-mono"
            error={Boolean(supportHandleError)}
            errorMessage={supportHandleError ?? undefined}
            className={SETTINGS_CONTROL_CLASS}
          />
        }
      />
      <SettingsRow
        title="Primary currency"
        description="Prices and receipts use this currency."
        action={
          <Dropdown.Root>
            <Dropdown.Trigger
              buttonWithChevron
              size="small"
              aria-label="Primary currency"
              className={cn(SETTINGS_CONTROL_CLASS, "justify-between")}
            >
              {storeCurrency === "KHR" ? "KHR (៛)" : "USD ($)"}
            </Dropdown.Trigger>
            <Dropdown.Content align="end" size={288}>
              <Dropdown.RadioGroup
                value={storeCurrency}
                onValueChange={(next) => {
                  const nextCurrency = next as Currency
                  setStoreCurrency(nextCurrency)
                  flushStoreSave({ currency: nextCurrency }, false)
                }}
              >
                <Dropdown.RadioItem value="USD">USD ($)</Dropdown.RadioItem>
                <Dropdown.RadioItem value="KHR">KHR (៛)</Dropdown.RadioItem>
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>
        }
      />
      {canManageSettings && !impersonation ? (
        <SettingsRow
          title="Delete store"
          destructive
          description="Disconnects the Telegram bot, removes storefront access, and frees the storefront slug."
          action={
            <Button
              type="button"
              mode="secondary"
              size="small"
              iconStart={
                <HugeiconsIcon
                  icon={Delete02Icon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
              onClick={openDeleteStoreModal}
              className="text-red-emphasis"
            >
              Delete store
            </Button>
          }
        />
      ) : null}
    </SettingsGroup>
  )
}
