"use client"

import * as React from "react"
import {
  isValidBotButtonUrl,
  resolveEffectiveCheckoutFlowMode,
  resolveReviewConfig,
  type CheckoutFlowMode,
  type UpsellRule,
  type UpsellTriggerType,
} from "@hangbong/contracts"
import { RiAddLine, RiDeleteBinLine } from "@remixicon/react"

import { Input } from "@workspace/ui/components/base/input/input"
import { NumberInput } from "@workspace/ui/components/base/input/number-input"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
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
    role,
    currency,
    botUiConfig,
    updateStoreBotUiConfig,
    categories,
    products,
  } = useHangBong()
  const canEdit = hasStorePermission(role, "settings:bot")

  const effectiveFlowMode = resolveEffectiveCheckoutFlowMode(botUiConfig)
  const effectiveReview = resolveReviewConfig(botUiConfig)

  const [flowMode, setFlowMode] =
    React.useState<CheckoutFlowMode>(effectiveFlowMode)
  const [reviewUrl, setReviewUrl] = React.useState(
    effectiveReview.googleMapsReviewUrl ?? ""
  )
  const [delayMinutes, setDelayMinutes] = React.useState(
    String(effectiveReview.delayMinutes)
  )
  const [cooldownDays, setCooldownDays] = React.useState(
    String(effectiveReview.cooldownDays)
  )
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
    const nextReview = resolveReviewConfig(botUiConfig)
    setFlowMode(resolveEffectiveCheckoutFlowMode(botUiConfig))
    setReviewUrl(nextReview.googleMapsReviewUrl ?? "")
    setDelayMinutes(String(nextReview.delayMinutes))
    setCooldownDays(String(nextReview.cooldownDays))
    setUpsellRules(botUiConfig.upsellRules ?? [])
  }

  const allVariants = React.useMemo(
    () =>
      products.flatMap((product) =>
        product.variants.map((variant) => ({
          id: variant.id,
          label: `${product.name} (${variant.title}) · ${formatMoney(variant.priceMinor, currency)}`,
        }))
      ),
    [currency, products]
  )
  const variantLabelById = React.useMemo(
    () => new Map(allVariants.map((v) => [v.id, v.label])),
    [allVariants]
  )

  const saveSettings = async (
    overrides?: Partial<{
      checkoutFlowMode: CheckoutFlowMode
      googleMapsReviewUrl: string | null
      reviewPromptDelayMinutes: number
      reviewCooldownDays: number
      upsellRules: UpsellRule[]
    }>
  ) => {
    const trimmedUrl =
      overrides && "googleMapsReviewUrl" in overrides
        ? overrides.googleMapsReviewUrl
        : reviewUrl.trim() || null
    if (trimmedUrl && !isValidBotButtonUrl(trimmedUrl)) {
      toast.warning(
        isKm
          ? "តំណភ្ជាប់ Google Maps មិនត្រឹមត្រូវ"
          : "Enter a valid https:// Google Maps review URL"
      )
      return
    }
    const parsedDelay = Math.max(
      1,
      Math.min(10_080, Number.parseInt(delayMinutes, 10) || 30)
    )
    const parsedCooldown = Math.max(
      1,
      Math.min(365, Number.parseInt(cooldownDays, 10) || 30)
    )

    setSaving(true)
    try {
      await updateStoreBotUiConfig({
        ...botUiConfig,
        checkoutFlowMode: overrides?.checkoutFlowMode ?? flowMode,
        googleMapsReviewUrl: trimmedUrl,
        reviewPromptDelayMinutes:
          overrides?.reviewPromptDelayMinutes ?? parsedDelay,
        reviewCooldownDays: overrides?.reviewCooldownDays ?? parsedCooldown,
        upsellRules: overrides?.upsellRules ?? upsellRules,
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
    <div className="mb-6 flex flex-col gap-5 border-b border-border-button-default pb-6">
      {/* Checkout Flow Mode */}
      <section className="flex flex-col gap-2.5">
        <div>
          <h3 className="text-body-medium text-text-primary">
            {isKm ? "ទម្រង់ការទូទាត់ក្នុង Telegram" : "Checkout flow mode"}
          </h3>
          <p className="text-body-2-regular text-text-secondary">
            {isKm
              ? "ជ្រើសរើសរវាងការទូទាត់ក្នុង Mini App ផ្ទាល់ ឬបន្តសន្ទនាក្នុងប្រអប់សារ (Chat Waiter)។"
              : "Choose whether shoppers finish checkout inside the Mini App or hand off their draft cart to Telegram chat."}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                disabled={!canEdit || saving}
                onClick={() => {
                  setFlowMode(option.id)
                  void saveSettings({ checkoutFlowMode: option.id })
                }}
                className={cx(
                  "flex flex-col gap-1 rounded-xl border p-3 text-left transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none",
                  active
                    ? "border-transparent bg-status-blue-background"
                    : "border-border-button-default bg-background-full hover:bg-background-secondary-default"
                )}
              >
                <span className="text-body-medium text-text-primary">
                  {option.title}
                </span>
                <span className="text-body-2-regular text-text-secondary">
                  {option.desc}
                </span>
              </button>
            )
          })}
        </div>
      </section>

      {/* Delayed Google Maps Review */}
      <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-full p-4">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-body-medium text-text-primary">
            {isKm ? "សំណើវាយតម្លៃ Google Maps" : "Delayed Google Maps review"}
          </h3>
          <p className="text-body-2-regular text-text-secondary">
            {isKm
              ? "ផ្ញើសារអរគុណ និងតំណវាយតម្លៃដោយស្វ័យប្រវត្តិ បន្ទាប់ពីបញ្ចប់ការកម្មង់។"
              : "Automatically send a review button after completed orders with per-customer cooldown."}
          </p>
        </div>

        <Input
          label="Google Maps review URL"
          placeholder="https://g.page/r/your-store/review"
          value={reviewUrl}
          isDisabled={!canEdit || saving}
          onChange={(value) => setReviewUrl(value)}
        />

        <div className="grid grid-cols-2 gap-3">
          <NumberInput
            label="Delay after completed (min)"
            min={1}
            max={10080}
            value={delayMinutes}
            isDisabled={!canEdit || saving}
            onChange={(value) => setDelayMinutes(value)}
            inputClassName="tabular-nums"
          />
          <NumberInput
            label="Customer cooldown (days)"
            min={1}
            max={365}
            value={cooldownDays}
            isDisabled={!canEdit || saving}
            onChange={(value) => setCooldownDays(value)}
            inputClassName="tabular-nums"
          />
        </div>

        <div className="flex justify-end">
          <LoadingButton
            size="small"
            isLoading={saving}
            type="button"
            disabled={!canEdit || saving}
            onClick={() => void saveSettings()}
          >
            Save review settings
          </LoadingButton>
        </div>
      </section>

      {/* Waiter Upsell Rules */}
      <section className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-full p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <h3 className="text-body-medium text-text-primary">
              {isKm ? "ច្បាប់ណែនាំទំនិញបន្ថែម" : "Waiter upsell rules"}
            </h3>
            <p className="text-body-2-regular text-text-secondary">
              Offers at most 1 matching in-stock add-on right after Mini App
              draft handoff.
            </p>
          </div>
          <Chip
            variant="caption"
            color="soft"
          >{`${upsellRules.length} rules`}</Chip>
        </div>

        {upsellRules.length > 0 ? (
          <div className="divide-y divide-separator-border rounded-lg border border-border-button-default">
            {upsellRules.map((rule) => (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-3 px-3 py-2.5"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-body-medium text-text-primary">
                    {variantLabelById.get(rule.offerVariantId) ??
                      "Catalog variant"}
                  </span>
                  <span className="truncate text-body-2-regular text-text-secondary">
                    Trigger: {rule.triggerType}
                    {rule.pitchEn ? ` · "${rule.pitchEn}"` : ""}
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
                    size="xs"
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
            className="flex flex-col gap-2.5 border-t border-border-button-default pt-3"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Select
                label="When cart contains"
                className="w-full"
                selectedKey={newTriggerType}
                onSelectionChange={(key) => {
                  setNewTriggerType(key as UpsellTriggerType)
                  setNewTriggerId("")
                }}
              >
                <SelectItem id="any">Any item</SelectItem>
                <SelectItem id="category">Specific category</SelectItem>
                <SelectItem id="product">Specific product</SelectItem>
              </Select>

              {newTriggerType === "category" ? (
                <Select
                  label="Category"
                  className="w-full"
                  placeholder="Choose category"
                  selectedKey={newTriggerId || null}
                  onSelectionChange={(key) => setNewTriggerId(String(key))}
                >
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} id={cat.id}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </Select>
              ) : newTriggerType === "product" ? (
                <Select
                  label="Product"
                  className="w-full"
                  placeholder="Choose product"
                  selectedKey={newTriggerId || null}
                  onSelectionChange={(key) => setNewTriggerId(String(key))}
                >
                  {products.map((prod) => (
                    <SelectItem key={prod.id} id={prod.id}>
                      {prod.name}
                    </SelectItem>
                  ))}
                </Select>
              ) : null}
            </div>

            <Select
              label="Offer add-on variant"
              className="w-full"
              placeholder="Choose add-on item"
              selectedKey={newOfferVariantId || null}
              onSelectionChange={(key) => setNewOfferVariantId(String(key))}
            >
              {allVariants.map((variant) => (
                <SelectItem key={variant.id} id={variant.id}>
                  {variant.label}
                </SelectItem>
              ))}
            </Select>

            <Input
              label="Waiter message (EN, optional)"
              placeholder="Add fries and a drink?"
              value={newPitchEn}
              onChange={(value) => setNewPitchEn(value)}
            />
            <Input
              label="Waiter message (KM, optional)"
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
      </section>
    </div>
  )
}
