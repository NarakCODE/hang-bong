"use client"

import * as React from "react"
import type { StructuredLocationInputDto } from "@hangbong/contracts"
import {
  getDistrictByCode,
  getDistrictsByProvince,
  getProvinceByCode,
  getProvinces,
  loadCommuneByCode,
  loadCommunesByDistrict,
  parseMapsCoordinates,
  type CommuneDivision,
} from "@hangbong/location"
import { RiCloseLine, RiFocus3Line } from "@remixicon/react"

import { Input } from "@workspace/ui/components/base/input/input"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { cx } from "@workspace/ui/utils/cx"
import { SearchSelect } from "@/components/ui/search-select"

interface DivisionComboboxProps<
  T extends {
    readonly code: string
    readonly nameEn: string
    readonly nameKm: string
  },
> {
  id?: string
  label: string
  placeholder: string
  emptyLabel: string
  items: readonly T[]
  value: string
  onSelect: (code: string) => void
  onClear?: () => void
  disabled?: boolean
  loading?: boolean
  locale?: "en" | "km"
  layout?: "stack" | "row"
}

function DivisionCombobox<
  T extends {
    readonly code: string
    readonly nameEn: string
    readonly nameKm: string
  },
>({
  id,
  label,
  placeholder,
  emptyLabel,
  items,
  value,
  onSelect,
  onClear,
  disabled = false,
  loading = false,
  locale = "en",
  layout = "stack",
}: DivisionComboboxProps<T>) {
  const isKm = locale === "km"
  const labelId = React.useId()

  const options = React.useMemo(
    () =>
      items.map((item) => ({
        id: item.code,
        label: isKm ? `${item.nameKm} (${item.nameEn})` : item.nameEn,
        keywords: [item.nameKm, item.nameEn, item.code],
        content: (
          <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
            <span className="truncate leading-relaxed">
              {isKm ? item.nameKm : item.nameEn}
            </span>
            <span className="shrink-0 text-body-2-regular leading-relaxed text-text-tertiary">
              {isKm ? item.nameEn : item.nameKm}
            </span>
          </span>
        ),
      })),
    [isKm, items]
  )

  return (
    <div
      className={cx(
        layout === "row"
          ? "flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3"
          : "flex flex-col gap-1.5"
      )}
    >
      <div
        className={cx(
          "flex items-center justify-between gap-2",
          layout === "row" && "sm:w-36 sm:shrink-0"
        )}
      >
        <label
          id={labelId}
          htmlFor={id}
          className={cx(
            "text-body-2-medium text-text-secondary",
            isKm && "leading-relaxed"
          )}
        >
          {label}
        </label>
        {onClear && value && !disabled ? (
          <button
            type="button"
            onClick={onClear}
            className="text-body-2-regular text-text-tertiary transition-colors duration-150 ease-out hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none"
          >
            {isKm ? "សម្អាត" : "Clear"}
          </button>
        ) : null}
      </div>
      <div className={layout === "row" ? "min-w-0 flex-1" : undefined}>
        <SearchSelect
          id={id}
          aria-labelledby={labelId}
          options={options}
          value={value || null}
          onChange={onSelect}
          isDisabled={disabled || loading}
          placeholder={placeholder}
          emptyMessage={emptyLabel}
        />
      </div>
    </div>
  )
}

export interface LocationPickerProps {
  idPrefix?: string
  value: StructuredLocationInputDto | null
  onChange: (next: StructuredLocationInputDto | null) => void
  locale?: "en" | "km"
  disabled?: boolean
  showDistrict?: boolean
  showCommune?: boolean
  showStreet?: boolean
  showCoordinates?: boolean
  streetPlaceholder?: string
  errorMessage?: string
  className?: string
}

export interface CambodiaDivisionOption {
  readonly code: string
  readonly nameEn: string
  readonly nameKm: string
  readonly label: string
}

function toDivisionOptions<
  T extends {
    readonly code: string
    readonly nameEn: string
    readonly nameKm: string
  },
>(items: readonly T[], locale: "en" | "km"): CambodiaDivisionOption[] {
  const isKm = locale === "km"
  return items.map((item) => ({
    code: item.code,
    nameEn: item.nameEn,
    nameKm: item.nameKm,
    label: isKm ? item.nameKm : item.nameEn,
  }))
}

export function useCambodiaLocationState(
  value: StructuredLocationInputDto | null,
  onChange: (next: StructuredLocationInputDto | null) => void,
  options?: { locale?: "en" | "km"; loadCommunes?: boolean }
) {
  const locale = options?.locale ?? "en"
  const shouldLoadCommunes = options?.loadCommunes ?? true
  const provinceCode = value?.provinceCode ?? ""
  const districtCode = value?.districtCode ?? ""
  const communeCode = value?.communeCode ?? ""

  const provinces = React.useMemo(
    () => toDivisionOptions(getProvinces(), locale),
    [locale]
  )
  const districts = React.useMemo(
    () =>
      provinceCode
        ? toDivisionOptions(getDistrictsByProvince(provinceCode), locale)
        : [],
    [locale, provinceCode]
  )

  const [communeState, setCommuneState] = React.useState<{
    districtCode: string
    items: readonly CommuneDivision[]
  } | null>(null)
  const rawCommunes = React.useMemo(
    () =>
      shouldLoadCommunes &&
      districtCode &&
      communeState?.districtCode === districtCode
        ? communeState.items
        : [],
    [communeState, districtCode, shouldLoadCommunes]
  )
  const communesLoading = Boolean(
    shouldLoadCommunes &&
    districtCode &&
    communeState?.districtCode !== districtCode
  )

  React.useEffect(() => {
    if (!shouldLoadCommunes || !districtCode) return
    let cancelled = false
    void loadCommunesByDistrict(districtCode)
      .then((loaded) => {
        if (!cancelled) setCommuneState({ districtCode, items: loaded })
      })
      .catch(() => {
        if (!cancelled) setCommuneState({ districtCode, items: [] })
      })
    return () => {
      cancelled = true
    }
  }, [districtCode, shouldLoadCommunes])

  const communes = React.useMemo(
    () => toDivisionOptions(rawCommunes, locale),
    [locale, rawCommunes]
  )

  const selectedProvince = React.useMemo(
    () => provinces.find((item) => item.code === provinceCode) ?? null,
    [provinces, provinceCode]
  )
  const selectedDistrict = React.useMemo(
    () => districts.find((item) => item.code === districtCode) ?? null,
    [districts, districtCode]
  )
  const selectedCommune = React.useMemo(
    () => communes.find((item) => item.code === communeCode) ?? null,
    [communes, communeCode]
  )

  const emit = React.useCallback(
    (
      patch: Partial<StructuredLocationInputDto>
    ): StructuredLocationInputDto | null => {
      const nextProvince =
        patch.provinceCode !== undefined ? patch.provinceCode : provinceCode
      if (!nextProvince) {
        onChange(null)
        return null
      }
      const nextValue: StructuredLocationInputDto = {
        provinceCode: nextProvince,
        districtCode:
          patch.districtCode !== undefined
            ? patch.districtCode
            : (value?.districtCode ?? null),
        communeCode:
          patch.communeCode !== undefined
            ? patch.communeCode
            : (value?.communeCode ?? null),
        street:
          patch.street !== undefined ? patch.street : (value?.street ?? null),
        landmark:
          patch.landmark !== undefined
            ? patch.landmark
            : (value?.landmark ?? null),
        coordinates:
          patch.coordinates !== undefined
            ? patch.coordinates
            : (value?.coordinates ?? null),
      }
      onChange(nextValue)
      return nextValue
    },
    [onChange, provinceCode, value]
  )

  const selectProvince = React.useCallback(
    (code: string) => {
      if (!code) return emit({ provinceCode: "" })
      if (code === provinceCode) return value
      return emit({
        provinceCode: code,
        districtCode: null,
        communeCode: null,
      })
    },
    [emit, provinceCode, value]
  )

  const selectDistrict = React.useCallback(
    (code: string) => {
      if (!code) return emit({ districtCode: null, communeCode: null })
      if (code === districtCode) return value
      return emit({
        districtCode: code,
        communeCode: null,
      })
    },
    [districtCode, emit, value]
  )

  const selectCommune = React.useCallback(
    (code: string) => emit({ communeCode: code || null }),
    [emit]
  )

  const updateStreet = React.useCallback(
    (street: string) => emit({ street: street || null }),
    [emit]
  )

  const updateCoordinates = React.useCallback(
    (coordinates: StructuredLocationInputDto["coordinates"]) =>
      emit({ coordinates: coordinates ?? null }),
    [emit]
  )

  return {
    provinces,
    districts,
    communes,
    communesLoading,
    provinceCode,
    districtCode,
    communeCode,
    selectedProvince,
    selectedDistrict,
    selectedCommune,
    emit,
    selectProvince,
    selectDistrict,
    selectCommune,
    updateStreet,
    updateCoordinates,
  }
}

export function LocationPicker({
  idPrefix = "location",
  value,
  onChange,
  locale = "en",
  disabled = false,
  showDistrict = true,
  showCommune = true,
  showStreet = false,
  showCoordinates = false,
  streetPlaceholder,
  errorMessage,
  className,
}: LocationPickerProps) {
  const isKm = locale === "km"
  const {
    provinces,
    districts,
    communes,
    communesLoading,
    provinceCode,
    districtCode,
    communeCode,
    emit,
    selectProvince,
    selectDistrict,
    selectCommune,
    updateStreet,
    updateCoordinates,
  } = useCambodiaLocationState(value, onChange, {
    locale,
    loadCommunes: showCommune,
  })
  const [mapsInput, setMapsInput] = React.useState("")
  const [gpsLoading, setGpsLoading] = React.useState(false)
  const [coordError, setCoordError] = React.useState<string | null>(null)

  const handleUseGps = () => {
    if (disabled || gpsLoading || !provinceCode) return
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setCoordError(
        isKm
          ? "ឧបករណ៍នេះមិនគាំទ្រ GPS ទេ។"
          : "GPS location is unavailable in this browser."
      )
      return
    }
    setCoordError(null)
    setGpsLoading(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false)
        emit({
          coordinates: {
            lat: Math.round(pos.coords.latitude * 1_000_000) / 1_000_000,
            lng: Math.round(pos.coords.longitude * 1_000_000) / 1_000_000,
          },
        })
      },
      () => {
        setGpsLoading(false)
        setCoordError(
          isKm ? "មិនអាចទទួលយកទីតាំង GPS បានទេ។" : "Could not read GPS coordinates."
        )
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  const handleApplyMapsInput = (raw: string) => {
    setMapsInput(raw)
    if (!raw.trim()) {
      setCoordError(null)
      return
    }
    const parsed = parseMapsCoordinates(raw)
    if (parsed) {
      setCoordError(null)
      emit({ coordinates: parsed })
    }
  }

  return (
    <div className={cx("flex flex-col gap-3", className)}>
      <div
        className={cx(
          "grid gap-3",
          showDistrict && showCommune
            ? "grid-cols-1 sm:grid-cols-3"
            : showDistrict
              ? "grid-cols-1 sm:grid-cols-2"
              : "grid-cols-1"
        )}
      >
        <DivisionCombobox
          id={`${idPrefix}-province`}
          label={isKm ? "រាជធានី / ខេត្ត" : "Province / Capital"}
          placeholder={isKm ? "ជ្រើសរើសខេត្ត" : "Select province"}
          emptyLabel={isKm ? "រកមិនឃើញខេត្ត" : "No matching province"}
          items={provinces}
          value={provinceCode}
          disabled={disabled}
          locale={locale}
          onSelect={(nextProvinceCode) => {
            selectProvince(nextProvinceCode)
          }}
        />

        {showDistrict ? (
          <DivisionCombobox
            id={`${idPrefix}-district`}
            label={isKm ? "ខណ្ឌ / ស្រុក / ក្រុង" : "District / Khan"}
            placeholder={
              provinceCode
                ? isKm
                  ? "ជ្រើសរើសស្រុក / ខណ្ឌ"
                  : "Optional district"
                : isKm
                  ? "ជ្រើសរើសខេត្តជាមុន"
                  : "Select province first"
            }
            emptyLabel={isKm ? "រកមិនឃើញស្រុក" : "No matching district"}
            items={districts}
            value={districtCode}
            disabled={disabled || !provinceCode}
            locale={locale}
            onClear={districtCode ? () => selectDistrict("") : undefined}
            onSelect={(nextDistrictCode) => {
              selectDistrict(nextDistrictCode)
            }}
          />
        ) : null}

        {showCommune ? (
          <DivisionCombobox
            id={`${idPrefix}-commune`}
            label={isKm ? "សង្កាត់ / ឃុំ" : "Commune / Sangkat"}
            placeholder={
              districtCode
                ? isKm
                  ? "ជ្រើសរើសឃុំ / សង្កាត់"
                  : "Optional commune"
                : isKm
                  ? "ជ្រើសរើសស្រុកជាមុន"
                  : "Select district first"
            }
            emptyLabel={isKm ? "រកមិនឃើញឃុំ" : "No matching commune"}
            items={communes}
            value={communeCode}
            disabled={disabled || !districtCode}
            loading={communesLoading}
            locale={locale}
            onClear={communeCode ? () => selectCommune("") : undefined}
            onSelect={(nextCommuneCode) => {
              selectCommune(nextCommuneCode)
            }}
          />
        ) : null}
      </div>

      {showStreet ? (
        <Input
          id={`${idPrefix}-street`}
          label={isKm ? "ផ្លូវ ផ្ទះលេខ ឬទីតាំងសម្គាល់" : "Street & landmark"}
          placeholder={
            streetPlaceholder ??
            (isKm
              ? "ផ្ទះលេខ ១២ ផ្លូវ ៣០៦ ជិតផ្សារ"
              : "House #, street, or nearby landmark")
          }
          value={value?.street ?? ""}
          isDisabled={disabled || !provinceCode}
          onChange={(value) => updateStreet(value)}
        />
      ) : null}

      {showCoordinates ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <Input
                id={`${idPrefix}-coords`}
                label={
                  isKm
                    ? "តំណ Google Maps ឬកូអរដោណេ"
                    : "Map pin (Google Maps link or lat, lng)"
                }
                placeholder="11.5564, 104.9282"
                value={mapsInput}
                isDisabled={disabled || !provinceCode}
                errorMessage={coordError ?? undefined}
                onChange={(value) => handleApplyMapsInput(value)}
                isInvalid={Boolean(coordError)}
                validationBehavior="aria"
              />
            </div>
            <LoadingButton
              variant="secondary"
              size="small"
              leadingIcon={RiFocus3Line}
              isLoading={gpsLoading}
              type="button"
              disabled={disabled || !provinceCode || gpsLoading}
              onClick={handleUseGps}
            >
              {isKm ? "ប្រើ GPS" : "Use GPS"}
            </LoadingButton>
          </div>
          {value?.coordinates ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-button-default bg-background-secondary-default px-3 py-1.5">
              <span className="font-mono text-body-2-regular text-text-secondary tabular-nums">
                {`${value.coordinates.lat.toFixed(6)}, ${value.coordinates.lng.toFixed(6)}`}
              </span>
              {!disabled ? (
                <button
                  type="button"
                  onClick={() => {
                    setMapsInput("")
                    updateCoordinates(null)
                  }}
                  className="inline-flex items-center gap-1 text-body-2-regular text-text-tertiary transition-colors duration-150 ease-out hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none"
                >
                  <RiCloseLine aria-hidden="true" className="size-3" />
                  <span>{isKm ? "លុប" : "Remove pin"}</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {errorMessage ? (
        <p className="text-body-2-regular text-text-error-primary">
          {errorMessage}
        </p>
      ) : null}
    </div>
  )
}
