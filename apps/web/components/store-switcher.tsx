"use client"

import { useId, useRef, useState } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { StoreIcon } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Combobox } from "@workspace/ui/components/ui/combobox"
import { Separator } from "@workspace/ui/components/ui/separator"
import { HangBongMark } from "@/components/brand/hangbong-logo"
import { getStoreLogoUrl, type Locale } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, Logout01Icon } from "@hugeicons/core-free-icons";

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

interface StoreThumbProps {
  src?: string
  size?: "sm" | "md"
}

/** Store logo thumbnail framed with an inset ring, or a clean unboxed icon fallback. */
function StoreThumb({ src, size = "sm" }: StoreThumbProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const resolved = toSafeMediaUrl(src)

  if (resolved && failedSrc !== resolved) {
    const px = size === "md" ? 32 : 16
    return (
      <Image
        src={resolved}
        alt=""
        aria-hidden="true"
        width={px}
        height={px}
        unoptimized
        onError={() => setFailedSrc(resolved)}
        className={cn(
          "shrink-0 object-cover ring-1 ring-inset ring-border",
          size === "md" ? "size-8 rounded-md" : "size-4 rounded-xs"
        )}
      />
    )
  }

  if (size === "md") {
    return <HangBongMark className="size-7 shrink-0" />
  }

  return (
    <StoreIcon
      aria-hidden="true"
      className="size-4 shrink-0 text-text-secondary"
    />
  )
}

function formatStoreMeta(
  store: StoreOption,
  isKm = false
): string | null {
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
  className,
}: StoreSwitcherProps) {
  const router = useRouter()
  const triggerId = useId()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [internalLoggingOut, setInternalLoggingOut] = useState(false)
  const logoutLockRef = useRef(false)
  const [internalValue, setInternalValue] = useState(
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
      setSearch("")
      return
    }
    if (controlledValue === undefined) {
      setInternalValue(storeId)
    }
    onValueChange?.(storeId)
    setOpen(false)
    setSearch("")
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (logoutPending && nextOpen) return
    setOpen(nextOpen)
    if (nextOpen) {
      if (settingsHref) router.prefetch(settingsHref)
      if (inviteHref) router.prefetch(inviteHref)
      if (createStoreHref) router.prefetch(createStoreHref)
    } else {
      setSearch("")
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

  return (
    <div
      className={cn(
        "flex w-full flex-col group-data-[collapsible=icon]:hidden",
        className
      )}
    >
      <Combobox.Root open={open} onOpenChange={handleOpenChange}>
        <Combobox.Trigger
          id={triggerId}
          aria-label={
            selectedStore?.name
              ? isKm
                ? `${selectedStore.name} — ប្តូរហាង`
                : `${selectedStore.name} — Switch store`
              : isKm
                ? "ជ្រើសរើសហាង — ប្តូរហាង"
                : "Select store — Switch store"
          }
          mode="ghost"
          fullSizeAndButtonWithChevronToTheRight
          loading={{ isLoading: triggerBusy }}
          disabled={logoutPending}
          className="w-full"
          iconStart={<StoreThumb src={selectedStore?.logoUrl} size="sm" />}
        >
          {selectedStore?.name ?? (isKm ? "ជ្រើសរើសហាង" : "Select store")}
        </Combobox.Trigger>
        <Combobox.Content
          align="start"
          sideOffset={6}
          fullWidth
          className="min-w-64"
        >
          {selectedStore ? (
            <>
              <div className="flex flex-col gap-2.5 bg-bg-secondary px-3 py-3">
                <div className="flex items-center gap-2.5">
                  <StoreThumb src={selectedStore.logoUrl} size="md" />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-body-small-medium text-text-primary">
                      {selectedStore.name}
                    </span>
                    {activeMeta ? (
                      <span className="truncate text-body-mini-regular text-text-tertiary tabular-nums">
                        {activeMeta}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <Button
                    mode="secondary"
                    secondarySurface="page"
                    size="small"
                    href={settingsHref}
                    className="w-full"
                    onMouseEnter={() => {
                      if (settingsHref) router.prefetch(settingsHref)
                    }}
                    onFocus={() => {
                      if (settingsHref) router.prefetch(settingsHref)
                    }}
                    onClick={() => {
                      setOpen(false)
                      onSettingsClick?.(selectedStore)
                    }}
                  >
                    {isKm ? "ការកំណត់" : "Settings"}
                  </Button>
                  <Button
                    mode="secondary"
                    secondarySurface="page"
                    size="small"
                    href={inviteHref}
                    className="w-full"
                    onMouseEnter={() => {
                      if (inviteHref) router.prefetch(inviteHref)
                    }}
                    onFocus={() => {
                      if (inviteHref) router.prefetch(inviteHref)
                    }}
                    onClick={() => {
                      setOpen(false)
                      onInviteClick?.(selectedStore)
                    }}
                  >
                    {isKm ? "អញ្ជើញ" : "Invite"}
                  </Button>
                </div>
              </div>
              <Separator />
            </>
          ) : null}
          <Combobox.Command>
            <Combobox.Input
              placeholder={isKm ? "ស្វែងរកហាង" : "Search stores"}
              value={search}
              onValueChange={setSearch}
              onClear={() => setSearch("")}
              clearLabel={isKm ? "សម្អាតការស្វែងរកហាង" : "Clear store search"}
              autoFocus
            />
            <Combobox.List height={220}>
              <Combobox.Empty>
                {isKm ? "រកមិនឃើញហាងទេ" : "No stores found"}
              </Combobox.Empty>
              <Combobox.Group heading={isKm ? "ប្តូរហាង" : "Switch store"}>
                {stores.map((store) => {
                  const isActive = store.id === selectedStore?.id
                  return (
                    <Combobox.Item
                      key={store.id}
                      value={store.id}
                      keywords={
                        store.location
                          ? [store.name, store.location]
                          : [store.name]
                      }
                      start={<StoreThumb src={store.logoUrl} size="sm" />}
                      end={
                        isActive ? (
                          <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0 text-blue-base" />
                        ) : undefined
                      }
                      disableTooltip
                      childrenClassName="whitespace-normal"
                      className="transition-none"
                      onSelect={() => handleSelect(store.id)}
                    >
                      <span className="flex min-w-0 flex-col">
                        <span
                          className={cn(
                            "truncate text-body-small-regular text-text-primary",
                            isActive && "font-medium"
                          )}
                        >
                          {store.name}
                        </span>
                        {store.location ? (
                          <span className="truncate text-body-mini-regular text-text-tertiary">
                            {store.location}
                          </span>
                        ) : null}
                      </span>
                    </Combobox.Item>
                  )
                })}
              </Combobox.Group>
            </Combobox.List>
            <Combobox.Separator alwaysRender />
            <div className="p-1">
              {createStoreHref ? (
                <Combobox.StandaloneLink
                  href={createStoreHref}
                  className="transition-none"
                  onClick={() => {
                    setOpen(false)
                    onCreateStore?.()
                  }}
                >
                  {isKm ? "បង្កើតហាងថ្មី" : "Create store"}
                </Combobox.StandaloneLink>
              ) : (
                <Combobox.StandaloneButton
                  className="transition-none"
                  onClick={() => {
                    setOpen(false)
                    onCreateStore?.()
                  }}
                >
                  {isKm ? "បង្កើតហាងថ្មី" : "Create store"}
                </Combobox.StandaloneButton>
              )}
            </div>
            {onLogout ? (
              <>
                <Combobox.Separator alwaysRender />
                <div className="p-1">
                  <Button
                    type="button"
                    mode="ghost"
                    size="regular"
                    iconStart={<HugeiconsIcon icon={Logout01Icon} strokeWidth={2} aria-hidden="true" />}
                    loading={{ isLoading: logoutPending }}
                    onClick={() => {
                      void handleLogoutClick()
                    }}
                    className="w-full justify-start px-2 font-normal text-text-primary transition-none"
                  >
                    {isKm ? "ចាកចេញ" : "Log out"}
                  </Button>
                </div>
              </>
            ) : null}
          </Combobox.Command>
        </Combobox.Content>
      </Combobox.Root>
    </div>
  )
}
