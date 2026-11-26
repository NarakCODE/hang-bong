"use client"

import { useRouter } from "next/navigation"
import { ChevronsUpDownIcon } from "lucide-react"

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
import { toast } from "@workspace/ui/components/ui/toast"
import { useAccess } from "@/components/auth/access-provider"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { logoutAction } from "@/lib/auth/actions"
import { hasPlatformPermission } from "@/lib/admin-types"
import { hasStorePermission } from "@/lib/hangbong-types"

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
  const { role, linkCurrentStaffTelegram } = useHangBong()
  const access = useAccess()
  const canOpenSettings = hasStorePermission(role, "settings:payment")
  const canOpenTeam = hasStorePermission(role, "team:view")
  const canOpenAdmin = access
    ? hasPlatformPermission(access.user.platformRole, "stores:read") &&
      access.user.amr.includes("otp")
    : false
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
                src={user.avatar}
                fallbackText={user.name}
                fallback={avatarFallback}
                size={32}
                textSize="small"
                className="rounded-full"
              />
              <div className="grid flex-1 text-left">
                <span className="truncate text-body-small-medium text-text-primary">
                  {user.name}
                </span>
                <span className="truncate text-body-mini-regular text-text-secondary">
                  {user.email}
                </span>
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
                  src={user.avatar}
                  fallbackText={user.name}
                  fallback={avatarFallback}
                  size={32}
                  textSize="small"
                  className="rounded-full"
                />
                <div className="grid flex-1 text-left">
                  <span className="truncate text-body-small-medium text-text-primary">
                    {user.name}
                  </span>
                  <span className="truncate text-body-mini-regular text-text-secondary">
                    {user.email}
                  </span>
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                className="transition-none"
                onSelect={() => linkCurrentStaffTelegram()}
              >
                Link Telegram alerts
              </DropdownMenuItem>
              <DropdownMenuItem
                className="transition-none"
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
                      onSelect={() => router.push("/dashboard/team")}
                    >
                      Team & roles
                    </DropdownMenuItem>
                  ) : null}
                  {canOpenSettings ? (
                    <DropdownMenuItem
                      className="transition-none"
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
                  onSelect={() => router.push("/admin")}
                >
                  Platform admin
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                className="transition-none"
                onSelect={() => {
                  void logoutAction()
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
