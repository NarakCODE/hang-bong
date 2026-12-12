"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import type { UserApprovalStatus } from "@hangbong/contracts"
import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Button } from "@workspace/ui/components/ui/button"
import { Tag } from "@workspace/ui/components/ui/pill-tag"

import { ChannelProviderIcon } from "@/components/inbox/channel-badge"
import { OnboardingShell } from "@/components/onboarding/onboarding-shell"
import { logoutAction } from "@/lib/auth/actions"
import { toSafeMediaUrl } from "@/lib/media-url"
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
}

function formatCheckedTime(date: Date): string {
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  })
}

export function PendingApprovalScreen({
  status,
  reviewNote,
  displayName,
  email,
  avatarUrl,
  linkedProviders = [],
}: PendingApprovalScreenProps) {
  const router = useRouter()
  const [checking, startChecking] = React.useTransition()
  const [loggingOut, setLoggingOut] = React.useState(false)
  const [checkedAt, setCheckedAt] = React.useState<string | null>(null)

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

  const handleCheckStatus = () => {
    startChecking(() => {
      router.refresh()
      setCheckedAt(formatCheckedTime(new Date()))
    })
  }

  const isRejected = status === "rejected"
  const trimmedNote = reviewNote?.trim() ?? ""
  const trimmedName = displayName?.trim() ?? ""
  const trimmedEmail = email?.trim() ?? ""
  const accountDisplayName = trimmedName || trimmedEmail || "Merchant account"
  const safeAvatarUrl = toSafeMediaUrl(avatarUrl)
  const hasTelegram = linkedProviders.includes("telegram")
  const hasGoogle = linkedProviders.includes("google")

  const steps = [
    {
      key: "signed-in",
      title: "Account signed in",
      stateLabel: "Done",
      dotClass: "bg-green-base",
      stateClass: "text-green-emphasis",
      titleClass: "text-text-primary",
      description: hasTelegram
        ? "Telegram sign-in succeeded and your session is active."
        : hasGoogle
          ? "Google sign-in succeeded and your session is active."
          : "Your sign-in succeeded and your session is active.",
    },
    {
      key: "approval",
      title: "Admin approval",
      stateLabel: isRejected ? "Declined" : "In review",
      dotClass: isRejected ? "bg-red-base" : "bg-amber-base",
      stateClass: isRejected ? "text-red-emphasis" : "text-amber-emphasis",
      titleClass: "text-text-primary",
      description: isRejected
        ? "Your account was not authorized to create a merchant store."
        : "A HangBong super admin reviews and authorizes new merchant accounts.",
    },
    {
      key: "store-setup",
      title: "Store setup",
      stateLabel: isRejected ? "Unavailable" : "Next",
      dotClass: "bg-border-gray",
      stateClass: "text-text-tertiary",
      titleClass: "text-text-secondary",
      description: isRejected
        ? "Store creation stays locked while this registration is declined."
        : "Once approved, this page opens store setup automatically when refreshed.",
    },
  ] as const

  return (
    <OnboardingShell
      mainLabel={isRejected ? "Account review" : "Account approval"}
      accountLabel={trimmedName || trimmedEmail || null}
    >
      <section
        aria-labelledby="account-review-heading"
        className="flex flex-col gap-6 rounded-xl border border-border-gray bg-bg-primary p-5 text-start sm:p-7"
      >
        <div className="flex flex-col gap-3">
          <Tag
            className={cn(
              "self-start gap-1.5 border text-body-mini-medium",
              isRejected
                ? "border-red-border bg-red-muted-fill text-red-emphasis"
                : "border-amber-border bg-amber-muted-fill text-amber-emphasis"
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                isRejected ? "bg-red-base" : "bg-amber-base"
              )}
            />
            <span>{isRejected ? "Not approved" : "Under review"}</span>
          </Tag>

          <div className="flex flex-col gap-2">
            <h1
              id="account-review-heading"
              className="wrap-anywhere text-title-small-medium text-text-primary"
            >
              {isRejected
                ? "Merchant registration not approved"
                : "You're signed in — awaiting approval"}
            </h1>
            <p className="max-w-prose text-body-small-regular text-text-secondary">
              {isRejected
                ? "Your merchant application was declined by a HangBong administrator."
                : "Your sign-in worked. Before you can create and launch a store, a HangBong administrator needs to approve your account."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-lg bg-bg-secondary p-3.5">
          <Avatar
            size={40}
            src={safeAvatarUrl ?? undefined}
            fallbackText={accountDisplayName}
            imageAlt={accountDisplayName}
            className="shrink-0 rounded-full"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-body-small-medium text-text-primary">
              {accountDisplayName}
            </span>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-body-mini-regular text-text-secondary">
              {trimmedEmail ? (
                <span className="min-w-0 truncate">{trimmedEmail}</span>
              ) : null}
              {hasTelegram ? (
                <span className="inline-flex shrink-0 items-center gap-1.5">
                  <ChannelProviderIcon provider="telegram" className="size-3.5" />
                  <span>Signed in with Telegram</span>
                </span>
              ) : hasGoogle ? (
                <span className="shrink-0">Signed in with Google</span>
              ) : !trimmedEmail ? (
                <span className="shrink-0">Session active</span>
              ) : null}
            </div>
          </div>
        </div>

        {isRejected && trimmedNote ? (
          <div className="flex flex-col gap-1 rounded-lg bg-red-muted-fill px-3.5 py-3">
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
          className="flex flex-col gap-3"
        >
          {steps.map((step) => (
            <li key={step.key} className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className={cn(
                  "mt-1.5 size-2 shrink-0 rounded-full",
                  step.dotClass
                )}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span
                    className={cn(
                      "min-w-0 text-body-small-medium",
                      step.titleClass
                    )}
                  >
                    {step.title}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 text-body-mini-medium",
                      step.stateClass
                    )}
                  >
                    {step.stateLabel}
                  </span>
                </div>
                <p className="max-w-prose text-body-mini-regular text-text-secondary">
                  {step.description}
                </p>
              </div>
            </li>
          ))}
        </ol>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              mode={isRejected ? "secondary" : "primary"}
              loading={{ isLoading: checking }}
              onClick={handleCheckStatus}
            >
              Check status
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
          <p
            aria-live="polite"
            className="min-h-4 text-body-mini-regular text-text-tertiary tabular-nums"
          >
            {checkedAt
              ? isRejected
                ? `Checked at ${checkedAt} — status is still declined.`
                : `Checked at ${checkedAt} — still awaiting approval.`
              : ""}
          </p>
        </div>
      </section>
    </OnboardingShell>
  )
}
