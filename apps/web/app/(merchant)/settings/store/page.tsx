"use client"

import * as React from "react"
import { Delete02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { CheckIcon } from "lucide-react"
import type { StructuredLocationInputDto } from "@hangbong/contracts"
import { searchDivisions } from "@hangbong/location"

import { Button } from "@workspace/ui/components/ui/button"
import { Combobox } from "@workspace/ui/components/ui/combobox"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_DROPDOWN_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import {
  parseStoreSlug,
  useSettingsWorkspace,
} from "@/components/dashboard/settings-workspace-provider"
import { StorefrontCoverEditor } from "@/components/dashboard/storefront-cover-editor"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import {
  useCambodiaLocationState,
  type CambodiaDivisionOption,
} from "@/components/location/location-picker"
import { useUploadProductImage } from "@/hooks"
import { resolveStorefrontUrlPrefix } from "@/lib/app-url"
import { hasStorePermission, type Currency } from "@/lib/hangbong-types"
import { uploadValidatedImages } from "@/lib/upload-image"
import { cn } from "@/lib/utils"

interface LocationDivisionRowProps {
  id: string
  title: string
  description?: string
  placeholder: string
  searchPlaceholder: string
  emptyLabel: string
  items: readonly CambodiaDivisionOption[]
  selected: CambodiaDivisionOption | null
  locale?: "en" | "km"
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
  searchPlaceholder,
  emptyLabel,
  items,
  selected,
  locale = "en",
  disabled,
  loading,
  allowClear = false,
  clearLabel = "Clear selection",
  onSelect,
}: LocationDivisionRowProps) {
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const isKm = locale === "km"

  const filtered = React.useMemo(
    () => searchDivisions(items, search),
    [items, search]
  )

  const triggerLabel = selected?.label ?? placeholder

  return (
    <SettingsRow
      title={title}
      htmlFor={id}
      description={description}
      action={
        <Combobox.Root
          open={open}
          onOpenChange={(nextOpen) => {
            setOpen(nextOpen)
            if (!nextOpen) setSearch("")
          }}
        >
          <Combobox.Trigger
            id={id}
            fullSizeAndButtonWithChevronToTheRight
            mode="secondary"
            disabled={disabled}
            loading={{ isLoading: Boolean(loading) }}
            aria-label={title}
            className={cn(SETTINGS_DROPDOWN_CLASS, "font-normal")}
            childrenClassName={cn(
              "truncate text-body-small-regular",
              selected ? "text-text-primary" : "text-text-tertiary",
              containsKhmer(triggerLabel) && "leading-relaxed"
            )}
          >
            {triggerLabel}
          </Combobox.Trigger>

          <Combobox.Content
            fullWidth
            align="end"
            sideOffset={6}
            className="border border-border-gray"
          >
            <Combobox.Command shouldFilter={false}>
              <Combobox.Input
                placeholder={searchPlaceholder}
                value={search}
                onValueChange={setSearch}
                onClear={() => setSearch("")}
                clearLabel={isKm ? "សម្អាត" : "Clear search"}
                loading={Boolean(loading)}
              />
              <Combobox.List height={240}>
                {filtered.length === 0 ? (
                  <div className="px-3 py-5 text-center text-body-small-regular text-text-tertiary">
                    {emptyLabel}
                  </div>
                ) : (
                  <Combobox.Group>
                    {allowClear && selected && !search.trim() ? (
                      <Combobox.Item
                        value="__clear__"
                        onSelect={() => {
                          onSelect("")
                          setOpen(false)
                          setSearch("")
                        }}
                        disableTooltip
                        className="transition-none"
                      >
                        <span className="truncate text-body-small-regular text-text-secondary">
                          {clearLabel}
                        </span>
                      </Combobox.Item>
                    ) : null}
                    {filtered.map((item) => {
                      const isSelected = selected?.code === item.code
                      const primary = isKm ? item.nameKm : item.nameEn
                      const secondary = isKm ? item.nameEn : item.nameKm
                      return (
                        <Combobox.Item
                          key={item.code}
                          value={item.code}
                          onSelect={() => {
                            onSelect(item.code)
                            setOpen(false)
                            setSearch("")
                          }}
                          disableTooltip
                          className="transition-none"
                          end={
                            isSelected ? (
                              <CheckIcon
                                aria-hidden="true"
                                className="size-3.5 shrink-0 text-blue-emphasis"
                              />
                            ) : null
                          }
                        >
                          <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
                            <span
                              className={cn(
                                "truncate text-body-small-regular text-text-primary",
                                isKm && "leading-relaxed"
                              )}
                            >
                              {primary}
                            </span>
                            <span
                              className={cn(
                                "shrink-0 truncate text-body-mini-regular text-text-tertiary",
                                !isKm && "leading-relaxed"
                              )}
                            >
                              {secondary}
                            </span>
                          </div>
                        </Combobox.Item>
                      )
                    })}
                  </Combobox.Group>
                )}
              </Combobox.List>
            </Combobox.Command>
          </Combobox.Content>
        </Combobox.Root>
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
  const streetDirtyRef = React.useRef(false)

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
      if (committedLat === null && committedLng === null) return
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
    const roundedLat = Math.round(lat * 1_000_000) / 1_000_000
    const roundedLng = Math.round(lng * 1_000_000) / 1_000_000
    setCoordError(null)
    setLatDraftOverride(null)
    setLngDraftOverride(null)
    if (roundedLat === committedLat && roundedLng === committedLng) return
    const next = updateCoordinates({
      lat: roundedLat,
      lng: roundedLng,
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
        placeholder={locale === "km" ? "ជ្រើសរើសខេត្ត / រាជធានី" : "Select province"}
        searchPlaceholder={
          locale === "km" ? "ស្វែងរកខេត្ត / រាជធានី…" : "Search province…"
        }
        emptyLabel={locale === "km" ? "រកមិនឃើញខេត្ត" : "No matching province"}
        items={provinces}
        selected={selectedProvince}
        locale={locale}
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
          placeholder={locale === "km" ? "ជ្រើសរើសស្រុក / ខណ្ឌ" : "Select district"}
          searchPlaceholder={
            locale === "km" ? "ស្វែងរកស្រុក / ខណ្ឌ…" : "Search district…"
          }
          emptyLabel={locale === "km" ? "រកមិនឃើញស្រុក / ខណ្ឌ" : "No matching district"}
          items={districts}
          selected={selectedDistrict}
          locale={locale}
          disabled={disabled}
          allowClear
          clearLabel={locale === "km" ? "គ្មានស្រុក / ខណ្ឌ" : "No district"}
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
          placeholder={locale === "km" ? "ជ្រើសរើសឃុំ / សង្កាត់" : "Select commune"}
          searchPlaceholder={
            locale === "km" ? "ស្វែងរកឃុំ / សង្កាត់…" : "Search commune…"
          }
          emptyLabel={locale === "km" ? "រកមិនឃើញឃុំ / សង្កាត់" : "No matching commune"}
          items={communes}
          selected={selectedCommune}
          locale={locale}
          disabled={disabled}
          loading={communesLoading}
          allowClear
          clearLabel={locale === "km" ? "គ្មានឃុំ / សង្កាត់" : "No commune"}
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
              streetDirtyRef.current = true
              updateStreet(event.target.value)
            }}
            onBlur={() => {
              if (!streetDirtyRef.current) return
              streetDirtyRef.current = false
              if (value?.provinceCode) onCommit(value)
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                if (!streetDirtyRef.current) return
                streetDirtyRef.current = false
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

  const { role, updateStorefrontUi, isActionPending } = useHangBong()
  const uploadCoverMutation = useUploadProductImage(activeStore.id)

  if (storeUnavailable || !canManageStore) return null

  const canEditCover =
    !impersonation &&
    hasStorePermission(role, "builder:edit") &&
    hasStorePermission(role, "catalog:edit")
  const savingCover = isActionPending("store:ui-config")

  const handleUploadCoverFile = async (file: File): Promise<boolean> => {
    const uploaded = await uploadValidatedImages({
      files: [file],
      maxRemaining: 1,
      maxReachedMessage: "Select one cover image",
      upload: uploadCoverMutation.mutate,
    })
    const url = uploaded[0]
    if (!url) return false
    return updateStorefrontUi({ coverImageUrl: url })
  }

  const handleRemoveCover = async (): Promise<boolean> => {
    return updateStorefrontUi({ coverImageUrl: null })
  }

  return (
    <div id="settings-store" className="flex flex-col gap-8">
      <SettingsGroup title="Store profile">
        <StorefrontCoverEditor
          coverImageUrl={activeStore.uiConfig.coverImageUrl}
          logoUrl={activeStore.logoUrl}
          storeName={name || activeStore.name}
          subtitle={`${resolveStorefrontUrlPrefix()}${slug || "your-store"}`}
          canEdit={canEditCover}
          busy={savingCover}
          onUploadCroppedFile={handleUploadCoverFile}
          onRemoveCover={handleRemoveCover}
        />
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
      </SettingsGroup>

      <SettingsGroup title="Location">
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
      </SettingsGroup>

      <SettingsGroup title="Operations">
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
                fullSizeAndButtonWithChevronToTheRight
                aria-label="Primary currency"
                className={SETTINGS_DROPDOWN_CLASS}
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
      </SettingsGroup>

      {canManageSettings && !impersonation ? (
        <SettingsGroup title="Danger zone">
          <SettingsRow
            title="Delete store"
            destructive
            description="Disconnects the Telegram bot, removes storefront access, and frees the storefront slug."
            action={
              <Button
                type="button"
                mode="secondary"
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
        </SettingsGroup>
      ) : null}
    </div>
  )
}
