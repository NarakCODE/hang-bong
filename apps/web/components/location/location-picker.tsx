"use client"

import * as React from "react"
import { CheckIcon, LocateFixedIcon, XIcon } from "lucide-react"

import type { StructuredLocationInputDto } from "@hangbong/contracts"
import {
  getDistrictByCode,
  getDistrictsByProvince,
  getProvinceByCode,
  getProvinces,
  loadCommuneByCode,
  loadCommunesByDistrict,
  parseMapsCoordinates,
  searchDivisions,
  type CommuneDivision,
} from "@hangbong/location"
import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Combobox } from "@workspace/ui/components/ui/combobox"
import { Input } from "@workspace/ui/components/ui/input"
import { cn } from "@/lib/utils"

interface DivisionComboboxProps<
  T extends { readonly code: string; readonly nameEn: string; readonly nameKm: string },
> {
  id?: string
  label: string
  placeholder: string
  searchPlaceholder: string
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
  T extends { readonly code: string; readonly nameEn: string; readonly nameKm: string },
>({
  id,
  label,
  placeholder,
  searchPlaceholder,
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
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const isKm = locale === "km"

  const selected = React.useMemo(
    () => items.find((item) => item.code === value) ?? null,
    [items, value]
  )

  const filtered = React.useMemo(
    () => searchDivisions(items, search),
    [items, search]
  )

  const triggerText = selected
    ? isKm
      ? `${selected.nameKm} (${selected.nameEn})`
      : selected.nameEn
    : placeholder

  return (
    <div
      className={cn(
        layout === "row"
          ? "flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3"
          : "flex flex-col gap-1.5"
      )}
    >
      <div
        className={cn(
          "flex items-center justify-between gap-2",
          layout === "row" && "sm:w-36 sm:shrink-0"
        )}
      >
        <label
          htmlFor={id}
          className={cn(
            "text-body-mini-medium text-text-secondary",
            isKm && "leading-relaxed"
          )}
        >
          {label}
        </label>
        {onClear && value && !disabled ? (
          <button
            type="button"
            onClick={onClear}
            className="text-body-mini-regular text-text-tertiary transition-colors duration-150 ease-out hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
          >
            {isKm ? "សម្អាត" : "Clear"}
          </button>
        ) : null}
      </div>
      <div className={layout === "row" ? "min-w-0 flex-1" : undefined}>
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
          loading={{ isLoading: loading }}
          aria-label={label}
          className="w-full font-normal"
          childrenClassName={cn(
            "text-body-small-regular truncate",
            selected ? "text-text-primary" : "text-text-tertiary",
            isKm && "leading-relaxed"
          )}
        >
          {triggerText}
        </Combobox.Trigger>

        <Combobox.Content
          fullWidth
          align="start"
          sideOffset={6}
          className="z-70 border border-border-gray"
        >
          <Combobox.Command shouldFilter={false}>
            <Combobox.Input
              placeholder={searchPlaceholder}
              value={search}
              onValueChange={setSearch}
              onClear={() => setSearch("")}
              clearLabel={isKm ? "សម្អាត" : "Clear search"}
              loading={loading}
            />
            <Combobox.List height={220}>
              {filtered.length === 0 ? (
                <div className="px-3 py-5 text-center text-body-small-regular text-text-tertiary">
                  {emptyLabel}
                </div>
              ) : (
                <Combobox.Group>
                  {filtered.map((item) => {
                    const isSelected = item.code === value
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
  T extends { readonly code: string; readonly nameEn: string; readonly nameKm: string },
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
    (patch: Partial<StructuredLocationInputDto>): StructuredLocationInputDto | null => {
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
          isKm
            ? "មិនអាចទទួលយកទីតាំង GPS បានទេ។"
            : "Could not read GPS coordinates."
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
    <div className={cn("flex flex-col gap-3", className)}>
      <div
        className={cn(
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
          searchPlaceholder={
            isKm ? "ស្វែងរកខេត្ត..." : "Search province or PCode..."
          }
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
            searchPlaceholder={
              isKm ? "ស្វែងរកស្រុក / ខណ្ឌ..." : "Search district or PCode..."
            }
            emptyLabel={isKm ? "រកមិនឃើញស្រុក" : "No matching district"}
            items={districts}
            value={districtCode}
            disabled={disabled || !provinceCode}
            locale={locale}
            onClear={
              districtCode
                ? () => selectDistrict("")
                : undefined
            }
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
            searchPlaceholder={
              isKm ? "ស្វែងរកឃុំ / សង្កាត់..." : "Search commune or PCode..."
            }
            emptyLabel={isKm ? "រកមិនឃើញឃុំ" : "No matching commune"}
            items={communes}
            value={communeCode}
            disabled={disabled || !districtCode}
            loading={communesLoading}
            locale={locale}
            onClear={
              communeCode ? () => selectCommune("") : undefined
            }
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
          disabled={disabled || !provinceCode}
          onChange={(event) => updateStreet(event.target.value)}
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
                disabled={disabled || !provinceCode}
                onChange={(event) => handleApplyMapsInput(event.target.value)}
                error={Boolean(coordError)}
                errorMessage={coordError ?? undefined}
              />
            </div>
            <Button
              type="button"
              mode="secondary"
              size="default"
              disabled={disabled || !provinceCode || gpsLoading}
              iconStart={<LocateFixedIcon aria-hidden="true" />}
              loading={{ isLoading: gpsLoading }}
              onClick={handleUseGps}
            >
              {isKm ? "ប្រើ GPS" : "Use GPS"}
            </Button>
          </div>
          {value?.coordinates ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-gray bg-bg-secondary px-3 py-1.5">
              <span className="font-mono text-body-mini-regular text-text-secondary tabular-nums">
                {`${value.coordinates.lat.toFixed(6)}, ${value.coordinates.lng.toFixed(6)}`}
              </span>
              {!disabled ? (
                <button
                  type="button"
                  onClick={() => {
                    setMapsInput("")
                    updateCoordinates(null)
                  }}
                  className="inline-flex items-center gap-1 text-body-mini-regular text-text-tertiary transition-colors duration-150 ease-out hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                >
                  <XIcon aria-hidden="true" className="size-3" />
                  <span>{isKm ? "លុប" : "Remove pin"}</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {errorMessage ? (
        <p className="text-body-mini-regular text-red-emphasis">{errorMessage}</p>
      ) : null}
    </div>
  )
}

export interface ZoneCoverageSelectorProps {
  provinceCodes: string[]
  districtCodes: string[]
  communeCodes: string[]
  onChange: (next: {
    provinceCodes: string[]
    districtCodes: string[]
    communeCodes: string[]
  }) => void
  locale?: "en" | "km"
  disabled?: boolean
}

export function ZoneCoverageSelector({
  provinceCodes,
  districtCodes,
  communeCodes,
  onChange,
  locale = "en",
  disabled = false,
}: ZoneCoverageSelectorProps) {
  const isKm = locale === "km"
  const provinces = React.useMemo(() => getProvinces(), [])
  const [pickerProvince, setPickerProvince] = React.useState(
    provinceCodes[0] ?? "12"
  )
  const [pickerDistrict, setPickerDistrict] = React.useState("")
  const [pickerCommuneState, setPickerCommuneState] = React.useState<{
    districtCode: string
    items: readonly CommuneDivision[]
  } | null>(null)
  const communes =
    pickerDistrict && pickerCommuneState?.districtCode === pickerDistrict
      ? pickerCommuneState.items
      : []
  const communesLoading = Boolean(
    pickerDistrict && pickerCommuneState?.districtCode !== pickerDistrict
  )
  const [communeNamesByCode, setCommuneNamesByCode] = React.useState<
    Record<string, { nameEn: string; nameKm: string }>
  >({})

  const districts = React.useMemo(
    () => (pickerProvince ? getDistrictsByProvince(pickerProvince) : []),
    [pickerProvince]
  )

  React.useEffect(() => {
    if (!pickerDistrict) return
    let cancelled = false
    void loadCommunesByDistrict(pickerDistrict)
      .then((items) => {
        if (!cancelled) {
          setPickerCommuneState({ districtCode: pickerDistrict, items })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPickerCommuneState({ districtCode: pickerDistrict, items: [] })
        }
      })
    return () => {
      cancelled = true
    }
  }, [pickerDistrict])

  React.useEffect(() => {
    if (communeCodes.length === 0) return
    let cancelled = false
    void Promise.all(communeCodes.map((code) => loadCommuneByCode(code))).then(
      (rows) => {
        if (cancelled) return
        setCommuneNamesByCode((prev) => {
          const next = { ...prev }
          for (const row of rows) {
            if (row) next[row.code] = { nameEn: row.nameEn, nameKm: row.nameKm }
          }
          return next
        })
      }
    )
    return () => {
      cancelled = true
    }
  }, [communeCodes])

  const toggleProvince = (code: string) => {
    const exists = provinceCodes.includes(code)
    onChange({
      provinceCodes: exists
        ? provinceCodes.filter((c) => c !== code)
        : [...provinceCodes, code],
      districtCodes,
      communeCodes,
    })
  }

  const toggleDistrict = (code: string) => {
    const exists = districtCodes.includes(code)
    onChange({
      provinceCodes,
      districtCodes: exists
        ? districtCodes.filter((c) => c !== code)
        : [...districtCodes, code],
      communeCodes,
    })
  }

  const toggleCommune = (code: string) => {
    const exists = communeCodes.includes(code)
    onChange({
      provinceCodes,
      districtCodes,
      communeCodes: exists
        ? communeCodes.filter((c) => c !== code)
        : [...communeCodes, code],
    })
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border-gray pt-4">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <span
            className={cn(
              "text-body-small-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm
              ? "តំបន់គ្របដណ្តប់ស្វ័យប្រវត្តិ"
              : "Cambodia division matching"}
          </span>
          <span
            className={cn(
              "shrink-0 text-body-mini-regular text-text-tertiary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm ? "ជម្រើស" : "Optional"}
          </span>
        </div>
        <span
          className={cn(
            "max-w-prose text-body-mini-regular text-text-secondary",
            isKm && "leading-relaxed"
          )}
        >
          {isKm
            ? "ភ្ជាប់ខេត្ត ខណ្ឌ ឬសង្កាត់ ដើម្បីផ្គូផ្គងថ្លៃដឹកជញ្ជូនដោយស្វ័យប្រវត្តិ។"
            : "Bind provinces, districts, or communes so checkout matches this zone automatically."}
        </span>
      </div>

      <div className="flex flex-col gap-2.5">
        <DivisionCombobox
          layout="row"
          id="zone-cov-province"
          label={isKm ? "បន្ថែមខេត្ត" : "Add province"}
          placeholder={isKm ? "ជ្រើសរើសខេត្ត" : "Toggle province"}
          searchPlaceholder="Search province..."
          emptyLabel="No matching province"
          items={provinces}
          value={pickerProvince}
          disabled={disabled}
          locale={locale}
          onSelect={(code) => {
            setPickerProvince(code)
            setPickerDistrict("")
            toggleProvince(code)
          }}
        />
        <DivisionCombobox
          layout="row"
          id="zone-cov-district"
          label={isKm ? "បន្ថែមខណ្ឌ / ស្រុក" : "Add district"}
          placeholder={isKm ? "ជ្រើសរើសស្រុក" : "Toggle district"}
          searchPlaceholder="Search district..."
          emptyLabel="No matching district"
          items={districts}
          value={pickerDistrict}
          disabled={disabled || !pickerProvince}
          locale={locale}
          onSelect={(code) => {
            setPickerDistrict(code)
            toggleDistrict(code)
          }}
        />
        <DivisionCombobox
          layout="row"
          id="zone-cov-commune"
          label={isKm ? "បន្ថែមសង្កាត់ / ឃុំ" : "Add commune"}
          placeholder={
            pickerDistrict
              ? isKm
                ? "ជ្រើសរើសសង្កាត់"
                : "Toggle commune"
              : isKm
                ? "ជ្រើសរើសស្រុកជាមុន"
                : "Pick district first"
          }
          searchPlaceholder="Search commune..."
          emptyLabel="No matching commune"
          items={communes}
          value=""
          disabled={disabled || !pickerDistrict}
          loading={communesLoading}
          locale={locale}
          onSelect={(code) => toggleCommune(code)}
        />
      </div>

      {provinceCodes.length > 0 ||
      districtCodes.length > 0 ||
      communeCodes.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {provinceCodes.map((code) => {
            const p = getProvinceByCode(code)
            return (
              <button
                key={`p-${code}`}
                type="button"
                disabled={disabled}
                onClick={() => toggleProvince(code)}
                className="inline-flex items-center gap-1 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Badge
                  title={`${p ? (isKm ? p.nameKm : p.nameEn) : code} ×`}
                  type="gray"
                  size="micro"
                />
              </button>
            )
          })}
          {districtCodes.map((code) => {
            const d = getDistrictByCode(code)
            return (
              <button
                key={`d-${code}`}
                type="button"
                disabled={disabled}
                onClick={() => toggleDistrict(code)}
                className="inline-flex items-center gap-1 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Badge
                  title={`${d ? (isKm ? d.nameKm : d.nameEn) : code} ×`}
                  type="blue"
                  size="micro"
                />
              </button>
            )
          })}
          {communeCodes.map((code) => {
            const c = communeNamesByCode[code]
            return (
              <button
                key={`c-${code}`}
                type="button"
                disabled={disabled}
                onClick={() => toggleCommune(code)}
                className="inline-flex items-center gap-1 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Badge
                  title={`${c ? (isKm ? c.nameKm : c.nameEn) : code} ×`}
                  type="green"
                  size="micro"
                />
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
