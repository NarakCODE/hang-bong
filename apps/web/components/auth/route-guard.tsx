"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"

import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  STATUS_LINK_SECONDARY,
  StatusPage,
} from "@/components/feedback/status-page"
import { firstMerchantHref, merchantRouteAllowed } from "@/lib/models/access"

export function MerchantRouteGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { role } = useHangBong()
  const allowed = merchantRouteAllowed(role, pathname)
  const next = allowed ? null : firstMerchantHref(role)
  const shouldRedirect = Boolean(!allowed && next && next !== pathname)

  React.useEffect(() => {
    if (shouldRedirect && next) {
      router.replace(next)
    }
  }, [next, router, shouldRedirect])

  if (!allowed) {
    if (shouldRedirect) return null
    return (
      <StatusPage
        variant="embedded"
        tone="amber"
        code="403"
        label="Access restricted"
        title="This page is outside your role"
        description="Ask a store owner to change your HangBong role if you need it."
        secondaryAction={
          <Link href="/" className={STATUS_LINK_SECONDARY}>
            Back to home
          </Link>
        }
      />
    )
  }
  return children
}
