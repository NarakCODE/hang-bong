"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"

import { useAdmin } from "@/components/admin/admin-provider"
import { StatusPage } from "@/components/feedback/status-page"
import { ButtonNextLink } from "@/components/ui/links"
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
            <ButtonNextLink variant="secondary" size="small" href="/">
              Back to home
            </ButtonNextLink>
          ) : (
            <ButtonNextLink variant="secondary" size="small" href="/admin">
              Admin overview
            </ButtonNextLink>
          )
        }
      />
    )
  }
  return children
}
