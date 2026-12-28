"use client"

import { RiQrCodeLine } from "@remixicon/react"

import { cx } from "@workspace/ui/utils/cx"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { ButtonNextLink } from "@/components/ui/links"
import { useStoreQrAccounts } from "@/hooks"
import { hasPaymentQr, hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"

/**
 * True when a shop with a connected bot has no QR, so customers cannot see
 * KHQR. Only for people who can change the payment settings.
 */
export function useKhqrHidden(): boolean {
  const { activeStore, role } = useHangBong()
  const impersonation = useImpersonationSession()
  const mayBeHidden =
    Boolean(activeStore.id) &&
    activeStore.botConnected &&
    !hasPaymentQr(activeStore) &&
    hasStorePermission(role, "settings:payment")
  // Shops set up earlier can still take KHQR through a saved bank QR account.
  const accounts = useStoreQrAccounts(activeStore.id, {
    activeOnly: true,
    enabled: mayBeHidden,
    impersonationSessionId: impersonation?.id,
  })
  return mayBeHidden && accounts.data?.length === 0
}

/** Tells the owner that KHQR is hidden from customers, with the way to fix it. */
export function KhqrHiddenNotice({ className }: { className?: string }) {
  const { locale } = useHangBong()
  const isKm = locale === "km"
  const kmText = isKm ? "leading-relaxed" : undefined

  return (
    <section
      aria-label={isKm ? "KHQR ត្រូវបានលាក់" : "KHQR is hidden"}
      className={cx(
        "flex flex-col gap-3 rounded-xl border border-border-button-default bg-background-full p-3",
        className
      )}
    >
      <div className="flex items-start gap-2">
        <RiQrCodeLine
          aria-hidden="true"
          className="size-5 shrink-0 text-status-yellow-text"
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className={cx("text-body-medium text-text-primary", kmText)}>
            {isKm ? "KHQR ត្រូវបានលាក់ពីអតិថិជន" : "KHQR is hidden from customers"}
          </h2>
          <p className={cx("text-body-2-regular text-text-secondary", kmText)}>
            {isKm
              ? "បង្ហោះរូបភាព QR របស់ហាង ដើម្បីឱ្យអតិថិជនអាចបង់តាម KHQR។"
              : "Upload your payment QR image so customers can pay by KHQR."}
          </p>
        </div>
      </div>
      <ButtonNextLink
        href="/settings/payments"
        variant="secondary"
        size="small"
        className="self-start"
      >
        {isKm ? "បង្ហោះ QR" : "Upload QR"}
      </ButtonNextLink>
    </section>
  )
}
