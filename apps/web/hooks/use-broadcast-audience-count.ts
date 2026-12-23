"use client"

import * as React from "react"
import type { BroadcastAudienceInput } from "@hangbong/contracts"

import { broadcastAudienceKey } from "@/components/dashboard/broadcast-shared"
import { impersonationCall } from "@/hooks/use-server-call"
import { previewStoreBroadcastAudience } from "@/lib/api/broadcasts"

export type BroadcastAudienceCount = {
  /** Null until this exact audience has been counted. */
  count: number | null
  status: "ready" | "counting" | "failed" | "needs-labels"
  retry: () => void
}

/**
 * Counts who a broadcast reaches. A count is only returned for the audience it
 * was made for, so a slow answer can never describe a different selection.
 */
export function useBroadcastAudienceCount(
  storeId: string,
  audience: BroadcastAudienceInput,
  options: {
    impersonationSessionId?: string
    /** A saved broadcast keeps its recipients until its audience changes. */
    saved?: { audience: BroadcastAudienceInput; count: number } | null
  } = {}
): BroadcastAudienceCount {
  const { impersonationSessionId, saved } = options
  const [result, setResult] = React.useState<{
    key: string
    count: number | null
  } | null>(null)

  const key = broadcastAudienceKey(audience)
  const savedCount =
    saved && broadcastAudienceKey(saved.audience) === key ? saved.count : null
  const needsLabels =
    audience.audienceMode === "labels" && audience.includeLabelIds.length === 0
  const current = result?.key === key ? result : null
  const shouldCount =
    Boolean(storeId) && !needsLabels && savedCount === null && !current

  React.useEffect(() => {
    if (!shouldCount) return
    let ignore = false
    const timer = window.setTimeout(() => {
      // Not useApiMutation: it drops a request made while another is running,
      // and here the newest audience is the one that matters.
      void previewStoreBroadcastAudience(
        storeId,
        JSON.parse(key) as BroadcastAudienceInput,
        impersonationCall(impersonationSessionId)
      )
        .then((res) => (res.ok ? res.data.recipientCount : null))
        .catch(() => null)
        .then((count) => {
          if (!ignore) setResult({ key, count })
        })
    }, 180)
    return () => {
      ignore = true
      window.clearTimeout(timer)
    }
  }, [impersonationSessionId, key, shouldCount, storeId])

  const retry = () => setResult(null)
  if (needsLabels) return { count: null, status: "needs-labels", retry }
  if (savedCount !== null) return { count: savedCount, status: "ready", retry }
  if (!current) return { count: null, status: "counting", retry }
  return {
    count: current.count,
    status: current.count === null ? "failed" : "ready",
    retry,
  }
}
