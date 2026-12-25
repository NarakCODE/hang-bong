"use client"

import * as React from "react"
import {
  BUSINESS_TYPE_LIST,
  getBusinessPreset,
  type BusinessType,
  type StructuredLocationInputDto,
} from "@hangbong/contracts"
import {
  RiCalendarCheckLine,
  RiCheckLine,
  RiCupLine,
  RiDeleteBinLine,
  RiKey2Line,
  RiMacbookLine,
  RiSparklingLine,
  RiStore2Line,
  RiTShirtLine,
  RiVipDiamondLine,
  type RemixiconComponentType,
} from "@remixicon/react"

import { Input } from "@workspace/ui/components/base/input/input"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { cx } from "@workspace/ui/utils/cx"
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_DROPDOWN_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { StorefrontCoverEditor } from "@/components/dashboard/storefront-cover-editor"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import {
  useCambodiaLocationState,
  type CambodiaDivisionOption,
} from "@/components/location/location-picker"
import {
  SearchSelect,
  type SearchSelectOption,
} from "@/components/ui/search-select"
import { resolveStorefrontUrlPrefix } from "@/lib/app-url"
import type { Currency } from "@/lib/hangbong-types"

const BUSINESS_TYPE_ICONS: Record<BusinessType, RemixiconComponentType> = {
  clothing_fashion: RiTShirtLine,
  electronics_gadgets: RiMacbookLine,
  accessories_jewelry: RiVipDiamondLine,
  food_beverage: RiCupLine,
  beauty_skincare: RiSparklingLine,
  digital_goods: RiKey2Line,
  services_bookings: RiCalendarCheckLine,
  general_retail: RiStore2Line,
}

function businessTypeIcon(type: BusinessType) {
  const Icon = BUSINESS_TYPE_ICONS[type]
  return (
    <Icon aria-hidden="true" className="size-4 shrink-0 text-text-secondary" />
  )
}

const CLEAR_OPTION_ID = "__clear__"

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
  const isKm = locale === "km"
  const options = React.useMemo<SearchSelectOption[]>(
    () => [
      ...(allowClear && selected
        ? [
            {
              id: CLEAR_OPTION_ID,
              label: clearLabel,
              content: (
                <span className="truncate text-text-secondary">
                  {clearLabel}
                </span>
              ),
            },
          ]
        : []),
      ...items.map((item) => ({
        id: item.code,
        label: item.label,
        keywords: [item.nameEn, item.nameKm, item.code],
        content: (
          <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
            <span className={cx("truncate", isKm && "leading-relaxed")}>
              {isKm ? item.nameKm : item.nameEn}
            </span>
            <span
              className={cx(
                "shrink-0 truncate text-body-2-regular text-text-tertiary",
                !isKm && "leading-relaxed"
              )}
            >
              {isKm ? item.nameEn : item.nameKm}
            </span>
          </span>
        ),
      })),
    ],
    [allowClear, clearLabel, isKm, items, selected]
  )

  return (
    <SettingsRow
      title={title}
      htmlFor={id}
      description={description}
      action={
        <SearchSelect
          id={id}
          aria-label={title}
          placeholder={loading ? searchPlaceholder : placeholder}
          emptyMessage={emptyLabel}
          isDisabled={disabled || loading}
          className={SETTINGS_DROPDOWN_CLASS}
          options={options}
          value={selected?.code ?? null}
          onChange={(code) => onSelect(code === CLEAR_OPTION_ID ? "" : code)}
        />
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
    if (!selectedProvince || disabled) return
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
        placeholder={
          locale === "km" ? "ជ្រើសរើសខេត្ត / រាជធានី" : "Select province"
        }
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
          emptyLabel={
            locale === "km" ? "រកមិនឃើញស្រុក / ខណ្ឌ" : "No matching district"
          }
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
          emptyLabel={
            locale === "km" ? "រកមិនឃើញឃុំ / សង្កាត់" : "No matching commune"
          }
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
            isDisabled={disabled || !selectedProvince}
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
            errorMessage={errorMessage}
            className={SETTINGS_CONTROL_CLASS}
            onChange={(value) => {
              streetDirtyRef.current = true
              updateStreet(value)
            }}
            isInvalid={Boolean(errorMessage)}
            validationBehavior="aria"
          />
        }
      />

      <SettingsRow
        title="Coordinates"
        htmlFor={`${idPrefix}-lat`}
        align="start"
        description="Optional map pin."
        action={
          <div className={cx("flex flex-col gap-1.5", SETTINGS_CONTROL_CLASS)}>
            <div className="grid grid-cols-2 gap-2">
              <Input
                id={`${idPrefix}-lat`}
                aria-label="Latitude"
                placeholder="11.5564"
                inputMode="decimal"
                value={latDraft}
                isDisabled={disabled || !selectedProvince}
                onBlur={() => commitCoordinates(latDraft, lngDraft)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    commitCoordinates(latDraft, lngDraft)
                  }
                }}
                onChange={(value) => {
                  setLatDraftOverride(value)
                  if (coordError) setCoordError(null)
                }}
                isInvalid={Boolean(coordError)}
                validationBehavior="aria"
                inputClassName="tabular-nums font-mono"
              />
              <Input
                id={`${idPrefix}-lng`}
                aria-label="Longitude"
                placeholder="104.9282"
                inputMode="decimal"
                value={lngDraft}
                isDisabled={disabled || !selectedProvince}
                onBlur={() => commitCoordinates(latDraft, lngDraft)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    commitCoordinates(latDraft, lngDraft)
                  }
                }}
                onChange={(value) => {
                  setLngDraftOverride(value)
                  if (coordError) setCoordError(null)
                }}
                isInvalid={Boolean(coordError)}
                validationBehavior="aria"
                inputClassName="tabular-nums font-mono"
              />
            </div>
            {coordError ? (
              <p className="text-body-2-regular text-text-error-primary">
                {coordError}
              </p>
            ) : null}
          </div>
        }
      />
    </>
  )
}

export interface StoreDetailsSectionsProps {
  idPrefix: string
  locale: "en" | "km"
  storeNameFallback: string
  coverImageUrl?: string | null
  logoUrl?: string | null
  canEdit: boolean
  canEditCover: boolean
  savingCover?: boolean
  canDelete?: boolean
  name: string
  nameError?: string | null
  slug: string
  slugError?: string | null
  businessType: BusinessType
  businessTypeBusy?: boolean
  location: string
  locationDetail: StructuredLocationInputDto | null
  locationError?: string | null
  currency: Currency
  supportHandle: string
  supportHandleError?: string | null
  onNameChange: (next: string) => void
  onSlugChange: (next: string) => void
  onBusinessTypeChange: (next: BusinessType) => void
  onLocationDetailChange: (next: StructuredLocationInputDto | null) => void
  onLocationDetailCommit: (next: StructuredLocationInputDto | null) => void
  onSupportHandleChange: (next: string) => void
  onCurrencyChange: (next: Currency) => void
  onFieldBlur: () => void
  onFieldKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void
  onUploadCoverFile: (file: File) => Promise<boolean>
  onRemoveCover: () => Promise<boolean>
  onDeleteStore?: () => void
}

export function StoreDetailsSections({
  idPrefix,
  locale,
  storeNameFallback,
  coverImageUrl,
  logoUrl,
  canEdit,
  canEditCover,
  savingCover = false,
  canDelete = false,
  name,
  nameError,
  slug,
  slugError,
  businessType,
  businessTypeBusy = false,
  location,
  locationDetail,
  locationError,
  currency,
  supportHandle,
  supportHandleError,
  onNameChange,
  onSlugChange,
  onBusinessTypeChange,
  onLocationDetailChange,
  onLocationDetailCommit,
  onSupportHandleChange,
  onCurrencyChange,
  onFieldBlur,
  onFieldKeyDown,
  onUploadCoverFile,
  onRemoveCover,
  onDeleteStore,
}: StoreDetailsSectionsProps) {
  const isKm = locale === "km"
  const activePreset = getBusinessPreset(businessType)
  const nameId = `${idPrefix}-name`
  const slugId = `${idPrefix}-slug`
  const businessTypeId = `${idPrefix}-business-type`
  const supportId = `${idPrefix}-support-handle`

  return (
    <div id={idPrefix} className="flex flex-col gap-6">
      <SettingsGroup title={isKm ? "ប្រវត្តិរូបហាង" : "Store profile"}>
        {/* The cover runs to the card's edge, past the start padding. */}
        <div>
          <StorefrontCoverEditor
            coverImageUrl={coverImageUrl}
            logoUrl={logoUrl}
            storeName={name || storeNameFallback}
            subtitle={`${resolveStorefrontUrlPrefix()}${slug || "your-store"}`}
            canEdit={canEditCover}
            busy={savingCover}
            onUploadCroppedFile={onUploadCoverFile}
            onRemoveCover={onRemoveCover}
            className="-ms-3"
          />
        </div>
        <SettingsRow
          title={isKm ? "ឈ្មោះហាង" : "Store name"}
          htmlFor={nameId}
          description={
            isKm
              ? "បង្ហាញលើវិក្កយបត្រ និងក្នុង Mini App។"
              : "Shown on receipts and in the Mini App."
          }
          action={
            <Input
              id={nameId}
              aria-label="Store name"
              placeholder="Roast & Co. Coffee"
              value={name}
              isDisabled={!canEdit}
              onBlur={onFieldBlur}
              onKeyDown={onFieldKeyDown}
              isRequired={canEdit}
              errorMessage={nameError ?? undefined}
              className={SETTINGS_CONTROL_CLASS}
              onChange={(value) => onNameChange(value)}
              isInvalid={Boolean(nameError)}
              validationBehavior="aria"
            />
          }
        />
        <SettingsRow
          title={isKm ? "តំណហាង" : "Storefront slug"}
          htmlFor={slugId}
          description={isKm ? "URL ហាងសាធារណៈ។" : "Public storefront URL."}
          action={
            <Input
              id={slugId}
              aria-label="Storefront slug"
              placeholder="your-store"
              value={slug}
              isDisabled={!canEdit}
              onBlur={onFieldBlur}
              onKeyDown={onFieldKeyDown}
              isRequired={canEdit}
              errorMessage={slugError ?? undefined}
              className={SETTINGS_CONTROL_CLASS}
              onChange={(value) => onSlugChange(value)}
              isInvalid={Boolean(slugError)}
              validationBehavior="aria"
              inputClassName="font-mono"
            />
          }
        />
        <SettingsRow
          title={isKm ? "ប្រភេទអាជីវកម្ម" : "Business type"}
          htmlFor={businessTypeId}
          description={
            isKm
              ? "កំណត់ប្លង់កាតាឡុក និងប្រភេទទំនិញ។"
              : "Sets starter categories and storefront defaults."
          }
          action={
            <Select
              aria-label={isKm ? "ប្រភេទអាជីវកម្ម" : "Business type"}
              className={SETTINGS_DROPDOWN_CLASS}
              isDisabled={!canEdit || businessTypeBusy}
              renderValue={
                BUSINESS_TYPE_LIST.find((preset) => preset.id === businessType)
                  ?.label
              }
              selectedKey={businessType}
              onSelectionChange={(key) => {
                const next = String(key)
                onBusinessTypeChange(next as BusinessType)
              }}
            >
              {BUSINESS_TYPE_LIST.map((preset) => (
                <SelectItem id={preset.id} key={preset.id}>
                  {businessTypeIcon(preset.id)}
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{preset.label}</span>
                    <span className="truncate text-body-2-regular text-text-tertiary">
                      {preset.description}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </Select>
          }
        />
      </SettingsGroup>

      <SettingsGroup title={isKm ? "ទីតាំង" : "Location"}>
        <LocationSettingsRows
          idPrefix={`${idPrefix}-location`}
          value={locationDetail}
          formattedLocation={location}
          locale={locale}
          disabled={!canEdit}
          errorMessage={locationError ?? undefined}
          onChange={onLocationDetailChange}
          onCommit={onLocationDetailCommit}
        />
      </SettingsGroup>

      <SettingsGroup title={isKm ? "ប្រតិបត្តិការ" : "Operations"}>
        <SettingsRow
          title={isKm ? "តេឡេក្រាមជំនួយ" : "Support handle"}
          htmlFor={supportId}
          description={
            isKm
              ? "បង្ហាញក្នុងសារបញ្ជាទិញពេលអតិថិជនត្រូវការជំនួយ។"
              : "Appears in order messages when a shopper needs help."
          }
          action={
            <Input
              id={supportId}
              aria-label="Support handle"
              placeholder="@yourstore"
              value={supportHandle}
              isDisabled={!canEdit}
              onBlur={onFieldBlur}
              onKeyDown={onFieldKeyDown}
              errorMessage={supportHandleError ?? undefined}
              className={SETTINGS_CONTROL_CLASS}
              onChange={(value) => onSupportHandleChange(value)}
              isInvalid={Boolean(supportHandleError)}
              validationBehavior="aria"
              inputClassName="font-mono"
            />
          }
        />
        <SettingsRow
          title={isKm ? "រូបិយប័ណ្ណចម្បង" : "Primary currency"}
          description={
            isKm
              ? "ការប្តូរនេះនឹងបម្លែងតម្លៃផលិតផល និងថ្លៃដឹកជញ្ជូន។"
              : "Changing this converts product prices and delivery fees."
          }
          action={
            <Select
              aria-label="Primary currency"
              className={SETTINGS_DROPDOWN_CLASS}
              isDisabled={!canEdit}
              selectedKey={currency}
              onSelectionChange={(key) => {
                const next = String(key)
                onCurrencyChange(next as Currency)
              }}
            >
              <SelectItem id="USD">USD ($)</SelectItem>
              <SelectItem id="KHR">KHR (៛)</SelectItem>
            </Select>
          }
        />
      </SettingsGroup>

      {canDelete && onDeleteStore ? (
        <SettingsGroup title={isKm ? "តំបន់គ្រោះថ្នាក់" : "Danger zone"}>
          <SettingsRow
            title={isKm ? "លុបហាង" : "Delete store"}
            destructive
            description={
              isKm
                ? "ផ្តាច់ Bot Telegram លុបសិទ្ធិចូលប្រើហាង និងដោះលែងតំណហាង។"
                : "Disconnects the Telegram bot, removes storefront access, and frees the storefront slug."
            }
            action={
              <Button
                variant="secondary"
                size="small"
                leadingIcon={RiDeleteBinLine}
                type="button"
                onClick={onDeleteStore}
                className="text-text-error-primary"
              >
                {isKm ? "លុបហាង" : "Delete store"}
              </Button>
            }
          />
        </SettingsGroup>
      ) : null}
    </div>
  )
}
