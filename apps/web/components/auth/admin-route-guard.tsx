"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"

import { useAdmin } from "@/components/admin/admin-provider"
import { adminRouteAllowed } from "@/lib/models/access"

export function AdminRouteGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const { adminRole } = useAdmin()
  if (!adminRouteAllowed(adminRole, pathname)) {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-2 p-6">
        <h1 className="text-title-mini-medium text-text-primary">
          This page is outside your role
        </h1>
        <p className="text-body-small-regular text-text-secondary">
          Your platform role does not include this HangBong admin page.
        </p>
      </div>
    )
  }
  return children
}
