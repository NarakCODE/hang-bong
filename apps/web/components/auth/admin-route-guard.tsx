"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { useAdmin } from "@/components/admin/admin-provider"
import {
  STATUS_LINK_SECONDARY,
  StatusPage,
} from "@/components/feedback/status-page"
import { adminRouteAllowed } from "@/lib/models/access"

export function AdminRouteGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const { adminRole } = useAdmin()
  if (!adminRouteAllowed(adminRole, pathname)) {
    return (
      <StatusPage
        variant="embedded"
        tone="amber"
        code="403"
        label="Access restricted"
        title="This page is outside your role"
        description="Your platform role does not include this HangBong admin page."
        secondaryAction={
          pathname === "/admin" ? (
            <Link href="/" className={STATUS_LINK_SECONDARY}>
              Back to home
            </Link>
          ) : (
            <Link href="/admin" className={STATUS_LINK_SECONDARY}>
              Admin overview
            </Link>
          )
        }
      />
    )
  }
  return children
}
