import type { Currency, PaywayEnvironment } from "@hangbong/contracts"
import type { Order, PaymentTransaction, PaywayCheckResult } from "@hangbong/db"

export const PAYWAY_SWEEP_INTERVAL_MS = 60_000
export const PAYWAY_SETTLEMENT_ROLLUP_CRON = "15 0 * * *"
export const PAYWAY_PENDING_MIN_AGE_MS = 120_000

export type StorePaywayCredsSnapshot = {
  environment: PaywayEnvironment
  merchantId: string | null
  apiKey: string | null
}

export type PaywaySweepDeps = {
  limit: number
  olderThanMs?: number
  listPending: (
    limit: number,
    olderThanMs: number
  ) => Promise<PaymentTransaction[]>
  getStoreCredentials: (storeId: string) => Promise<StorePaywayCredsSnapshot>
  checkTransaction: (
    tx: PaymentTransaction,
    creds: StorePaywayCredsSnapshot
  ) => Promise<PaywayCheckResult>
  settleByTranId: (input: {
    tranId: string
    externalRef?: string | null
    callbackPayload?: Record<string, unknown> | null
  }) => Promise<{
    alreadySettled: boolean
    transaction: PaymentTransaction
    order: Order | null
  }>
  markFailed: (txId: string, raw: Record<string, unknown>) => Promise<void>
  onOrderSettled: (order: Order, tx: PaymentTransaction) => Promise<void>
  logger?: Pick<Console, "error" | "log">
}

function formatDateInTimeZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}

export function computeSettlementRollupDates(
  now: Date = new Date(),
  timeZone: string = "Asia/Phnom_Penh"
): [string, string] {
  const today = formatDateInTimeZone(now, timeZone)
  const yesterday = formatDateInTimeZone(
    new Date(now.getTime() - 24 * 60 * 60 * 1000),
    timeZone
  )
  return [yesterday, today]
}

export async function runPaywayReconcileSweep(deps: PaywaySweepDeps): Promise<{
  checked: number
  settled: number
  failed: number
  errors: number
}> {
  const log = deps.logger ?? console
  const pending = await deps.listPending(
    deps.limit,
    deps.olderThanMs ?? PAYWAY_PENDING_MIN_AGE_MS
  )

  let settled = 0
  let failed = 0
  let errors = 0

  for (const tx of pending) {
    if (!tx.tranId) continue
    try {
      const creds = await deps.getStoreCredentials(tx.storeId)
      const check = await deps.checkTransaction(tx, creds)

      if (check.state === "settled") {
        const res = await deps.settleByTranId({
          tranId: tx.tranId,
          externalRef: check.apv ?? tx.tranId,
          callbackPayload: check.raw,
        })
        if (!res.alreadySettled) {
          settled += 1
          if (res.order) {
            await deps.onOrderSettled(res.order, res.transaction)
          }
        }
      } else if (check.state === "failed") {
        await deps.markFailed(tx.id, check.raw)
        failed += 1
      } else if (check.state === "error") {
        errors += 1
        log.error(
          JSON.stringify({
            scope: "payway-reconcile",
            event: "check_error",
            storeId: tx.storeId,
            tranId: tx.tranId,
            message: check.message,
          })
        )
      }
    } catch (error) {
      errors += 1
      log.error(
        JSON.stringify({
          scope: "payway-reconcile",
          event: "sweep_item_failed",
          storeId: tx.storeId,
          tranId: tx.tranId,
          message: error instanceof Error ? error.message : "Unknown error",
        })
      )
    }
  }

  return {
    checked: pending.length,
    settled,
    failed,
    errors,
  }
}

export function normalizeCheckCurrency(currency: string): Currency {
  return currency === "KHR" ? "KHR" : "USD"
}
