import {
  defaultPrintConfig,
  storePrintConfigSchema,
  type StorePrintConfig,
} from "@hangbong/contracts"

export function normalizeStorePrintConfig(
  raw: unknown,
  fallbackAutoPrint?: boolean
): StorePrintConfig {
  const base =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? { ...(raw as Record<string, unknown>) }
      : {}
  if (
    typeof base.autoPrint80mmOnPaid !== "boolean" &&
    typeof fallbackAutoPrint === "boolean"
  ) {
    base.autoPrint80mmOnPaid = fallbackAutoPrint
  }
  const parsed = storePrintConfigSchema.safeParse(base)
  if (parsed.success) return parsed.data
  const fallback = defaultPrintConfig()
  return typeof fallbackAutoPrint === "boolean"
    ? { ...fallback, autoPrint80mmOnPaid: fallbackAutoPrint }
    : fallback
}
