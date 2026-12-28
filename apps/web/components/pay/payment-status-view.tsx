"use client"

import * as React from "react"
import {
  DEFAULT_USD_TO_KHR_RATE,
  formatMinor,
  publicPaymentStatusSseEventSchema,
} from "@hangbong/contracts"
import {
  RiCheckLine,
  RiExternalLinkLine,
  RiRefreshLine,
  RiStore2Line,
  RiUpload2Line,
} from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import {
  Button,
  ButtonLink,
} from "@workspace/ui/components/base/buttons/button"
import { Input } from "@workspace/ui/components/base/input/input"
import { ProgressBar } from "@workspace/ui/components/base/progress/progress"
import { cx } from "@workspace/ui/utils/cx"
import { StepSwap } from "@/components/ui/step-swap"
import { toast } from "@/lib/toast"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import {
  useCheckPublicPayment,
  usePublicPaymentState,
  useSubmitPublicPaymentProof,
} from "@/hooks"
import {
  formatRemainingCountdown,
  formatVerificationSourceLabel,
  isPaymentVerificationSourceProvider,
} from "@/lib/chat-commerce-state"
import type { PublicPaymentStatusRecord } from "@/lib/api/pay-public"
import {
  computeOrderPaymentProgress,
  formatDualCurrencySummary,
} from "@/lib/finance-helpers"
import { toSafeMediaUrl } from "@/lib/media-url"
import { generateQrMatrix } from "@/lib/qr-svg"

interface PaymentStatusViewProps {
  initialPayment: PublicPaymentStatusRecord
  directSseOrigin?: string | null
}

function resolveSupportContact(
  supportHandle: string | null,
  storeName: string,
  locale: "en" | "km"
): { href: string; label: string } | null {
  const raw = supportHandle?.trim()
  if (!raw) return null
  if (/^https?:\/\//i.test(raw)) {
    const safe = toSafeActionUrl(raw)
    if (!safe) return null
    return {
      href: safe,
      label: locale === "km" ? `ទាក់ទង ${storeName}` : `Message ${storeName}`,
    }
  }
  const clean = raw.replace(/^@+/, "")
  if (!/^[A-Za-z0-9_]{3,64}$/.test(clean)) return null
  return {
    href: `https://t.me/${encodeURIComponent(clean)}`,
    label:
      locale === "km"
        ? `ទាក់ទង ${storeName} លើ Telegram`
        : `Message ${storeName} on Telegram`,
  }
}

function toSafeActionUrl(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString()
    }
  } catch {
    return null
  }
  return null
}

function formatVerifiedAt(iso: string | null): string {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function PaymentStatusView({
  initialPayment,
  directSseOrigin = null,
}: PaymentStatusViewProps) {
  const { payment, patchPayment } = usePublicPaymentState(initialPayment)
  const checkPaymentMutation = useCheckPublicPayment()
  const submitProofMutation = useSubmitPublicPaymentProof()
  const [locale, setLocale] = React.useState<"en" | "km">("en")

  React.useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])
  const [nowMs, setNowMs] = React.useState<number | null>(null)
  const [checking, setChecking] = React.useState(false)
  const [proofOpen, setProofOpen] = React.useState(false)
  const [proofRef, setProofRef] = React.useState("")
  const [proofBank, setProofBank] = React.useState("")
  const [proofImageBase64, setProofImageBase64] = React.useState<string | null>(
    null
  )
  const [proofContentType, setProofContentType] = React.useState<
    "image/png" | "image/jpeg" | "image/webp" | null
  >(null)
  const [proofFileName, setProofFileName] = React.useState<string | null>(null)
  const [submittingProof, setSubmittingProof] = React.useState(false)
  const [proofError, setProofError] = React.useState<string | null>(null)
  const proofFileRef = React.useRef<HTMLInputElement | null>(null)
  const checkingRef = React.useRef(false)
  const checkMutateRef = React.useRef(checkPaymentMutation.mutate)
  React.useEffect(() => {
    checkMutateRef.current = checkPaymentMutation.mutate
  }, [checkPaymentMutation.mutate])

  React.useEffect(() => {
    const initialTimer = window.setTimeout(() => setNowMs(Date.now()), 0)
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => {
      window.clearTimeout(initialTimer)
      window.clearInterval(interval)
    }
  }, [])

  const countdown = React.useMemo(
    () => formatRemainingCountdown(payment.expiresAt, nowMs),
    [nowMs, payment.expiresAt]
  )

  const isVerified = payment.status === "verified"
  const isRejected = payment.status === "rejected"
  const isReviewRequired = payment.status === "review_required"
  const isCancelled = payment.status === "cancelled"
  const isExpired =
    payment.status === "expired" ||
    (payment.status === "pending" && countdown.expired)
  const isPending = payment.status === "pending" && !countdown.expired

  const handleProofFileChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    if (
      file.type !== "image/png" &&
      file.type !== "image/jpeg" &&
      file.type !== "image/webp"
    ) {
      setProofError("Upload a PNG, JPEG, or WebP screenshot.")
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setProofError("Screenshot must be 5 MB or smaller.")
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : ""
      const comma = result.indexOf(",")
      setProofImageBase64(comma >= 0 ? result.slice(comma + 1) : result)
      setProofContentType(
        file.type as "image/png" | "image/jpeg" | "image/webp"
      )
      setProofFileName(file.name)
      setProofError(null)
    }
    reader.onerror = () =>
      setProofError(
        locale === "km"
          ? "មិនអាចអានឯកសាររូបភាពបានទេ។ សូមជ្រើសរើសរូបភាព PNG, JPEG ឬ WebP ផ្សេងទៀត (មិនលើស 5 MB) ហើយសាកល្បងម្តងទៀត។"
          : "Could not read the screenshot file. Choose another PNG, JPEG, or WebP image (up to 5 MB) and try again."
      )
    reader.readAsDataURL(file)
  }

  const handleSubmitProof = async (event: React.FormEvent) => {
    event.preventDefault()
    if (submittingProof) return
    if (!proofImageBase64 && !proofRef.trim()) {
      setProofError(
        locale === "km"
          ? "សូមបញ្ចូលរូបភាពវិក្កយបត្រ ឬលេខយោងប្រតិបត្តិការ។"
          : "Upload a transfer screenshot or enter a transaction reference."
      )
      return
    }
    setProofError(null)
    setSubmittingProof(true)
    try {
      const res = await submitProofMutation.mutate({
        publicToken: payment.publicToken,
        body: {
          imageBase64: proofImageBase64 ?? undefined,
          contentType: proofContentType ?? undefined,
          transactionRef: proofRef.trim() || undefined,
          senderBankName: proofBank.trim() || undefined,
        },
      })
      if (!res.ok) {
        setProofError(res.message)
        return
      }
      patchPayment((prev) => ({ ...prev, ...res.data }))
      setProofImageBase64(null)
      setProofContentType(null)
      setProofFileName(null)
      setProofRef("")
      setProofBank("")
      setProofOpen(false)
      toast.success(
        locale === "km"
          ? "បានផ្ញើភស្តុតាងទូទាត់សម្រាប់ការពិនិត្យ"
          : "Payment proof submitted for review"
      )
    } finally {
      setSubmittingProof(false)
    }
  }

  React.useEffect(() => {
    if (!isPending) {
      return
    }
    let activeEs: EventSource | null = null
    let closed = false
    let hadError = false
    let openedOnce = false
    let usingDirect = Boolean(directSseOrigin)
    let fallbackTimer: number | null = null

    const syncPaymentOnce = () => {
      if (closed || checkingRef.current) return
      void checkMutateRef.current(payment.publicToken).then((res) => {
        if (!closed && res.ok) {
          patchPayment((prev) => ({ ...prev, ...res.data.paymentRequest }))
        }
      })
    }

    const startResilienceTimer = (intervalMs: number) => {
      if (fallbackTimer !== null) {
        window.clearInterval(fallbackTimer)
      }
      fallbackTimer = window.setInterval(syncPaymentOnce, intervalMs)
    }

    const handleStatusEvent = (event: MessageEvent<string>) => {
      let raw: unknown
      try {
        raw = JSON.parse(event.data)
      } catch {
        return
      }
      const parsed = publicPaymentStatusSseEventSchema.safeParse(raw)
      if (!parsed.success) return
      const payload = parsed.data
      if (payload.type === "heartbeat") return

      patchPayment((prev) => ({
        ...prev,
        status: payload.status,
        verifiedAt: payload.verifiedAt ?? prev.verifiedAt,
        verificationSource:
          payload.verificationSource ?? prev.verificationSource,
      }))

      if (payload.status !== "pending") {
        closed = true
        activeEs?.close()
        activeEs = null
        if (fallbackTimer !== null) {
          window.clearInterval(fallbackTimer)
          fallbackTimer = null
        }
        void checkMutateRef.current(payment.publicToken).then((res) => {
          if (res.ok) {
            patchPayment((prev) => ({ ...prev, ...res.data.paymentRequest }))
          }
        })
      }
    }

    const openPaymentStream = (direct: boolean) => {
      if (closed) return
      usingDirect = direct && Boolean(directSseOrigin)
      const encodedToken = encodeURIComponent(payment.publicToken)
      const url = usingDirect
        ? `${directSseOrigin}/api/v1/pay/${encodedToken}/events`
        : `/api/pay/${encodedToken}/events`
      const es = new EventSource(url)
      activeEs = es

      es.addEventListener("open", () => {
        if (closed || activeEs !== es) return
        openedOnce = true
        // Safety check every 20s only while pending in case background khqr-poller worker is unavailable.
        startResilienceTimer(20_000)
        if (hadError) {
          hadError = false
          syncPaymentOnce()
        }
      })

      es.addEventListener("error", () => {
        if (closed || activeEs !== es) return
        if (usingDirect && !openedOnce) {
          es.close()
          openPaymentStream(false)
          return
        }
        hadError = true
        // Faster fallback reconciliation while SSE is disconnected.
        startResilienceTimer(8_000)
      })

      es.addEventListener(
        "payment.connected",
        handleStatusEvent as EventListener
      )
      es.addEventListener(
        "payment.status_changed",
        handleStatusEvent as EventListener
      )
    }

    openPaymentStream(Boolean(directSseOrigin))

    const onVisibilityOrOnline = () => {
      if (!closed && document.visibilityState === "visible") {
        syncPaymentOnce()
      }
    }
    window.addEventListener("online", onVisibilityOrOnline)
    document.addEventListener("visibilitychange", onVisibilityOrOnline)

    // Initial resilience timer before SSE confirms open.
    startResilienceTimer(15_000)

    return () => {
      closed = true
      activeEs?.close()
      activeEs = null
      if (fallbackTimer !== null) {
        window.clearInterval(fallbackTimer)
      }
      window.removeEventListener("online", onVisibilityOrOnline)
      document.removeEventListener("visibilitychange", onVisibilityOrOnline)
    }
  }, [directSseOrigin, isPending, patchPayment, payment.publicToken])

  const usdToKhrRate = payment.usdToKhrRate ?? DEFAULT_USD_TO_KHR_RATE
  const dualCurrency = formatDualCurrencySummary(
    payment.amountMinor,
    payment.currency,
    usdToKhrRate
  )
  const progress = computeOrderPaymentProgress(
    payment.amountMinor,
    payment.paidMinor ?? 0,
    payment.refundedMinor ?? 0
  )
  const safeStoreLogo = toSafeMediaUrl(payment.store.logoUrl)
  const safeKhqrImageUrl = toSafeMediaUrl(payment.khqrImageUrl)
  const supportContact = resolveSupportContact(
    payment.store.supportHandle,
    payment.store.name,
    locale
  )

  const qrMatrix = React.useMemo(() => {
    if (!payment.khqrString) return null
    const byteLength = new TextEncoder().encode(payment.khqrString).length
    if (byteLength > 213) return null
    return generateQrMatrix(payment.khqrString)
  }, [payment.khqrString])

  const verificationLabel = formatVerificationSourceLabel(
    payment.verificationSource
  )
  const isProviderVerified = isPaymentVerificationSourceProvider(
    payment.verificationSource
  )

  const handleCheckPayment = async () => {
    if (checkingRef.current) return
    checkingRef.current = true
    setChecking(true)
    try {
      const res = await checkPaymentMutation.mutate(payment.publicToken)
      if (!res.ok) {
        toast.warning(res.message)
        return
      }
      patchPayment((prev) => ({ ...prev, ...res.data.paymentRequest }))
      const nextStatus = res.data.paymentRequest.status
      if (nextStatus === "verified") {
        toast.success("Payment confirmed")
      } else if (nextStatus === "review_required") {
        toast.warning("Payment is under merchant review")
      } else if (nextStatus === "expired") {
        toast.warning("Payment request has expired")
      } else {
        toast.info("Waiting for payment confirmation")
      }
    } finally {
      checkingRef.current = false
      setChecking(false)
    }
  }

  return (
    <main className="flex min-h-dvh w-full flex-col items-center justify-start bg-background-full px-4 pt-6 pb-10">
      <div className="flex w-full max-w-md flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-full">
        <div className="flex items-center justify-between bg-red-600 px-5 py-2.5 text-white">
          <span className="text-body-medium tracking-wide">KHQR</span>
          <div className="flex items-center gap-2">
            <span
              className={cx(
                "text-body-2-regular",
                locale === "km" && "leading-relaxed"
              )}
            >
              {locale === "km" ? "ការទូទាត់ឌីជីថល" : "Digital payment"}
            </span>
            <Button
              variant="secondary"
              size="xs"
              type="button"
              onClick={() => setLocale((prev) => (prev === "en" ? "km" : "en"))}
            >
              {locale === "en" ? "ខ្មែរ" : "EN"}
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-background-secondary-default ring-1 ring-border-button-default ring-inset">
                {safeStoreLogo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={safeStoreLogo}
                    alt={payment.store.name}
                    width={40}
                    height={40}
                    decoding="async"
                    className="block size-full object-cover"
                  />
                ) : (
                  <RiStore2Line
                    aria-hidden="true"
                    className="size-4 text-text-tertiary"
                  />
                )}
              </div>
              <div className="flex min-w-0 flex-col">
                <span
                  className={cx(
                    "text-body-medium wrap-anywhere text-text-primary",
                    containsKhmer(payment.store.name) && "leading-relaxed"
                  )}
                >
                  {payment.store.name}
                </span>
                <span className="text-body-2-regular wrap-anywhere text-text-tertiary">
                  {payment.recipientMerchantCity}
                </span>
              </div>
            </div>

            {isVerified ? (
              <Chip variant="caption" color="lime">
                {locale === "km" ? "បានបង់" : "Paid"}
              </Chip>
            ) : isReviewRequired ? (
              <Chip variant="caption" color="rose">
                {locale === "km" ? "កំពុងពិនិត្យ" : "Under review"}
              </Chip>
            ) : isCancelled ? (
              <Chip variant="caption" color="soft">
                {locale === "km" ? "បានបោះបង់" : "Cancelled"}
              </Chip>
            ) : isExpired ? (
              <Chip variant="caption" color="soft">
                {locale === "km" ? "ផុតកំណត់" : "Expired"}
              </Chip>
            ) : (
              <Chip variant="caption" color="yellow">
                {locale === "km" ? "កំពុងរង់ចាំ" : "Pending"}
              </Chip>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <h1
              className={cx(
                "text-headline-medium text-text-primary",
                (locale === "km" || containsKhmer(payment.title)) &&
                  "leading-relaxed"
              )}
            >
              {payment.title}
            </h1>
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex flex-col">
                <span className="text-title-1-medium text-text-primary tabular-nums">
                  {dualCurrency.primary}
                </span>
                <span className="text-body-2-regular text-text-tertiary tabular-nums">
                  ≈ {dualCurrency.secondary}
                </span>
              </div>
              {isPending ? (
                <span
                  className={cx(
                    "text-body-2-medium text-text-secondary tabular-nums",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {locale === "km" ? "ផុតកំណត់ក្នុង" : "Expires in"}{" "}
                  {countdown.label}
                </span>
              ) : null}
            </div>

            {progress.isPartiallyPaid ? (
              <div className="mt-2 flex flex-col gap-1.5 rounded-xl bg-background-secondary-default p-3">
                <div className="flex items-center justify-between gap-2 text-body-2-medium tabular-nums">
                  <span className="text-status-lime-text">
                    {locale === "km" ? "បានបង់" : "Paid"}{" "}
                    {formatMinor(progress.paidMinor, payment.currency)}
                  </span>
                  <span className="text-text-secondary">
                    {locale === "km" ? "នៅសល់" : "Remaining"}{" "}
                    {formatMinor(progress.remainingMinor, payment.currency)}
                  </span>
                </div>
                <ProgressBar
                  aria-label={locale === "km" ? "បានបង់" : "Paid"}
                  value={progress.percentPaid}
                />
              </div>
            ) : null}

            {payment.note ? (
              <p className="text-body-2-regular text-text-secondary">
                {payment.note}
              </p>
            ) : null}
          </div>

          <div
            role="separator"
            className="h-px w-full shrink-0 bg-separator-border"
          />

          <StepSwap
            activeKey={
              isVerified
                ? "verified"
                : isExpired || isCancelled
                  ? "inactive"
                  : "pending"
            }
            variant="view"
          >
            {isVerified ? (
              <div className="flex flex-col gap-3 rounded-xl bg-background-secondary-default p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-status-lime-text">
                    <RiCheckLine
                      aria-hidden="true"
                      className="size-4 shrink-0"
                    />
                    <span
                      className={cx(
                        "text-body-medium",
                        locale === "km" && "leading-relaxed"
                      )}
                    >
                      {locale === "km"
                        ? "បានផ្ទៀងផ្ទាត់ការទូទាត់"
                        : "Payment verified"}
                    </span>
                  </div>
                  {verificationLabel ? (
                    <Chip
                      variant="caption"
                      color={isProviderVerified ? "lime" : "blue"}
                    >
                      {locale === "km"
                        ? isProviderVerified
                          ? "ផ្ទៀងផ្ទាត់ស្វ័យប្រវត្តិ"
                          : "បញ្ជាក់ដោយបុគ្គលិក"
                        : verificationLabel}
                    </Chip>
                  ) : null}
                </div>
                <div className="flex flex-col gap-1 text-body-2-regular text-text-secondary">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={cx(locale === "km" && "leading-relaxed")}>
                      {locale === "km" ? "ចំនួនទឹកប្រាក់បានបង់" : "Amount paid"}
                    </span>
                    <span className="font-medium text-text-primary tabular-nums">
                      {dualCurrency.primary}
                    </span>
                  </div>
                  {payment.verifiedAt ? (
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={cx(locale === "km" && "leading-relaxed")}
                      >
                        {locale === "km" ? "ផ្ទៀងផ្ទាត់នៅ" : "Verified at"}
                      </span>
                      <span className="tabular-nums">
                        {formatVerifiedAt(payment.verifiedAt)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={cx(
                        "shrink-0",
                        locale === "km" && "leading-relaxed"
                      )}
                    >
                      {locale === "km" ? "អ្នកទទួល" : "Recipient"}
                    </span>
                    <span className="min-w-0 text-right wrap-anywhere text-text-primary">
                      {payment.recipientMerchantName}
                    </span>
                  </div>
                </div>
              </div>
            ) : isExpired || isCancelled ? (
              <div className="flex flex-col gap-1.5 rounded-xl bg-background-secondary-default p-4">
                <span
                  className={cx(
                    "text-body-medium text-text-primary",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {locale === "km"
                    ? isCancelled
                      ? "សំណើទូទាត់ត្រូវបានបោះបង់"
                      : "តំណទូទាត់បានផុតកំណត់"
                    : isCancelled
                      ? "Payment request cancelled"
                      : "Payment link expired"}
                </span>
                <p
                  className={cx(
                    "text-body-2-regular text-text-secondary",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {locale === "km"
                    ? `សូមទាក់ទង ${payment.store.name} ដើម្បីទទួលបានតំណទូទាត់ថ្មីមុនពេលផ្ទេរប្រាក់។`
                    : `Ask ${payment.store.name} for a new payment link before transferring.`}
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3">
                {isRejected ? (
                  <div
                    className={cx(
                      "w-full rounded-xl bg-status-rose-background px-3.5 py-2.5 text-body-2-regular text-text-error-primary",
                      locale === "km" && "leading-relaxed"
                    )}
                  >
                    {locale === "km"
                      ? "ភស្តុតាងទូទាត់មុនត្រូវបានបដិសេធ។ សូមផ្ញើភស្តុតាងថ្មីខាងក្រោម។"
                      : "Previous payment proof was rejected. Resubmit your transfer proof below."}
                  </div>
                ) : isReviewRequired ? (
                  <div
                    className={cx(
                      "w-full rounded-xl bg-status-yellow-background px-3.5 py-2.5 text-body-2-regular text-status-yellow-text",
                      locale === "km" && "leading-relaxed"
                    )}
                  >
                    {locale === "km"
                      ? `ភស្តុតាងទូទាត់កំពុងរង់ចាំការផ្ទៀងផ្ទាត់ពី ${payment.store.name}។`
                      : `Payment proof is under review by ${payment.store.name}. Tap check payment or submit updated proof below.`}
                  </div>
                ) : null}

                {payment.qrBankName || payment.qrAccountName ? (
                  <div className="flex w-full flex-col gap-0.5 rounded-xl bg-background-secondary-default px-3.5 py-2.5 text-left">
                    <span className="text-body-medium text-text-primary">
                      {payment.qrBankName || "Bank QR"}
                    </span>
                    <span className="text-body-2-regular text-text-secondary">
                      {payment.qrAccountName}
                      {payment.qrAccountNumberMasked
                        ? ` · ${payment.qrAccountNumberMasked}`
                        : ""}
                    </span>
                    {payment.qrInstructions ? (
                      <span className="text-caption-1-regular text-text-tertiary">
                        {payment.qrInstructions}
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {/* Dark-on-light QR container in both light and .dark themes */}
                <div className="flex items-center justify-center rounded-2xl bg-white p-4 text-black ring-1 ring-border-button-default ring-inset">
                  {qrMatrix ? (
                    <svg
                      viewBox={`-2 -2 ${qrMatrix.size + 4} ${qrMatrix.size + 4}`}
                      role="img"
                      aria-label={`KHQR code for ${payment.title} ${dualCurrency.primary}`}
                      className="size-48"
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
                  ) : safeKhqrImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={safeKhqrImageUrl}
                      alt={`KHQR code for ${payment.title}`}
                      width={192}
                      height={192}
                      decoding="async"
                      className="block size-48 object-contain"
                    />
                  ) : (
                    <div className="flex size-48 items-center justify-center text-center text-body-2-regular text-black">
                      {locale === "km" ? "មិនមានកូដ QR" : "QR code unavailable"}
                    </div>
                  )}
                </div>

                <span
                  className={cx(
                    "text-center text-body-2-regular text-text-secondary",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {locale === "km"
                    ? "ស្កេនជាមួយ Bakong, ABA, ACLEDA ឬកម្មវិធីធនាគារ KHQR ណាមួយ។"
                    : "Scan with Bakong, ABA, ACLEDA, or any KHQR banking app."}
                </span>

                <LoadingButton
                  leadingIcon={RiRefreshLine}
                  isLoading={checking}
                  type="button"
                  disabled={checking}
                  onClick={() => void handleCheckPayment()}
                  className="w-full"
                >
                  {locale === "km" ? "ពិនិត្យការទូទាត់" : "Check payment"}
                </LoadingButton>

                <StepSwap
                  activeKey={proofOpen ? "form" : "trigger"}
                  variant="view"
                  className="w-full"
                >
                  {!proofOpen ? (
                    <Button
                      variant="secondary"
                      size="small"
                      leadingIcon={RiUpload2Line}
                      type="button"
                      onClick={() => setProofOpen(true)}
                      className="w-full"
                    >
                      {locale === "km"
                        ? isRejected
                          ? "ផ្ញើភស្តុតាងទូទាត់ឡើងវិញ"
                          : "ផ្ញើភស្តុតាងទូទាត់"
                        : isRejected
                          ? "Resubmit payment proof"
                          : "Submit payment proof"}
                    </Button>
                  ) : (
                    <form
                      onSubmit={(event) => void handleSubmitProof(event)}
                      className="flex w-full flex-col gap-3 rounded-xl bg-background-secondary-default p-3.5 text-left"
                    >
                      <span className="text-body-medium text-text-primary">
                        {locale === "km"
                          ? "ផ្ញើភស្តុតាងផ្ទេរប្រាក់"
                          : "Submit transfer proof"}
                      </span>
                      <input
                        ref={proofFileRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={handleProofFileChange}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="secondary"
                          size="small"
                          leadingIcon={RiUpload2Line}
                          type="button"
                          onClick={() => proofFileRef.current?.click()}
                        >
                          {proofFileName
                            ? "Change screenshot"
                            : "Upload screenshot"}
                        </Button>
                        {proofFileName ? (
                          <span className="min-w-0 truncate text-caption-1-regular text-text-secondary">
                            {proofFileName}
                          </span>
                        ) : null}
                      </div>
                      <Input
                        label={
                          locale === "km"
                            ? "លេខយោងប្រតិបត្តិការ"
                            : "Transaction reference"
                        }
                        placeholder="ABA-20261206-12345"
                        value={proofRef}
                        onChange={(value) => setProofRef(value)}
                        inputClassName="font-mono"
                      />
                      <Input
                        label={locale === "km" ? "ធនាគារអ្នកផ្ញើ" : "Sender bank"}
                        hint={locale === "km" ? "ស្រេចចិត្ត" : "Optional"}
                        placeholder="ABA Bank"
                        value={proofBank}
                        onChange={(value) => setProofBank(value)}
                      />
                      {proofError ? (
                        <p className="text-body-2-regular text-text-error-primary">
                          {proofError}
                        </p>
                      ) : null}
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="secondary"
                          size="small"
                          type="button"
                          disabled={submittingProof}
                          onClick={() => setProofOpen(false)}
                        >
                          Cancel
                        </Button>
                        <LoadingButton
                          size="small"
                          leadingIcon={RiUpload2Line}
                          isLoading={submittingProof}
                          type="submit"
                          disabled={submittingProof}
                        >
                          {locale === "km" ? "ផ្ញើភស្តុតាង" : "Send proof"}
                        </LoadingButton>
                      </div>
                    </form>
                  )}
                </StepSwap>
              </div>
            )}
          </StepSwap>

          {supportContact ? (
            <>
              <div
                role="separator"
                className="h-px w-full shrink-0 bg-separator-border"
              />
              <ButtonLink
                variant="secondary"
                size="small"
                href={supportContact.href}
                target="_blank"
                rel="noreferrer"
                trailingIcon={RiExternalLinkLine}
                className="w-full"
              >
                <span
                  className={cx(
                    "block max-w-64 truncate sm:max-w-80",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {supportContact.label}
                </span>
              </ButtonLink>
            </>
          ) : null}
        </div>
      </div>
    </main>
  )
}
