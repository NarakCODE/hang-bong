"use client"

import * as React from "react"
import { CheckIcon, CopyIcon, ExternalLinkIcon } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Skeleton, SkeletonText } from "@workspace/ui/components/ui/skeleton"
import { toast } from "@workspace/ui/components/ui/toast"
import { runServerAction } from "@/hooks"
import { getEntryKit, type InboxEntryKitData } from "@/lib/api/inbox"
import type { Locale } from "@/lib/hangbong-types"
import { generateQrMatrix } from "@/lib/qr-svg"
import { cn } from "@/lib/utils"

interface EntryKitDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  storeId: string
  storeName: string
  locale: Locale
  impersonationSessionId?: string
}

export function EntryKitDialog({
  open,
  onOpenChange,
  storeId,
  storeName,
  locale,
  impersonationSessionId,
}: EntryKitDialogProps) {
  const [data, setData] = React.useState<InboxEntryKitData | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [copiedId, setCopiedId] = React.useState<string | null>(null)
  const copyTimerRef = React.useRef<number | null>(null)

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const loadEntryKit = React.useCallback(async () => {
    if (!storeId) return
    setLoading(true)
    setError(null)
    const res = await runServerAction(() =>
      getEntryKit(storeId, impersonationSessionId)
    )
    if (!res.ok) {
      setError(res.message)
      setLoading(false)
      return
    }
    setData(res.data)
    setLoading(false)
  }, [impersonationSessionId, storeId])

  React.useEffect(() => {
    if (!open || !storeId) return
    let active = true
    void (async () => {
      await Promise.resolve()
      if (!active) return
      await loadEntryKit()
    })()
    return () => {
      active = false
    }
  }, [loadEntryKit, open, storeId])

  const qrSource = data?.qrPayload || data?.deepLink || ""
  const qrMatrix = React.useMemo(
    () => (qrSource ? generateQrMatrix(qrSource) : null),
    [qrSource]
  )

  const handleCopy = (id: string, value: string, label: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(value)
    }
    setCopiedId(id)
    toast.success({ heading: `Copied ${label}` })
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null
      setCopiedId(null)
    }, 1800)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        variant="structured"
        size="lg"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
      >
        <DialogHeader divider>
          <div className="flex items-start justify-between gap-3">
            <DialogTitle className={locale === "km" ? "leading-relaxed" : undefined}>
              {locale === "km" ? "កញ្ចប់តំណភ្ជាប់ Bot" : "Bot entry kit"}
            </DialogTitle>
            <DialogCloseButton />
          </div>
          <DialogDescription className={locale === "km" ? "leading-relaxed" : undefined}>
            {locale === "km"
              ? `ចែករំលែក QR កូដ ឬតំណភ្ជាប់ Telegram សម្រាប់ ${storeName}។`
              : `Share your Telegram bot link and QR code so customers can message ${storeName}.`}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="flex max-h-[68vh] flex-col gap-5 overflow-y-auto">
          {loading ? (
            <div className="flex flex-col items-center gap-4 py-4">
              <Skeleton className="size-44 rounded-lg" />
              <SkeletonText variant="text-body-small-regular" width="60%" />
            </div>
          ) : error ? (
            <EmptyState
              size="section"
              icon="warning"
              title="Could not load bot entry kit"
              description={error}
              action={
                <Button
                  mode="secondary"
                  size="small"
                  iconStart="refresh"
                  onClick={() => void loadEntryKit()}
                >
                  Retry
                </Button>
              }
            />
          ) : !data?.botConnected || !data.deepLink ? (
            <EmptyState
              size="section"
              icon="bot"
              title="Connect your Telegram bot first"
              description="Link your bot token in onboarding or store settings to generate a scannable QR code and deep links."
              action={
                <Button
                  mode="primary"
                  size="small"
                  href={`/onboarding?store=${storeId}&step=bot`}
                >
                  Connect bot
                </Button>
              }
            />
          ) : (
            <>
              <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start sm:gap-5">
                {qrMatrix ? (
                  <div className="shrink-0 rounded-xl bg-text-white p-3 text-text-black ring-1 ring-inset ring-border">
                    <svg
                      viewBox={`-2 -2 ${qrMatrix.size + 4} ${qrMatrix.size + 4}`}
                      role="img"
                      aria-label={`QR code for ${data.deepLink}`}
                      className="size-36"
                    >
                      {qrMatrix.modules.map((filled, idx) => {
                        if (!filled) return null
                        const x = idx % qrMatrix.size
                        const y = Math.floor(idx / qrMatrix.size)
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
                    </svg>
                  </div>
                ) : null}

                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <span className="text-body-small-medium text-text-primary">
                      Store Telegram link
                    </span>
                    <span className="truncate font-mono text-body-small-regular text-text-secondary">
                      {data.deepLink}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      mode="primary"
                      size="small"
                      iconStart={
                        copiedId === "bot" ? (
                          <CheckIcon aria-hidden="true" />
                        ) : (
                          <CopyIcon aria-hidden="true" />
                        )
                      }
                      onClick={() =>
                        handleCopy("bot", data.deepLink!, "bot link")
                      }
                    >
                      {copiedId === "bot" ? "Copied" : "Copy bot link"}
                    </Button>
                    <Button mode="secondary" size="small" asChild>
                      <a
                        href={data.deepLink}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <span>Open in Telegram</span>
                        <ExternalLinkIcon
                          aria-hidden="true"
                          className="size-3.5 shrink-0"
                        />
                      </a>
                    </Button>
                  </div>
                </div>
              </div>

              <Separator />

              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-body-regular-medium text-text-primary">
                    Product deep links
                  </span>
                  <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                    {data.productLinks.length} active
                  </span>
                </div>

                {data.productLinks.length === 0 ? (
                  <p className="text-body-small-regular text-text-tertiary">
                    Publish active products to generate direct Telegram product
                    links.
                  </p>
                ) : (
                  <div className="flex flex-col divide-y divide-border-gray">
                    {data.productLinks.map((product) => {
                      const title =
                        locale === "km" && product.nameKm.trim()
                          ? product.nameKm
                          : product.name
                      const link = product.deepLink
                      const isCopied = copiedId === `product:${product.id}`
                      return (
                        <div
                          key={product.id}
                          className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1"
                        >
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span
                              className={cn(
                                "truncate text-body-small-medium text-text-primary",
                                locale === "km" && "leading-relaxed"
                              )}
                            >
                              {title}
                            </span>
                            {link ? (
                              <span className="truncate font-mono text-body-mini-regular text-text-tertiary">
                                {link}
                              </span>
                            ) : null}
                          </div>
                          {link ? (
                            <Button
                              type="button"
                              mode="secondary"
                              size="small"
                              iconStart={
                                isCopied ? (
                                  <CheckIcon aria-hidden="true" />
                                ) : (
                                  <CopyIcon aria-hidden="true" />
                                )
                              }
                              onClick={() =>
                                handleCopy(
                                  `product:${product.id}`,
                                  link,
                                  `${title} link`
                                )
                              }
                            >
                              {isCopied ? "Copied" : "Copy"}
                            </Button>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </DialogBody>

        <DialogFooter divider>
          <Button
            type="button"
            mode="secondary"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
