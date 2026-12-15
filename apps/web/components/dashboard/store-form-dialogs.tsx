"use client"

import * as React from "react"
import {
  BUSINESS_TYPE_LIST,
  createStoreBodySchema,
  getBusinessPreset,
  patchStoreBodySchema,
  type BusinessType,
} from "@hangbong/contracts"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  ArrowRight01Icon,
  CalendarCheckIn01Icon,
  Coffee01Icon,
  Diamond01Icon,
  Key01Icon,
  LaptopIcon,
  SparklesIcon,
  Store01Icon,
  TShirtIcon,
} from "@hugeicons/core-free-icons"

import { Button } from "@workspace/ui/components/ui/button"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Switch } from "@workspace/ui/components/ui/switch"
import { toast } from "@workspace/ui/components/ui/toast"
import { useCreateStore, useUpdateStoreBasics } from "@/hooks"
import { resolveStorefrontUrlPrefix } from "@/lib/app-url"
import type { Currency } from "@/lib/hangbong-types"
import type { StoreMembership } from "@/lib/models/workspace"
import {
  slugifyStoreName,
  storeRecordToMembership,
} from "@/lib/stores-management"

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const BUSINESS_TYPE_ICONS: Record<
  BusinessType,
  React.ComponentProps<typeof HugeiconsIcon>["icon"]
> = {
  clothing_fashion: TShirtIcon,
  electronics_gadgets: LaptopIcon,
  accessories_jewelry: Diamond01Icon,
  food_beverage: Coffee01Icon,
  beauty_skincare: SparklesIcon,
  digital_goods: Key01Icon,
  services_bookings: CalendarCheckIn01Icon,
  general_retail: Store01Icon,
}

function businessTypeIcon(type: BusinessType, interactive = false) {
  return (
    <HugeiconsIcon
      icon={BUSINESS_TYPE_ICONS[type]}
      strokeWidth={2}
      aria-hidden="true"
      className={
        interactive
          ? "size-4 shrink-0 text-text-secondary group-data-[highlighted]/item:text-text-primary"
          : "size-4 shrink-0 text-text-secondary"
      }
    />
  )
}

function sanitizeSlugInput(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 48)
}

function isSlugFieldErrorMessage(message: string): boolean {
  return message.toLowerCase().includes("slug")
}

export function CreateStoreDialog({
  open,
  onOpenChange,
  isKm = false,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  isKm?: boolean
  onCreated: (store: StoreMembership) => void
}) {
  const createStoreMutation = useCreateStore()
  const formId = React.useId()
  const nameInputId = React.useId()
  const slugInputId = React.useId()
  const locationInputId = React.useId()
  const seedSwitchId = React.useId()
  const nameInputRef = React.useRef<HTMLInputElement | null>(null)

  const [name, setName] = React.useState("")
  const [businessType, setBusinessType] =
    React.useState<BusinessType>("general_retail")
  const [currency, setCurrency] = React.useState<Currency>("USD")
  const [slug, setSlug] = React.useState("")
  const [location, setLocation] = React.useState("")
  const [seedCategories, setSeedCategories] = React.useState(true)
  const [submittedOnce, setSubmittedOnce] = React.useState(false)
  const [serverError, setServerError] = React.useState<string | null>(null)
  const [slugServerError, setSlugServerError] = React.useState<string | null>(
    null
  )

  const [prevOpen, setPrevOpen] = React.useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setName("")
      setBusinessType("general_retail")
      setCurrency("USD")
      setSlug("")
      setLocation("")
      setSeedCategories(true)
      setSubmittedOnce(false)
      setServerError(null)
      setSlugServerError(null)
    }
  }

  const trimmedName = name.trim()
  const trimmedSlug = slug.trim()
  const trimmedLocation = location.trim()
  const autoSlugPreview = slugifyStoreName(trimmedName) || "your-store"
  const storefrontPrefix = resolveStorefrontUrlPrefix()
  const activePreset = getBusinessPreset(businessType)

  const nameError =
    submittedOnce && trimmedName.length === 0
      ? isKm
        ? "សូមបញ្ចូលឈ្មោះហាង"
        : "Enter a store name"
      : undefined

  const slugFormatInvalid =
    trimmedSlug.length > 0 &&
    (trimmedSlug.length < 2 || !SLUG_REGEX.test(trimmedSlug))
  const slugError =
    slugServerError ??
    (slugFormatInvalid
      ? isKm
        ? "ប្រើអក្សរឡាតាំងតូច លេខ និងសញ្ញាដក (-) យ៉ាងតិច 2 តួ"
        : "Use 2–48 lowercase letters, numbers, and hyphens"
      : undefined)

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (createStoreMutation.pending) return
    setSubmittedOnce(true)
    setServerError(null)
    setSlugServerError(null)

    if (trimmedName.length === 0 || slugFormatInvalid) return

    const payload = {
      name: trimmedName,
      businessType,
      currency,
      seedCategories,
      ...(trimmedSlug ? { slug: trimmedSlug } : {}),
      ...(trimmedLocation ? { location: trimmedLocation } : {}),
    }
    const parsed = createStoreBodySchema.safeParse(payload)
    if (!parsed.success) {
      setServerError(
        parsed.error.issues[0]?.message ?? "Check the highlighted store fields"
      )
      return
    }

    const res = await createStoreMutation.mutate(parsed.data)
    if (!res.ok) {
      if (isSlugFieldErrorMessage(res.message)) {
        setSlugServerError(res.message)
      } else {
        setServerError(res.message)
      }
      return
    }

    const created = storeRecordToMembership(res.data, "owner")
    onCreated(created)
    onOpenChange(false)
    toast.success({
      heading: isKm
        ? `បានបង្កើតហាង ${created.name}`
        : `Created ${created.name}`,
    })
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content
        variant="structured"
        size="md"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
        showCloseButton
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          nameInputRef.current?.focus()
        }}
      >
        <Dialog.Header divider className="pr-10">
          <Dialog.Title>
            {isKm ? "បង្កើតហាងថ្មី" : "Create new store"}
          </Dialog.Title>
          <Dialog.Description>
            {isKm
              ? "បន្ថែមហាងថ្មីមួយជាមួយឈ្មោះ រូបិយប័ណ្ណ និងប្រភេទអាជីវកម្ម។"
              : "Set up a new storefront workspace with its own catalog, bot, and KHQR settings."}
          </Dialog.Description>
        </Dialog.Header>

        <Dialog.Body scrollShadow>
          <form
            id={formId}
            onSubmit={(e) => void handleSubmit(e)}
            className="flex flex-col gap-4"
          >
            {serverError ? (
              <p
                role="alert"
                className="rounded-lg border border-red-border bg-red-muted-fill px-3 py-2 text-body-mini-regular text-red-emphasis"
              >
                {serverError}
              </p>
            ) : null}

            <Input
              ref={nameInputRef}
              id={nameInputId}
              label={isKm ? "ឈ្មោះហាង" : "Store name"}
              placeholder={isKm ? "ឧ. Roast & Co." : "Roast & Co. BKK1"}
              maxLength={80}
              error={Boolean(nameError)}
              errorMessage={nameError}
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                if (serverError) setServerError(null)
              }}
            />

            <div className="flex flex-col gap-1.5">
              <span className="text-body-small-medium text-text-primary">
                {isKm ? "ប្រភេទអាជីវកម្ម" : "Business type"}
              </span>
              <Dropdown.Root>
                <Dropdown.Trigger
                  fullSizeAndButtonWithChevronToTheRight
                  mode="field"
                  iconStart={businessTypeIcon(businessType)}
                  aria-label={isKm ? "ប្រភេទអាជីវកម្ម" : "Business type"}
                  className="w-full"
                >
                  {activePreset.label}
                </Dropdown.Trigger>
                <Dropdown.Content
                  align="start"
                  sideOffset={6}
                  className="max-h-72 w-80"
                >
                  <Dropdown.RadioGroup
                    value={businessType}
                    onValueChange={(next) =>
                      setBusinessType(next as BusinessType)
                    }
                  >
                    {BUSINESS_TYPE_LIST.map((preset) => (
                      <Dropdown.RadioItem
                        key={preset.id}
                        value={preset.id}
                        start={businessTypeIcon(preset.id, true)}
                        disableTooltip
                        childrenClassName="min-w-0"
                      >
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-body-small-regular text-text-primary">
                            {preset.label}
                          </span>
                          <span className="truncate text-body-mini-regular text-text-tertiary">
                            {preset.description}
                          </span>
                        </span>
                      </Dropdown.RadioItem>
                    ))}
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-body-small-medium text-text-primary">
                {isKm ? "រូបិយប័ណ្ណ" : "Default currency"}
              </span>
              <SegmentedToggleGroup.Root
                size="small"
                value={currency}
                onValueChange={(next) => setCurrency(next as Currency)}
                aria-label={isKm ? "រូបិយប័ណ្ណ" : "Default currency"}
                className="w-full"
              >
                <SegmentedToggleGroup.Item value="USD" className="flex-1">
                  USD ($)
                </SegmentedToggleGroup.Item>
                <SegmentedToggleGroup.Item value="KHR" className="flex-1">
                  KHR (៛)
                </SegmentedToggleGroup.Item>
              </SegmentedToggleGroup.Root>
            </div>

            <Input
              id={slugInputId}
              label={
                isKm ? "តំណហាង (ស្រេចចិត្ត)" : "Storefront slug (optional)"
              }
              placeholder={autoSlugPreview}
              maxLength={48}
              hint={`${storefrontPrefix}${trimmedSlug || autoSlugPreview}`}
              error={Boolean(slugError)}
              errorMessage={slugError}
              value={slug}
              onChange={(event) => {
                setSlug(sanitizeSlugInput(event.target.value))
                if (slugServerError) setSlugServerError(null)
              }}
            />

            <Input
              id={locationInputId}
              label={isKm ? "ទីតាំង (ស្រេចចិត្ត)" : "Location (optional)"}
              placeholder={isKm ? "ភ្នំពេញ" : "BKK1, Phnom Penh"}
              maxLength={120}
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            />

            <div className="flex items-center justify-between gap-3 rounded-lg bg-bg-secondary px-3 py-2.5">
              <div className="flex min-w-0 flex-col gap-0.5">
                <label
                  htmlFor={seedSwitchId}
                  className="text-body-small-medium text-text-primary"
                >
                  {isKm ? "បង្កើតប្រភេទទំនិញដំបូង" : "Seed starter categories"}
                </label>
                <span className="text-body-mini-regular text-text-secondary">
                  {isKm
                    ? "បន្ថែមប្រភេទទំនិញគំរូតាមប្រភេទអាជីវកម្ម"
                    : "Pre-fill starter categories matched to your business type"}
                </span>
              </div>
              <Switch
                id={seedSwitchId}
                checked={seedCategories}
                onCheckedChange={setSeedCategories}
              />
            </div>
          </form>
        </Dialog.Body>

        <Dialog.Footer divider>
          <Button
            type="button"
            mode="ghost"
            disabled={createStoreMutation.pending}
            onClick={() => onOpenChange(false)}
          >
            {isKm ? "បោះបង់" : "Cancel"}
          </Button>
          <Button
            type="submit"
            form={formId}
            mode="primary"
            loading={{ isLoading: createStoreMutation.pending }}
          >
            {isKm ? "បង្កើតហាង" : "Create store"}
          </Button>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog.Root>
  )
}

export function EditStoreDialog({
  store,
  open,
  onOpenChange,
  canEdit,
  isKm = false,
  onSaved,
  onQuickNavigate,
}: {
  store: StoreMembership | null
  open: boolean
  onOpenChange: (open: boolean) => void
  canEdit: boolean
  isKm?: boolean
  onSaved: (updated: StoreMembership) => void
  onQuickNavigate: (storeId: string, href: string) => void
}) {
  const updateStoreMutation = useUpdateStoreBasics()
  const formId = React.useId()
  const nameInputId = React.useId()
  const slugInputId = React.useId()
  const locationInputId = React.useId()
  const supportInputId = React.useId()

  const [name, setName] = React.useState("")
  const [slug, setSlug] = React.useState("")
  const [businessType, setBusinessType] =
    React.useState<BusinessType>("general_retail")
  const [currency, setCurrency] = React.useState<Currency>("USD")
  const [location, setLocation] = React.useState("")
  const [supportHandle, setSupportHandle] = React.useState("")
  const [serverError, setServerError] = React.useState<string | null>(null)
  const [slugServerError, setSlugServerError] = React.useState<string | null>(
    null
  )

  const syncKey = open && store ? `${store.id}:${store.name}:${store.slug}` : null
  const [prevSyncKey, setPrevSyncKey] = React.useState<string | null>(null)
  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey)
    if (open && store) {
      setName(store.name)
      setSlug(store.slug)
      setBusinessType(store.businessType ?? "general_retail")
      setCurrency(store.currency)
      setLocation(store.location ?? "")
      setSupportHandle(store.supportHandle ?? "")
      setServerError(null)
      setSlugServerError(null)
    }
  }

  const trimmedName = name.trim()
  const trimmedSlug = slug.trim()
  const trimmedLocation = location.trim()
  const trimmedSupport = supportHandle.trim()
  const storefrontPrefix = resolveStorefrontUrlPrefix()
  const activePreset = getBusinessPreset(businessType)

  const nameError =
    canEdit && trimmedName.length === 0
      ? isKm
        ? "សូមបញ្ចូលឈ្មោះហាង"
        : "Enter a store name"
      : undefined
  const slugInvalid =
    canEdit && (trimmedSlug.length < 2 || !SLUG_REGEX.test(trimmedSlug))
  const slugError =
    slugServerError ??
    (slugInvalid
      ? isKm
        ? "ប្រើអក្សរឡាតាំងតូច លេខ និងសញ្ញាដក (-) យ៉ាងតិច 2 តួ"
        : "Use 2–48 lowercase letters, numbers, and hyphens"
      : undefined)

  const isDirty = Boolean(
    store &&
      canEdit &&
      (trimmedName !== store.name ||
        trimmedSlug !== store.slug ||
        businessType !== (store.businessType ?? "general_retail") ||
        currency !== store.currency ||
        trimmedLocation !== (store.location ?? "").trim() ||
        trimmedSupport !== (store.supportHandle ?? "").trim())
  )
  const isValid = !nameError && !slugInvalid

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (
      !store ||
      !canEdit ||
      !isDirty ||
      !isValid ||
      updateStoreMutation.pending
    ) {
      return
    }
    setServerError(null)
    setSlugServerError(null)

    const patch = {
      name: trimmedName,
      slug: trimmedSlug,
      businessType,
      currency,
      location: trimmedLocation || null,
      supportHandle: trimmedSupport || null,
    }
    const parsed = patchStoreBodySchema.safeParse(patch)
    if (!parsed.success) {
      setServerError(
        parsed.error.issues[0]?.message ?? "Check the highlighted store fields"
      )
      return
    }

    const res = await updateStoreMutation.mutate({
      storeId: store.id,
      patch: parsed.data,
    })
    if (!res.ok) {
      if (isSlugFieldErrorMessage(res.message)) {
        setSlugServerError(res.message)
      } else {
        setServerError(res.message)
      }
      return
    }

    const updated = storeRecordToMembership(res.data, store.role)
    onSaved(updated)
    onOpenChange(false)
    toast.success({
      heading: isKm ? `បានរក្សាទុក ${updated.name}` : `Updated ${updated.name}`,
    })
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content
        variant="structured"
        size="md"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
        showCloseButton
      >
        <Dialog.Header divider className="pr-10">
          <Dialog.Title>
            {canEdit
              ? isKm
                ? "កែសម្រួលព័ត៌មានហាង"
                : "Edit store"
              : store?.name ?? (isKm ? "ព័ត៌មានហាង" : "Store details")}
          </Dialog.Title>
          <Dialog.Description>
            {canEdit
              ? isKm
                ? "កែឈ្មោះ តំណហាង ប្រភេទអាជីវកម្ម និងរូបិយប័ណ្ណ។"
                : "Update store identity, storefront URL slug, business type, and currency."
              : isKm
                ? "មានតែម្ចាស់ហាងប៉ុណ្ណោះដែលអាចកែសម្រួលព័ត៌មានហាង។"
                : "Only the store owner can edit store identity and settings."}
          </Dialog.Description>
        </Dialog.Header>

        <Dialog.Body scrollShadow>
          {store ? (
            <form
              id={formId}
              onSubmit={(e) => void handleSubmit(e)}
              className="flex flex-col gap-4"
            >
              {serverError ? (
                <p
                  role="alert"
                  className="rounded-lg border border-red-border bg-red-muted-fill px-3 py-2 text-body-mini-regular text-red-emphasis"
                >
                  {serverError}
                </p>
              ) : null}

              {!canEdit ? (
                <p
                  role="note"
                  className="rounded-lg border border-amber-border bg-amber-muted-fill px-3 py-2 text-body-mini-regular text-amber-emphasis"
                >
                  {isKm
                    ? "គណនីរបស់អ្នកមិនអាចកែប្រែការកំណត់ហាងនេះបានទេ។"
                    : "Your current role or impersonation session is read-only for store settings."}
                </p>
              ) : null}

              <Input
                id={nameInputId}
                label={isKm ? "ឈ្មោះហាង" : "Store name"}
                disabled={!canEdit}
                maxLength={80}
                error={Boolean(nameError)}
                errorMessage={nameError}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />

              <Input
                id={slugInputId}
                label={isKm ? "តំណហាង" : "Storefront slug"}
                disabled={!canEdit}
                maxLength={48}
                hint={`${storefrontPrefix}${trimmedSlug || store.slug}`}
                error={Boolean(slugError)}
                errorMessage={slugError}
                value={slug}
                onChange={(event) => {
                  setSlug(sanitizeSlugInput(event.target.value))
                  if (slugServerError) setSlugServerError(null)
                }}
              />

              <div className="flex flex-col gap-1.5">
                <span className="text-body-small-medium text-text-primary">
                  {isKm ? "ប្រភេទអាជីវកម្ម" : "Business type"}
                </span>
                <Dropdown.Root>
                  <Dropdown.Trigger
                    fullSizeAndButtonWithChevronToTheRight
                    mode="field"
                    disabled={!canEdit}
                    iconStart={businessTypeIcon(businessType)}
                    aria-label={isKm ? "ប្រភេទអាជីវកម្ម" : "Business type"}
                    className="w-full"
                  >
                    {activePreset.label}
                  </Dropdown.Trigger>
                  <Dropdown.Content
                    align="start"
                    sideOffset={6}
                    className="max-h-72 w-80"
                  >
                    <Dropdown.RadioGroup
                      value={businessType}
                      onValueChange={(next) =>
                        setBusinessType(next as BusinessType)
                      }
                    >
                      {BUSINESS_TYPE_LIST.map((preset) => (
                        <Dropdown.RadioItem
                          key={preset.id}
                          value={preset.id}
                          start={businessTypeIcon(preset.id, true)}
                          disableTooltip
                          childrenClassName="min-w-0"
                        >
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate text-body-small-regular text-text-primary">
                              {preset.label}
                            </span>
                            <span className="truncate text-body-mini-regular text-text-tertiary">
                              {preset.description}
                            </span>
                          </span>
                        </Dropdown.RadioItem>
                      ))}
                    </Dropdown.RadioGroup>
                  </Dropdown.Content>
                </Dropdown.Root>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-body-small-medium text-text-primary">
                  {isKm ? "រូបិយប័ណ្ណ" : "Default currency"}
                </span>
                <SegmentedToggleGroup.Root
                  size="small"
                  value={currency}
                  onValueChange={(next) => {
                    if (canEdit) setCurrency(next as Currency)
                  }}
                  aria-label={isKm ? "រូបិយប័ណ្ណ" : "Default currency"}
                  className="w-full"
                >
                  <SegmentedToggleGroup.Item
                    value="USD"
                    disabled={!canEdit}
                    className="flex-1"
                  >
                    USD ($)
                  </SegmentedToggleGroup.Item>
                  <SegmentedToggleGroup.Item
                    value="KHR"
                    disabled={!canEdit}
                    className="flex-1"
                  >
                    KHR (៛)
                  </SegmentedToggleGroup.Item>
                </SegmentedToggleGroup.Root>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  id={locationInputId}
                  label={isKm ? "ទីតាំង" : "Location"}
                  disabled={!canEdit}
                  placeholder="Phnom Penh"
                  maxLength={120}
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                />
                <Input
                  id={supportInputId}
                  label={isKm ? "តេឡេក្រាមជំនួយ" : "Support handle"}
                  disabled={!canEdit}
                  placeholder="@store_support"
                  maxLength={64}
                  value={supportHandle}
                  onChange={(event) => setSupportHandle(event.target.value)}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-bg-secondary px-3 py-2.5">
                <span className="text-body-mini-medium text-text-secondary">
                  {isKm ? "ការកំណត់រហ័ស៖" : "Jump to:"}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    mode="ghost"
                    size="small"
                    iconEnd={
                      <HugeiconsIcon
                        icon={ArrowRight01Icon}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    }
                    onClick={() => onQuickNavigate(store.id, "/settings/store")}
                  >
                    {isKm ? "ការកំណត់ហាង" : "Store settings"}
                  </Button>
                  <Button
                    type="button"
                    mode="ghost"
                    size="small"
                    iconEnd={
                      <HugeiconsIcon
                        icon={ArrowRight01Icon}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    }
                    onClick={() =>
                      onQuickNavigate(store.id, "/settings/channels")
                    }
                  >
                    {isKm ? "ភ្ជាប់ Bot" : "Telegram bot"}
                  </Button>
                  <Button
                    type="button"
                    mode="ghost"
                    size="small"
                    iconEnd={
                      <HugeiconsIcon
                        icon={ArrowRight01Icon}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    }
                    onClick={() =>
                      onQuickNavigate(store.id, "/settings/payments")
                    }
                  >
                    {isKm ? "ទូទាត់ & QR" : "Payments"}
                  </Button>
                </div>
              </div>
            </form>
          ) : null}
        </Dialog.Body>

        <Dialog.Footer divider>
          {canEdit ? (
            <>
              <Button
                type="button"
                mode="ghost"
                disabled={updateStoreMutation.pending}
                onClick={() => onOpenChange(false)}
              >
                {isKm ? "បោះបង់" : "Cancel"}
              </Button>
              <Button
                type="submit"
                form={formId}
                mode="primary"
                disabled={!isDirty || !isValid}
                loading={{ isLoading: updateStoreMutation.pending }}
              >
                {isKm ? "រក្សាទុកការផ្លាស់ប្តូរ" : "Save changes"}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              mode="secondary"
              onClick={() => onOpenChange(false)}
            >
              {isKm ? "បិទ" : "Close"}
            </Button>
          )}
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog.Root>
  )
}
