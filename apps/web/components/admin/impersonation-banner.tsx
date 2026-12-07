"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Button } from "@workspace/ui/components/ui/button"
import { toast } from "@workspace/ui/components/ui/toast"
import { StoreLogo } from "@/components/brand/store-logo"
import {
  clearImpersonationSession,
  useImpersonationSession,
} from "@/lib/impersonation-session"
import { HugeiconsIcon } from "@hugeicons/react";
import { EyeIcon } from "@hugeicons/core-free-icons";

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
}

/** Persistent amber support banner shown while an admin inspects a merchant store in read-only mode. */
export function ImpersonationBanner() {
  const router = useRouter()
  const impersonation = useImpersonationSession()
  const [nowMs, setNowMs] = React.useState(() => Date.now())
  const [exiting, setExiting] = React.useState(false)
  const exitingRef = React.useRef(false)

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

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-border bg-amber-muted-fill px-4 py-2 text-amber-emphasis"
    >
      <div className="flex min-w-0 items-center gap-2 text-body-mini-medium">
        <HugeiconsIcon icon={EyeIcon} strokeWidth={2} aria-hidden="true" className="size-4 shrink-0" />
        <StoreLogo
          src={impersonation.storeLogoUrl}
          name={impersonation.storeName}
          size="sm"
        />
        <span className="truncate">
          Read-only support mode — viewing {impersonation.storeName}
        </span>
        <span className="hidden text-body-mini-regular tabular-nums sm:inline">
          · {formatRemaining(remainingMs)} remaining
        </span>
      </div>

      <Button
        type="button"
        mode="secondary"
        secondarySurface="page"
        size="micro"
        iconStart="x"
        loading={{ isLoading: exiting }}
        onClick={() => {
          if (exitingRef.current) return
          exitingRef.current = true
          setExiting(true)
          clearImpersonationSession()
          toast({ heading: "Exited read-only support mode" })
          router.push("/admin/stores")
        }}
      >
        Exit session
      </Button>
    </div>
  )
}
