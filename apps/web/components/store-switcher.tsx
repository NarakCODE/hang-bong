"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  RiAddLine,
  RiLogoutBoxRLine,
  RiSettings4Line,
  RiUserAddLine,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import {
  Dropdown,
  DropdownDivider,
  DropdownItem,
  DropdownPopover,
  DropdownTrigger,
} from "@workspace/ui/components/base/dropdown/dropdown"
import { SearchMenu } from "@workspace/ui/components/base/dropdown/search-menu"
import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import { ChevronUpDownSmall } from "@workspace/ui/components/foundations/icons/chevrons"
import { cx } from "@workspace/ui/utils/cx"
import { StoreLogo } from "@/components/brand/store-logo"
import { notifyNavigationStart } from "@/components/navigation-progress-bar"
import { ButtonNextLink } from "@/components/ui/links"
import { getStoreLogoUrl, type Locale } from "@/lib/hangbong-types"
import { requestGuardedNavigation } from "@/lib/unsaved-navigation-guard"

export interface StoreOption {
  id: string
  name: string
  location?: string
  memberCount?: number
  logoUrl?: string
}

export const DEFAULT_STORES: StoreOption[] = [
  {
    id: "phnom-penh-flagship",
    name: "HangBong Phnom Penh",
    location: "BKK1, Phnom Penh",
    logoUrl: getStoreLogoUrl("hangbong-phnom-penh"),
    memberCount: 18,
  },
  {
    id: "toul-kork",
    name: "HangBong Toul Kork",
    location: "Toul Kork, Phnom Penh",
    logoUrl: getStoreLogoUrl("hangbong-toul-kork"),
    memberCount: 12,
  },
  {
    id: "siem-reap",
    name: "HangBong Siem Reap",
    location: "Pub Street, Siem Reap",
    logoUrl: getStoreLogoUrl("hangbong-siem-reap"),
    memberCount: 9,
  },
  {
    id: "sihanoukville",
    name: "HangBong Sihanoukville",
    location: "Preah Sihanouk",
    logoUrl: getStoreLogoUrl("hangbong-sihanoukville"),
    memberCount: 7,
  },
  {
    id: "battambang",
    name: "HangBong Battambang",
    location: "Krong Battambang",
    logoUrl: getStoreLogoUrl("hangbong-battambang"),
    memberCount: 6,
  },
]

function formatStoreMeta(store: StoreOption, isKm = false): string | null {
  const parts: string[] = []
  if (store.location) parts.push(store.location)
  if (typeof store.memberCount === "number") {
    parts.push(
      isKm
        ? `${store.memberCount} សមាជិក`
        : `${store.memberCount} ${store.memberCount === 1 ? "member" : "members"}`
    )
  }
  return parts.length > 0 ? parts.join(" · ") : null
}

export interface StoreSwitcherProps {
  stores?: StoreOption[]
  value?: string
  defaultValue?: string
  locale?: Locale
  onValueChange?: (storeId: string) => void
  isSwitching?: boolean
  isLoggingOut?: boolean
  settingsHref?: string
  inviteHref?: string
  onSettingsClick?: (store: StoreOption) => void
  onInviteClick?: (store: StoreOption) => void
  createStoreHref?: string
  onCreateStore?: () => void
  onLogout?: () => void | Promise<unknown>
  /** Only the logo, for the sidebar's icon rail. */
  folded?: boolean
  className?: string
}

/** Searchable store switcher with active-store header and quick Settings/Invite actions. */
export function StoreSwitcher({
  stores = DEFAULT_STORES,
  value: controlledValue,
  defaultValue,
  locale = "en",
  onValueChange,
  isSwitching = false,
  isLoggingOut = false,
  settingsHref,
  inviteHref,
  onSettingsClick,
  onInviteClick,
  createStoreHref,
  onCreateStore,
  onLogout,
  folded = false,
  className,
}: StoreSwitcherProps) {
  const router = useRouter()
  const [open, setOpen] = React.useState(false)
  const [internalLoggingOut, setInternalLoggingOut] = React.useState(false)
  const logoutLockRef = React.useRef(false)
  const [internalValue, setInternalValue] = React.useState(
    defaultValue ?? stores[0]?.id ?? ""
  )

  const logoutPending = Boolean(isLoggingOut || internalLoggingOut)
  const triggerBusy = Boolean(isSwitching || logoutPending)
  const selectedId = controlledValue ?? internalValue
  const selectedStore =
    stores.find((store) => store.id === selectedId) ?? stores[0]
  const isKm = locale === "km"
  const activeMeta = selectedStore ? formatStoreMeta(selectedStore, isKm) : null

  const handleSelect = (storeId: string) => {
    if (logoutPending || isSwitching) return
    if (storeId === selectedId) {
      setOpen(false)
      return
    }
    if (controlledValue === undefined) {
      setInternalValue(storeId)
    }
    onValueChange?.(storeId)
    setOpen(false)
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (logoutPending && nextOpen) return
    setOpen(nextOpen)
    if (nextOpen) {
      if (settingsHref) router.prefetch(settingsHref)
      if (inviteHref) router.prefetch(inviteHref)
      if (createStoreHref) router.prefetch(createStoreHref)
    }
  }

  const handleLogoutClick = async () => {
    if (logoutLockRef.current || logoutPending || !onLogout) return
    logoutLockRef.current = true
    setInternalLoggingOut(true)
    try {
      await onLogout()
    } finally {
      logoutLockRef.current = false
      setInternalLoggingOut(false)
      setOpen(false)
    }
  }

  const labelClass = cx("text-body-medium", isKm && "leading-relaxed")

  return (
    <div className={cx("flex min-w-0", folded ? "" : "flex-1", className)}>
      <Dropdown isOpen={open} onOpenChange={handleOpenChange}>
        <DropdownTrigger
          aria-label={
            selectedStore?.name
              ? isKm
                ? `${selectedStore.name} — ប្តូរហាង`
                : `${selectedStore.name} — Switch store`
              : isKm
                ? "ជ្រើសរើសហាង — ប្តូរហាង"
                : "Select store — Switch store"
          }
          isDisabled={logoutPending}
          className={cx(
            "flex min-w-0 items-center gap-2 rounded-2lg transition-colors duration-150 ease-out hover:bg-background-tertiary-default",
            folded ? "p-0.5" : "py-1 ps-1 pe-1.5"
          )}
        >
          {triggerBusy ? (
            <span className="flex size-8 shrink-0 items-center justify-center">
              <Spinner size="sm" />
            </span>
          ) : (
            <StoreLogo src={selectedStore?.logoUrl} name="" size="md" />
          )}
          {folded ? null : (
            <>
              <span className="truncate text-body-medium text-text-primary">
                {selectedStore?.name ?? (isKm ? "ជ្រើសរើសហាង" : "Select store")}
              </span>
              <ChevronUpDownSmall className="size-4 shrink-0 text-foreground-icon-tertiary" />
            </>
          )}
        </DropdownTrigger>
        <DropdownPopover
          aria-label={isKm ? "ប្តូរហាង" : "Switch store"}
          variant="compact"
          className="w-72"
        >
          {selectedStore ? (
            <>
              <div className="flex items-center gap-2 px-2 pt-1">
                <StoreLogo src={selectedStore.logoUrl} name="" size="md" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body-medium text-text-primary">
                    {selectedStore.name}
                  </span>
                  {activeMeta ? (
                    <span className="truncate text-body-2-regular text-text-secondary tabular-nums">
                      {activeMeta}
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 p-1">
                <StoreAction
                  href={settingsHref}
                  icon={RiSettings4Line}
                  onClick={() => {
                    setOpen(false)
                    onSettingsClick?.(selectedStore)
                  }}
                >
                  {isKm ? "ការកំណត់" : "Settings"}
                </StoreAction>
                <StoreAction
                  href={inviteHref}
                  icon={RiUserAddLine}
                  onClick={() => {
                    setOpen(false)
                    onInviteClick?.(selectedStore)
                  }}
                >
                  {isKm ? "អញ្ជើញ" : "Invite"}
                </StoreAction>
              </div>
              <DropdownDivider />
            </>
          ) : null}

          <SearchMenu
            aria-label={isKm ? "ប្តូរហាង" : "Switch store"}
            placeholder={isKm ? "ស្វែងរកហាង" : "Search stores"}
            clearLabel={isKm ? "សម្អាតការស្វែងរកហាង" : "Clear store search"}
            emptyState={isKm ? "រកមិនឃើញហាងទេ" : "No stores found"}
            selectedIds={selectedStore ? [selectedStore.id] : []}
            onAction={handleSelect}
            items={stores.map((store) => ({
              id: store.id,
              textValue: [store.name, store.location].filter(Boolean).join(" "),
              content: (
                <>
                  <StoreLogo src={store.logoUrl} name="" size="sm" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-body-medium text-text-primary">
                      {store.name}
                    </span>
                    {store.location ? (
                      <span className="truncate text-body-2-regular text-text-secondary">
                        {store.location}
                      </span>
                    ) : null}
                  </span>
                </>
              ),
            }))}
          />

          <DropdownDivider />
          <DropdownItem
            onSelect={() => {
              setOpen(false)
              onCreateStore?.()
              if (createStoreHref) {
                requestGuardedNavigation(createStoreHref, () => {
                  notifyNavigationStart(createStoreHref)
                  router.push(createStoreHref)
                })
              }
            }}
          >
            <RiAddLine
              aria-hidden="true"
              className="size-5 shrink-0 text-foreground-icon-secondary"
            />
            <span className={labelClass}>
              {isKm ? "បង្កើតហាងថ្មី" : "Create store"}
            </span>
          </DropdownItem>
          {onLogout ? (
            <DropdownItem onSelect={() => void handleLogoutClick()}>
              {logoutPending ? (
                <span className="flex size-5 shrink-0 items-center justify-center">
                  <Spinner size="sm" />
                </span>
              ) : (
                <RiLogoutBoxRLine
                  aria-hidden="true"
                  className="size-5 shrink-0 text-foreground-icon-secondary"
                />
              )}
              <span className={labelClass}>{isKm ? "ចាកចេញ" : "Log out"}</span>
            </DropdownItem>
          ) : null}
        </DropdownPopover>
      </Dropdown>
    </div>
  )
}

/** A link when there is somewhere to go, otherwise a button that explains why not. */
function StoreAction({
  href,
  icon: Icon,
  onClick,
  children,
}: {
  href?: string
  icon: typeof RiSettings4Line
  onClick: () => void
  children: React.ReactNode
}) {
  if (!href) {
    return (
      <Button
        type="button"
        variant="secondary"
        size="small"
        leadingIcon={Icon}
        onClick={onClick}
      >
        {children}
      </Button>
    )
  }
  return (
    <ButtonNextLink
      href={href}
      variant="secondary"
      size="small"
      onClick={onClick}
    >
      <span className="flex items-center gap-1">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {children}
      </span>
    </ButtonNextLink>
  )
}
