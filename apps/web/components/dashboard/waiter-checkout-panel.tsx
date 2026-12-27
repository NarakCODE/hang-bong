"use client"

import * as React from "react"
import {
  resolveEffectiveCheckoutFlowMode,
  type CheckoutFlowMode,
  type UpsellRule,
  type UpsellTriggerType,
} from "@hangbong/contracts"
import { RiAddLine, RiCheckLine, RiDeleteBinLine } from "@remixicon/react"

import { Input } from "@workspace/ui/components/base/input/input"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { formatMoney, hasStorePermission } from "@/lib/hangbong-types"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

export function WaiterCheckoutPanel({ isKm = false }: { isKm?: boolean }) {
  const {
    activeStore,
    role,
    currency,
    botUiConfig,
    updateStoreBotUiConfig,
    categories,
    products,
  } = useHangBong()
  const canEdit = hasStorePermission(role, "settings:bot")

  const effectiveFlowMode = resolveEffectiveCheckoutFlowMode(botUiConfig)

  const [flowMode, setFlowMode] =
    React.useState<CheckoutFlowMode>(effectiveFlowMode)
  const [upsellRules, setUpsellRules] = React.useState<UpsellRule[]>(
    botUiConfig.upsellRules ?? []
  )
  const [saving, setSaving] = React.useState(false)

  const [newTriggerType, setNewTriggerType] =
    React.useState<UpsellTriggerType>("any")
  const [newTriggerId, setNewTriggerId] = React.useState("")
  const [newOfferVariantId, setNewOfferVariantId] = React.useState("")
  const [newPitchEn, setNewPitchEn] = React.useState("")
  const [newPitchKm, setNewPitchKm] = React.useState("")

  const [prevConfigRef, setPrevConfigRef] = React.useState(botUiConfig)
  if (botUiConfig !== prevConfigRef) {
    setPrevConfigRef(botUiConfig)
    setFlowMode(resolveEffectiveCheckoutFlowMode(botUiConfig))
    setUpsellRules(botUiConfig.upsellRules ?? [])
  }

  const upsellCountText = isKm
    ? `${upsellRules.length} ច្បាប់`
    : `${upsellRules.length} ${new Intl.PluralRules("en-US").select(upsellRules.length) === "one" ? "rule" : "rules"}`

  const allVariants = React.useMemo(
    () =>
      products.flatMap((product) =>
        product.variants.map((variant) => ({
          id: variant.id,
          label: `${product.name} (${variant.title}) · ${formatMoney(variant.priceMinor, currency, activeStore.currency)}`,
        }))
      ),
    [activeStore.currency, currency, products]
  )
  const variantLabelById = React.useMemo(
    () => new Map(allVariants.map((v) => [v.id, v.label])),
    [allVariants]
  )

  const saveSettings = async (
    overrides: Partial<{
      checkoutFlowMode: CheckoutFlowMode
      upsellRules: UpsellRule[]
    }>
  ) => {
    setSaving(true)
    try {
      await updateStoreBotUiConfig({
        ...botUiConfig,
        checkoutFlowMode: flowMode,
        upsellRules,
        ...overrides,
      })
    } finally {
      setSaving(false)
    }
  }

  const handleAddUpsell = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!newOfferVariantId) {
      toast.warning(
        isKm ? "សូមជ្រើសរើសទំនិញបន្ថែម" : "Select an add-on product variant to offer"
      )
      return
    }
    if (newTriggerType !== "any" && !newTriggerId) {
      toast.warning(
        newTriggerType === "category"
          ? "Select a trigger category"
          : "Select a trigger product"
      )
      return
    }
    const nextRule: UpsellRule = {
      id: `up-${Date.now()}`,
      active: true,
      triggerType: newTriggerType,
      triggerIds: newTriggerType === "any" ? [] : [newTriggerId],
      offerVariantId: newOfferVariantId,
      pitchEn: newPitchEn.trim() || undefined,
      pitchKm: newPitchKm.trim() || undefined,
    }
    const nextList = [...upsellRules, nextRule]
    setUpsellRules(nextList)
    setNewPitchEn("")
    setNewPitchKm("")
    setNewOfferVariantId("")
    setNewTriggerId("")
    await saveSettings({ upsellRules: nextList })
  }

  const handleToggleUpsell = async (ruleId: string) => {
    const nextList = upsellRules.map((r) =>
      r.id === ruleId ? { ...r, active: !r.active } : r
    )
    setUpsellRules(nextList)
    await saveSettings({ upsellRules: nextList })
  }

  const handleDeleteUpsell = async (ruleId: string) => {
    const nextList = upsellRules.filter((r) => r.id !== ruleId)
    setUpsellRules(nextList)
    await saveSettings({ upsellRules: nextList })
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <h3
            className={cx(
              "text-body-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm ? "ទម្រង់ការទូទាត់ក្នុង Telegram" : "Checkout flow mode"}
          </h3>
          <p
            className={cx(
              "text-body-2-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm
              ? "ជ្រើសរើសរវាងការទូទាត់ក្នុង Mini App ផ្ទាល់ ឬបន្តសន្ទនាក្នុងប្រអប់សារ (Chat Waiter)។"
              : "Choose whether shoppers finish checkout inside the Mini App or hand off their draft cart to Telegram chat."}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2.5">
          {(
            [
              {
                id: "chat_waiter",
                title: "Chat waiter (8-step)",
                desc: "Mini App saves draft cart, then chat handles upsell, delivery, contact, and payment.",
              },
              {
                id: "mini_app",
                title: "Mini App direct",
                desc: "Shoppers complete delivery and payment inside the Mini App checkout sheet.",
              },
            ] as const
          ).map((option) => {
            const active = flowMode === option.id
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                disabled={!canEdit || saving}
                onClick={() => {
                  setFlowMode(option.id)
                  void saveSettings({ checkoutFlowMode: option.id })
                }}
                className={cx(
                  "flex cursor-pointer items-start justify-between gap-3 rounded-2xl border p-3.5 text-start transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring enabled:active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none",
                  active
                    ? "border-accent-500 bg-status-blue-background/60"
                    : "border-transparent bg-background-secondary-default [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-tertiary-default/70"
                )}
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-body-medium text-text-primary">
                    {option.title}
                  </span>
                  <span className="text-body-2-regular text-text-secondary">
                    {option.desc}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={cx(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                    active
                      ? "border-accent-500 bg-accent-500 text-white"
                      : "border-border-checkbox-default bg-background-full"
                  )}
                >
                  {active ? <RiCheckLine className="size-3.5" /> : null}
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3
              className={cx(
                "text-body-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "ច្បាប់ណែនាំទំនិញបន្ថែម" : "Waiter upsell rules"}
            </h3>
            <p className="text-body-2-regular text-text-secondary">
              Offers at most 1 matching in-stock add-on right after Mini App
              draft handoff.
            </p>
          </div>
          <Chip
            variant="caption"
            color="neutral"
            className="shrink-0 tabular-nums"
          >
            {upsellCountText}
          </Chip>
        </div>

        <div className="flex flex-col overflow-hidden rounded-2xl bg-background-secondary-default">
          {upsellRules.length > 0 ? (
            <div className="divide-y divide-separator-border px-4">
              {upsellRules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-body-medium text-text-primary">
                      {variantLabelById.get(rule.offerVariantId) ??
                        "Catalog variant"}
                    </span>
                    <span className="truncate text-body-2-regular text-text-secondary">
                      Trigger: {rule.triggerType}
                      {rule.pitchEn ? ` · “${rule.pitchEn}”` : ""}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Switch
                      aria-label="Toggle upsell rule"
                      isSelected={rule.active}
                      onChange={() => void handleToggleUpsell(rule.id)}
                      isDisabled={!canEdit || saving}
                    />
                    <IconButton
                      icon={RiDeleteBinLine}
                      type="button"
                      disabled={!canEdit || saving}
                      aria-label="Delete upsell rule"
                      onClick={() => void handleDeleteUpsell(rule.id)}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {canEdit && allVariants.length > 0 ? (
            <form
              onSubmit={(event) => void handleAddUpsell(event)}
              className={cx(
                "flex flex-col gap-4 p-4",
                upsellRules.length > 0 && "border-t border-separator-border"
              )}
            >
              <Select
                label="When cart contains"
                triggerClassName="w-full"
                popoverClassName="w-(--trigger-width)"
                selectedKey={newTriggerType}
                onSelectionChange={(key) => {
                  setNewTriggerType(key as UpsellTriggerType)
                  setNewTriggerId("")
                }}
              >
                <SelectItem id="any" textValue="Any item">
                  Any item
                </SelectItem>
                <SelectItem id="category" textValue="Specific category">
                  Specific category
                </SelectItem>
                <SelectItem id="product" textValue="Specific product">
                  Specific product
                </SelectItem>
              </Select>

              {newTriggerType === "category" ? (
                <Select
                  label="Category"
                  triggerClassName="w-full"
                  popoverClassName="w-(--trigger-width)"
                  placeholder="Choose category"
                  selectedKey={newTriggerId || null}
                  onSelectionChange={(key) => setNewTriggerId(String(key))}
                >
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} id={cat.id} textValue={cat.name}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </Select>
              ) : newTriggerType === "product" ? (
                <Select
                  label="Product"
                  triggerClassName="w-full"
                  popoverClassName="w-(--trigger-width)"
                  placeholder="Choose product"
                  selectedKey={newTriggerId || null}
                  onSelectionChange={(key) => setNewTriggerId(String(key))}
                >
                  {products.map((prod) => (
                    <SelectItem
                      key={prod.id}
                      id={prod.id}
                      textValue={prod.name}
                    >
                      {prod.name}
                    </SelectItem>
                  ))}
                </Select>
              ) : null}

              <Select
                label="Offer add-on variant"
                triggerClassName="w-full"
                popoverClassName="w-(--trigger-width)"
                placeholder="Choose add-on item"
                selectedKey={newOfferVariantId || null}
                onSelectionChange={(key) => setNewOfferVariantId(String(key))}
              >
                {allVariants.map((variant) => (
                  <SelectItem
                    key={variant.id}
                    id={variant.id}
                    textValue={variant.label}
                  >
                    {variant.label}
                  </SelectItem>
                ))}
              </Select>

              <Input
                label="Waiter message (EN)"
                hint="Optional"
                placeholder="Add fries and a drink?"
                value={newPitchEn}
                onChange={(value) => setNewPitchEn(value)}
              />
              <Input
                label="Waiter message (KM)"
                hint="Optional"
                placeholder="បន្ថែមដំឡូងបំពង និងភេសជ្ជៈទេ?"
                value={newPitchKm}
                onChange={(value) => setNewPitchKm(value)}
              />

              <div className="flex justify-end">
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiAddLine}
                  type="submit"
                  disabled={saving}
                >
                  Add upsell rule
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      </section>
    </div>
  )
}
