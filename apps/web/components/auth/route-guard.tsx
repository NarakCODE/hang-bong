"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"

import { useHangBong } from "@/components/dashboard/hangbong-provider"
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
      <div className="mx-auto flex max-w-lg flex-col gap-2 p-6">
        <h1 className="text-title-mini-medium text-text-primary">
          This page is outside your role
        </h1>
        <p className="text-body-small-regular text-text-secondary">
          Ask a store owner to change your HangBong role if you need it.
        </p>
      </div>
    )
  }
  return children
}
