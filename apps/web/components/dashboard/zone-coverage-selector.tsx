"use client"

import * as React from "react"
import { RiCloseLine } from "@remixicon/react"

import {
  getDistrictByCode,
  getDistrictsByProvince,
  getProvinceByCode,
  getProvinces,
  loadCommuneByCode,
  loadCommunesByDistrict,
  type CommuneDivision,
} from "@hangbong/location"
import { Chip, type ChipColor } from "@workspace/ui/components/base/badges/chip"
import { cx } from "@workspace/ui/utils/cx"
import {
  SearchSelect,
  type SearchSelectOption,
} from "@/components/ui/search-select"

function toOptions(
  divisions: readonly { code: string; nameEn: string; nameKm: string }[],
  isKm: boolean
): SearchSelectOption[] {
  return divisions.map((division) => ({
    id: division.code,
    label: isKm ? division.nameKm : division.nameEn,
    keywords: [division.nameEn, division.nameKm, division.code],
  }))
}

/** A covered province, district or commune. Pressing it removes it. */
function CoverageChip({
  name,
  color,
  isKm,
  isDisabled,
  onRemove,
}: {
  name: string
  color: ChipColor
  isKm: boolean
  isDisabled: boolean
  onRemove: () => void
}) {
  return (
    <button
      type="button"
      disabled={isDisabled}
      onClick={onRemove}
      aria-label={isKm ? `ដក ${name}` : `Remove ${name}`}
      className="cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring disabled:cursor-default"
    >
      <Chip variant="caption" color={color}>
        <span className="inline-flex items-center gap-1">
          {name}
          <RiCloseLine aria-hidden="true" className="size-3" />
        </span>
      </Chip>
    </button>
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

  const nameOf = (division?: { nameEn: string; nameKm: string } | null) =>
    division ? (isKm ? division.nameKm : division.nameEn) : ""
  const provinceName = nameOf(getProvinceByCode(pickerProvince))
  const districtName = nameOf(getDistrictByCode(pickerDistrict))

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
    <div className="flex flex-col gap-3 border-t border-separator-border pt-4">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <span
            className={cx(
              "text-body-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm ? "តំបន់គ្របដណ្តប់ស្វ័យប្រវត្តិ" : "Cambodia division matching"}
          </span>
          <span
            className={cx(
              "shrink-0 text-body-2-regular text-text-tertiary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm ? "ជម្រើស" : "Optional"}
          </span>
        </div>
        <span
          className={cx(
            "max-w-prose text-body-2-regular text-text-secondary",
            isKm && "leading-relaxed"
          )}
        >
          {isKm
            ? "ភ្ជាប់ខេត្ត ខណ្ឌ ឬសង្កាត់ ដើម្បីផ្គូផ្គងថ្លៃដឹកជញ្ជូនដោយស្វ័យប្រវត្តិ។"
            : "Bind provinces, districts, or communes so checkout matches this zone automatically."}
        </span>
      </div>

      <div className="flex flex-col gap-3">
        <SearchSelect
          label={isKm ? "បន្ថែមខេត្ត" : "Add province"}
          placeholder={isKm ? "ស្វែងរកខេត្ត" : "Search provinces"}
          emptyMessage={isKm ? "រកមិនឃើញខេត្ត" : "No matching province"}
          isDisabled={disabled}
          options={toOptions(provinces, isKm)}
          value={null}
          onChange={(code) => {
            setPickerProvince(code)
            setPickerDistrict("")
            if (!provinceCodes.includes(code)) toggleProvince(code)
          }}
        />
        <SearchSelect
          label={
            isKm
              ? `បន្ថែមខណ្ឌ / ស្រុក ក្នុង${provinceName}`
              : `Add district in ${provinceName}`
          }
          placeholder={isKm ? "ស្វែងរកស្រុក" : "Search districts"}
          emptyMessage={isKm ? "រកមិនឃើញស្រុក" : "No matching district"}
          isDisabled={disabled || !pickerProvince}
          options={toOptions(districts, isKm)}
          value={null}
          onChange={(code) => {
            setPickerDistrict(code)
            if (!districtCodes.includes(code)) toggleDistrict(code)
          }}
        />
        <SearchSelect
          label={
            districtName
              ? isKm
                ? `បន្ថែមសង្កាត់ / ឃុំ ក្នុង${districtName}`
                : `Add commune in ${districtName}`
              : isKm
                ? "បន្ថែមសង្កាត់ / ឃុំ"
                : "Add commune"
          }
          placeholder={
            pickerDistrict
              ? isKm
                ? "ស្វែងរកសង្កាត់"
                : "Search communes"
              : isKm
                ? "ជ្រើសរើសស្រុកជាមុន"
                : "Pick a district first"
          }
          emptyMessage={
            communesLoading
              ? isKm
                ? "កំពុងផ្ទុក…"
                : "Loading…"
              : isKm
                ? "រកមិនឃើញសង្កាត់"
                : "No matching commune"
          }
          isDisabled={disabled || !pickerDistrict}
          options={toOptions(communes, isKm)}
          value={null}
          onChange={(code) => {
            if (!communeCodes.includes(code)) toggleCommune(code)
          }}
        />
      </div>

      {provinceCodes.length > 0 ||
      districtCodes.length > 0 ||
      communeCodes.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {provinceCodes.map((code) => {
            const p = getProvinceByCode(code)
            return (
              <CoverageChip
                key={`p-${code}`}
                name={p ? (isKm ? p.nameKm : p.nameEn) : code}
                color="soft"
                isKm={isKm}
                isDisabled={disabled}
                onRemove={() => toggleProvince(code)}
              />
            )
          })}
          {districtCodes.map((code) => {
            const d = getDistrictByCode(code)
            return (
              <CoverageChip
                key={`d-${code}`}
                name={d ? (isKm ? d.nameKm : d.nameEn) : code}
                color="blue"
                isKm={isKm}
                isDisabled={disabled}
                onRemove={() => toggleDistrict(code)}
              />
            )
          })}
          {communeCodes.map((code) => {
            const c = communeNamesByCode[code]
            return (
              <CoverageChip
                key={`c-${code}`}
                name={c ? (isKm ? c.nameKm : c.nameEn) : code}
                color="lime"
                isKm={isKm}
                isDisabled={disabled}
                onRemove={() => toggleCommune(code)}
              />
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
