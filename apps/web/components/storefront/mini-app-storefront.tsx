"use client"

import * as React from "react"
import { RiDeleteBinLine } from "@remixicon/react"
import {
  DEFAULT_USD_TO_KHR_RATE,
  calculateOrderDeliveryFee,
  type DeliveryQuoteExpectation,
  type OrderFulfillmentMode,
  type StructuredLocationInputDto,
} from "@hangbong/contracts"
import { resolveDeliveryZoneForLocation } from "@hangbong/location"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { cx } from "@workspace/ui/utils/cx"
import { StepSwap, type StepSwapDirection } from "@/components/ui/step-swap"
import { ActiveOrderSection } from "@/components/storefront/active-order-section"
import { CartProductSections } from "@/components/storefront/cart-product-sections"
import {
  CheckoutModal,
  type StorefrontDeliveryRateOption,
  type StorefrontDeliveryZoneOption,
} from "@/components/storefront/checkout-modal"
import { ProductCatalog } from "@/components/storefront/product-catalog"
import { ProductDetailModal } from "@/components/storefront/product-detail-modal"
import {
  ShopDock,
  ShopTabs,
  type StorefrontTab,
} from "@/components/storefront/shop-dock"
import { ShopRow, ShopSection } from "@/components/storefront/shop-parts"
import { StorefrontHeader } from "@/components/storefront/storefront-header"
import { TelegramAppShell } from "@/components/storefront/telegram-app-shell"
import {
  closeTelegramWebApp,
  triggerHaptic,
  useTelegramBackButton,
  useTelegramWebApp,
} from "@/components/storefront/telegram-webapp"
import {
  useCancelStorefrontOrder,
  useCheckStorefrontOrderPayment,
  useCreateStorefrontOrder,
  useStorefrontCatalog,
  useStorefrontWallet,
  useUploadStorefrontOrderSlip,
} from "@/hooks"
import type { OrderRecord } from "@/lib/api/schemas"
import {
  clearStorefrontDraft,
  getActiveStorefrontDraft,
  getPublicLiveDraft,
  recordStorefrontPostVisit,
  saveStorefrontDraft,
  type PublicStorefrontData,
  type StorefrontPaymentMethod,
  type StorefrontPaywayConfig,
} from "@/lib/api/storefront"
import {
  getOrCreateStorefrontVisitorKey,
  hasRecordedPostVisit,
  markPostVisitRecorded,
  resolveInitialPostToken,
} from "@/lib/storefront-post-tracking"
import { formatMoney } from "@/lib/hangbong-types"
import {
  buildVariantLookup,
  computeNextCartState,
  computeSwitchedVariantCartState,
  filterStorefrontProducts,
  formatOrderStatusLabel,
  resolveCheckoutMethods,
  resolveSelectedMethod,
  type CartSummary,
  type CartSummaryItem,
} from "@/lib/storefront-helpers"
import {
  buildContinueInTelegramLink,
  type ShopLinkTarget,
} from "@/lib/shop-link"
import { toast } from "@/lib/toast"

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function MiniAppStorefront({
  data: initialData,
  linkTarget = null,
  postToken = null,
  draftId = null,
}: {
  data: PublicStorefrontData
  /** What the link that opened the shop asked for. */
  linkTarget?: ShopLinkTarget | null
  postToken?: string | null
  draftId?: string | null
}) {
  const { data, refresh: refreshStorefront } = useStorefrontCatalog(initialData)
  const { store, categories, products } = data
  const ui = store.uiConfig
  const botHandle = store.botUsername?.replace(/^@/, "") ?? ""

  const effectivePayway = React.useMemo<StorefrontPaywayConfig>(() => {
    if (data.payway) {
      return data.payway
    }
    return {
      enabledMethods: store.walletEnabled
        ? ["khqr", "cod", "wallet"]
        : ["khqr", "cod"],
      usdToKhrRate: DEFAULT_USD_TO_KHR_RATE,
      allowDeposits: false,
      defaultDepositPercent: 30,
    }
  }, [data.payway, store.walletEnabled])

  const deliveryConfig = data.delivery ?? null
  const pickupEnabled = deliveryConfig?.settings.pickupEnabled ?? true
  const pickupInstructions = deliveryConfig?.settings.pickupInstructions ?? ""

  const deliveryRateOptions = React.useMemo<StorefrontDeliveryRateOption[]>(
    () =>
      (deliveryConfig?.providers ?? [])
        .filter((provider) => provider.active && !provider.archivedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .flatMap((provider) =>
          provider.rates
            .filter((rate) => rate.active && !rate.archivedAt)
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((rate) => ({
              providerId: provider.id,
              providerCode: provider.code,
              providerName: provider.name,
              providerNameKm: provider.nameKm,
              supportsCod: provider.supportsCod,
              rateId: rate.id,
              rateVersion: rate.version,
              name: rate.name,
              nameKm: rate.nameKm,
              currency: rate.currency,
              feeMinor: rate.feeMinor,
              freeShippingThresholdMinor: rate.freeShippingThresholdMinor,
              feeCollectionMode: rate.feeCollectionMode,
              estimatedEta: rate.estimatedEta,
              zoneId: rate.zoneId,
              isDefault:
                deliveryConfig?.settings.defaultRateId === rate.id ||
                rate.isDefault,
            }))
        ),
    [deliveryConfig]
  )

  const deliveryZoneOptions = React.useMemo<StorefrontDeliveryZoneOption[]>(
    () =>
      (deliveryConfig?.zones ?? data.deliveryZones ?? [])
        .filter((zone) => zone.active && !zone.archivedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((zone) => ({
          id: zone.id,
          name: zone.name,
          nameKm: zone.nameKm,
          currency: zone.currency ?? store.currency,
          feeMinor: zone.feeMinor,
          freeShippingThresholdMinor: zone.freeShippingThresholdMinor,
          isPersistedUuid: UUID_RE.test(zone.id),
        })),
    [data.deliveryZones, deliveryConfig?.zones, store.currency]
  )

  const tg = useTelegramWebApp()

  const linkCart = linkTarget?.cart ?? {}
  const hasLinkCart = Object.keys(linkCart).length > 0
  const [{ tab: activeTab, direction: tabDirection }, setTabState] =
    React.useState<{ tab: StorefrontTab; direction: StepSwapDirection }>(() => ({
      tab:
        (hasLinkCart || Boolean(draftId)) && !linkTarget?.productId
          ? "cart"
          : "shop",
      direction: 1,
    }))
  const selectTab = React.useCallback((next: StorefrontTab) => {
    const order: Record<StorefrontTab, number> = {
      shop: 0,
      cart: 1,
      order: 2,
    }
    setTabState((prev) =>
      prev.tab === next
        ? prev
        : {
            tab: next,
            direction: order[next] >= order[prev.tab] ? 1 : -1,
          }
    )
  }, [])
  const [hydratedLiveDraftId, setHydratedLiveDraftId] = React.useState<
    string | null
  >(null)
  const visitRecordedRef = React.useRef<string | null>(null)
  const liveDraftHydratedRef = React.useRef<string | null>(null)

  React.useEffect(() => {
    const resolved = resolveInitialPostToken(store.slug, postToken)
    if (!resolved) return
    if (visitRecordedRef.current === resolved) return
    if (hasRecordedPostVisit(store.slug, resolved)) {
      visitRecordedRef.current = resolved
      return
    }
    visitRecordedRef.current = resolved
    markPostVisitRecorded(store.slug, resolved)
    const visitorKey = getOrCreateStorefrontVisitorKey()
    void recordStorefrontPostVisit(store.slug, {
      token: resolved,
      visitorKey,
    })
  }, [postToken, store.slug])
  const [activeCategory, setActiveCategory] = React.useState<string>("all")
  const [search, setSearch] = React.useState("")
  const [cart, setCart] = React.useState<Record<string, number>>(linkCart)
  const [itemNotes, setItemNotes] = React.useState<Record<string, string>>({})
  const [savingDraft, setSavingDraft] = React.useState(false)
  const [clearCartOpen, setClearCartOpen] = React.useState(false)
  const [clearingCart, setClearingCart] = React.useState(false)
  const draftHydratedRef = React.useRef(false)
  const cartClearedRef = React.useRef(false)
  const useChatWaiterHandoff =
    store.checkoutFlowMode === "chat_waiter" && Boolean(tg.initData)
  const [detailProductId, setDetailProductId] = React.useState<string | null>(
    linkTarget?.productId ?? null
  )
  const [detailVariantId, setDetailVariantId] = React.useState<string | null>(
    null
  )
  const [detailImageIdx, setDetailImageIdx] = React.useState(0)
  const [checkoutOpen, setCheckoutOpen] = React.useState(false)
  const [fulfillmentMode, setFulfillmentMode] =
    React.useState<OrderFulfillmentMode>("delivery")
  const [selectedRateId, setSelectedRateId] = React.useState<string>(() => {
    const def = deliveryRateOptions.find((r) => r.isDefault)
    return def?.rateId ?? deliveryRateOptions[0]?.rateId ?? ""
  })
  const [selectedZoneId, setSelectedZoneId] = React.useState<string>(
    () => deliveryZoneOptions[0]?.id ?? ""
  )
  const [paymentMethod, setPaymentMethod] =
    React.useState<StorefrontPaymentMethod | null>(null)
  const storeQrAccounts = React.useMemo(
    () => data.qrAccounts ?? [],
    [data.qrAccounts]
  )
  const [chosenQrAccountId, setChosenQrAccountId] = React.useState("")
  // The shop can remove an account while the customer is shopping.
  const selectedQrAccountId =
    (
      storeQrAccounts.find((qr) => qr.id === chosenQrAccountId) ??
      storeQrAccounts.find(
        (qr) => qr.isDefault && qr.currency === store.currency
      ) ??
      storeQrAccounts[0]
    )?.id ?? ""
  const [useDeposit, setUseDeposit] = React.useState(false)
  const walletQuery = useStorefrontWallet(store.slug, tg.initData, {
    enabled: checkoutOpen && Boolean(tg.initData) && store.walletEnabled,
  })
  const createOrderMutation = useCreateStorefrontOrder()
  const checkOrderPaymentMutation = useCheckStorefrontOrderPayment()
  const cancelOrderMutation = useCancelStorefrontOrder()
  const uploadOrderSlipMutation = useUploadStorefrontOrderSlip()
  const wallet = walletQuery.wallet
  const walletLoading = walletQuery.loading
  const walletError = walletQuery.error
  const [phone, setPhone] = React.useState("")
  const [address, setAddress] = React.useState("")
  const [deliveryLocation, setDeliveryLocation] =
    React.useState<StructuredLocationInputDto | null>(() =>
      store.locationDetail
        ? { provinceCode: store.locationDetail.provinceCode }
        : { provinceCode: "12" }
    )
  const [note, setNote] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)
  const [activeOrder, setActiveOrder] = React.useState<OrderRecord | null>(null)
  const [orderAction, setOrderAction] = React.useState<
    "check" | "cancel" | "slip" | null
  >(null)

  const submittingRef = React.useRef(false)
  const orderActionRef = React.useRef(false)

  const variantLookup = React.useMemo(
    () => buildVariantLookup(products),
    [products]
  )

  React.useEffect(() => {
    const trimmedDraftId = draftId?.trim()
    if (!trimmedDraftId || liveDraftHydratedRef.current === trimmedDraftId) {
      return
    }
    liveDraftHydratedRef.current = trimmedDraftId
    void getPublicLiveDraft(store.slug, trimmedDraftId).then((res) => {
      if (!res.ok || cartClearedRef.current) return
      setHydratedLiveDraftId(res.data.draftId)
      if (res.data.items.length === 0) return
      const nextCart: Record<string, number> = {}
      for (const item of res.data.items) {
        if (!variantLookup.has(item.variantId)) continue
        nextCart[item.variantId] = item.qty
      }
      if (Object.keys(nextCart).length > 0) {
        setCart((prev) =>
          Object.keys(prev).length > 0 ? prev : nextCart
        )
        if (!linkTarget?.productId) selectTab("cart")
      }
    })
  }, [draftId, linkTarget?.productId, selectTab, store.slug, variantLookup])

  const visibleProducts = React.useMemo(
    () =>
      filterStorefrontProducts(products, {
        activeCategory,
        categories,
        search,
        outOfStockBehavior: ui.outOfStockBehavior,
      }),
    [activeCategory, categories, products, search, ui.outOfStockBehavior]
  )

  React.useEffect(() => {
    if (!useChatWaiterHandoff || draftHydratedRef.current) return
    draftHydratedRef.current = true
    const wantsEditDraft =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("editDraft") === "1"
    void getActiveStorefrontDraft(store.slug, tg.initData).then((res) => {
      if (!res.ok || res.data.items.length === 0) return
      // The customer cleared the cart while the saved one was loading.
      if (cartClearedRef.current) return
      const nextCart: Record<string, number> = {}
      const nextNotes: Record<string, string> = {}
      for (const item of res.data.items) {
        const info = variantLookup.get(item.variantId)
        if (!info || info.availableQty <= 0) continue
        nextCart[item.variantId] = Math.min(info.availableQty, item.qty)
        if (item.note?.trim()) nextNotes[item.variantId] = item.note.trim()
      }
      if (Object.keys(nextCart).length > 0) {
        setCart((prev) =>
          hasLinkCart
            ? { ...nextCart, ...prev }
            : Object.keys(prev).length > 0
              ? prev
              : nextCart
        )
        setItemNotes((prev) => ({ ...nextNotes, ...prev }))
        if (wantsEditDraft) selectTab("cart")
      }
    })
  }, [
    hasLinkCart,
    selectTab,
    store.slug,
    tg.initData,
    useChatWaiterHandoff,
    variantLookup,
  ])

  const linkHasMissing = linkTarget?.hasMissing ?? false
  const linkNoticeShownRef = React.useRef(false)
  React.useEffect(() => {
    if (!linkHasMissing || linkNoticeShownRef.current) return
    linkNoticeShownRef.current = true
    toast.warning("Some items from your link are sold out or not available.")
  }, [linkHasMissing])

  const continueInTelegram = React.useMemo(
    () =>
      botHandle
        ? buildContinueInTelegramLink({
            botHandle,
            products,
            cart,
            productId: detailProductId ?? linkTarget?.productId ?? null,
          })
        : null,
    [botHandle, cart, detailProductId, linkTarget?.productId, products]
  )
  const startBotUrl = continueInTelegram?.url ?? null

  const effectiveFulfillmentMode: OrderFulfillmentMode = pickupEnabled
    ? fulfillmentMode
    : "delivery"
  const rawZones = React.useMemo(
    () =>
      (deliveryConfig?.zones ?? data.deliveryZones ?? []).filter(
        (zone) => zone.active && !zone.archivedAt
      ),
    [data.deliveryZones, deliveryConfig?.zones]
  )

  const matchedZone = React.useMemo(
    () =>
      effectiveFulfillmentMode === "delivery" && deliveryLocation
        ? resolveDeliveryZoneForLocation(rawZones, deliveryLocation)
        : null,
    [deliveryLocation, effectiveFulfillmentMode, rawZones]
  )

  const handleDeliveryLocationChange = React.useCallback(
    (next: StructuredLocationInputDto | null) => {
      setDeliveryLocation(next)
      if (!next) return
      const resolved = resolveDeliveryZoneForLocation(rawZones, next)
      if (resolved) {
        setSelectedZoneId(resolved.zone.id)
      }
    },
    [rawZones]
  )

  const selectedRate =
    deliveryRateOptions.find((rate) => rate.rateId === selectedRateId) ??
    deliveryRateOptions[0] ??
    null
  const selectedRateSupportsCod =
    effectiveFulfillmentMode === "pickup" ||
    !selectedRate ||
    selectedRate.supportsCod
  const paymentMethods = resolveCheckoutMethods({
    enabledMethods: effectivePayway.enabledMethods,
    walletEnabled: store.walletEnabled,
    codSupported: selectedRateSupportsCod,
  })
  const effectivePaymentMethod = resolveSelectedMethod(
    paymentMethods,
    paymentMethod
  )
  const hasCommuneScopedZones = rawZones.some(
    (zone) => (zone.coverage?.communeCodes?.length ?? 0) > 0
  )
  const selectedZone = selectedRate?.zoneId
    ? (deliveryZoneOptions.find((z) => z.id === selectedRate.zoneId) ?? null)
    : matchedZone && (deliveryRateOptions.length === 0 || !selectedRate?.zoneId)
      ? (deliveryZoneOptions.find((zone) => zone.id === matchedZone.zone.id) ??
        null)
      : deliveryRateOptions.length === 0
        ? (deliveryZoneOptions.find((zone) => zone.id === selectedZoneId) ??
          deliveryZoneOptions[0] ??
          null)
        : null

  const pricing = React.useMemo(() => {
    const lines = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([variantId, quantity]) => {
        const info = variantLookup.get(variantId)
        if (!info) return null
        return {
          variantId,
          productId: info.productId,
          quantity,
          effectiveUnitPriceMinor: info.priceMinor,
          lineTotalMinor: info.priceMinor * quantity,
        }
      })
      .filter((line): line is NonNullable<typeof line> => line !== null)

    const subtotalMinor = lines.reduce(
      (sum, line) => sum + line.lineTotalMinor,
      0
    )

    const deliveryQuote = calculateOrderDeliveryFee({
      orderCurrency: store.currency,
      subtotalMinor,
      discountMinor: 0,
      usdToKhrRate: effectivePayway.usdToKhrRate,
      fulfillmentMode: effectiveFulfillmentMode,
      settings: {
        pickupEnabled,
        allowStaffManualOverride: false,
        fallbackFlatFeeMinor:
          deliveryConfig?.settings.fallbackFlatFeeMinor ??
          store.deliveryFeeMinor,
        fallbackCurrency:
          deliveryConfig?.settings.fallbackCurrency ?? store.currency,
        quoteVersion: deliveryConfig?.settings.quoteVersion ?? 1,
      },
      provider: selectedRate
        ? {
            id: selectedRate.providerId,
            code: selectedRate.providerCode,
            name: selectedRate.providerName,
            nameKm: selectedRate.providerNameKm,
            supportsCod: selectedRate.supportsCod,
            active: true,
          }
        : null,
      rate: selectedRate
        ? {
            id: selectedRate.rateId,
            providerId: selectedRate.providerId,
            zoneId: selectedRate.zoneId,
            name: selectedRate.name,
            nameKm: selectedRate.nameKm,
            currency: selectedRate.currency,
            feeMinor: selectedRate.feeMinor,
            freeShippingThresholdMinor: selectedRate.freeShippingThresholdMinor,
            feeCollectionMode: selectedRate.feeCollectionMode,
            version: selectedRate.rateVersion,
            active: true,
          }
        : null,
      zone: selectedZone
        ? {
            id: selectedZone.id,
            name: selectedZone.name,
            nameKm: selectedZone.nameKm,
            currency: selectedZone.currency,
            feeMinor: selectedZone.feeMinor,
            freeShippingThresholdMinor: selectedZone.freeShippingThresholdMinor,
            active: true,
          }
        : null,
    })

    const totalMinor = subtotalMinor + deliveryQuote.chargedFeeMinor
    const khrEquivalentMinor =
      store.currency === "USD"
        ? Math.round((totalMinor * effectivePayway.usdToKhrRate) / 100)
        : totalMinor

    return {
      lines,
      subtotalMinor,
      deliveryFeeMinor: deliveryQuote.chargedFeeMinor,
      freeShippingRemainingMinor: deliveryQuote.freeShippingRemainingMinor,
      deliveryQuote,
      totalMinor,
      exchangeRateKhr: effectivePayway.usdToKhrRate,
      khrEquivalentMinor,
    }
  }, [
    cart,
    deliveryConfig,
    effectiveFulfillmentMode,
    effectivePayway.usdToKhrRate,
    pickupEnabled,
    selectedRate,
    selectedZone,
    store.currency,
    store.deliveryFeeMinor,
    variantLookup,
  ])

  const cartSummary = React.useMemo<CartSummary>(() => {
    const items: CartSummaryItem[] = []
    let count = 0
    for (const line of pricing.lines) {
      const info = variantLookup.get(line.variantId)
      if (!info) continue
      count += line.quantity
      items.push({
        ...info,
        priceMinor: line.effectiveUnitPriceMinor,
        variantId: line.variantId,
        qty: line.quantity,
        lineTotalMinor: line.lineTotalMinor,
        note: itemNotes[line.variantId]?.trim() || undefined,
      })
    }
    return {
      count,
      subtotalMinor: pricing.subtotalMinor,
      deliveryFeeMinor: pricing.deliveryFeeMinor,
      totalMinor: pricing.totalMinor,
      items,
    }
  }, [itemNotes, pricing, variantLookup])

  const depositPercent = effectivePayway.defaultDepositPercent
  const depositDueMinor = Math.round(
    (pricing.totalMinor * depositPercent) / 100
  )
  const remainingBalanceMinor = Math.max(
    0,
    pricing.totalMinor - depositDueMinor
  )

  const updateCart = React.useCallback(
    (variantId: string, delta: number, maxQty: number) => {
      setCart((prev) => computeNextCartState(prev, variantId, delta, maxQty))
    },
    []
  )

  const switchCartVariant = React.useCallback(
    (fromVariantId: string, toVariantId: string) => {
      const target = variantLookup.get(toVariantId)
      if (!target) return
      setCart((prev) =>
        computeSwitchedVariantCartState(
          prev,
          fromVariantId,
          toVariantId,
          target.availableQty
        )
      )
    },
    [variantLookup]
  )

  const handleCheckoutSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (submittingRef.current || cartSummary.count === 0) return
    if (!effectivePaymentMethod) return
    const items = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([variantId, qty]) => ({
        variantId,
        qty,
        ...(itemNotes[variantId]?.trim()
          ? { note: itemNotes[variantId].trim().slice(0, 240) }
          : {}),
      }))

    const noteParts: string[] = []
    if (note.trim()) noteParts.push(note.trim())
    if (effectivePayway.allowDeposits && useDeposit) {
      noteParts.push(
        `Deposit: ${depositPercent}% (${formatMoney(depositDueMinor, store.currency)})`
      )
    }
    const combinedNote = noteParts.join(" | ").slice(0, 500) || undefined

    const quoteExpectation: DeliveryQuoteExpectation = {
      quoteVersion: pricing.deliveryQuote.quoteVersion,
      rateId: pricing.deliveryQuote.rateId,
      rateVersion: pricing.deliveryQuote.rateVersion,
      zoneId: pricing.deliveryQuote.zoneId,
      fulfillmentMode: pricing.deliveryQuote.fulfillmentMode,
      feeCollectionMode: pricing.deliveryQuote.feeCollectionMode,
      currency: pricing.deliveryQuote.orderCurrency,
      chargedFeeMinor: pricing.deliveryQuote.chargedFeeMinor,
      courierPayableFeeMinor: pricing.deliveryQuote.courierPayableFeeMinor,
    }

    const resolvedPostToken = resolveInitialPostToken(store.slug, postToken)
    submittingRef.current = true
    setSubmitting(true)
    try {
      const result = await createOrderMutation.mutate({
        slug: store.slug,
        initData: tg.initData,
        payload: {
          items,
          ...(resolvedPostToken ? { postToken: resolvedPostToken } : {}),
          ...(hydratedLiveDraftId ? { draftId: hydratedLiveDraftId } : {}),
          paymentMethod: effectivePaymentMethod,
          qrAccountId:
            effectivePaymentMethod === "khqr_direct" && selectedQrAccountId
              ? selectedQrAccountId
              : undefined,
          fulfillmentMode: effectiveFulfillmentMode,
          deliveryProviderId:
            effectiveFulfillmentMode === "delivery" && selectedRate
              ? selectedRate.providerId
              : undefined,
          deliveryRateId:
            effectiveFulfillmentMode === "delivery" && selectedRate
              ? selectedRate.rateId
              : undefined,
          deliveryZoneId:
            effectiveFulfillmentMode === "delivery" &&
            selectedZone?.isPersistedUuid
              ? selectedZone.id
              : undefined,
          deliveryQuote: quoteExpectation,
          phone: phone.trim() || undefined,
          address:
            effectiveFulfillmentMode === "pickup"
              ? "Store pickup"
              : address.trim() || undefined,
          deliveryLocation:
            effectiveFulfillmentMode === "delivery"
              ? (deliveryLocation ?? undefined)
              : undefined,
          note: combinedNote,
        },
      })
      if (!result.ok) {
        triggerHaptic("warning")
        void refreshStorefront()
        toast.warning(result.message)
        return
      }
      setActiveOrder(result.data)
      setCart({})
      setUseDeposit(false)
      setCheckoutOpen(false)
      selectTab("order")
      triggerHaptic("success")
      toast.success(`Order ${result.data.orderNumber} created`)
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const handleWaiterDraftHandoff = async () => {
    if (savingDraft || cartSummary.count === 0) return
    const items = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([variantId, qty]) => ({
        variantId,
        qty,
        ...(itemNotes[variantId]?.trim()
          ? { note: itemNotes[variantId].trim().slice(0, 240) }
          : {}),
      }))
    if (items.length === 0) return
    const resolvedPostToken = resolveInitialPostToken(store.slug, postToken)
    setSavingDraft(true)
    try {
      const res = await saveStorefrontDraft(store.slug, tg.initData, {
        items,
        ...(resolvedPostToken ? { postToken: resolvedPostToken } : {}),
      })
      if (!res.ok) {
        triggerHaptic("warning")
        void refreshStorefront()
        toast.warning(res.message)
        return
      }
      triggerHaptic("success")
      if (!closeTelegramWebApp()) {
        toast.success(
          "Draft saved. Return to your Telegram chat to complete checkout."
        )
      }
    } finally {
      setSavingDraft(false)
    }
  }

  useTelegramBackButton(
    clearCartOpen && !clearingCart,
    () => setClearCartOpen(false),
    tg.inTelegram
  )

  const handleClearCart = async () => {
    if (clearingCart) return
    // The bot chat keeps its own copy, which would load again on reopen.
    if (useChatWaiterHandoff) {
      setClearingCart(true)
      // The call itself rejects when the phone is offline.
      const res = await clearStorefrontDraft(store.slug, tg.initData).catch(
        () => ({
          ok: false as const,
          message: "Could not clear your cart. Check your connection.",
        })
      )
      setClearingCart(false)
      if (!res.ok) {
        triggerHaptic("warning")
        toast.warning(res.message)
        return
      }
    }
    cartClearedRef.current = true
    setCart({})
    setItemNotes({})
    setClearCartOpen(false)
    triggerHaptic("success")
  }

  const handleCheckPayment = async () => {
    if (!activeOrder || orderActionRef.current) return
    orderActionRef.current = true
    setOrderAction("check")
    try {
      const result = await checkOrderPaymentMutation.mutate({
        slug: store.slug,
        initData: tg.initData,
        orderId: activeOrder.id,
      })
      if (!result.ok) {
        triggerHaptic("warning")
        toast.warning(result.message)
        return
      }
      setActiveOrder(result.data)
      triggerHaptic("success")
      toast.success(
        `Order status: ${formatOrderStatusLabel(result.data.status)}`
      )
    } finally {
      orderActionRef.current = false
      setOrderAction(null)
    }
  }

  const handleCancelOrder = async () => {
    if (!activeOrder || orderActionRef.current) return
    orderActionRef.current = true
    setOrderAction("cancel")
    try {
      const result = await cancelOrderMutation.mutate({
        slug: store.slug,
        initData: tg.initData,
        orderId: activeOrder.id,
      })
      if (!result.ok) {
        triggerHaptic("warning")
        toast.warning(result.message)
        return
      }
      setActiveOrder(null)
      triggerHaptic("warning")
      toast.warning(`Order ${result.data.orderNumber} cancelled`)
    } finally {
      orderActionRef.current = false
      setOrderAction(null)
    }
  }

  const handleUploadOrderSlip = async (input: {
    imageBase64: string
    contentType: "image/png" | "image/jpeg" | "image/webp"
    transactionRef?: string
    senderBankName?: string
  }) => {
    if (!activeOrder || orderActionRef.current) return
    orderActionRef.current = true
    setOrderAction("slip")
    try {
      const result = await uploadOrderSlipMutation.mutate({
        slug: store.slug,
        initData: tg.initData,
        orderId: activeOrder.id,
        payload: input,
      })
      if (!result.ok) {
        triggerHaptic("warning")
        toast.warning(result.message)
        return
      }
      setActiveOrder(result.data)
      triggerHaptic("success")
      toast.success("Transfer slip submitted for store verification")
    } finally {
      orderActionRef.current = false
      setOrderAction(null)
    }
  }

  const detailProduct = detailProductId
    ? (products.find((item) => item.id === detailProductId) ?? null)
    : null

  const activeCategoryLabel =
    activeCategory === "all"
      ? undefined
      : categories.find((category) => category.id === activeCategory)?.name

  const showFloatingCartBar =
    cartSummary.items.length > 0 &&
    (activeTab === "shop" || activeTab === "cart")
  const [lastDockLabel, setLastDockLabel] = React.useState("")
  const currentDockLabel =
    activeTab === "shop"
      ? `View cart (${cartSummary.count}) · ${formatMoney(cartSummary.subtotalMinor, store.currency)}`
      : useChatWaiterHandoff
        ? `Continue to checkout · ${formatMoney(cartSummary.subtotalMinor, store.currency)}`
        : `Checkout · ${formatMoney(cartSummary.totalMinor, store.currency)}`
  if (showFloatingCartBar && currentDockLabel !== lastDockLabel) {
    setLastDockLabel(currentDockLabel)
  }

  const deliveryQuote = pricing.deliveryQuote
  const deliveryFeeLabel =
    deliveryQuote.feeCollectionMode === "pay_to_courier" &&
    deliveryQuote.courierPayableFeeMinor > 0 ? (
      `${formatMoney(deliveryQuote.courierPayableFeeMinor, store.currency)} to courier`
    ) : cartSummary.deliveryFeeMinor === 0 &&
      (effectiveFulfillmentMode === "pickup" ||
        selectedRate ||
        selectedZone) ? (
      <Chip variant="caption" color="lime">
        Free
      </Chip>
    ) : (
      formatMoney(cartSummary.deliveryFeeMinor, store.currency)
    )

  const browseCatalog = (
    <Button
      variant="secondary"
      onClick={() => {
        triggerHaptic("selection")
        selectTab("shop")
      }}
    >
      Browse catalog
    </Button>
  )

  return (
    <TelegramAppShell
      accent={ui.accentPreset}
      className={cx(
        "overflow-x-clip",
        showFloatingCartBar
          ? "pb-[calc(9rem+var(--tma-safe-bottom))]"
          : "pb-[calc(5rem+var(--tma-safe-bottom))]"
      )}
    >
      <StepSwap
        activeKey={activeTab}
        direction={tabDirection}
        variant="step"
        className="flex flex-1 flex-col"
      >
        {activeTab === "shop" ? (
          <>
            <StorefrontHeader
              store={store}
              startBotUrl={startBotUrl}
              initData={tg.initData}
              categories={categories}
              activeCategory={activeCategory}
              onCategoryChange={setActiveCategory}
              search={search}
              onSearchChange={setSearch}
            />
            <main>
              <ProductCatalog
                key={`${activeCategory}:${ui.productLayout}`}
                products={visibleProducts}
                currency={store.currency}
                productLayout={ui.productLayout}
                cart={cart}
                activeCategoryLabel={activeCategoryLabel}
                hasActiveFilters={
                  activeCategory !== "all" || search.trim().length > 0
                }
                onResetFilters={() => {
                  setActiveCategory("all")
                  setSearch("")
                }}
                onSelectProduct={(productId, variantId) => {
                  setDetailProductId(productId)
                  setDetailVariantId(variantId)
                  setDetailImageIdx(0)
                }}
                onUpdateCart={updateCart}
              />
            </main>
          </>
        ) : (
          <main className="flex flex-1 flex-col gap-5 px-4 pt-4">
            {activeTab === "cart" ? (
              <header className="flex min-h-9 items-center justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 whitespace-nowrap">
                  <h1 className="text-title-1-medium text-text-primary">
                    Your cart
                  </h1>
                  {cartSummary.count > 0 ? (
                    <span className="text-body-regular text-text-secondary tabular-nums">
                      {`${cartSummary.count} ${cartSummary.count === 1 ? "item" : "items"}`}
                    </span>
                  ) : null}
                </div>
                {cartSummary.count > 0 ? (
                  <Button
                    variant="ghost"
                    leadingIcon={RiDeleteBinLine}
                    className="-me-2 shrink-0"
                    disabled={savingDraft}
                    onClick={() => {
                      triggerHaptic("light")
                      setClearCartOpen(true)
                    }}
                  >
                    Clear cart
                  </Button>
                ) : null}
              </header>
            ) : (
              <header className="flex items-baseline justify-between gap-3">
                <h1 className="text-title-1-medium text-text-primary">
                  Order status
                </h1>
                <span className="text-body-regular text-text-secondary tabular-nums select-text">
                  {activeOrder?.orderNumber}
                </span>
              </header>
            )}

            {activeTab === "order" ? (
              activeOrder ? (
                <ActiveOrderSection
                  activeOrder={activeOrder}
                  orderAction={orderAction}
                  onCheckPayment={() => void handleCheckPayment()}
                  onCancelOrder={() => void handleCancelOrder()}
                  onUploadSlip={handleUploadOrderSlip}
                />
              ) : (
                <EmptyState
                  size="page"
                  figure="no-files"
                  title="No active order"
                  description="Your KHQR payment status and receipt appear here after checkout."
                  actions={browseCatalog}
                />
              )
            ) : (
              <StepSwap
                activeKey={cartSummary.items.length === 0 ? "empty" : "items"}
                variant="view"
              >
                {cartSummary.items.length === 0 ? (
                  <EmptyState
                    size="page"
                    figure="no-files"
                    title="Your cart is empty"
                    description="Add items from the catalog to place an order."
                    actions={browseCatalog}
                  />
                ) : (
                  <div className="flex flex-col gap-5">
                    <CartProductSections
                      items={cartSummary.items}
                      products={products}
                      currency={store.currency}
                      onUpdateCart={updateCart}
                      onSwitchVariant={switchCartVariant}
                    />
                    <ShopSection title="Summary">
                      <ShopRow
                        label="Subtotal"
                        value={formatMoney(
                          cartSummary.subtotalMinor,
                          store.currency
                        )}
                      />
                      <ShopRow
                        label="Delivery fee"
                        hint={
                          effectiveFulfillmentMode === "pickup"
                            ? "Store pickup"
                            : selectedRate
                              ? `${selectedRate.providerName} — ${selectedRate.name}`
                              : selectedZone?.name
                        }
                        value={deliveryFeeLabel}
                      />
                      <ShopRow
                        strong
                        label="Total"
                        value={formatMoney(
                          cartSummary.totalMinor,
                          store.currency
                        )}
                      />
                    </ShopSection>
                  </div>
                )}
              </StepSwap>
            )}
          </main>
        )}
      </StepSwap>

      <ShopDock>
        <div
          aria-hidden={!showFloatingCartBar || undefined}
          inert={!showFloatingCartBar || undefined}
          className={cx(
            "grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity",
            showFloatingCartBar
              ? "grid-rows-[1fr] opacity-100"
              : "pointer-events-none grid-rows-[0fr] opacity-0"
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="px-4 pt-3">
              {activeTab === "shop" ? (
                <Button
                  className="h-11 w-full tabular-nums"
                  onClick={() => {
                    triggerHaptic("light")
                    selectTab("cart")
                  }}
                >
                  {showFloatingCartBar ? currentDockLabel : lastDockLabel}
                </Button>
              ) : (
                <LoadingButton
                  className="h-11 w-full tabular-nums"
                  isLoading={savingDraft}
                  onClick={() => {
                    triggerHaptic("light")
                    if (useChatWaiterHandoff) {
                      void handleWaiterDraftHandoff()
                    } else {
                      setCheckoutOpen(true)
                    }
                  }}
                >
                  {showFloatingCartBar ? currentDockLabel : lastDockLabel}
                </LoadingButton>
              )}
            </div>
          </div>
        </div>
        <ShopTabs
          active={activeTab}
          cartCount={cartSummary.count}
          hasOrder={Boolean(activeOrder)}
          onSelect={selectTab}
        />
      </ShopDock>

      <ProductDetailModal
        product={detailProduct}
        variantId={detailVariantId}
        imageIdx={detailImageIdx}
        currency={store.currency}
        inTelegram={tg.inTelegram}
        cart={cart}
        cartCount={cartSummary.count}
        cartTotalMinor={cartSummary.totalMinor}
        cartSubtotalMinor={cartSummary.subtotalMinor}
        onClose={() => {
          setDetailProductId(null)
          setDetailVariantId(null)
          setDetailImageIdx(0)
        }}
        onViewCart={() => {
          setDetailProductId(null)
          setDetailVariantId(null)
          setDetailImageIdx(0)
          selectTab("cart")
        }}
        onCheckout={() => {
          setDetailProductId(null)
          setDetailVariantId(null)
          setDetailImageIdx(0)
          setCheckoutOpen(true)
        }}
        onSelectVariant={setDetailVariantId}
        onSelectImage={setDetailImageIdx}
        onUpdateCart={updateCart}
        itemNote={detailVariantId ? (itemNotes[detailVariantId] ?? "") : ""}
        onItemNoteChange={(vid, nextNote) =>
          setItemNotes((prev) => ({ ...prev, [vid]: nextNote }))
        }
      />

      <ConfirmModal
        isOpen={clearCartOpen}
        onOpenChange={setClearCartOpen}
        variant="danger"
        icon={RiDeleteBinLine}
        title="Clear your cart?"
        description="This removes every item from your cart. You can't undo it."
        cancelLabel="Keep items"
        confirmLabel="Clear cart"
        isLoading={clearingCart}
        onConfirm={() => void handleClearCart()}
      />

      <CheckoutModal
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        store={store}
        payway={effectivePayway}
        inTelegram={tg.inTelegram}
        initData={tg.initData}
        startBotUrl={startBotUrl}
        carriesCart={continueInTelegram?.carriesCart ?? false}
        cartSummary={cartSummary}
        fulfillmentMode={effectiveFulfillmentMode}
        pickupEnabled={pickupEnabled}
        pickupInstructions={pickupInstructions}
        onFulfillmentModeChange={setFulfillmentMode}
        deliveryRates={deliveryRateOptions}
        selectedRateId={selectedRate?.rateId ?? ""}
        onSelectRateId={setSelectedRateId}
        deliveryZones={deliveryZoneOptions}
        selectedZoneId={selectedZone?.id ?? ""}
        onSelectZoneId={setSelectedZoneId}
        courierPayableFeeMinor={pricing.deliveryQuote.courierPayableFeeMinor}
        freeShippingThresholdMinor={
          pricing.deliveryQuote.freeShippingThresholdMinor
        }
        freeShippingRemainingMinor={pricing.freeShippingRemainingMinor}
        paymentMethods={paymentMethods}
        selectedRateSupportsCod={selectedRateSupportsCod}
        khrEquivalentMinor={pricing.khrEquivalentMinor}
        paymentMethod={effectivePaymentMethod}
        onPaymentMethodChange={setPaymentMethod}
        qrAccounts={storeQrAccounts}
        selectedQrAccountId={selectedQrAccountId}
        onSelectQrAccountId={setChosenQrAccountId}
        useDeposit={useDeposit}
        onUseDepositChange={setUseDeposit}
        depositPercent={depositPercent}
        depositDueMinor={depositDueMinor}
        remainingBalanceMinor={remainingBalanceMinor}
        wallet={wallet}
        walletLoading={walletLoading}
        walletError={walletError}
        onRetryWallet={() => void walletQuery.refetch()}
        phone={phone}
        onPhoneChange={setPhone}
        address={address}
        onAddressChange={setAddress}
        deliveryLocation={deliveryLocation}
        onDeliveryLocationChange={handleDeliveryLocationChange}
        showCommuneField={hasCommuneScopedZones}
        note={note}
        onNoteChange={setNote}
        submitting={submitting}
        onSubmit={(event) => void handleCheckoutSubmit(event)}
      />
    </TelegramAppShell>
  )
}
