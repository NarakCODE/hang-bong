"use client"

import { Delete02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { StoreLogo } from "@/components/brand/store-logo"
import { LocationPicker } from "@/components/location/location-picker"
import {
  SETTINGS_CONTROL_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import {
  parseStoreSlug,
  useSettingsWorkspace,
} from "@/components/dashboard/settings-workspace-provider"
import type { Currency } from "@/lib/hangbong-types"

export default function SettingsStorePage() {
  const {
    activeStore,
    impersonation,
    canManageStore,
    canManageSettings,
    storeUnavailable,
    name,
    setName,
    nameError,
    setNameError,
    slug,
    setSlug,
    slugError,
    setSlugError,
    location,
    locationDetail,
    setLocationDetail,
    locationError,
    setLocationError,
    storeCurrency,
    setStoreCurrency,
    supportHandle,
    setSupportHandle,
    supportHandleError,
    setSupportHandleError,
    scheduleStoreSave,
    flushStoreSave,
    handleFieldKeyDown,
    openDeleteStoreModal,
  } = useSettingsWorkspace()

  if (storeUnavailable || !canManageStore) return null

  return (
    <SettingsGroup id="settings-store">
      <div className="flex items-center gap-3 px-4 py-3.5 sm:px-5 sm:py-4">
        <StoreLogo
          src={activeStore.logoUrl}
          name={name || activeStore.name}
          size="lg"
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-body-small-medium text-text-primary">
            {name || activeStore.name}
          </span>
          <span className="truncate font-mono text-body-mini-regular text-text-secondary">
            {`shop.hangbong.app/${slug || "your-store"}`}
          </span>
        </div>
      </div>
      <SettingsRow
        title="Store name"
        htmlFor="settings-store-name"
        description="Shown on receipts and in the Mini App."
        action={
          <Input
            id="settings-store-name"
            aria-label="Store name"
            placeholder="Roast & Co. Coffee"
            value={name}
            onChange={(event) => {
              const nextName = event.target.value
              if (
                nameError &&
                nextName.trim().length > 0 &&
                nextName.trim().length <= 80
              ) {
                setNameError(null)
              }
              setName(nextName)
              scheduleStoreSave({ name: nextName })
            }}
            onBlur={() => flushStoreSave()}
            onKeyDown={handleFieldKeyDown}
            required
            error={Boolean(nameError)}
            errorMessage={nameError ?? undefined}
            className={SETTINGS_CONTROL_CLASS}
          />
        }
      />
      <SettingsRow
        title="Storefront slug"
        htmlFor="settings-store-slug"
        description="Public storefront URL."
        action={
          <Input
            id="settings-store-slug"
            aria-label="Storefront slug"
            placeholder="your-store"
            value={slug}
            onChange={(event) => {
              const nextSlug = event.target.value
              if (slugError && parseStoreSlug(nextSlug)) {
                setSlugError(null)
              }
              setSlug(nextSlug)
              scheduleStoreSave({ slug: nextSlug })
            }}
            onBlur={() => flushStoreSave()}
            onKeyDown={handleFieldKeyDown}
            inputClassName="font-mono"
            required
            error={Boolean(slugError)}
            errorMessage={slugError ?? undefined}
            className={SETTINGS_CONTROL_CLASS}
          />
        }
      />
      <SettingsRow
        title="Location"
        align="start"
        description={
          location
            ? `Shown on storefront: ${location}`
            : "Province, district, commune, and optional map pin shown on your storefront."
        }
        action={
          <LocationPicker
            idPrefix="settings-store-location"
            value={locationDetail}
            disabled={Boolean(impersonation)}
            showDistrict
            showCommune
            showStreet
            showCoordinates
            errorMessage={locationError ?? undefined}
            className="w-full sm:w-96"
            onChange={(next) => {
              setLocationDetail(next)
              if (next) {
                flushStoreSave({ locationDetail: next }, false)
              }
            }}
          />
        }
      />
      <SettingsRow
        title="Support handle"
        htmlFor="settings-support-handle"
        description="Appears in order messages when a shopper needs help."
        action={
          <Input
            id="settings-support-handle"
            aria-label="Support handle"
            placeholder="@yourstore"
            value={supportHandle}
            onChange={(event) => {
              const nextHandle = event.target.value
              if (
                supportHandleError &&
                nextHandle.trim().replace(/^@/, "").length <= 64
              ) {
                setSupportHandleError(null)
              }
              setSupportHandle(nextHandle)
              scheduleStoreSave({ supportHandle: nextHandle })
            }}
            onBlur={() => flushStoreSave()}
            onKeyDown={handleFieldKeyDown}
            inputClassName="font-mono"
            error={Boolean(supportHandleError)}
            errorMessage={supportHandleError ?? undefined}
            className={SETTINGS_CONTROL_CLASS}
          />
        }
      />
      <SettingsRow
        title="Primary currency"
        description="Prices and receipts use this currency."
        action={
          <Dropdown.Root>
            <Dropdown.Trigger
              buttonWithChevron
              size="small"
              aria-label="Primary currency"
              className={`${SETTINGS_CONTROL_CLASS} justify-between`}
            >
              {storeCurrency === "KHR" ? "KHR (៛)" : "USD ($)"}
            </Dropdown.Trigger>
            <Dropdown.Content align="end" size={288}>
              <Dropdown.RadioGroup
                value={storeCurrency}
                onValueChange={(next) => {
                  const nextCurrency = next as Currency
                  setStoreCurrency(nextCurrency)
                  flushStoreSave({ currency: nextCurrency }, false)
                }}
              >
                <Dropdown.RadioItem value="USD">USD ($)</Dropdown.RadioItem>
                <Dropdown.RadioItem value="KHR">KHR (៛)</Dropdown.RadioItem>
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>
        }
      />
      {canManageSettings && !impersonation ? (
        <SettingsRow
          title="Delete store"
          destructive
          description="Disconnects the Telegram bot, removes storefront access, and frees the storefront slug."
          action={
            <Button
              type="button"
              mode="secondary"
              size="small"
              iconStart={
                <HugeiconsIcon
                  icon={Delete02Icon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
              onClick={openDeleteStoreModal}
              className="text-red-emphasis"
            >
              Delete store
            </Button>
          }
        />
      ) : null}
    </SettingsGroup>
  )
}
