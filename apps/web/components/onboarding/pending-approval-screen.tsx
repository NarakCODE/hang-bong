"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import type { UserApprovalStatus } from "@hangbong/contracts"
import anomalyAlert from "wobli/icons/anomaly-alert"
import approvalWorkflow from "wobli/icons/approval-workflow"
import { RiArrowLeftLine, RiMailLine } from "@remixicon/react"

import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
import { WobliSticker } from "@/components/brand/wobli-sticker"
import { runServerAction } from "@/hooks/use-server-call"
import { requestSuperAdminApprovalEmail } from "@/lib/api/admin"
import { logoutAction } from "@/lib/auth/actions"
import type { OAuthProviderName } from "@/lib/models/session"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { ButtonNextLink } from "@/components/ui/links"

export interface PendingApprovalScreenProps {
  status: Extract<UserApprovalStatus, "pending" | "rejected">
  reviewNote?: string | null
  displayName?: string | null
  email?: string | null
  avatarUrl?: string | null
  linkedProviders?: readonly OAuthProviderName[]
  onEmailSuperAdmin?: () => Promise<boolean>
}

export function PendingApprovalScreen({
  status,
  reviewNote,
  linkedProviders = [],
  onEmailSuperAdmin,
}: PendingApprovalScreenProps) {
  const router = useRouter()
  const [loggingOut, setLoggingOut] = React.useState(false)
  const [emailing, setEmailing] = React.useState(false)
  const emailingRef = React.useRef(false)

  React.useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        router.refresh()
      }
    }
    window.addEventListener("pageshow", onPageShow)
    return () => window.removeEventListener("pageshow", onPageShow)
  }, [router])

  const handleEmailSuperAdmin = async () => {
    if (emailingRef.current) return
    emailingRef.current = true
    setEmailing(true)
    try {
      if (onEmailSuperAdmin) {
        await onEmailSuperAdmin()
        return
      }
      const result = await runServerAction(() =>
        requestSuperAdminApprovalEmail()
      )
      if (!result.ok) {
        toast.error("Could not send email", {
          description: result.message,
        })
        return
      }
      toast.success("Email sent", {
        description: `Sent to ${result.data.recipient}.`,
      })
    } finally {
      emailingRef.current = false
      setEmailing(false)
    }
  }

  const handleLogout = async () => {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      resetPrivateQueries(getBrowserQueryClient())
      await logoutAction()
    } finally {
      setLoggingOut(false)
    }
  }

  const isRejected = status === "rejected"
  const trimmedNote = reviewNote?.trim() ?? ""
  const hasTelegram = linkedProviders.includes("telegram")
  const hasGoogle = linkedProviders.includes("google")
  const hasFacebook = linkedProviders.includes("facebook")

  const steps = [
    {
      key: "signed-in",
      title: "Signed in",
      dotClass: "bg-green-500 ring-4 ring-status-lime-background",
      lineClass: "bg-separator-border",
      titleClass: "text-text-primary",
      description: hasTelegram
        ? "Telegram session active."
        : hasGoogle
          ? "Google session active."
          : hasFacebook
            ? "Facebook session active."
            : "Session active.",
    },
    {
      key: "approval",
      title: "Admin approval",
      dotClass: isRejected
        ? "bg-red-500 ring-4 ring-status-rose-background"
        : "bg-yellow-500 ring-4 ring-status-yellow-background",
      lineClass: "bg-separator-border",
      titleClass: "text-text-primary",
      description: isRejected
        ? "Not authorized to create a store."
        : "Super admin reviews new accounts.",
    },
    {
      key: "store-setup",
      title: "Store setup",
      dotClass: "bg-text-tertiary ring-4 ring-background-secondary-default",
      lineClass: "bg-separator-border",
      titleClass: "text-text-secondary",
      description: isRejected
        ? "Locked while declined."
        : "Unlocks automatically once approved.",
    },
  ] as const

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-background-full text-text-primary">
      <div className="px-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-6">
        <ButtonNextLink
          variant="secondary"
          size="small"
          leadingIcon={RiArrowLeftLine}
          href="/"
          className="touch-manipulation"
        >
          Back
        </ButtonNextLink>
      </div>

      <main
        aria-label={isRejected ? "Account review" : "Account approval"}
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col md:items-center md:justify-center md:px-6 md:py-8 lg:px-8"
      >
        <section
          aria-labelledby="account-review-heading"
          className="mx-auto flex w-full flex-1 flex-col md:max-w-md md:flex-none md:gap-7"
        >
          <div className="mx-auto flex w-full max-w-md flex-col items-start gap-6 px-4 pt-4 pb-6 text-start sm:px-6 md:gap-7 md:p-0">
            <div className="flex flex-col items-start gap-3">
              <WobliSticker
                icon={isRejected ? anomalyAlert : approvalWorkflow}
                label={
                  isRejected
                    ? "Account not approved"
                    : "Awaiting admin approval"
                }
                replayOnHover
                className="size-28 sm:size-36"
              />

              <div className="flex flex-col items-start gap-2">
                <h1
                  id="account-review-heading"
                  className="text-title-1-medium wrap-anywhere text-text-primary"
                >
                  {isRejected
                    ? "Account not approved"
                    : "Awaiting admin approval"}
                </h1>
                <p className="max-w-prose text-body-regular text-text-secondary">
                  {isRejected
                    ? "An admin declined your merchant application."
                    : "An admin must approve your account before you can create a store."}
                </p>
              </div>
            </div>

            {isRejected && trimmedNote ? (
              <div className="flex w-full max-w-md flex-col gap-1 rounded-xl bg-status-rose-background px-3.5 py-3 text-start">
                <span className="text-body-2-medium text-text-error-primary">
                  Reviewer note
                </span>
                <p className="text-body-regular wrap-anywhere text-text-error-primary">
                  {trimmedNote}
                </p>
              </div>
            ) : null}

            <ol
              aria-label="Account activation progress"
              className="flex w-full max-w-md flex-col text-start"
            >
              {steps.map((step, idx) => {
                const isLast = idx === steps.length - 1
                return (
                  <li
                    key={step.key}
                    className={cx(
                      "flex items-stretch gap-3",
                      !isLast && "pb-3"
                    )}
                  >
                    <div className="flex w-4 shrink-0 flex-col items-center">
                      <span className="flex h-5 items-center justify-center">
                        <span
                          aria-hidden="true"
                          className={cx(
                            "size-2 shrink-0 rounded-full",
                            step.dotClass
                          )}
                        />
                      </span>
                      {!isLast ? (
                        <span
                          aria-hidden="true"
                          className={cx(
                            "mt-1.5 min-h-4 w-px flex-1",
                            step.lineClass
                          )}
                        />
                      ) : null}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span
                        className={cx(
                          "min-w-0 text-body-medium",
                          step.titleClass
                        )}
                      >
                        {step.title}
                      </span>
                      <p className="max-w-prose text-body-2-regular text-text-secondary">
                        {step.description}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>

          <div className="sticky bottom-0 z-20 mt-auto w-full border-t border-separator-border bg-background-full px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 md:static md:mt-0 md:border-t-0 md:bg-transparent md:p-0">
            <div className="mx-auto flex w-full max-w-md flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:justify-start md:gap-3">
              <LoadingButton
                variant={isRejected ? "secondary" : "primary"}
                size="small"
                isLoading={emailing}
                leadingIcon={RiMailLine}
                type="button"
                disabled={emailing}
                onClick={() => void handleEmailSuperAdmin()}
                className="w-full touch-manipulation md:w-auto"
              >
                Email Super Admin
              </LoadingButton>
              <LoadingButton
                variant={isRejected ? "primary" : "secondary"}
                size="small"
                isLoading={loggingOut}
                type="button"
                onClick={() => void handleLogout()}
                className="w-full touch-manipulation md:w-auto"
              >
                Switch account
              </LoadingButton>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
