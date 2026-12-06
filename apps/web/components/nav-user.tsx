"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  BellIcon,
  ChevronsUpDownIcon,
  LogOutIcon,
  ShieldIcon,
  UserIcon,
  UsersIcon,
} from "lucide-react"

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
import { toast } from "@workspace/ui/components/ui/toast"
import { useAccess } from "@/components/auth/access-provider"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { logoutAction } from "@/lib/auth/actions"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { hasPlatformPermission } from "@/lib/admin-types"
import { hasStorePermission, resolveUserAvatarUrl } from "@/lib/hangbong-types"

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
  const { role, linkCurrentStaffTelegram, isActionPending } = useHangBong()
  const access = useAccess()
  const [isLoggingOut, startLogoutTransition] = React.useTransition()
  const logoutLockRef = React.useRef(false)
  const linkingTelegram = isActionPending("staff:telegram-link")
  const canOpenSettings =
    hasStorePermission(role, "settings:payment") ||
    hasStorePermission(role, "settings:delivery") ||
    hasStorePermission(role, "settings:channels") ||
    hasStorePermission(role, "settings:bot")
  const canOpenTeam = hasStorePermission(role, "team:view")
  const canOpenAdmin = access
    ? hasPlatformPermission(access.user.platformRole, "stores:read") &&
      access.user.amr.includes("otp")
    : false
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
        <DropdownMenu>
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
              <ChevronsUpDownIcon
                aria-hidden="true"
                className="ml-auto size-4 text-text-secondary"
              />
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
                  <UserIcon
                    aria-hidden="true"
                    className="size-4 shrink-0 text-text-secondary"
                  />
                }
                onSelect={() => router.push("/dashboard/settings?tab=profile")}
              >
                User profile
              </DropdownMenuItem>
              <DropdownMenuItem
                className="transition-none"
                start={
                  linkingTelegram ? (
                    <Spinner
                      aria-hidden="true"
                      className="size-4 shrink-0 text-text-secondary"
                    />
                  ) : (
                    "link"
                  )
                }
                disabled={linkingTelegram}
                onSelect={(event) => {
                  if (linkingTelegram) {
                    event.preventDefault()
                    return
                  }
                  void linkCurrentStaffTelegram()
                }}
              >
                Link Telegram alerts
              </DropdownMenuItem>
              <DropdownMenuItem
                className="transition-none"
                start={
                  <BellIcon
                    aria-hidden="true"
                    className="size-4 shrink-0 text-text-secondary"
                  />
                }
                onSelect={() =>
                  toast({ heading: "Order alert preferences are active" })
                }
              >
                Alert preferences
              </DropdownMenuItem>
            </DropdownMenuGroup>
            {canOpenTeam || canOpenSettings ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  {canOpenTeam ? (
                    <DropdownMenuItem
                      className="transition-none"
                      start={
                        <UsersIcon
                          aria-hidden="true"
                          className="size-4 shrink-0 text-text-secondary"
                        />
                      }
                      onSelect={() => router.push("/dashboard/team")}
                    >
                      Team & roles
                    </DropdownMenuItem>
                  ) : null}
                  {canOpenSettings ? (
                    <DropdownMenuItem
                      className="transition-none"
                      start="settings"
                      onSelect={() => router.push("/dashboard/settings")}
                    >
                      Store settings
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuGroup>
              </>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {canOpenAdmin ? (
                <DropdownMenuItem
                  className="transition-none"
                  start={
                    <ShieldIcon
                      aria-hidden="true"
                      className="size-4 shrink-0 text-text-secondary"
                    />
                  }
                  disabled={isLoggingOut}
                  onSelect={() => router.push("/admin")}
                >
                  Platform admin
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
                    <LogOutIcon
                      aria-hidden="true"
                      className="size-4 shrink-0 text-text-secondary"
                    />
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
                Log out
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
