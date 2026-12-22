"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Avatar } from "@workspace/ui/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@workspace/ui/components/ui/sidebar"
import { Spinner } from "@workspace/ui/components/ui/spinner"
import { useAccess } from "@/components/auth/access-provider"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { notifyNavigationStart } from "@/components/navigation-progress-bar"
import { requestGuardedNavigation } from "@/lib/unsaved-navigation-guard"
import { logoutAction } from "@/lib/auth/actions"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { hasPlatformPermission } from "@/lib/admin-types"
import { hasStorePermission, resolveUserAvatarUrl } from "@/lib/hangbong-types"
import { HugeiconsIcon } from "@hugeicons/react";
import { UnfoldMoreIcon, Logout01Icon, ShieldIcon, UserIcon } from "@hugeicons/core-free-icons";

function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ""
  if (parts.length === 1) return parts[0]?.slice(0, 1).toUpperCase() ?? ""
  return `${parts[0]?.slice(0, 1) ?? ""}${parts[parts.length - 1]?.slice(0, 1) ?? ""}`.toUpperCase()
}

export function NavUser({
  user,
}: {
  user: {
    name: string
    email: string
    avatar?: string
  }
}) {
  const router = useRouter()
  const { isMobile } = useSidebar()
  const { role, locale } = useHangBong()
  const isKm = locale === "km"
  const access = useAccess()
  const [isLoggingOut, startLogoutTransition] = React.useTransition()
  const logoutLockRef = React.useRef(false)
  const defaultSettingsHref = hasStorePermission(role, "settings:payment")
    ? "/settings/store"
    : hasStorePermission(role, "settings:delivery")
      ? "/settings/delivery"
      : hasStorePermission(role, "settings:channels") ||
          hasStorePermission(role, "settings:bot")
        ? "/settings/channels"
        : "/settings/appearance"
  const canOpenAdmin = access
    ? hasPlatformPermission(access.user.platformRole, "stores:read") &&
      access.user.amr.includes("otp")
    : false
  const navigateTo = React.useCallback(
    (href: string) => {
      requestGuardedNavigation(href, () => {
        notifyNavigationStart(href)
        router.push(href)
      })
    },
    [router]
  )
  const prefetchMenuRoutes = React.useCallback(
    (open: boolean) => {
      if (!open) return
      router.prefetch("/settings/profile")
      router.prefetch(defaultSettingsHref)
      if (canOpenAdmin) router.prefetch("/admin")
    },
    [canOpenAdmin, defaultSettingsHref, router]
  )
  const avatarSrc = resolveUserAvatarUrl(
    user.avatar,
    user.email.trim() || user.name
  )
  const initials = getUserInitials(user.name)
  const avatarFallback = (
    <span aria-hidden="true" className="text-body-mini-medium text-text-primary">
      {initials}
    </span>
  )

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu onOpenChange={prefetchMenuRoutes}>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="transition-none data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <Avatar
                src={avatarSrc}
                fallbackText={user.name}
                imageAlt={user.name}
                fallback={avatarFallback}
                size={32}
                textSize="small"
                className="rounded-full"
              />
              <div className="grid flex-1 text-left">
                <span className="truncate text-body-small-medium text-text-primary">
                  {user.name}
                </span>
                {user.email.trim().length > 0 ? (
                  <span className="truncate text-body-mini-regular text-text-secondary">
                    {user.email}
                  </span>
                ) : null}
              </div>
              <HugeiconsIcon icon={UnfoldMoreIcon} strokeWidth={2} aria-hidden="true" className="ml-auto size-4 text-text-secondary" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={6}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left">
                <Avatar
                  src={avatarSrc}
                  fallbackText={user.name}
                  imageAlt={user.name}
                  fallback={avatarFallback}
                  size={32}
                  textSize="small"
                  className="rounded-full"
                />
                <div className="grid flex-1 text-left">
                  <span className="truncate text-body-small-medium text-text-primary">
                    {user.name}
                  </span>
                  {user.email.trim().length > 0 ? (
                    <span className="truncate text-body-mini-regular text-text-secondary">
                      {user.email}
                    </span>
                  ) : null}
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                className="transition-none"
                start={
                  <HugeiconsIcon icon={UserIcon} strokeWidth={2} aria-hidden="true" className="size-4 shrink-0 text-text-secondary" />
                }
                onSelect={() => navigateTo("/settings/profile")}
              >
                {isKm ? "ប្រវត្តិរូប" : "Profile"}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="transition-none"
                start="settings"
                onSelect={() => navigateTo(defaultSettingsHref)}
              >
                {isKm ? "ការកំណត់" : "Settings"}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {canOpenAdmin ? (
                <DropdownMenuItem
                  className="transition-none"
                  start={
                    <HugeiconsIcon icon={ShieldIcon} strokeWidth={2} aria-hidden="true" className="size-4 shrink-0 text-text-secondary" />
                  }
                  disabled={isLoggingOut}
                  onSelect={() => navigateTo("/admin")}
                >
                  {isKm ? "គ្រប់គ្រងប្រព័ន្ធ" : "Platform admin"}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                className="transition-none"
                start={
                  isLoggingOut ? (
                    <Spinner
                      aria-hidden="true"
                      className="size-4 shrink-0 text-text-secondary"
                    />
                  ) : (
                    <HugeiconsIcon icon={Logout01Icon} strokeWidth={2} aria-hidden="true" className="size-4 shrink-0 text-text-secondary" />
                  )
                }
                disabled={isLoggingOut}
                onSelect={(event) => {
                  event.preventDefault()
                  if (logoutLockRef.current || isLoggingOut) return
                  logoutLockRef.current = true
                  startLogoutTransition(async () => {
                    try {
                      resetPrivateQueries(getBrowserQueryClient())
                      await logoutAction()
                    } finally {
                      logoutLockRef.current = false
                    }
                  })
                }}
              >
                {isKm ? "ចាកចេញ" : "Log out"}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
