"use client"

import * as React from "react"
import {
  DEFAULT_USD_TO_KHR_RATE,
  formatMinor,
  publicPaymentStatusSseEventSchema,
  type PaywayOption,
} from "@hangbong/contracts"
import {
  QrCodeIcon,
  SmartphoneIcon,
  StoreIcon,
  UploadIcon,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { toast } from "@workspace/ui/components/ui/toast"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import {
  useCheckPublicPayment,
  useInitiatePublicPaywayCheckout,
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
  resolvePaywaySelectorOptions,
} from "@/lib/finance-helpers"
import { toSafeMediaUrl } from "@/lib/media-url"
import { generateQrMatrix } from "@/lib/qr-svg"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, CreditCardIcon, LinkSquare02Icon, RepeatIcon } from "@hugeicons/core-free-icons";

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
    const safe = toSafeActionUrl(raw, false)
    if (!safe) return null
    return {
      href: safe,
      label:
        locale === "km"
          ? `ទាក់ទង ${storeName}`
          : `Message ${storeName}`,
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

function toSafeActionUrl(
  raw: string | null | undefined,
  allowDeeplink: boolean
): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (allowDeeplink && /^abamobilebank:\/\//i.test(trimmed)) {
    return trimmed
  }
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
  const initiateCheckoutMutation = useInitiatePublicPaywayCheckout()
  const submitProofMutation = useSubmitPublicPaymentProof()
  const [locale, setLocale] = React.useState<"en" | "km">("en")

  React.useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])
  const [nowMs, setNowMs] = React.useState<number | null>(null)
  const [checking, setChecking] = React.useState(false)
  const [startingOption, setStartingOption] =
    React.useState<PaywayOption | null>(null)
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
  const startingRef = React.useRef(false)
  const checkMutateRef = React.useRef(checkPaymentMutation.mutate)
  React.useEffect(() => {
    checkMutateRef.current = checkPaymentMutation.mutate
  }, [checkPaymentMutation.mutate])

  const selectorChoices = React.useMemo(
    () => resolvePaywaySelectorOptions(payment.enabledMethods),
    [payment.enabledMethods]
  )
  const [selectedOption, setSelectedOption] = React.useState<
    "abapay_khqr" | "abapay_deeplink" | "cards"
  >(selectorChoices[0]?.option ?? "abapay_khqr")

  const activeOption = selectorChoices.some(
    (choice) => choice.option === selectedOption
  )
    ? selectedOption
    : (selectorChoices[0]?.option ?? "abapay_khqr")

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

  const handleProofFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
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
      toast.success({
        heading:
          locale === "km"
            ? "បានផ្ញើភស្តុតាងទូទាត់សម្រាប់ការពិនិត្យ"
            : "Payment proof submitted for review",
      })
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
        verificationSource: payload.verificationSource ?? prev.verificationSource,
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

      es.addEventListener("payment.connected", handleStatusEvent as EventListener)
      es.addEventListener("payment.status_changed", handleStatusEvent as EventListener)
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
  const safeDeeplink = toSafeActionUrl(payment.abapayDeeplink, true)
  const safeCheckoutUrl = toSafeActionUrl(payment.checkoutUrl, false)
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
        toast.warning({ heading: res.message })
        return
      }
      patchPayment((prev) => ({ ...prev, ...res.data.paymentRequest }))
      const nextStatus = res.data.paymentRequest.status
      if (nextStatus === "verified") {
        toast.success({ heading: "Payment confirmed" })
      } else if (nextStatus === "review_required") {
        toast.warning({
          heading: "Payment is under merchant review",
        })
      } else if (nextStatus === "expired") {
        toast.warning({ heading: "Payment request has expired" })
      } else {
        toast.info({ heading: "Waiting for payment confirmation" })
      }
    } finally {
      checkingRef.current = false
      setChecking(false)
    }
  }

  const handleStartPaywayOption = async (
    option: "abapay_khqr" | "abapay_deeplink" | "cards"
  ) => {
    if (startingRef.current) return
    startingRef.current = true
    setStartingOption(option)
    try {
      const res = await initiateCheckoutMutation.mutate({
        publicToken: payment.publicToken,
        option,
      })
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      patchPayment((prev) => ({
        ...prev,
        khqrString: res.data.khqrString ?? prev.khqrString,
        abapayDeeplink: res.data.abapayDeeplink ?? prev.abapayDeeplink,
        checkoutUrl: res.data.checkoutUrl ?? prev.checkoutUrl,
      }))
      if (option === "abapay_khqr") {
        toast.success({
          heading: locale === "km" ? "បានបង្កើតកូដ KHQR ថ្មី" : "QR code updated",
        })
      } else if (option === "abapay_deeplink" && res.data.abapayDeeplink) {
        const nextDeeplink = toSafeActionUrl(res.data.abapayDeeplink, true)
        if (nextDeeplink) {
          window.location.href = nextDeeplink
        }
      } else if (option === "cards" && res.data.checkoutUrl) {
        const nextUrl = toSafeActionUrl(res.data.checkoutUrl, false)
        if (nextUrl) {
          window.open(nextUrl, "_blank", "noopener,noreferrer")
        }
      }
    } finally {
      startingRef.current = false
      setStartingOption(null)
    }
  }

  return (
    <main className="flex min-h-dvh w-full flex-col items-center justify-start bg-bg-base px-4 pt-6 pb-10">
      <div className="flex w-full max-w-md flex-col overflow-hidden rounded-xl border border-border-gray bg-bg-primary shadow-none">
        <div className="flex items-center justify-between bg-red-emphasis px-4 py-2.5 text-text-white dark:text-text-black">
          <span className="text-body-small-medium tracking-wide">
            ABA PayWay
          </span>
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "text-body-mini-regular",
                locale === "km" && "leading-relaxed"
              )}
            >
              {locale === "km" ? "ការទូទាត់ឌីជីថល" : "Digital payment"}
            </span>
            <button
              type="button"
              onClick={() => setLocale((prev) => (prev === "en" ? "km" : "en"))}
              className="rounded-sm bg-bg-primary px-2 py-0.5 text-body-micro-medium text-text-primary transition-none hover:bg-bg-secondary"
            >
              {locale === "en" ? "ខ្មែរ" : "EN"}
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-bg-secondary ring-1 ring-inset ring-border">
                {safeStoreLogo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={safeStoreLogo}
                    alt={payment.store.name}
                    className="block size-full object-cover"
                  />
                ) : (
                  <StoreIcon
                    aria-hidden="true"
                    className="size-4 text-text-tertiary"
                  />
                )}
              </div>
              <div className="flex min-w-0 flex-col">
                <span
                  className={cn(
                    "wrap-anywhere text-body-small-medium text-text-primary",
                    containsKhmer(payment.store.name) && "leading-relaxed"
                  )}
                >
                  {payment.store.name}
                </span>
                <span className="wrap-anywhere text-body-mini-regular text-text-tertiary">
                  {payment.recipientMerchantCity}
                </span>
              </div>
            </div>

            {isVerified ? (
              <Badge
                title={locale === "km" ? "បានបង់" : "Paid"}
                type="green"
                size="small"
              />
            ) : isReviewRequired ? (
              <Badge
                title={locale === "km" ? "កំពុងពិនិត្យ" : "Under review"}
                type="red"
                size="small"
              />
            ) : isCancelled ? (
              <Badge
                title={locale === "km" ? "បានបោះបង់" : "Cancelled"}
                type="gray"
                size="small"
              />
            ) : isExpired ? (
              <Badge
                title={locale === "km" ? "ផុតកំណត់" : "Expired"}
                type="gray"
                size="small"
              />
            ) : (
              <Badge
                title={locale === "km" ? "កំពុងរង់ចាំ" : "Pending"}
                type="amber"
                size="small"
              />
            )}
          </div>

          <div className="flex flex-col gap-1">
            <h1
              className={cn(
                "text-body-regular-medium text-text-primary",
                (locale === "km" || containsKhmer(payment.title)) &&
                  "leading-relaxed"
              )}
            >
              {payment.title}
            </h1>
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex flex-col">
                <span className="text-title-small-medium text-text-primary tabular-nums">
                  {dualCurrency.primary}
                </span>
                <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                  ≈ {dualCurrency.secondary}
                </span>
              </div>
              {isPending ? (
                <span
                  className={cn(
                    "text-body-mini-medium text-text-secondary tabular-nums",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {locale === "km" ? "ផុតកំណត់ក្នុង" : "Expires in"}{" "}
                  {countdown.label}
                </span>
              ) : null}
            </div>

            {progress.isPartiallyPaid ? (
              <div className="mt-2 flex flex-col gap-1.5 rounded-lg bg-bg-secondary p-3">
                <div className="flex items-center justify-between gap-2 text-body-mini-medium tabular-nums">
                  <span className="text-green-emphasis">
                    {locale === "km" ? "បានបង់" : "Paid"}{" "}
                    {formatMinor(progress.paidMinor, payment.currency)}
                  </span>
                  <span className="text-text-secondary">
                    {locale === "km" ? "នៅសល់" : "Remaining"}{" "}
                    {formatMinor(progress.remainingMinor, payment.currency)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-border-gray">
                  <div
                    className="h-full bg-green-base transition-none"
                    style={{ width: `${progress.percentPaid}%` }}
                  />
                </div>
              </div>
            ) : null}

            {payment.note ? (
              <p className="text-body-mini-regular text-text-secondary">
                {payment.note}
              </p>
            ) : null}
          </div>

          <Separator />

          {isVerified ? (
            <div className="flex flex-col gap-3 rounded-lg bg-bg-secondary p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-green-emphasis">
                  <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-4 shrink-0" />
                  <span
                    className={cn(
                      "text-body-small-medium",
                      locale === "km" && "leading-relaxed"
                    )}
                  >
                    {locale === "km"
                      ? "បានផ្ទៀងផ្ទាត់ការទូទាត់"
                      : "Payment verified"}
                  </span>
                </div>
                {verificationLabel ? (
                  <Badge
                    title={
                      locale === "km"
                        ? isProviderVerified
                          ? "ផ្ទៀងផ្ទាត់ដោយ ABA PayWay"
                          : "បញ្ជាក់ដោយបុគ្គលិក"
                        : verificationLabel
                    }
                    type={isProviderVerified ? "green" : "blue"}
                    size="micro"
                  />
                ) : null}
              </div>
              <div className="flex flex-col gap-1 text-body-mini-regular text-text-secondary">
                <div className="flex items-baseline justify-between gap-2">
                  <span className={cn(locale === "km" && "leading-relaxed")}>
                    {locale === "km" ? "ចំនួនទឹកប្រាក់បានបង់" : "Amount paid"}
                  </span>
                  <span className="font-medium text-text-primary tabular-nums">
                    {dualCurrency.primary}
                  </span>
                </div>
                {payment.verifiedAt ? (
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={cn(locale === "km" && "leading-relaxed")}>
                      {locale === "km" ? "ផ្ទៀងផ្ទាត់នៅ" : "Verified at"}
                    </span>
                    <span className="tabular-nums">
                      {formatVerifiedAt(payment.verifiedAt)}
                    </span>
                  </div>
                ) : null}
                <div className="flex items-baseline justify-between gap-2">
                  <span className={cn("shrink-0", locale === "km" && "leading-relaxed")}>
                    {locale === "km" ? "អ្នកទទួល" : "Recipient"}
                  </span>
                  <span className="min-w-0 wrap-anywhere text-right text-text-primary">
                    {payment.recipientMerchantName}
                  </span>
                </div>
              </div>
            </div>
          ) : isExpired || isCancelled ? (
            <div className="flex flex-col gap-1.5 rounded-lg bg-bg-secondary p-4">
              <span
                className={cn(
                  "text-body-small-medium text-text-primary",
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
                className={cn(
                  "text-body-mini-regular text-text-secondary",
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
                  className={cn(
                    "w-full rounded-lg bg-red-muted-fill px-3.5 py-2.5 text-body-mini-regular text-red-emphasis",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {locale === "km"
                    ? "ភស្តុតាងទូទាត់មុនត្រូវបានបដិសេធ។ សូមផ្ញើភស្តុតាងថ្មីខាងក្រោម។"
                    : "Previous payment proof was rejected. Resubmit your transfer proof below."}
                </div>
              ) : isReviewRequired ? (
                <div
                  className={cn(
                    "w-full rounded-lg bg-amber-muted-fill px-3.5 py-2.5 text-body-mini-regular text-amber-emphasis",
                    locale === "km" && "leading-relaxed"
                  )}
                >
                  {locale === "km"
                    ? `ភស្តុតាងទូទាត់កំពុងរង់ចាំការផ្ទៀងផ្ទាត់ពី ${payment.store.name}។`
                    : `Payment proof is under review by ${payment.store.name}. Tap check payment or submit updated proof below.`}
                </div>
              ) : null}

              {payment.qrBankName || payment.qrAccountName ? (
                <div className="flex w-full flex-col gap-0.5 rounded-lg bg-bg-secondary px-3.5 py-2.5 text-left">
                  <span className="text-body-small-medium text-text-primary">
                    {payment.qrBankName || "Bank QR"}
                  </span>
                  <span className="text-body-mini-regular text-text-secondary">
                    {payment.qrAccountName}
                    {payment.qrAccountNumberMasked
                      ? ` · ${payment.qrAccountNumberMasked}`
                      : ""}
                  </span>
                  {payment.qrInstructions ? (
                    <span className="text-body-micro-regular text-text-tertiary">
                      {payment.qrInstructions}
                    </span>
                  ) : null}
                </div>
              ) : null}

              {selectorChoices.length > 1 ? (
                <SegmentedToggleGroup.Root
                  size="small"
                  value={activeOption}
                  onValueChange={(next) => {
                    if (
                      next === "abapay_khqr" ||
                      next === "abapay_deeplink" ||
                      next === "cards"
                    ) {
                      setSelectedOption(next)
                    }
                  }}
                  aria-label="Payment methods"
                  className="grid w-full gap-1 rounded-lg bg-bg-secondary p-1"
                  style={{
                    gridTemplateColumns: `repeat(${selectorChoices.length}, minmax(0, 1fr))`,
                  }}
                >
                  {selectorChoices.map((choice) => (
                    <SegmentedToggleGroup.Item
                      key={choice.option}
                      value={choice.option}
                      className="w-full"
                    >
                      {locale === "km" ? choice.labelKm : choice.label}
                    </SegmentedToggleGroup.Item>
                  ))}
                </SegmentedToggleGroup.Root>
              ) : null}

              {activeOption === "abapay_khqr" ? (
                <>
                  {/* Dark-on-light QR container in both light and .dark themes */}
                  <div className="flex items-center justify-center rounded-xl bg-text-white p-4 text-text-black ring-1 ring-inset ring-border">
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
                        className="block size-48 object-contain"
                      />
                    ) : (
                      <div className="flex size-48 items-center justify-center text-center text-body-mini-regular text-text-black">
                        {locale === "km"
                          ? "មិនមានកូដ QR"
                          : "QR code unavailable"}
                      </div>
                    )}
                  </div>

                  <span
                    className={cn(
                      "text-center text-body-mini-regular text-text-secondary",
                      locale === "km" && "leading-relaxed"
                    )}
                  >
                    {locale === "km"
                      ? "ស្កេនជាមួយ Bakong, ABA, ACLEDA ឬកម្មវិធីធនាគារ KHQR ណាមួយ។"
                      : "Scan with Bakong, ABA, ACLEDA, or any KHQR banking app."}
                  </span>

                  {payment.enabledMethods?.includes("khqr") ||
                  (!qrMatrix && !safeKhqrImageUrl) ? (
                    <Button
                      type="button"
                      mode="secondary"
                      size="small"
                      className="w-full"
                      iconStart={<QrCodeIcon aria-hidden="true" />}
                      loading={{ isLoading: startingOption === "abapay_khqr" }}
                      disabled={startingOption !== null}
                      onClick={() => void handleStartPaywayOption("abapay_khqr")}
                    >
                      {locale === "km"
                        ? "បង្កើត / ផ្ទុក QR ឡើងវិញ"
                        : "Generate / refresh QR"}
                    </Button>
                  ) : null}
                </>
              ) : activeOption === "abapay_deeplink" ? (
                <div className="flex w-full flex-col gap-3 rounded-xl bg-bg-secondary p-4 text-center">
                  <p className="text-body-small-regular text-text-secondary">
                    {locale === "km"
                      ? "បើកកម្មវិធី ABA Mobile ដោយផ្ទាល់ដើម្បីបញ្ជាក់ការទូទាត់។"
                      : "Open the ABA Mobile app directly to authorize this payment."}
                  </p>
                  {safeDeeplink ? (
                    <Button mode="primary" className="w-full" asChild>
                      <a
                        href={safeDeeplink}
                        className="flex items-center justify-center gap-2"
                      >
                        <SmartphoneIcon aria-hidden="true" className="size-4" />
                        <span>
                          {locale === "km"
                            ? "បើកកម្មវិធី ABA PAY"
                            : "Open ABA PAY app"}
                        </span>
                      </a>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      mode="primary"
                      className="w-full"
                      iconStart={<SmartphoneIcon aria-hidden="true" />}
                      loading={{
                        isLoading: startingOption === "abapay_deeplink",
                      }}
                      disabled={startingOption !== null}
                      onClick={() =>
                        void handleStartPaywayOption("abapay_deeplink")
                      }
                    >
                      {locale === "km"
                        ? "បើកកម្មវិធី ABA PAY"
                        : "Open ABA PAY app"}
                    </Button>
                  )}
                </div>
              ) : (
                <div className="flex w-full flex-col gap-3 rounded-xl bg-bg-secondary p-4 text-center">
                  <p className="text-body-small-regular text-text-secondary">
                    {locale === "km"
                      ? "ទូទាត់ដោយសុវត្ថិភាពតាមរយៈទំព័រ ABA PayWay។"
                      : "Pay securely via the hosted ABA PayWay card checkout."}
                  </p>
                  {safeCheckoutUrl ? (
                    <Button mode="primary" className="w-full" asChild>
                      <a
                        href={safeCheckoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-center gap-2"
                      >
                        <HugeiconsIcon icon={CreditCardIcon} strokeWidth={2} aria-hidden="true" className="size-4" />
                        <span>
                          {locale === "km" ? "ទូទាត់តាមកាត" : "Pay with card"}
                        </span>
                      </a>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      mode="primary"
                      className="w-full"
                      iconStart={<HugeiconsIcon icon={CreditCardIcon} strokeWidth={2} aria-hidden="true" />}
                      loading={{ isLoading: startingOption === "cards" }}
                      disabled={startingOption !== null}
                      onClick={() => void handleStartPaywayOption("cards")}
                    >
                      {locale === "km" ? "ទូទាត់តាមកាត" : "Pay with card"}
                    </Button>
                  )}
                </div>
              )}

              <Button
                type="button"
                mode="primary"
                className="w-full"
                iconStart={<HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />}
                loading={{ isLoading: checking }}
                disabled={checking}
                onClick={() => void handleCheckPayment()}
              >
                {locale === "km" ? "ពិនិត្យការទូទាត់" : "Check payment"}
              </Button>

              {!proofOpen ? (
                <Button
                  type="button"
                  mode="secondary"
                  size="small"
                  className="w-full"
                  iconStart={<UploadIcon aria-hidden="true" />}
                  onClick={() => setProofOpen(true)}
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
                  className="flex w-full flex-col gap-3 rounded-xl bg-bg-secondary p-3.5 text-left"
                >
                  <span className="text-body-small-medium text-text-primary">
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
                      type="button"
                      mode="secondary"
                      iconStart={<UploadIcon aria-hidden="true" />}
                      onClick={() => proofFileRef.current?.click()}
                    >
                      {proofFileName
                        ? "Change screenshot"
                        : "Upload screenshot"}
                    </Button>
                    {proofFileName ? (
                      <span className="min-w-0 truncate text-body-micro-regular text-text-secondary">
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
                    onChange={(event) => setProofRef(event.target.value)}
                    inputClassName="font-mono"
                    reserveFeedbackSpace
                  />
                  <Input
                    label={
                      locale === "km"
                        ? "ធនាគារអ្នកផ្ញើ (ជម្រើស)"
                        : "Sender bank (optional)"
                    }
                    placeholder="ABA Bank"
                    value={proofBank}
                    onChange={(event) => setProofBank(event.target.value)}
                    reserveFeedbackSpace
                  />
                  {proofError ? (
                    <p className="text-body-mini-regular text-red-emphasis">
                      {proofError}
                    </p>
                  ) : null}
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      mode="ghost"
                      disabled={submittingProof}
                      onClick={() => setProofOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      mode="secondary"
                      iconStart={<UploadIcon aria-hidden="true" />}
                      loading={{ isLoading: submittingProof }}
                      disabled={submittingProof}
                    >
                      {locale === "km" ? "ផ្ញើភស្តុតាង" : "Send proof"}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}

          {supportContact ? (
            <>
              <Separator />
              <Button mode="secondary" className="w-full px-4" asChild>
                <a
                  href={supportContact.href}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-w-0 items-center justify-center gap-2"
                >
                  <span
                    className={cn(
                      "min-w-0 truncate",
                      locale === "km" && "leading-relaxed"
                    )}
                  >
                    {supportContact.label}
                  </span>
                  <HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0" />
                </a>
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </main>
  )
}
