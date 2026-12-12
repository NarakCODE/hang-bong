"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { MailIcon } from "lucide-react"
import type { UserApprovalStatus } from "@hangbong/contracts"
import { Button } from "@workspace/ui/components/ui/button"
import { toast } from "@workspace/ui/components/ui/toast"

import { runServerAction } from "@/hooks/use-server-call"
import { requestSuperAdminApprovalEmail } from "@/lib/api/admin"
import { logoutAction } from "@/lib/auth/actions"
import type { OAuthProviderName } from "@/lib/models/session"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { cn } from "@/lib/utils"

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
        toast.error({
          heading: "Could not send email",
          description: result.message,
        })
        return
      }
      toast.success({
        heading: "Email sent",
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

  const steps = [
    {
      key: "signed-in",
      title: "Signed in",
      dotClass: "bg-green-base ring-4 ring-green-muted-fill",
      lineClass: "bg-green-border",
      titleClass: "text-text-primary",
      description: hasTelegram
        ? "Telegram session active."
        : hasGoogle
          ? "Google session active."
          : "Session active.",
    },
    {
      key: "approval",
      title: "Admin approval",
      dotClass: isRejected
        ? "bg-red-base ring-4 ring-red-muted-fill"
        : "bg-amber-base ring-4 ring-amber-muted-fill",
      lineClass: "bg-border-gray",
      titleClass: "text-text-primary",
      description: isRejected
        ? "Not authorized to create a store."
        : "Super admin reviews new accounts.",
    },
    {
      key: "store-setup",
      title: "Store setup",
      dotClass: "bg-text-tertiary ring-4 ring-bg-secondary",
      lineClass: "bg-border-gray",
      titleClass: "text-text-secondary",
      description: isRejected
        ? "Locked while declined."
        : "Unlocks automatically once approved.",
    },
  ] as const

  return (
    <div className="flex min-h-svh flex-1 flex-col bg-bg-base text-text-primary">
      <div className="px-4 pt-4 sm:px-6 sm:pt-6">
        <Button
          mode="ghost"
          size="small"
          iconStart="arrow-left"
          href="/"
        >
          Back
        </Button>
      </div>

      <main
        aria-label={isRejected ? "Account review" : "Account approval"}
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-4 py-8 sm:px-6 lg:px-8"
      >
        <section
          aria-labelledby="account-review-heading"
          className="mx-auto flex w-full max-w-md flex-col items-start gap-7 text-start"
        >
        <div className="flex flex-col items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={
              isRejected
                ? "/nucleo/triangle-warning.svg"
                : "/nucleo/clipboard.svg"
            }
            alt=""
            aria-hidden="true"
            className="block size-9 shrink-0"
          />

          <div className="flex flex-col items-start gap-2">
            <h1
              id="account-review-heading"
              className="wrap-anywhere text-title-small-medium text-text-primary"
            >
              {isRejected
                ? "Account not approved"
                : "Awaiting admin approval"}
            </h1>
            <p className="max-w-prose text-body-small-regular text-text-secondary">
              {isRejected
                ? "An admin declined your merchant application."
                : "An admin must approve your account before you can create a store."}
            </p>
          </div>
        </div>

        {isRejected && trimmedNote ? (
          <div className="flex w-full max-w-md flex-col gap-1 rounded-lg bg-red-muted-fill px-3.5 py-3 text-start">
            <span className="text-body-mini-medium text-red-emphasis">
              Reviewer note
            </span>
            <p className="wrap-anywhere text-body-small-regular text-red-emphasis">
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
                className={cn(
                  "flex items-stretch gap-3",
                  !isLast && "pb-3"
                )}
              >
                <div className="flex w-4 shrink-0 flex-col items-center">
                  <span className="flex h-5 items-center justify-center">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        step.dotClass
                      )}
                    />
                  </span>
                  {!isLast ? (
                    <span
                      aria-hidden="true"
                      className={cn("mt-1.5 min-h-4 w-px flex-1", step.lineClass)}
                    />
                  ) : null}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span
                    className={cn(
                      "min-w-0 text-body-small-medium",
                      step.titleClass
                    )}
                  >
                    {step.title}
                  </span>
                  <p className="max-w-prose text-body-mini-regular text-text-secondary">
                    {step.description}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>

        <div className="flex flex-wrap items-center justify-start gap-3">
          <Button
            type="button"
            mode={isRejected ? "secondary" : "primary"}
            disabled={emailing}
            loading={{ isLoading: emailing }}
            iconStart={
              <MailIcon
                aria-hidden="true"
                strokeWidth={1.75}
                className="size-3.5 shrink-0"
              />
            }
            onClick={() => void handleEmailSuperAdmin()}
          >
            Email Super Admin
          </Button>
          <Button
            type="button"
            mode={isRejected ? "primary" : "secondary"}
            loading={{ isLoading: loggingOut }}
            onClick={() => void handleLogout()}
          >
            Switch account
          </Button>
        </div>
        </section>
      </main>
    </div>
  )
}
