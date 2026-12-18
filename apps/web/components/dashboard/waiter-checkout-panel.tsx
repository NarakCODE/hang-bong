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
import { HugeiconsIcon } from "@hugeicons/react"
import { Add01Icon, Delete02Icon } from "@hugeicons/core-free-icons"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { Switch } from "@workspace/ui/components/ui/switch"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { formatMoney, hasStorePermission } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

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
      toast.warning({
        heading: isKm
          ? "តំណភ្ជាប់ Google Maps មិនត្រឹមត្រូវ"
          : "Enter a valid https:// Google Maps review URL",
      })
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
      toast.warning({
        heading: isKm
          ? "សូមជ្រើសរើសទំនិញបន្ថែម"
          : "Select an add-on product variant to offer",
      })
      return
    }
    if (newTriggerType !== "any" && !newTriggerId) {
      toast.warning({
        heading:
          newTriggerType === "category"
            ? "Select a trigger category"
            : "Select a trigger product",
      })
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
    <div className="mb-6 flex flex-col gap-5 border-b border-border-gray pb-6">
      {/* Checkout Flow Mode */}
      <section className="flex flex-col gap-2.5">
        <div>
          <h3 className="text-body-small-medium text-text-primary">
            {isKm ? "ទម្រង់ការទូទាត់ក្នុង Telegram" : "Checkout flow mode"}
          </h3>
          <p className="text-body-mini-regular text-text-secondary">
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
                className={cn(
                  "flex flex-col gap-1 rounded-xl border p-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-blue-border bg-blue-muted-fill"
                    : "border-border-gray bg-bg-primary hover:bg-bg-secondary"
                )}
              >
                <span className="text-body-small-medium text-text-primary">
                  {option.title}
                </span>
                <span className="text-body-mini-regular text-text-secondary">
                  {option.desc}
                </span>
              </button>
            )
          })}
        </div>
      </section>

      {/* Delayed Google Maps Review */}
      <section className="flex flex-col gap-3 rounded-xl border border-border-gray bg-bg-primary p-4">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-body-small-medium text-text-primary">
            {isKm ? "សំណើវាយតម្លៃ Google Maps" : "Delayed Google Maps review"}
          </h3>
          <p className="text-body-mini-regular text-text-secondary">
            {isKm
              ? "ផ្ញើសារអរគុណ និងតំណវាយតម្លៃដោយស្វ័យប្រវត្តិ បន្ទាប់ពីបញ្ចប់ការកម្មង់។"
              : "Automatically send a review button after completed orders with per-customer cooldown."}
          </p>
        </div>

        <Input
          label="Google Maps review URL"
          placeholder="https://g.page/r/your-store/review"
          value={reviewUrl}
          disabled={!canEdit || saving}
          onChange={(event) => setReviewUrl(event.target.value)}
        />

        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Delay after completed (min)"
            type="number"
            min={1}
            max={10080}
            value={delayMinutes}
            disabled={!canEdit || saving}
            onChange={(event) => setDelayMinutes(event.target.value)}
            inputClassName="tabular-nums"
          />
          <Input
            label="Customer cooldown (days)"
            type="number"
            min={1}
            max={365}
            value={cooldownDays}
            disabled={!canEdit || saving}
            onChange={(event) => setCooldownDays(event.target.value)}
            inputClassName="tabular-nums"
          />
        </div>

        <div className="flex justify-end">
          <Button
            type="button"
            mode="primary"
            size="small"
            disabled={!canEdit || saving}
            loading={{ isLoading: saving }}
            onClick={() => void saveSettings()}
          >
            Save review settings
          </Button>
        </div>
      </section>

      {/* Waiter Upsell Rules */}
      <section className="flex flex-col gap-3 rounded-xl border border-border-gray bg-bg-primary p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <h3 className="text-body-small-medium text-text-primary">
              {isKm ? "ច្បាប់ណែនាំទំនិញបន្ថែម" : "Waiter upsell rules"}
            </h3>
            <p className="text-body-mini-regular text-text-secondary">
              Offers at most 1 matching in-stock add-on right after Mini App draft handoff.
            </p>
          </div>
          <Badge title={`${upsellRules.length} rules`} type="gray" size="small" />
        </div>

        {upsellRules.length > 0 ? (
          <div className="divide-y divide-border-gray rounded-lg border border-border-gray">
            {upsellRules.map((rule) => (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-3 px-3 py-2.5"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-body-small-medium text-text-primary">
                    {variantLabelById.get(rule.offerVariantId) ?? "Catalog variant"}
                  </span>
                  <span className="truncate text-body-mini-regular text-text-secondary">
                    Trigger: {rule.triggerType}
                    {rule.pitchEn ? ` · "${rule.pitchEn}"` : ""}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Switch
                    checked={rule.active}
                    disabled={!canEdit || saving}
                    aria-label="Toggle upsell rule"
                    onCheckedChange={() => void handleToggleUpsell(rule.id)}
                  />
                  <Button
                    type="button"
                    mode="ghost"
                    size="icon-xs"
                    disabled={!canEdit || saving}
                    aria-label="Delete upsell rule"
                    onClick={() => void handleDeleteUpsell(rule.id)}
                  >
                    <HugeiconsIcon
                      icon={Delete02Icon}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="size-3.5"
                    />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {canEdit && allVariants.length > 0 ? (
          <form
            onSubmit={(event) => void handleAddUpsell(event)}
            className="flex flex-col gap-2.5 border-t border-border-gray pt-3"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-body-mini-medium text-text-secondary">
                  When cart contains
                </span>
                <select
                  value={newTriggerType}
                  onChange={(event) => {
                    setNewTriggerType(event.target.value as UpsellTriggerType)
                    setNewTriggerId("")
                  }}
                  className="h-9 rounded-lg border border-border-control bg-bg-primary px-2.5 text-body-small-regular text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="any">Any item</option>
                  <option value="category">Specific category</option>
                  <option value="product">Specific product</option>
                </select>
              </label>

              {newTriggerType === "category" ? (
                <label className="flex flex-col gap-1">
                  <span className="text-body-mini-medium text-text-secondary">
                    Category
                  </span>
                  <select
                    value={newTriggerId}
                    onChange={(event) => setNewTriggerId(event.target.value)}
                    className="h-9 rounded-lg border border-border-control bg-bg-primary px-2.5 text-body-small-regular text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Choose category</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : newTriggerType === "product" ? (
                <label className="flex flex-col gap-1">
                  <span className="text-body-mini-medium text-text-secondary">
                    Product
                  </span>
                  <select
                    value={newTriggerId}
                    onChange={(event) => setNewTriggerId(event.target.value)}
                    className="h-9 rounded-lg border border-border-control bg-bg-primary px-2.5 text-body-small-regular text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Choose product</option>
                    {products.map((prod) => (
                      <option key={prod.id} value={prod.id}>
                        {prod.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-body-mini-medium text-text-secondary">
                Offer add-on variant
              </span>
              <select
                value={newOfferVariantId}
                onChange={(event) => setNewOfferVariantId(event.target.value)}
                className="h-9 rounded-lg border border-border-control bg-bg-primary px-2.5 text-body-small-regular text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Choose add-on item</option>
                {allVariants.map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {variant.label}
                  </option>
                ))}
              </select>
            </label>

            <Input
              label="Waiter message (EN, optional)"
              placeholder="Add fries and a drink?"
              value={newPitchEn}
              onChange={(event) => setNewPitchEn(event.target.value)}
            />
            <Input
              label="Waiter message (KM, optional)"
              placeholder="បន្ថែមដំឡូងបំពង និងភេសជ្ជៈទេ?"
              value={newPitchKm}
              onChange={(event) => setNewPitchKm(event.target.value)}
            />

            <div className="flex justify-end">
              <Button
                type="submit"
                mode="secondary"
                size="small"
                disabled={saving}
                iconStart={
                  <HugeiconsIcon
                    icon={Add01Icon}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                }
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
