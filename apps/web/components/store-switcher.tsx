"use client"

import { useId, useState } from "react"
import Image from "next/image"
import {
  CheckIcon,
  LogOutIcon,
  PlusIcon,
  SettingsIcon,
  StoreIcon,
  UserPlusIcon,
} from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Combobox } from "@workspace/ui/components/ui/combobox"
import { Separator } from "@workspace/ui/components/ui/separator"
import { HangBongMark } from "@/components/brand/hangbong-logo"
import { cn } from "@/lib/utils"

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
    memberCount: 18,
  },
  {
    id: "toul-kork",
    name: "HangBong Toul Kork",
    location: "Toul Kork, Phnom Penh",
    memberCount: 12,
  },
  {
    id: "siem-reap",
    name: "HangBong Siem Reap",
    location: "Pub Street, Siem Reap",
    memberCount: 9,
  },
  {
    id: "sihanoukville",
    name: "HangBong Sihanoukville",
    location: "Preah Sihanouk",
    memberCount: 7,
  },
  {
    id: "battambang",
    name: "HangBong Battambang",
    location: "Krong Battambang",
    memberCount: 6,
  },
]

interface StoreThumbProps {
  src?: string
  size?: "sm" | "md"
}

/** Store logo thumbnail framed with an inset ring, or a clean unboxed icon fallback. */
function StoreThumb({ src, size = "sm" }: StoreThumbProps) {
  if (src) {
    const px = size === "md" ? 32 : 16
    return (
      <Image
        src={src}
        alt=""
        aria-hidden="true"
        width={px}
        height={px}
        unoptimized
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

function formatStoreMeta(store: StoreOption): string | null {
  const parts: string[] = []
  if (store.location) parts.push(store.location)
  if (typeof store.memberCount === "number") {
    parts.push(
      `${store.memberCount} ${store.memberCount === 1 ? "member" : "members"}`
    )
  }
  return parts.length > 0 ? parts.join(" · ") : null
}

export interface StoreSwitcherProps {
  stores?: StoreOption[]
  value?: string
  defaultValue?: string
  onValueChange?: (storeId: string) => void
  settingsHref?: string
  inviteHref?: string
  onSettingsClick?: (store: StoreOption) => void
  onInviteClick?: (store: StoreOption) => void
  createStoreHref?: string
  onCreateStore?: () => void
  onLogout?: () => void
  className?: string
}

/** Searchable store switcher with active-store header and quick Settings/Invite actions. */
export function StoreSwitcher({
  stores = DEFAULT_STORES,
  value: controlledValue,
  defaultValue,
  onValueChange,
  settingsHref,
  inviteHref,
  onSettingsClick,
  onInviteClick,
  createStoreHref,
  onCreateStore,
  onLogout,
  className,
}: StoreSwitcherProps) {
  const triggerId = useId()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [internalValue, setInternalValue] = useState(
    defaultValue ?? stores[0]?.id ?? ""
  )

  const selectedId = controlledValue ?? internalValue
  const selectedStore =
    stores.find((store) => store.id === selectedId) ?? stores[0]
  const activeMeta = selectedStore ? formatStoreMeta(selectedStore) : null

  const handleSelect = (storeId: string) => {
    if (controlledValue === undefined) {
      setInternalValue(storeId)
    }
    onValueChange?.(storeId)
    setOpen(false)
    setSearch("")
  }

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (!nextOpen) {
      setSearch("")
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
          aria-label="Switch store"
          fullSizeAndButtonWithChevronToTheRight
          className="w-full"
          iconStart={<StoreThumb src={selectedStore?.logoUrl} size="sm" />}
        >
          {selectedStore?.name ?? "Select store"}
        </Combobox.Trigger>
        <Combobox.Content
          align="start"
          sideOffset={6}
          fullWidth
          className="min-w-64"
        >
          {selectedStore ? (
            <>
              <div className="flex flex-col gap-2.5 bg-bg-secondary/60 px-3 py-3">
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
                    iconStart={
                      <SettingsIcon
                        aria-hidden="true"
                        className="size-3.5 text-text-secondary"
                      />
                    }
                    onClick={() => {
                      setOpen(false)
                      onSettingsClick?.(selectedStore)
                    }}
                  >
                    Settings
                  </Button>
                  <Button
                    mode="secondary"
                    secondarySurface="page"
                    size="small"
                    href={inviteHref}
                    className="w-full"
                    iconStart={
                      <UserPlusIcon
                        aria-hidden="true"
                        className="size-3.5 text-text-secondary"
                      />
                    }
                    onClick={() => {
                      setOpen(false)
                      onInviteClick?.(selectedStore)
                    }}
                  >
                    Invite
                  </Button>
                </div>
              </div>
              <Separator />
            </>
          ) : null}
          <Combobox.Command>
            <Combobox.Input
              placeholder="Search stores"
              value={search}
              onValueChange={setSearch}
              onClear={() => setSearch("")}
              clearLabel="Clear store search"
              autoFocus
            />
            <Combobox.List height={220}>
              <Combobox.Empty>No stores found</Combobox.Empty>
              <Combobox.Group heading="Switch store">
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
                          <CheckIcon
                            aria-hidden="true"
                            className="size-3.5 shrink-0 text-brand-cobalt"
                          />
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
                  start={
                    <PlusIcon
                      aria-hidden="true"
                      className="size-3.5 text-text-secondary"
                    />
                  }
                  className="transition-none"
                  onClick={() => {
                    setOpen(false)
                    onCreateStore?.()
                  }}
                >
                  Create store
                </Combobox.StandaloneLink>
              ) : (
                <Combobox.StandaloneButton
                  start={
                    <PlusIcon
                      aria-hidden="true"
                      className="size-3.5 text-text-secondary"
                    />
                  }
                  className="transition-none"
                  onClick={() => {
                    setOpen(false)
                    onCreateStore?.()
                  }}
                >
                  Create store
                </Combobox.StandaloneButton>
              )}
            </div>
            <Combobox.Separator alwaysRender />
            <div className="p-1">
              <Combobox.StandaloneButton
                start={
                  <LogOutIcon
                    aria-hidden="true"
                    className="size-3.5 text-text-secondary"
                  />
                }
                className="transition-none"
                onClick={() => {
                  setOpen(false)
                  onLogout?.()
                }}
              >
                Log out
              </Combobox.StandaloneButton>
            </div>
          </Combobox.Command>
        </Combobox.Content>
      </Combobox.Root>
    </div>
  )
}
