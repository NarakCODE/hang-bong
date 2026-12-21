"use client"

import * as React from "react"
import {
  DEFAULT_USD_TO_KHR_RATE,
  calculateOrderDeliveryFee,
  type DeliveryQuoteExpectation,
  type OrderFulfillmentMode,
  type StructuredLocationInputDto,
} from "@hangbong/contracts"
import { resolveDeliveryZoneForLocation } from "@hangbong/location"
import {
  AppRoot,
  Badge,
  Button,
  Cell,
  List,
  Placeholder,
  Section,
  Snackbar,
  Tabbar,
  Text,
} from "@telegram-apps/telegram-ui"
import {
  ReceiptTextIcon
} from "lucide-react"

import { ActiveOrderSection } from "@/components/storefront/active-order-section"
import { CartProductSections } from "@/components/storefront/cart-product-sections"
import {
  CheckoutModal,
  type StorefrontDeliveryRateOption,
  type StorefrontDeliveryZoneOption,
} from "@/components/storefront/checkout-modal"
import { ProductCatalog } from "@/components/storefront/product-catalog"
import { ProductDetailModal } from "@/components/storefront/product-detail-modal"
import { StorefrontHeader } from "@/components/storefront/storefront-header"
import {
  closeTelegramWebApp,
  triggerHaptic,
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
  getActiveStorefrontDraft,
  saveStorefrontDraft,
  type PublicStorefrontData,
  type StorefrontPaymentMethod,
  type StorefrontPaywayConfig,
} from "@/lib/api/storefront"
import { formatMoney, getStoreLogoUrl } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import {
  buildVariantLookup,
  computeNextCartState,
  computeSwitchedVariantCartState,
  filterStorefrontProducts,
  formatOrderStatusLabel,
  type CartSummary,
  type CartSummaryItem,
} from "@/lib/storefront-helpers"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { AlertCircleIcon, Tick02Icon, ShoppingBag01Icon, ShoppingCart01Icon } from "@hugeicons/core-free-icons";

type StorefrontTab = "shop" | "cart" | "order"

interface StorefrontSnackbarState {
  id: number
  tone: "success" | "warning"
  message: string
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function resolveInitialPaymentMethod(
  walletEnabled: boolean,
  payway: StorefrontPaywayConfig
): StorefrontPaymentMethod {
  const methods = new Set(payway.enabledMethods)
  if (methods.has("khqr")) {
    return "khqr_direct"
  }
  if (walletEnabled && methods.has("wallet")) {
    return "wallet"
  }
  if (methods.has("cod")) {
    return "cod"
  }
  return "khqr_direct"
}

export function MiniAppStorefront({ data: initialData }: { data: PublicStorefrontData }) {
  const { data, refresh: refreshStorefront } = useStorefrontCatalog(initialData)
  const { store, categories, products } = data
  const ui = store.uiConfig
  const logoUrl = toSafeMediaUrl(store.logoUrl) || getStoreLogoUrl(store.slug)
  const botHandle = store.botUsername?.replace(/^@/, "") ?? ""
  const startBotUrl = botHandle ? `https://t.me/${botHandle}?start=shop` : null

  const effectivePayway = React.useMemo<StorefrontPaywayConfig>(() => {
    if (data.payway && data.payway.enabledMethods.length > 0) {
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

  const [activeTab, setActiveTab] = React.useState<StorefrontTab>("shop")
  const [activeCategory, setActiveCategory] = React.useState<string>("all")
  const [search, setSearch] = React.useState("")
  const [cart, setCart] = React.useState<Record<string, number>>({})
  const [itemNotes, setItemNotes] = React.useState<Record<string, string>>({})
  const [savingDraft, setSavingDraft] = React.useState(false)
  const draftHydratedRef = React.useRef(false)
  const useChatWaiterHandoff =
    store.checkoutFlowMode === "chat_waiter" && Boolean(tg.initData)
  const [detailProductId, setDetailProductId] = React.useState<string | null>(
    null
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
    React.useState<StorefrontPaymentMethod>(() =>
      resolveInitialPaymentMethod(store.walletEnabled, effectivePayway)
    )
  const storeQrAccounts = React.useMemo(
    () => data.qrAccounts ?? [],
    [data.qrAccounts]
  )
  const [selectedQrAccountId, setSelectedQrAccountId] = React.useState<string>(
    () =>
      storeQrAccounts.find(
        (qr) => qr.isDefault && qr.currency === store.currency
      )?.id ??
      storeQrAccounts[0]?.id ??
      ""
  )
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
  const [snackbar, setSnackbar] =
    React.useState<StorefrontSnackbarState | null>(null)

  const submittingRef = React.useRef(false)
  const orderActionRef = React.useRef(false)
  const snackbarSeqRef = React.useRef(0)

  const showSnackbar = React.useCallback(
    (tone: "success" | "warning", message: string) => {
      const id = ++snackbarSeqRef.current
      setSnackbar({ id, tone, message })
    },
    []
  )

  const variantLookup = React.useMemo(
    () => buildVariantLookup(products),
    [products]
  )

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
      const nextCart: Record<string, number> = {}
      const nextNotes: Record<string, string> = {}
      for (const item of res.data.items) {
        const info = variantLookup.get(item.variantId)
        if (!info || info.availableQty <= 0) continue
        nextCart[item.variantId] = Math.min(info.availableQty, item.qty)
        if (item.note?.trim()) nextNotes[item.variantId] = item.note.trim()
      }
      if (Object.keys(nextCart).length > 0) {
        setCart((prev) => (Object.keys(prev).length > 0 ? prev : nextCart))
        setItemNotes((prev) => ({ ...nextNotes, ...prev }))
        if (wantsEditDraft) setActiveTab("cart")
      }
    })
  }, [store.slug, tg.initData, useChatWaiterHandoff, variantLookup])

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
  const effectivePaymentMethod: StorefrontPaymentMethod =
    paymentMethod === "cod" && !selectedRateSupportsCod
      ? resolveInitialPaymentMethod(store.walletEnabled, {
          ...effectivePayway,
          enabledMethods: effectivePayway.enabledMethods.filter(
            (m) => m !== "cod"
          ),
        })
      : paymentMethod
  const hasCommuneScopedZones = rawZones.some(
    (zone) => (zone.coverage?.communeCodes?.length ?? 0) > 0
  )
  const selectedZone =
    selectedRate?.zoneId
      ? deliveryZoneOptions.find((z) => z.id === selectedRate.zoneId) ?? null
      : matchedZone &&
          (deliveryRateOptions.length === 0 || !selectedRate?.zoneId)
        ? deliveryZoneOptions.find((zone) => zone.id === matchedZone.zone.id) ??
          null
        : deliveryRateOptions.length === 0
          ? deliveryZoneOptions.find((zone) => zone.id === selectedZoneId) ??
            deliveryZoneOptions[0] ??
            null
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
            freeShippingThresholdMinor:
              selectedRate.freeShippingThresholdMinor,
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
            freeShippingThresholdMinor:
              selectedZone.freeShippingThresholdMinor,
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
    if (submittingRef.current || cartSummary.count === 0)
      return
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

    submittingRef.current = true
    setSubmitting(true)
    try {
      const result = await createOrderMutation.mutate({
        slug: store.slug,
        initData: tg.initData,
        payload: {
          items,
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
        showSnackbar("warning", result.message)
        return
      }
      setActiveOrder(result.data)
      setCart({})
      setUseDeposit(false)
      setCheckoutOpen(false)
      setActiveTab("order")
      triggerHaptic("success")
      showSnackbar("success", `Order ${result.data.orderNumber} created`)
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
    setSavingDraft(true)
    try {
      const res = await saveStorefrontDraft(store.slug, tg.initData, { items })
      if (!res.ok) {
        triggerHaptic("warning")
        void refreshStorefront()
        showSnackbar("warning", res.message)
        return
      }
      triggerHaptic("success")
      if (!closeTelegramWebApp()) {
        showSnackbar(
          "success",
          "Draft saved. Return to your Telegram chat to complete checkout."
        )
      }
    } finally {
      setSavingDraft(false)
    }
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
        showSnackbar("warning", result.message)
        return
      }
      setActiveOrder(result.data)
      triggerHaptic("success")
      showSnackbar(
        "success",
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
        showSnackbar("warning", result.message)
        return
      }
      setActiveOrder(null)
      triggerHaptic("warning")
      showSnackbar("warning", `Order ${result.data.orderNumber} cancelled`)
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
        showSnackbar("warning", result.message)
        return
      }
      setActiveOrder(result.data)
      triggerHaptic("success")
      showSnackbar("success", "Transfer slip submitted for store verification")
    } finally {
      orderActionRef.current = false
      setOrderAction(null)
    }
  }

  const detailProduct = detailProductId
    ? products.find((item) => item.id === detailProductId) ?? null
    : null

  const activeCategoryLabel =
    activeCategory === "all"
      ? undefined
      : categories.find((category) => category.id === activeCategory)?.name

  const showFloatingCartBar =
    cartSummary.items.length > 0 &&
    (activeTab === "shop" || activeTab === "cart")

  return (
    <AppRoot
      appearance={tg.colorScheme}
      platform={tg.platform}
      data-accent={ui.accentPreset}
      className={cn(
        "hangbong-tma",
        tg.nativeTheme && "hangbong-tma-native",
        tg.colorScheme === "dark" && "dark"
      )}
    >
      <div
        data-appearance={tg.colorScheme}
        className={cn(
          "hangbong-tma-shell mx-auto flex w-full max-w-lg flex-col",
          showFloatingCartBar && "hangbong-tma-shell-action"
        )}
      >
        {activeTab === "shop" ? (
          <div className="flex flex-col">
            <StorefrontHeader
              store={store}
              logoUrl={logoUrl}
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
          </div>
        ) : null}

        {activeTab !== "shop" ? (
          <>
            <header className="flex items-baseline justify-between gap-3 px-4 pt-3 pb-1">
              <h1 className="text-title-mini-medium text-text-primary">
                {activeTab === "cart" ? "Your cart" : "Order status"}
              </h1>
              {activeTab === "cart" && cartSummary.count > 0 ? (
                <span className="text-body-mini-medium text-text-secondary tabular-nums">
                  {cartSummary.count}{" "}
                  {cartSummary.count === 1 ? "item" : "items"}
                </span>
              ) : activeTab === "order" && activeOrder ? (
                <span className="font-mono text-body-mini-medium text-text-secondary tabular-nums">
                  {activeOrder.orderNumber}
                </span>
              ) : null}
            </header>

            <List>
            {activeTab === "cart" ? (
              <main className="flex flex-col gap-3">
                {cartSummary.items.length === 0 ? (
                  <Section>
                    <Placeholder
                      header="Your cart is empty"
                      description="Add items from the catalog to place an order."
                      action={
                        <Button
                          type="button"
                          mode="bezeled"
                          size="m"
                          onClick={() => {
                            triggerHaptic("selection")
                            setActiveTab("shop")
                          }}
                        >
                          Browse catalog
                        </Button>
                      }
                    >
                      <HugeiconsIcon icon={ShoppingCart01Icon} strokeWidth={2} aria-hidden="true" className="size-10" />
                    </Placeholder>
                  </Section>
                ) : (
                  <>
                    <CartProductSections
                      items={cartSummary.items}
                      products={products}
                      currency={store.currency}
                      onUpdateCart={updateCart}
                      onSwitchVariant={switchCartVariant}
                    />

                    <Section header="Summary">
                      <Cell
                        Component="div"
                        readOnly
                        after={
                          <Text className="tabular-nums">
                            {formatMoney(cartSummary.subtotalMinor, store.currency)}
                          </Text>
                        }
                      >
                        Subtotal
                      </Cell>
                      <Cell
                        Component="div"
                        readOnly
                        subtitle={
                          effectiveFulfillmentMode === "pickup"
                            ? "Store pickup"
                            : selectedRate
                              ? `${selectedRate.providerName} — ${selectedRate.name}`
                              : selectedZone?.name
                        }
                        after={
                          pricing.deliveryQuote.feeCollectionMode ===
                            "pay_to_courier" &&
                          pricing.deliveryQuote.courierPayableFeeMinor > 0 ? (
                            <Text className="tabular-nums">
                              {formatMoney(
                                pricing.deliveryQuote.courierPayableFeeMinor,
                                store.currency
                              )}{" "}
                              to courier
                            </Text>
                          ) : cartSummary.deliveryFeeMinor === 0 &&
                            (effectiveFulfillmentMode === "pickup" ||
                              selectedRate ||
                              selectedZone) ? (
                            <Badge
                              type="number"
                              mode="secondary"
                              className="m-0 shrink-0"
                            >
                              Free
                            </Badge>
                          ) : (
                            <Text className="tabular-nums">
                              {formatMoney(
                                cartSummary.deliveryFeeMinor,
                                store.currency
                              )}
                            </Text>
                          )
                        }
                      >
                        Delivery fee
                      </Cell>
                      <Cell
                        Component="div"
                        readOnly
                        after={
                          <Text weight="2" className="tabular-nums">
                            {formatMoney(cartSummary.totalMinor, store.currency)}
                          </Text>
                        }
                      >
                        Total
                      </Cell>
                    </Section>
                  </>
                )}
              </main>
            ) : null}

            {activeTab === "order" ? (
              <main>
                {activeOrder ? (
                  <ActiveOrderSection
                    activeOrder={activeOrder}
                    orderAction={orderAction}
                    onCheckPayment={() => void handleCheckPayment()}
                    onCancelOrder={() => void handleCancelOrder()}
                    onUploadSlip={handleUploadOrderSlip}
                  />
                ) : (
                  <Section>
                    <Placeholder
                      header="No active order"
                      description="Your KHQR payment status and receipt appear here after checkout."
                      action={
                        <Button
                          type="button"
                          mode="bezeled"
                          size="m"
                          onClick={() => {
                            triggerHaptic("selection")
                            setActiveTab("shop")
                          }}
                        >
                          Browse catalog
                        </Button>
                      }
                    >
                      <ReceiptTextIcon aria-hidden="true" className="size-10" />
                    </Placeholder>
                  </Section>
                )}
              </main>
            ) : null}
          </List>
          </>
        ) : null}

        <div className="hangbong-tma-bottom-dock">
          <div className="hangbong-tma-dock-inner">
            {showFloatingCartBar ? (
              <div className="hangbong-tma-actionbar">
                {activeTab === "shop" ? (
                  <Button
                    type="button"
                    mode="filled"
                    size="l"
                    stretched
                    className="tabular-nums"
                    onClick={() => {
                      triggerHaptic("light")
                      setActiveTab("cart")
                    }}
                  >
                    View cart ({cartSummary.count}) ·{" "}
                    {formatMoney(cartSummary.subtotalMinor, store.currency)}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    mode="filled"
                    size="l"
                    stretched
                    loading={savingDraft}
                    disabled={savingDraft}
                    className="tabular-nums"
                    onClick={() => {
                      triggerHaptic("light")
                      if (useChatWaiterHandoff) {
                        void handleWaiterDraftHandoff()
                      } else {
                        setCheckoutOpen(true)
                      }
                    }}
                  >
                    {useChatWaiterHandoff
                      ? `Continue to checkout · ${formatMoney(cartSummary.subtotalMinor, store.currency)}`
                      : `Checkout · ${formatMoney(cartSummary.totalMinor, store.currency)}`}
                  </Button>
                )}
              </div>
            ) : null}

            <Tabbar
              role="navigation"
              aria-label="Storefront navigation"
              className="hangbong-tma-tabbar"
            >
              <Tabbar.Item
                text="Shop"
                selected={activeTab === "shop"}
                aria-current={activeTab === "shop" ? "page" : undefined}
                onClick={() => {
                  triggerHaptic("selection")
                  setActiveTab("shop")
                }}
              >
                <HugeiconsIcon
                  icon={ShoppingBag01Icon}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="size-6"
                />
              </Tabbar.Item>
              <Tabbar.Item
                text="Cart"
                selected={activeTab === "cart"}
                aria-current={activeTab === "cart" ? "page" : undefined}
                onClick={() => {
                  triggerHaptic("selection")
                  setActiveTab("cart")
                }}
              >
                <div className="relative inline-flex items-center justify-center">
                  <HugeiconsIcon
                    icon={ShoppingCart01Icon}
                    strokeWidth={2}
                    aria-hidden="true"
                    className="size-6"
                  />
                  {cartSummary.count > 0 ? (
                    <Badge
                      type="number"
                      mode="primary"
                      className="absolute start-3.5 -top-1.5 m-0 min-w-5 justify-center tabular-nums"
                    >
                      {cartSummary.count}
                    </Badge>
                  ) : null}
                </div>
              </Tabbar.Item>
              <Tabbar.Item
                text="Order"
                selected={activeTab === "order"}
                aria-current={activeTab === "order" ? "page" : undefined}
                onClick={() => {
                  triggerHaptic("selection")
                  setActiveTab("order")
                }}
              >
                <div className="relative inline-flex items-center justify-center">
                  <ReceiptTextIcon aria-hidden="true" className="size-6" />
                  {activeOrder ? (
                    <Badge
                      type="dot"
                      mode="primary"
                      className="absolute -end-1.5 -top-0.5 m-0"
                    />
                  ) : null}
                </div>
              </Tabbar.Item>
            </Tabbar>
          </div>
        </div>
      </div>

      <ProductDetailModal
        product={detailProduct}
        variantId={detailVariantId}
        imageIdx={detailImageIdx}
        currency={store.currency}
        platform={tg.platform}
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
          setActiveTab("cart")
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

      <CheckoutModal
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        store={store}
        payway={effectivePayway}
        platform={tg.platform}
        inTelegram={tg.inTelegram}
        initData={tg.initData}
        startBotUrl={startBotUrl}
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
        selectedRateSupportsCod={selectedRateSupportsCod}
        khrEquivalentMinor={pricing.khrEquivalentMinor}
        paymentMethod={effectivePaymentMethod}
        onPaymentMethodChange={setPaymentMethod}
        qrAccounts={storeQrAccounts}
        selectedQrAccountId={selectedQrAccountId}
        onSelectQrAccountId={setSelectedQrAccountId}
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

      {snackbar ? (
        <Snackbar
          key={snackbar.id}
          duration={3200}
          className={cn(
            "hangbong-tma-snackbar",
            showFloatingCartBar && "hangbong-tma-snackbar-action"
          )}
          before={
            snackbar.tone === "warning" ? (
              <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden="true" className="hangbong-tma-tone-warning size-5" />
            ) : (
              <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="hangbong-tma-tone-success size-5" />
            )
          }
          onClose={() => {
            const currentId = snackbar.id
            setSnackbar((prev) => (prev?.id === currentId ? null : prev))
          }}
        >
          {snackbar.message}
        </Snackbar>
      ) : null}
    </AppRoot>
  )
}
