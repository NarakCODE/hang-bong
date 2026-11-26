"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ActivityIcon,
  ArrowUpRightIcon,
  FileCheck2Icon,
  ScrollTextIcon,
  ShieldCheckIcon,
  StoreIcon,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/ui/dropdown-menu"
import { Separator } from "@workspace/ui/components/ui/separator"
import { useAdmin } from "@/components/admin/admin-provider"
import { HangBongMark } from "@/components/brand/hangbong-logo"
import { ModeToggle } from "@/components/mode-toggle"
import { logoutAction } from "@/lib/auth/actions"
import {
  hasPlatformPermission,
  PLATFORM_ROLE_META,
  type PlatformPermission,
  type PlatformRole,
} from "@/lib/admin-types"
import { cn } from "@/lib/utils"

const PLATFORM_ROLES: PlatformRole[] = [
  "platform_support",
  "platform_admin",
  "super_admin",
]

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { adminRole, setAdminRole, adminEmail, pendingKycCount, roleLocked } =
    useAdmin()

  const navItems: {
    href: string
    label: string
    icon: typeof ActivityIcon
    badge: number
    permission: PlatformPermission
  }[] = [
    {
      href: "/admin",
      label: "Overview",
      icon: ActivityIcon,
      badge: 0,
      permission: "stores:read",
    },
    {
      href: "/admin/stores",
      label: "Stores",
      icon: StoreIcon,
      badge: 0,
      permission: "stores:read",
    },
    {
      href: "/admin/kyc",
      label: "KYC queue",
      icon: FileCheck2Icon,
      badge: pendingKycCount,
      permission: "stores:read",
    },
    {
      href: "/admin/audit-logs",
      label: "Audit logs",
      icon: ScrollTextIcon,
      badge: 0,
      permission: "audit:read",
    },
  ]
  const visibleNav = navItems.filter((item) =>
    hasPlatformPermission(adminRole, item.permission)
  )

  return (
    <div className="flex min-h-screen flex-col bg-bg-base text-text-primary">
      <header className="sticky top-0 z-30 border-b border-border-gray bg-bg-secondary">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/admin"
              className="inline-flex items-center gap-2 rounded-md py-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <HangBongMark className="size-5 shrink-0" />
              <span className="text-body-regular-medium text-text-primary">
                HangBong
              </span>
            </Link>
            <Separator
              orientation="vertical"
              decorative
              className="h-4 self-center"
            />
            <Badge title="Platform admin" type="purple" size="small" />
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {roleLocked ? (
              <span className="hidden min-w-0 items-center gap-1.5 px-2 text-body-small-medium text-text-secondary sm:inline-flex">
                <ShieldCheckIcon
                  aria-hidden="true"
                  className="size-3.5 shrink-0"
                />
                <span className="truncate">
                  {PLATFORM_ROLE_META[adminRole].label}
                </span>
                <span className="truncate text-text-tertiary">
                  {adminEmail}
                </span>
              </span>
            ) : (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    mode="ghost"
                    size="small"
                    iconStart={<ShieldCheckIcon aria-hidden="true" />}
                    aria-label="Preview platform role"
                  >
                    <span className="hidden sm:inline">
                      {PLATFORM_ROLE_META[adminRole].label}
                    </span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-56">
                  <DropdownMenuLabel className="text-body-mini-medium text-text-tertiary">
                    {adminEmail}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuRadioGroup
                    value={adminRole}
                    onValueChange={(next) => setAdminRole(next as PlatformRole)}
                  >
                    {PLATFORM_ROLES.map((role) => (
                      <DropdownMenuRadioItem
                        key={role}
                        value={role}
                        className="transition-none"
                      >
                        {PLATFORM_ROLE_META[role].label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <Button
              mode="ghost"
              size="small"
              onClick={() => void logoutAction()}
            >
              Log out
            </Button>

            <ModeToggle />

            <Button
              mode="secondary"
              secondarySurface="page"
              size="small"
              href="/dashboard"
              iconEnd={<ArrowUpRightIcon aria-hidden="true" />}
            >
              <span className="hidden sm:inline">Merchant app</span>
              <span className="sm:hidden">App</span>
            </Button>
          </div>
        </div>

        <nav
          aria-label="Platform admin navigation"
          className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto border-t border-border-gray bg-bg-primary px-4 py-1.5 md:px-6"
        >
          {visibleNav.map((item) => {
            const Icon = item.icon
            const isActive =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname.startsWith(item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-body-small-medium transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  isActive
                    ? "bg-control-selected text-text-primary"
                    : "text-text-secondary hover:bg-control-hover hover:text-text-primary"
                )}
              >
                <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                <span>{item.label}</span>
                {item.badge > 0 ? (
                  <Badge
                    title={item.badge}
                    type="amber"
                    size="micro"
                    className="tabular-nums"
                  />
                ) : null}
              </Link>
            )
          })}
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        {children}
      </main>
    </div>
  )
}
