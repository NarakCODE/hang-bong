import {
  CUSTOMER_LABEL_COLORS,
  type CustomerLabelColor,
  type CustomerLabelDto,
  type CustomerLabelPresetColor,
} from "@hangbong/contracts"

/** Mirrors `updateCustomerBodySchema.labelIds` in `@hangbong/contracts`. */
export const MAX_LABELS_PER_CUSTOMER = 20
export const MAX_LABEL_NAME_LENGTH = 40
/** Mirrors `MAX_STORE_CUSTOMER_LABELS` in `apps/api`. */
export const MAX_LABELS_PER_STORE = 50

export function isPresetLabelColor(
  color: CustomerLabelColor
): color is CustomerLabelPresetColor {
  return CUSTOMER_LABEL_COLORS.some((preset) => preset === color)
}

const normalizeName = (name: string) => name.trim().toLowerCase()

export function findLabelByName(
  labels: readonly CustomerLabelDto[],
  name: string,
  exceptId?: string
): CustomerLabelDto | undefined {
  const target = normalizeName(name)
  if (!target) return undefined
  return labels.find(
    (label) => label.id !== exceptId && normalizeName(label.name) === target
  )
}

/** Same order the API returns, so a cached change doesn't jump on refetch. */
export function sortLabels(
  labels: readonly CustomerLabelDto[]
): CustomerLabelDto[] {
  return [...labels].sort((a, b) =>
    normalizeName(a.name).localeCompare(normalizeName(b.name))
  )
}

export function searchLabels(
  labels: readonly CustomerLabelDto[],
  search: string
): CustomerLabelDto[] {
  const target = normalizeName(search)
  return labels.filter((label) => normalizeName(label.name).includes(target))
}

/** Least-used color, so labels created without picking one stay distinct. Gray is left for deliberate use. */
export function nextLabelColor(
  labels: readonly Pick<CustomerLabelDto, "color">[]
): CustomerLabelPresetColor {
  const candidates = CUSTOMER_LABEL_COLORS.filter((color) => color !== "gray")
  const uses = (color: CustomerLabelPresetColor) =>
    labels.filter((label) => label.color === color).length
  return candidates.reduce((best, color) =>
    uses(color) < uses(best) ? color : best
  )
}

export function toggleLabelId(
  ids: readonly string[],
  labelId: string
): string[] {
  return ids.includes(labelId)
    ? ids.filter((id) => id !== labelId)
    : [...ids, labelId]
}
