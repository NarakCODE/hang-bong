"use client"

import * as React from "react"
import { Badge } from "@workspace/ui/components/ui/badge"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Switch } from "@workspace/ui/components/ui/switch"
import { toast } from "@workspace/ui/components/ui/toast"

import { PendingApprovalScreen } from "@/components/onboarding/pending-approval-screen"
import type { OAuthProviderName } from "@/lib/models/session"

type PreviewStatus = "pending" | "rejected"
type PreviewProvider = "telegram" | "google" | "email"

const SUPER_ADMIN_EMAIL = "channarakluy@gmail.com"
const COOLDOWN_MS = 30_000

export default function PendingApprovalPrototypeClient() {
  const [status, setStatus] = React.useState<PreviewStatus>("pending")
  const [provider, setProvider] = React.useState<PreviewProvider>("telegram")
  const [simulateError, setSimulateError] = React.useState(false)
  const lastSentAtRef = React.useRef<number>(0)

  const linkedProviders: OAuthProviderName[] =
    provider === "telegram"
      ? ["telegram"]
      : provider === "google"
        ? ["google"]
        : []

  const handleSimulatedEmail = React.useCallback(async () => {
    const now = Date.now()
    if (!simulateError && now - lastSentAtRef.current < COOLDOWN_MS) {
      toast.error({
        heading: "Could not send email",
        description:
          "A review email was just sent for this merchant. Please wait a moment before sending again.",
      })
      return false
    }
    await new Promise((resolve) => window.setTimeout(resolve, 450))
    if (simulateError) {
      toast.error({
        heading: "Could not send email",
        description: "Simulated backend delivery failure (502).",
      })
      return false
    }
    lastSentAtRef.current = Date.now()
    toast.success({
      heading: "Email sent to Super Admin",
      description: `Review summary delivered to ${SUPER_ADMIN_EMAIL}.`,
    })
    return true
  }, [simulateError])

  return (
    <div className="flex min-h-svh flex-col bg-bg-base">
      <div className="border-b border-border-gray bg-bg-secondary/70">
        <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2">
            <Badge title="Dev prototype" type="blue" size="micro" />
            <span className="text-body-mini-medium text-text-secondary">
              Client pending approval screen
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <SegmentedToggleGroup.Root
              size="small"
              value={status}
              onValueChange={(next) => setStatus(next as PreviewStatus)}
              aria-label="Preview approval status"
            >
              <SegmentedToggleGroup.Item value="pending">
                Pending
              </SegmentedToggleGroup.Item>
              <SegmentedToggleGroup.Item value="rejected">
                Rejected
              </SegmentedToggleGroup.Item>
            </SegmentedToggleGroup.Root>
            <SegmentedToggleGroup.Root
              size="small"
              value={provider}
              onValueChange={(next) => setProvider(next as PreviewProvider)}
              aria-label="Preview sign-in provider"
            >
              <SegmentedToggleGroup.Item value="telegram">
                Telegram
              </SegmentedToggleGroup.Item>
              <SegmentedToggleGroup.Item value="google">
                Google
              </SegmentedToggleGroup.Item>
              <SegmentedToggleGroup.Item value="email">
                Email
              </SegmentedToggleGroup.Item>
            </SegmentedToggleGroup.Root>
            <label className="inline-flex cursor-pointer items-center gap-2 text-body-mini-medium text-text-secondary">
              <Switch
                checked={simulateError}
                onCheckedChange={setSimulateError}
                aria-label="Simulate email error"
              />
              <span>Simulate error</span>
            </label>
          </div>
        </div>
      </div>

      <PendingApprovalScreen
        status={status}
        reviewNote={
          status === "rejected"
            ? "Please provide a verified business contact or active Telegram shop link."
            : null
        }
        displayName="Sokha Meas"
        email={provider === "telegram" ? null : "sokha.meas@phnomcoffee.kh"}
        linkedProviders={linkedProviders}
        onEmailSuperAdmin={handleSimulatedEmail}
      />
    </div>
  )
}
