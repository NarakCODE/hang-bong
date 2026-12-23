"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { RiCloseLine, RiEyeLine, RiRefreshLine } from "@remixicon/react"

import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { toast } from "@/lib/toast"
import { StoreLogo } from "@/components/brand/store-logo"
import { runServerAction } from "@/hooks"
import {
  createStoreImpersonation,
  revokeStoreImpersonation,
} from "@/lib/api/admin"
import {
  clearImpersonationSession,
  setImpersonationSession,
  useImpersonationSession,
} from "@/lib/impersonation-session"

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
}

export function ImpersonationBanner() {
  const router = useRouter()
  const impersonation = useImpersonationSession()
  const [nowMs, setNowMs] = React.useState(() => Date.now())
  const [exiting, setExiting] = React.useState(false)
  const [renewing, setRenewing] = React.useState(false)
  const exitingRef = React.useRef(false)
  const renewingRef = React.useRef(false)

  React.useEffect(() => {
    if (!impersonation) return
    const expiresAtMs = impersonation.expiresAtMs
    if (Date.now() >= expiresAtMs) {
      clearImpersonationSession()
      return
    }
    const timer = window.setInterval(() => {
      const now = Date.now()
      setNowMs(now)
      if (now >= expiresAtMs) {
        window.clearInterval(timer)
        clearImpersonationSession()
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [impersonation])

  if (!impersonation) return null

  const remainingMs = Math.max(0, impersonation.expiresAtMs - nowMs)

  const handleRenew = async () => {
    if (renewingRef.current || exitingRef.current) return
    renewingRef.current = true
    setRenewing(true)
    try {
      const result = await runServerAction(() =>
        createStoreImpersonation(impersonation.storeId, {
          reason: impersonation.reason.trim() || undefined,
        })
      )
      if (!result.ok) {
        toast.warning(result.message)
        return
      }
      const parsedExpiry = Date.parse(result.data.expiresAt)
      setImpersonationSession({
        ...impersonation,
        id: result.data.id,
        expiresAtMs: Number.isNaN(parsedExpiry)
          ? Date.now() + 15 * 60 * 1000
          : parsedExpiry,
      })
      setNowMs(Date.now())
      toast.success("Support session renewed", {
        description: `Viewing ${impersonation.storeName} for another 15 minutes.`,
      })
    } finally {
      renewingRef.current = false
      setRenewing(false)
    }
  }

  const handleExit = async () => {
    if (exitingRef.current) return
    exitingRef.current = true
    setExiting(true)
    try {
      await runServerAction(() =>
        revokeStoreImpersonation(impersonation.id)
      ).catch(() => null)
      clearImpersonationSession()
      toast("Exited read-only support mode")
      router.push("/admin/stores")
    } finally {
      exitingRef.current = false
      setExiting(false)
    }
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-transparent bg-status-yellow-background px-4 py-2 text-status-yellow-text"
    >
      <div className="flex min-w-0 items-center gap-2 text-body-2-medium">
        <RiEyeLine aria-hidden="true" className="size-4 shrink-0" />
        <StoreLogo
          src={impersonation.storeLogoUrl}
          name={impersonation.storeName}
          size="sm"
        />
        <span className="truncate">
          Read-only support mode — viewing {impersonation.storeName}
        </span>
        <span className="hidden text-body-2-regular tabular-nums sm:inline">
          · {formatRemaining(remainingMs)} remaining
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <LoadingButton
          variant="secondary"
          size="xs"
          leadingIcon={RiRefreshLine}
          isLoading={renewing}
          type="button"
          disabled={exiting}
          onClick={() => void handleRenew()}
        >
          Renew 15m
        </LoadingButton>
        <LoadingButton
          variant="secondary"
          size="xs"
          leadingIcon={RiCloseLine}
          isLoading={exiting}
          type="button"
          disabled={renewing}
          onClick={() => void handleExit()}
        >
          Exit session
        </LoadingButton>
      </div>
    </div>
  )
}
