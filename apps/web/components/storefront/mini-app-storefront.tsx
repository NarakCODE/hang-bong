"use client"

import * as React from "react"
import { DEFAULT_USD_TO_KHR_RATE } from "@hangbong/contracts"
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
  AlertTriangleIcon,
  CheckIcon,
  ReceiptTextIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
} from "lucide-react"

import { ActiveOrderSection } from "@/components/storefront/active-order-section"
import { CartProductSections } from "@/components/storefront/cart-product-sections"
import {
  CheckoutModal,
  type AbaPaywaySubOption,
  type StorefrontDeliveryZoneOption,
} from "@/components/storefront/checkout-modal"
import { ProductCatalog } from "@/components/storefront/product-catalog"
import {
  ProductDetailModal,
  resolveProductPreviewExtras,
  type VariantModifierSelection,
} from "@/components/storefront/product-detail-modal"
import { StorefrontHeader } from "@/components/storefront/storefront-header"
import {
  triggerHaptic,
  useTelegramWebApp,
} from "@/components/storefront/telegram-webapp"
import type { OrderRecord } from "@/lib/api/schemas"
import {
  cancelStorefrontOrder,
  checkStorefrontOrderPayment,
  createStorefrontOrder,
  getStorefrontWallet,
  staticTopupStorefrontWallet,
  type PublicStorefrontData,
  type StorefrontPaymentMethod,
  type StorefrontPaywayConfig,
  type WalletSummary,
} from "@/lib/api/storefront"
import { formatMoney, getStoreLogoUrl } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import {
  calculateOrderPricing,
  type PromotionRule,
} from "@/lib/static-mvp-helpers"
import {
  buildVariantLookup,
  computeNextCartState,
  computeSwitchedVariantCartState,
  filterStorefrontProducts,
  type CartSummary,
  type CartSummaryItem,
} from "@/lib/storefront-helpers"
import { cn } from "@/lib/utils"

type StorefrontTab = "shop" | "cart" | "order"

interface StorefrontSnackbarState {
  id: number
  tone: "success" | "warning"
  message: string
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const DEFAULT_STOREFRONT_PROMOTIONS: readonly PromotionRule[] = [
  {
    id: "sf_promo_welcome10",
    code: "WELCOME10",
    name: "Welcome 10% off first order",
    type: "percent",
    discountValue: 1000,
    minSpendMinor: 1000,
    maxDiscountMinor: 500,
    usageLimit: 200,
    usageCount: 38,
    perCustomerLimit: 1,
    targetCategoryIds: [],
    targetProductIds: [],
    startsAt: "2026-01-01T00:00:00.000Z",
    endsAt: null,
    active: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "sf_promo_pp2off",
    code: "PP2OFF",
    name: "$2 voucher for Phnom Penh orders",
    type: "fixed",
    discountValue: 200,
    minSpendMinor: 1500,
    maxDiscountMinor: null,
    usageLimit: 100,
    usageCount: 24,
    perCustomerLimit: 2,
    targetCategoryIds: [],
    targetProductIds: [],
    startsAt: "2026-01-01T00:00:00.000Z",
    endsAt: null,
    active: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "sf_promo_bundle3",
    code: null,
    name: "Buy 3+ items bundle ($3 off)",
    type: "bundle",
    discountValue: 300,
    minSpendMinor: 1500,
    maxDiscountMinor: null,
    usageLimit: null,
    usageCount: 14,
    perCustomerLimit: null,
    bundleMinQty: 3,
    targetCategoryIds: [],
    targetProductIds: [],
    startsAt: "2026-01-01T00:00:00.000Z",
    endsAt: null,
    active: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
]

function buildFallbackDeliveryZones(
  currency: "USD" | "KHR",
  baseDeliveryFeeMinor: number
): StorefrontDeliveryZoneOption[] {
  const isKhr = currency === "KHR"
  const innerFee =
    baseDeliveryFeeMinor > 0 ? baseDeliveryFeeMinor : isKhr ? 6000 : 150
  return [
    {
      id: "preview-pp-central",
      name: "Phnom Penh central",
      nameKm: "ភ្នំពេញកណ្តាល",
      feeMinor: innerFee,
      freeShippingThresholdMinor: isKhr ? 100_000 : 2500,
      isPersistedUuid: false,
    },
    {
      id: "preview-pp-outer",
      name: "Phnom Penh outer districts",
      nameKm: "ជាយក្រុងភ្នំពេញ",
      feeMinor: isKhr ? 10_000 : 250,
      freeShippingThresholdMinor: isKhr ? 160_000 : 4000,
      isPersistedUuid: false,
    },
    {
      id: "preview-provincial",
      name: "Provincial express",
      nameKm: "តាមខេត្ត",
      feeMinor: isKhr ? 12_000 : 300,
      freeShippingThresholdMinor: isKhr ? 200_000 : 5000,
      isPersistedUuid: false,
    },
  ]
}

function resolveInitialPaymentMethod(
  walletEnabled: boolean,
  payway: StorefrontPaywayConfig
): StorefrontPaymentMethod {
  const methods = new Set(payway.enabledMethods)
  if (methods.has("khqr") || methods.has("abapay") || methods.has("cards")) {
    return "aba_payway"
  }
  if (walletEnabled && methods.has("wallet")) {
    return "wallet"
  }
  if (methods.has("cod")) {
    return "cod"
  }
  return "khqr_direct"
}

function resolveInitialAbaSubOption(
  payway: StorefrontPaywayConfig
): AbaPaywaySubOption {
  const methods = new Set(payway.enabledMethods)
  if (methods.has("khqr")) return "abapay_khqr"
  if (methods.has("abapay")) return "abapay_deeplink"
  return "cards"
}

function subscribeNoop(): () => void {
  return () => {}
}

function readStoredPromotionsSnapshot(
  storeId: string,
  cacheRef: React.MutableRefObject<{
    raw: string | null
    value: readonly PromotionRule[]
  }>
): readonly PromotionRule[] {
  if (typeof window === "undefined") return DEFAULT_STOREFRONT_PROMOTIONS
  try {
    const raw = window.localStorage.getItem(`hb_static_mvp_v1_${storeId}`)
    if (raw === cacheRef.current.raw) return cacheRef.current.value
    if (!raw) {
      cacheRef.current = { raw: null, value: DEFAULT_STOREFRONT_PROMOTIONS }
      return DEFAULT_STOREFRONT_PROMOTIONS
    }
    const parsed = JSON.parse(raw) as { promotions?: PromotionRule[] }
    const nextValue =
      Array.isArray(parsed.promotions) && parsed.promotions.length > 0
        ? parsed.promotions
        : DEFAULT_STOREFRONT_PROMOTIONS
    cacheRef.current = { raw, value: nextValue }
    return nextValue
  } catch {
    return DEFAULT_STOREFRONT_PROMOTIONS
  }
}

export function MiniAppStorefront({ data }: { data: PublicStorefrontData }) {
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
        ? ["khqr", "abapay", "cards", "cod", "wallet"]
        : ["khqr", "abapay", "cards", "cod"],
      usdToKhrRate: DEFAULT_USD_TO_KHR_RATE,
      allowDeposits: true,
      defaultDepositPercent: 30,
    }
  }, [data.payway, store.walletEnabled])

  const deliveryZoneOptions = React.useMemo<StorefrontDeliveryZoneOption[]>(() => {
    const activeApiZones = (data.deliveryZones ?? [])
      .filter((zone) => zone.active)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((zone) => ({
        id: zone.id,
        name: zone.name,
        nameKm: zone.nameKm,
        feeMinor: zone.feeMinor,
        freeShippingThresholdMinor: zone.freeShippingThresholdMinor,
        isPersistedUuid: UUID_RE.test(zone.id),
      }))
    if (activeApiZones.length > 0) return activeApiZones
    return buildFallbackDeliveryZones(store.currency, store.deliveryFeeMinor)
  }, [data.deliveryZones, store.currency, store.deliveryFeeMinor])

  const tg = useTelegramWebApp()

  const [activeTab, setActiveTab] = React.useState<StorefrontTab>("shop")
  const [activeCategory, setActiveCategory] = React.useState<string>("all")
  const [search, setSearch] = React.useState("")
  const [cart, setCart] = React.useState<Record<string, number>>({})
  const [modifierSelectionByVariant, setModifierSelectionByVariant] =
    React.useState<Record<string, VariantModifierSelection>>({})
  const [backInStockAlerts, setBackInStockAlerts] = React.useState<
    Record<string, boolean>
  >({})
  const [detailProductId, setDetailProductId] = React.useState<string | null>(
    null
  )
  const [detailVariantId, setDetailVariantId] = React.useState<string | null>(
    null
  )
  const [detailImageIdx, setDetailImageIdx] = React.useState(0)
  const [checkoutOpen, setCheckoutOpen] = React.useState(false)
  const [selectedZoneId, setSelectedZoneId] = React.useState<string>(
    () => deliveryZoneOptions[0]?.id ?? ""
  )
  const [promoInput, setPromoInput] = React.useState("")
  const [appliedPromoCode, setAppliedPromoCode] = React.useState<string | null>(
    null
  )
  const storedPromotionsCacheRef = React.useRef<{
    raw: string | null
    value: readonly PromotionRule[]
  }>({ raw: null, value: DEFAULT_STOREFRONT_PROMOTIONS })
  const storePromotions = React.useSyncExternalStore(
    subscribeNoop,
    () =>
      readStoredPromotionsSnapshot(store.id, storedPromotionsCacheRef),
    () => DEFAULT_STOREFRONT_PROMOTIONS
  )
  const [paymentMethod, setPaymentMethod] =
    React.useState<StorefrontPaymentMethod>(() =>
      resolveInitialPaymentMethod(store.walletEnabled, effectivePayway)
    )
  const [abaSubOption, setAbaSubOption] = React.useState<AbaPaywaySubOption>(
    () => resolveInitialAbaSubOption(effectivePayway)
  )
  const [useDeposit, setUseDeposit] = React.useState(false)
  const [wallet, setWallet] = React.useState<WalletSummary | null>(null)
  const [walletLoading, setWalletLoading] = React.useState(false)
  const [walletError, setWalletError] = React.useState<string | null>(null)
  const [toppingUpAmount, setToppingUpAmount] = React.useState<number | null>(
    null
  )
  const [phone, setPhone] = React.useState("")
  const [address, setAddress] = React.useState("")
  const [note, setNote] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)
  const [activeOrder, setActiveOrder] = React.useState<OrderRecord | null>(null)
  const [orderAction, setOrderAction] = React.useState<
    "check" | "cancel" | null
  >(null)
  const [snackbar, setSnackbar] =
    React.useState<StorefrontSnackbarState | null>(null)

  const walletReqIdRef = React.useRef(0)
  const toppingUpRef = React.useRef(false)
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

  const productById = React.useMemo(() => {
    const map = new Map(products.map((product) => [product.id, product]))
    return map
  }, [products])

  const visibleProducts = React.useMemo(
    () =>
      filterStorefrontProducts(products, {
        activeCategory,
        search,
        outOfStockBehavior: ui.outOfStockBehavior,
      }),
    [activeCategory, products, search, ui.outOfStockBehavior]
  )

  const selectedZone =
    deliveryZoneOptions.find((zone) => zone.id === selectedZoneId) ??
    deliveryZoneOptions[0] ??
    null

  const pricing = React.useMemo(() => {
    const lines = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([variantId, quantity]) => {
        const info = variantLookup.get(variantId)
        if (!info) return null
        const product = productById.get(info.productId)
        const extras = product
          ? resolveProductPreviewExtras(product, store.currency)
          : null
        const priceTiers = extras?.priceTiersByVariantId[variantId]
        const modSelection = modifierSelectionByVariant[variantId]
        return {
          variantId,
          productId: info.productId,
          quantity,
          baseUnitPriceMinor: info.priceMinor,
          priceTiers,
          selectedModifierDeltaMinor: modSelection?.deltaMinor ?? 0,
        }
      })
      .filter((line): line is NonNullable<typeof line> => line !== null)

    if (lines.length === 0) {
      return {
        lines: [],
        subtotalMinor: 0,
        discountMinor: 0,
        appliedPromotion: null,
        promoError: null,
        deliveryFeeMinor: 0,
        freeShippingRemainingMinor:
          selectedZone?.freeShippingThresholdMinor ?? null,
        totalMinor: 0,
        exchangeRateKhr: effectivePayway.usdToKhrRate,
        khrEquivalentMinor: 0,
      }
    }

    return calculateOrderPricing({
      lines,
      promotions: storePromotions,
      promoCode: appliedPromoCode,
      deliveryZone: selectedZone
        ? {
            feeMinor: selectedZone.feeMinor,
            freeShippingThresholdMinor: selectedZone.freeShippingThresholdMinor,
          }
        : null,
      fallbackDeliveryFeeMinor: store.deliveryFeeMinor,
      usdToKhrRate: effectivePayway.usdToKhrRate,
    })
  }, [
    appliedPromoCode,
    cart,
    effectivePayway.usdToKhrRate,
    modifierSelectionByVariant,
    productById,
    selectedZone,
    store.currency,
    store.deliveryFeeMinor,
    storePromotions,
    variantLookup,
  ])

  const cartSummary = React.useMemo<CartSummary>(() => {
    const items: CartSummaryItem[] = []
    let count = 0
    for (const line of pricing.lines) {
      const info = variantLookup.get(line.variantId)
      if (!info) continue
      const modSummary = modifierSelectionByVariant[line.variantId]?.summary
      count += line.quantity
      items.push({
        ...info,
        variantTitle: modSummary
          ? `${info.variantTitle} · ${modSummary}`
          : info.variantTitle,
        priceMinor: line.effectiveUnitPriceMinor,
        variantId: line.variantId,
        qty: line.quantity,
        lineTotalMinor: line.lineTotalMinor,
      })
    }
    return {
      count,
      subtotalMinor: pricing.subtotalMinor,
      deliveryFeeMinor: pricing.deliveryFeeMinor,
      totalMinor: pricing.totalMinor,
      items,
    }
  }, [modifierSelectionByVariant, pricing, variantLookup])

  const depositPercent = effectivePayway.defaultDepositPercent
  const depositDueMinor = Math.round(
    (pricing.totalMinor * depositPercent) / 100
  )
  const remainingBalanceMinor = Math.max(
    0,
    pricing.totalMinor - depositDueMinor
  )

  const appliedPromotionLabel = pricing.appliedPromotion
    ? pricing.appliedPromotion.code
      ? `${pricing.appliedPromotion.code} · ${pricing.appliedPromotion.name}`
      : pricing.appliedPromotion.name
    : null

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

  const handleCheckoutCartChange = React.useCallback(
    (variantId: string, delta: number, maxQty: number) => {
      const next = computeNextCartState(cart, variantId, delta, maxQty)
      setCart(next)
      if (Object.keys(next).length === 0 && !submittingRef.current) {
        setCheckoutOpen(false)
      }
    },
    [cart]
  )

  const handleApplyPromo = React.useCallback(() => {
    const cleaned = promoInput.trim().toUpperCase()
    if (!cleaned) return
    setPromoInput(cleaned)
    setAppliedPromoCode(cleaned)
  }, [promoInput])

  const handleClearPromo = React.useCallback(() => {
    setPromoInput("")
    setAppliedPromoCode(null)
  }, [])

  const handleModifierSelectionChange = React.useCallback(
    (variantId: string, selection: VariantModifierSelection) => {
      setModifierSelectionByVariant((prev) => ({
        ...prev,
        [variantId]: selection,
      }))
    },
    []
  )

  const handleToggleBackInStockAlert = React.useCallback(
    (variantId: string, productName: string, variantTitle: string) => {
      setBackInStockAlerts((prev) => {
        const nextEnabled = !prev[variantId]
        showSnackbar(
          "success",
          nextEnabled
            ? `Restock alert enabled for ${productName} (${variantTitle})`
            : `Restock alert turned off for ${productName}`
        )
        return {
          ...prev,
          [variantId]: nextEnabled,
        }
      })
    },
    [showSnackbar]
  )

  const fetchWallet = React.useCallback(async () => {
    if (!tg.initData || !store.walletEnabled) return
    const reqId = ++walletReqIdRef.current
    await Promise.resolve()
    if (reqId !== walletReqIdRef.current) return
    setWalletLoading(true)
    setWalletError(null)
    try {
      const res = await getStorefrontWallet(store.slug, tg.initData)
      if (reqId !== walletReqIdRef.current) return
      if (res.ok) {
        setWallet(res.data)
      } else {
        setWalletError(res.message)
      }
    } finally {
      if (reqId === walletReqIdRef.current) {
        setWalletLoading(false)
      }
    }
  }, [tg.initData, store.slug, store.walletEnabled])

  React.useEffect(() => {
    if (!checkoutOpen || !tg.initData || !store.walletEnabled) return
    void fetchWallet()
    return () => {
      walletReqIdRef.current += 1
    }
  }, [checkoutOpen, fetchWallet, tg.initData, store.walletEnabled])

  const handleStaticTopup = async (amountMinor: number) => {
    if (!tg.initData || toppingUpRef.current) return
    toppingUpRef.current = true
    setToppingUpAmount(amountMinor)
    try {
      const res = await staticTopupStorefrontWallet(
        store.slug,
        tg.initData,
        amountMinor
      )
      if (!res.ok) {
        triggerHaptic("warning")
        showSnackbar("warning", res.message)
        return
      }
      setWallet(res.data.wallet)
      setWalletError(null)
      triggerHaptic("success")
      showSnackbar("success", `Added ${res.data.amountLabel} to wallet`)
    } finally {
      toppingUpRef.current = false
      setToppingUpAmount(null)
    }
  }

  const handleCheckoutSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (submittingRef.current || toppingUpRef.current || cartSummary.count === 0)
      return
    const items = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([variantId, qty]) => ({ variantId, qty }))

    const noteParts: string[] = []
    if (note.trim()) noteParts.push(note.trim())
    if (paymentMethod === "aba_payway") {
      noteParts.push(`ABA option: ${abaSubOption}`)
    }
    if (effectivePayway.allowDeposits && useDeposit) {
      noteParts.push(
        `Deposit: ${depositPercent}% (${formatMoney(depositDueMinor, store.currency)})`
      )
    }
    if (pricing.appliedPromotion && pricing.discountMinor > 0) {
      noteParts.push(
        `Promo: ${pricing.appliedPromotion.code ?? pricing.appliedPromotion.name}`
      )
    }
    const modifierNotes = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([variantId]) => {
        const mod = modifierSelectionByVariant[variantId]?.summary
        if (!mod) return null
        const info = variantLookup.get(variantId)
        return info ? `${info.productName}: ${mod}` : mod
      })
      .filter((part): part is string => Boolean(part))
    if (modifierNotes.length > 0) {
      noteParts.push(`Options: ${modifierNotes.join("; ")}`)
    }
    const combinedNote = noteParts.join(" | ").slice(0, 500) || undefined

    submittingRef.current = true
    setSubmitting(true)
    try {
      const result = await createStorefrontOrder(store.slug, tg.initData, {
        items,
        paymentMethod,
        deliveryZoneId: selectedZone?.isPersistedUuid
          ? selectedZone.id
          : undefined,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        note: combinedNote,
      })
      if (!result.ok) {
        triggerHaptic("warning")
        showSnackbar("warning", result.message)
        return
      }
      setActiveOrder(result.data)
      setCart({})
      setAppliedPromoCode(null)
      setPromoInput("")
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

  const handleCheckPayment = async () => {
    if (!activeOrder || orderActionRef.current) return
    orderActionRef.current = true
    setOrderAction("check")
    try {
      const result = await checkStorefrontOrderPayment(
        store.slug,
        tg.initData,
        activeOrder.id
      )
      if (!result.ok) {
        triggerHaptic("warning")
        showSnackbar("warning", result.message)
        return
      }
      setActiveOrder(result.data)
      triggerHaptic("success")
      showSnackbar(
        "success",
        `Status: ${result.data.status.replace(/_/g, " ")}`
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
      const result = await cancelStorefrontOrder(
        store.slug,
        tg.initData,
        activeOrder.id
      )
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

  const detailProduct = detailProductId
    ? products.find((item) => item.id === detailProductId) ?? null
    : null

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
          activeTab === "cart" &&
            cartSummary.items.length > 0 &&
            "hangbong-tma-shell-action"
        )}
      >
        <List>
          {activeTab === "shop" ? (
            <>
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
          ) : null}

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
                    <ShoppingCartIcon aria-hidden="true" className="size-10" />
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
                    {pricing.discountMinor > 0 ? (
                      <Cell
                        Component="div"
                        readOnly
                        subtitle={appliedPromotionLabel ?? undefined}
                        after={
                          <Text className="hangbong-tma-tone-success tabular-nums">
                            -{formatMoney(pricing.discountMinor, store.currency)}
                          </Text>
                        }
                      >
                        Discount
                      </Cell>
                    ) : null}
                    <Cell
                      Component="div"
                      readOnly
                      subtitle={selectedZone?.name}
                      after={
                        cartSummary.deliveryFeeMinor === 0 && selectedZone ? (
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

        {activeTab === "cart" && cartSummary.items.length > 0 ? (
          <div className="hangbong-tma-actionbar">
            <Button
              type="button"
              mode="filled"
              size="l"
              stretched
              className="tabular-nums"
              onClick={() => {
                triggerHaptic("light")
                setCheckoutOpen(true)
              }}
            >
              Checkout · {formatMoney(cartSummary.totalMinor, store.currency)}
            </Button>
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
            <ShoppingBagIcon aria-hidden="true" className="size-7" />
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
              <ShoppingCartIcon aria-hidden="true" className="size-7" />
              {cartSummary.count > 0 ? (
                <Badge
                  type="number"
                  mode="primary"
                  className="absolute left-4 -top-1.5 m-0 min-w-6 justify-center tabular-nums"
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
              <ReceiptTextIcon aria-hidden="true" className="size-7" />
              {activeOrder ? (
                <Badge
                  type="dot"
                  mode="primary"
                  className="absolute -right-2 -top-0.5 m-0"
                />
              ) : null}
            </div>
          </Tabbar.Item>
        </Tabbar>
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
        modifierSelectionByVariant={modifierSelectionByVariant}
        onModifierSelectionChange={handleModifierSelectionChange}
        backInStockAlerts={backInStockAlerts}
        onToggleBackInStockAlert={handleToggleBackInStockAlert}
        onClose={() => {
          setDetailProductId(null)
          setDetailVariantId(null)
          setDetailImageIdx(0)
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
      />

      <CheckoutModal
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        store={store}
        payway={effectivePayway}
        products={products}
        platform={tg.platform}
        inTelegram={tg.inTelegram}
        initData={tg.initData}
        startBotUrl={startBotUrl}
        cartSummary={cartSummary}
        deliveryZones={deliveryZoneOptions}
        selectedZoneId={selectedZone?.id ?? ""}
        onSelectZoneId={setSelectedZoneId}
        freeShippingRemainingMinor={pricing.freeShippingRemainingMinor}
        promoInput={promoInput}
        onPromoInputChange={setPromoInput}
        appliedPromoCode={appliedPromoCode}
        onApplyPromo={handleApplyPromo}
        onClearPromo={handleClearPromo}
        promoError={pricing.promoError}
        appliedPromotionLabel={appliedPromotionLabel}
        discountMinor={pricing.discountMinor}
        khrEquivalentMinor={pricing.khrEquivalentMinor}
        paymentMethod={paymentMethod}
        onPaymentMethodChange={setPaymentMethod}
        abaSubOption={abaSubOption}
        onAbaSubOptionChange={setAbaSubOption}
        useDeposit={useDeposit}
        onUseDepositChange={setUseDeposit}
        depositPercent={depositPercent}
        depositDueMinor={depositDueMinor}
        remainingBalanceMinor={remainingBalanceMinor}
        wallet={wallet}
        walletLoading={walletLoading}
        walletError={walletError}
        onRetryWallet={() => void fetchWallet()}
        toppingUpAmount={toppingUpAmount}
        onStaticTopup={(amount) => void handleStaticTopup(amount)}
        phone={phone}
        onPhoneChange={setPhone}
        address={address}
        onAddressChange={setAddress}
        note={note}
        onNoteChange={setNote}
        submitting={submitting}
        onUpdateCart={handleCheckoutCartChange}
        onSwitchVariant={switchCartVariant}
        onSubmit={(event) => void handleCheckoutSubmit(event)}
      />

      {snackbar ? (
        <Snackbar
          key={snackbar.id}
          duration={3200}
          className={cn(
            "hangbong-tma-snackbar",
            activeTab === "cart" &&
              cartSummary.items.length > 0 &&
              "hangbong-tma-snackbar-action"
          )}
          before={
            snackbar.tone === "warning" ? (
              <AlertTriangleIcon
                aria-hidden="true"
                className="hangbong-tma-tone-warning size-5"
              />
            ) : (
              <CheckIcon
                aria-hidden="true"
                className="hangbong-tma-tone-success size-5"
              />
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
