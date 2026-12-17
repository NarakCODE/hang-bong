export function formatStorageBytes(
  bytes: number,
  locale: "en" | "km" = "en"
): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0
  const nf = new Intl.NumberFormat(locale === "km" ? "km-KH" : "en-US", {
    maximumFractionDigits: 1,
  })
  const gb = 1024 * 1024 * 1024
  const mb = 1024 * 1024
  if (safe >= gb) {
    return `${nf.format(safe / gb)} GB`
  }
  return `${nf.format(safe / mb)} MB`
}

export function getMediaQuotaTone(
  usedBytes: number,
  limitBytes: number,
  assetCount: number,
  maxAssets: number
): "neutral" | "amber" | "red" {
  const byteRatio = limitBytes > 0 ? usedBytes / limitBytes : 1
  const countRatio = maxAssets > 0 ? assetCount / maxAssets : 1
  const ratio = Math.max(byteRatio, countRatio)
  if (ratio >= 1) return "red"
  if (ratio >= 0.8) return "amber"
  return "neutral"
}

export function mergeSelectedMediaUrls(
  existing: readonly string[],
  selected: readonly string[],
  maxCount: number
): string[] {
  const seen = new Set(existing)
  const merged = [...existing]
  for (const url of selected) {
    const trimmed = url.trim()
    if (!trimmed || seen.has(trimmed)) continue
    if (merged.length >= maxCount) break
    seen.add(trimmed)
    merged.push(trimmed)
  }
  return merged
}
