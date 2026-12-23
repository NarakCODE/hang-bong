"use client"

import * as React from "react"
import { RiCheckLine, RiFileCopyLine } from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { useGrowthSettings, useUpdateGrowthSettings } from "@/hooks"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { toast } from "@/lib/toast"

/**
 * Store-wide Telegram settings for staff. Shown only to the roles that could
 * open the old Automation & webhooks page, where these used to be.
 */
export function StaffTelegramSection() {
  const { activeStore, role, locale } = useHangBong()
  const impersonation = useImpersonationSession()
  const isKm = locale === "km"
  const canEdit = hasStorePermission(role, "builder:edit")
  const canView = canEdit || hasStorePermission(role, "webhooks:manage")

  const growthQuery = useGrowthSettings(
    activeStore.id,
    { impersonationSessionId: impersonation?.id },
    { enabled: canView }
  )
  const updateGrowth = useUpdateGrowthSettings(activeStore.id)
  const [copied, setCopied] = React.useState(false)
  const resetTimer = React.useRef<number | null>(null)

  React.useEffect(
    () => () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current)
    },
    []
  )

  if (!canView) return null

  const path = `/tg-admin/${encodeURIComponent(activeStore.slug)}`
  const link =
    typeof window === "undefined" ? path : `${window.location.origin}${path}`

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      toast.warning(isKm ? "មិនអាចចម្លងតំណបានទេ" : "Could not copy the link")
      return
    }
    setCopied(true)
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current)
    resetTimer.current = window.setTimeout(() => setCopied(false), 2000)
  }

  const handleSignInAlert = async (notifyOnLogin: boolean) => {
    const res = await updateGrowth.mutate({ securityAlerts: { notifyOnLogin } })
    if (!res.ok) toast.warning(res.message)
  }

  const saved = growthQuery.data?.securityAlerts.notifyOnLogin
  const signInTitle = isKm
    ? "ជូនដំណឹងតាម Telegram ពេលមានអ្នកចូលគណនី"
    : "Send a Telegram alert on sign-in"

  return (
    <SettingsGroup title={isKm ? "បុគ្គលិកលើ Telegram" : "Staff on Telegram"}>
      <SettingsRow
        title={signInTitle}
        description={
          growthQuery.error && saved === undefined
            ? growthQuery.error.message
            : isKm
              ? "បុគ្គលិកដែលបានភ្ជាប់ទទួលបានសារ Telegram រាល់ពេលមានអ្នកចូលគណនី។"
              : "Linked staff get a Telegram message each time someone signs in."
        }
        action={
          <Switch
            aria-label={signInTitle}
            isSelected={saved ?? false}
            onChange={(next) => void handleSignInAlert(next)}
            isDisabled={
              !canEdit ||
              Boolean(impersonation) ||
              saved === undefined ||
              updateGrowth.pending
            }
          />
        }
      />
      <SettingsRow
        title={isKm ? "តំណ Mini App សម្រាប់បុគ្គលិក" : "Staff Mini App link"}
        description={
          <span className="block min-w-0 font-mono break-all">{link}</span>
        }
        align="start"
        action={
          <Button
            variant="secondary"
            size="small"
            leadingIcon={copied ? RiCheckLine : RiFileCopyLine}
            type="button"
            onClick={() => void handleCopy()}
          >
            <span aria-live="polite">
              {copied
                ? isKm
                  ? "បានចម្លង"
                  : "Copied"
                : isKm
                  ? "ចម្លងតំណ"
                  : "Copy link"}
            </span>
          </Button>
        }
      />
    </SettingsGroup>
  )
}
