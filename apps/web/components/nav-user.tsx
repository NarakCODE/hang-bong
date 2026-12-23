"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  RiBankCardLine,
  RiLogoutBoxRLine,
  RiSettings4Line,
  RiShieldUserLine,
  RiUserLine,
} from "@remixicon/react"

import {
  Dropdown,
  DropdownDivider,
  DropdownItem,
  DropdownPopover,
  DropdownTrigger,
} from "@workspace/ui/components/base/dropdown/dropdown"
import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import { ChevronUpDownSmall } from "@workspace/ui/components/foundations/icons/chevrons"
import { cx } from "@workspace/ui/utils/cx"
import { useAccess } from "@/components/auth/access-provider"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { PersonAvatar } from "@/components/ui/person-avatar"
import { notifyNavigationStart } from "@/components/navigation-progress-bar"
import { ThemeMenuRow } from "@/components/theme-switcher"
import { requestGuardedNavigation } from "@/lib/unsaved-navigation-guard"
import { logoutAction } from "@/lib/auth/actions"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { hasPlatformPermission } from "@/lib/admin-types"
import {
  hasStorePermission,
  NAV_LABELS,
  resolveUserAvatarUrl,
} from "@/lib/hangbong-types"

export function NavUser({
  user,
  folded = false,
  mobile = false,
}: {
  /** Only the avatar, for the sidebar's icon rail. */
  folded?: boolean
  mobile?: boolean
  user: {
    name: string
    email: string
    avatar?: string
  }
}) {
  const router = useRouter()
  const [isOpen, setIsOpen] = React.useState(false)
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
  const canOpenBilling = hasStorePermission(role, "settings:billing")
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
  const handleOpenChange = (open: boolean) => {
    setIsOpen(open)
    if (!open) return
    router.prefetch("/settings/profile")
    router.prefetch(defaultSettingsHref)
    if (canOpenBilling) router.prefetch("/settings/billing")
    if (canOpenAdmin) router.prefetch("/admin")
  }
  const handleLogout = () => {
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
  }
  const avatarSrc = resolveUserAvatarUrl(
    user.avatar,
    user.email.trim() || user.name
  )
  const email = user.email.trim()
  const iconClass = "size-5 shrink-0 text-foreground-icon-secondary"
  const labelClass = cx("text-body-medium", isKm && "leading-relaxed")
  const go = (href: string) => {
    if (isLoggingOut) return
    setIsOpen(false)
    navigateTo(href)
  }

  const identity = (
    <span className="flex min-w-0 flex-1 flex-col text-start">
      <span className="truncate text-body-medium text-text-primary">
        {user.name}
      </span>
      {email ? (
        <span className="truncate text-body-2-regular text-text-secondary">
          {email}
        </span>
      ) : null}
    </span>
  )

  return (
    <Dropdown isOpen={isOpen} onOpenChange={handleOpenChange}>
      <DropdownTrigger
        aria-label={
          isKm ? `${user.name} — ម៉ឺនុយគណនី` : `${user.name} — Account menu`
        }
        className={cx(
          "flex items-center",
          folded
            ? "mx-auto rounded-full"
            : "w-full gap-2 rounded-xl border-2 border-transparent bg-background-tertiary-default py-1.5 ps-2 pe-3 transition-colors duration-150 ease-out hover:border-border-button-hover"
        )}
      >
        <PersonAvatar name={user.name} src={avatarSrc} alt="" size="md" />
        {folded ? null : (
          <>
            {identity}
            <ChevronUpDownSmall className="size-4 shrink-0 text-foreground-icon-tertiary" />
          </>
        )}
      </DropdownTrigger>
      <DropdownPopover
        aria-label={isKm ? "ម៉ឺនុយគណនី" : "Account menu"}
        variant="compact"
        placement={mobile ? "top start" : "right bottom"}
        offset={8}
      >
        <div className="flex items-center gap-2 px-2 py-1">
          <PersonAvatar name={user.name} src={avatarSrc} alt="" size="md" />
          {identity}
        </div>
        <DropdownDivider />
        <DropdownItem onSelect={() => go("/settings/profile")}>
          <RiUserLine aria-hidden="true" className={iconClass} />
          <span className={labelClass}>{isKm ? "ប្រវត្តិរូប" : "Profile"}</span>
        </DropdownItem>
        <DropdownItem onSelect={() => go(defaultSettingsHref)}>
          <RiSettings4Line aria-hidden="true" className={iconClass} />
          <span className={labelClass}>{isKm ? "ការកំណត់" : "Settings"}</span>
        </DropdownItem>
        {canOpenBilling ? (
          <DropdownItem onSelect={() => go("/settings/billing")}>
            <RiBankCardLine aria-hidden="true" className={iconClass} />
            <span className={labelClass}>{NAV_LABELS[locale].billing}</span>
          </DropdownItem>
        ) : null}
        <ThemeMenuRow isKm={isKm} />
        <DropdownDivider />
        {canOpenAdmin ? (
          <DropdownItem onSelect={() => go("/admin")}>
            <RiShieldUserLine aria-hidden="true" className={iconClass} />
            <span className={labelClass}>
              {isKm ? "គ្រប់គ្រងប្រព័ន្ធ" : "Platform admin"}
            </span>
          </DropdownItem>
        ) : null}
        <DropdownItem
          onSelect={handleLogout}
          className={isLoggingOut ? "opacity-60" : undefined}
        >
          {isLoggingOut ? (
            <span className="flex size-5 shrink-0 items-center justify-center">
              <Spinner size="sm" />
            </span>
          ) : (
            <RiLogoutBoxRLine aria-hidden="true" className={iconClass} />
          )}
          <span className={labelClass}>{isKm ? "ចាកចេញ" : "Log out"}</span>
        </DropdownItem>
      </DropdownPopover>
    </Dropdown>
  )
}
