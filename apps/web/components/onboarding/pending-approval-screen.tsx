"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import type { UserApprovalStatus } from "@hangbong/contracts"
import { Button } from "@workspace/ui/components/ui/button"

import { StatusPage } from "@/components/feedback/status-page"
import { logoutAction } from "@/lib/auth/actions"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"

export function PendingApprovalScreen({
  status,
  reviewNote,
  email,
}: {
  status: Extract<UserApprovalStatus, "pending" | "rejected">
  reviewNote?: string | null
  email?: string | null
}) {
  const router = useRouter()
  const [checking, startChecking] = React.useTransition()
  const [loggingOut, setLoggingOut] = React.useState(false)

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
  const trimmedNote = reviewNote?.trim()

  return (
    <StatusPage
      tone={isRejected ? "red" : "amber"}
      code={isRejected ? "REJECTED" : "PENDING"}
      label={isRejected ? "Registration declined" : "Pending approval"}
      title={
        isRejected
          ? "Merchant registration not approved"
          : "Your account is awaiting authorization"
      }
      description={
        isRejected
          ? trimmedNote
            ? `Your merchant application was declined: ${trimmedNote}`
            : "Your merchant registration was declined by a HangBong administrator."
          : "A HangBong super admin needs to authorize your account before you can create and launch a store."
      }
      primaryAction={
        <Button
          type="button"
          mode="primary"
          loading={{ isLoading: checking }}
          onClick={() => startChecking(() => router.refresh())}
        >
          Check status
        </Button>
      }
      secondaryAction={
        <Button
          type="button"
          mode="secondary"
          loading={{ isLoading: loggingOut }}
          onClick={() => void handleLogout()}
        >
          Log out
        </Button>
      }
      footer={
        email ? (
          <p className="text-body-mini-regular text-text-tertiary">
            Signed in as <span className="font-mono">{email}</span>
          </p>
        ) : undefined
      }
    />
  )
}
