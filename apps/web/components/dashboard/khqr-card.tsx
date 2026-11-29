"use client"

import * as React from "react"

import { Button } from "@workspace/ui/components/ui/button"
import { Separator } from "@workspace/ui/components/ui/separator"
import { toast } from "@workspace/ui/components/ui/toast"
import { formatMoney, type Currency } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

interface KhqrCardProps {
  merchantName: string
  bakongAccountId: string
  amountMinorUsd: number
  currency: Currency
  orderNumber?: string
  compact?: boolean
  showActions?: boolean
  className?: string
}

/** Deterministic 21x21 QR-like matrix for KHQR preview cards without external image dependencies. */
function buildQrCells(seed: string): boolean[] {
  const size = 21
  const cells: boolean[] = Array(size * size).fill(false)

  const markFinder = (ox: number, oy: number) => {
    for (let y = 0; y < 7; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        const border = x === 0 || x === 6 || y === 0 || y === 6
        const inner = x >= 2 && x <= 4 && y >= 2 && y <= 4
        cells[(oy + y) * size + (ox + x)] = border || inner
      }
    }
  }

  markFinder(0, 0)
  markFinder(size - 7, 0)
  markFinder(0, size - 7)

  let hash = 2166136261
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const inFinder =
        (x < 8 && y < 8) || (x >= size - 8 && y < 8) || (x < 8 && y >= size - 8)
      const inCenterBadge = x >= 8 && x <= 12 && y >= 8 && y <= 12
      if (inFinder || inCenterBadge) continue
      hash ^= (x + 1) * 37 + (y + 1) * 97
      hash = Math.imul(hash, 16777619)
      cells[y * size + x] = (hash & 1) === 1
    }
  }

  return cells
}

/** Cambodian KHQR-styled preview card using semantic theme tokens and crisp tabular currency. */
export function KhqrCard({
  merchantName,
  bakongAccountId,
  amountMinorUsd,
  currency,
  orderNumber,
  compact = false,
  showActions = true,
  className,
}: KhqrCardProps) {
  const [copied, setCopied] = React.useState(false)
  const copyTimerRef = React.useRef<number | null>(null)
  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])
  const formattedAmount = formatMoney(amountMinorUsd, currency)
  const cells = React.useMemo(
    () =>
      buildQrCells(
        `${merchantName}|${bakongAccountId}|${amountMinorUsd}|${orderNumber ?? ""}`
      ),
    [merchantName, bakongAccountId, amountMinorUsd, orderNumber]
  )

  const handleCopyAmount = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(formattedAmount)
    }
    setCopied(true)
    toast.success({ heading: `Copied ${formattedAmount}` })
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null
      setCopied(false)
    }, 1800)
  }

  const handleSavePreview = () => {
    toast.success({ heading: "KHQR card saved as PNG" })
  }

  return (
    <div
      className={cn(
        "flex w-full max-w-xs flex-col overflow-hidden rounded-xl border border-border-gray bg-bg-primary",
        className
      )}
    >
      <div className="flex items-center justify-between bg-red-emphasis px-4 py-2.5 text-text-white dark:text-text-black">
        <span className="text-body-small-medium tracking-wide">KHQR</span>
        {orderNumber ? (
          <span className="font-mono text-body-mini-regular tabular-nums">
            #{orderNumber}
          </span>
        ) : (
          <span className="text-body-mini-regular">Bakong</span>
        )}
      </div>

      <div className={cn("flex flex-col gap-3", compact ? "p-3" : "p-4")}>
        <div className="flex flex-col gap-0.5">
          <span className="truncate text-body-small-medium text-text-primary">
            {merchantName}
          </span>
          <span className="text-title-mini-medium text-text-primary tabular-nums">
            {formattedAmount}
          </span>
          <span className="truncate font-mono text-body-mini-regular text-text-tertiary">
            {bakongAccountId}
          </span>
        </div>

        <Separator />

        <div className="flex items-center justify-center rounded-lg bg-text-white p-3">
          <svg
            viewBox="0 0 21 21"
            role="img"
            aria-label={`KHQR code for ${merchantName} ${formattedAmount}`}
            className={cn(
              "text-text-black",
              compact ? "size-32" : "size-40"
            )}
          >
            {cells.map((filled, idx) => {
              if (!filled) return null
              const x = idx % 21
              const y = Math.floor(idx / 21)
              return (
                <rect
                  key={idx}
                  x={x}
                  y={y}
                  width={1}
                  height={1}
                  fill="currentColor"
                />
              )
            })}
            <rect
              x={8.2}
              y={8.2}
              width={4.6}
              height={4.6}
              rx={1}
              className="fill-red-emphasis"
            />
            <text
              x={10.5}
              y={11.3}
              textAnchor="middle"
              fontSize={2.6}
              className="fill-text-white font-medium dark:fill-text-black"
            >
              {currency === "KHR" ? "៛" : "$"}
            </text>
          </svg>
        </div>

        {showActions ? (
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              mode="secondary"
              size="small"
              className="w-full"
              onClick={handleSavePreview}
            >
              Save QR
            </Button>
            <Button
              mode="secondary"
              size="small"
              className="w-full"
              onClick={handleCopyAmount}
            >
              {copied ? "Copied" : "Copy amount"}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
