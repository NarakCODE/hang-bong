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
  type AbaPaywaySubOption,
  type StorefrontDeliveryRateOption,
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
import {
  useCancelStorefrontOrder,
  useCheckStorefrontOrderPayment,
  useCreateStorefrontOrder,
  useStaticTopupStorefrontWallet,
  useStorefrontCatalog,
  useStorefrontWallet,
  useUploadStorefrontOrderSlip,
} from "@/hooks"
import type { OrderRecord } from "@/lib/api/schemas"
import type {
  PublicStorefrontData,
  StorefrontPaymentMethod,
  StorefrontPaywayConfig,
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
        ? ["khqr", "abapay", "cards", "cod", "wallet"]
        : ["khqr", "abapay", "cards", "cod"],
      usdToKhrRate: DEFAULT_USD_TO_KHR_RATE,
      allowDeposits: true,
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
  const [fulfillmentMode, setFulfillmentMode] =
    React.useState<OrderFulfillmentMode>("delivery")
  const [selectedRateId, setSelectedRateId] = React.useState<string>(() => {
    const def = deliveryRateOptions.find((r) => r.isDefault)
    return def?.rateId ?? deliveryRateOptions[0]?.rateId ?? ""
  })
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
  const [abaSubOption, setAbaSubOption] = React.useState<AbaPaywaySubOption>(
    () => resolveInitialAbaSubOption(effectivePayway)
  )
  const [useDeposit, setUseDeposit] = React.useState(false)
  const walletQuery = useStorefrontWallet(store.slug, tg.initData, {
    enabled: checkoutOpen && Boolean(tg.initData) && store.walletEnabled,
  })
  const staticTopupMutation = useStaticTopupStorefrontWallet()
  const createOrderMutation = useCreateStorefrontOrder()
  const checkOrderPaymentMutation = useCheckStorefrontOrderPayment()
  const cancelOrderMutation = useCancelStorefrontOrder()
  const uploadOrderSlipMutation = useUploadStorefrontOrderSlip()
  const wallet = walletQuery.wallet
  const walletLoading = walletQuery.loading
  const walletError = walletQuery.error
  const [toppingUpAmount, setToppingUpAmount] = React.useState<number | null>(
    null
  )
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

    const promoBase = calculateOrderPricing({
      lines,
      promotions: storePromotions,
      promoCode: appliedPromoCode,
      deliveryZone: null,
      fallbackDeliveryFeeMinor: 0,
      usdToKhrRate: effectivePayway.usdToKhrRate,
    })

    const deliveryQuote = calculateOrderDeliveryFee({
      orderCurrency: store.currency,
      subtotalMinor: promoBase.subtotalMinor,
      discountMinor: promoBase.discountMinor,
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

    const totalMinor = promoBase.subtotalMinor - promoBase.discountMinor + deliveryQuote.chargedFeeMinor
    const khrEquivalentMinor =
      store.currency === "USD"
        ? Math.round((totalMinor * effectivePayway.usdToKhrRate) / 100)
        : totalMinor

    return {
      lines: promoBase.lines,
      subtotalMinor: promoBase.subtotalMinor,
      discountMinor: promoBase.discountMinor,
      appliedPromotion: promoBase.appliedPromotion,
      promoError: promoBase.promoError,
      deliveryFeeMinor: deliveryQuote.chargedFeeMinor,
      freeShippingRemainingMinor: deliveryQuote.freeShippingRemainingMinor,
      deliveryQuote,
      totalMinor,
      exchangeRateKhr: effectivePayway.usdToKhrRate,
      khrEquivalentMinor,
    }
  }, [
    appliedPromoCode,
    cart,
    deliveryConfig,
    effectiveFulfillmentMode,
    effectivePayway.usdToKhrRate,
    modifierSelectionByVariant,
    pickupEnabled,
    productById,
    selectedRate,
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

  const handleStaticTopup = async (amountMinor: number) => {
    if (!tg.initData || toppingUpRef.current) return
    toppingUpRef.current = true
    setToppingUpAmount(amountMinor)
    try {
      const res = await staticTopupMutation.mutate({
        slug: store.slug,
        initData: tg.initData,
        amountMinor,
      })
      if (!res.ok) {
        triggerHaptic("warning")
        showSnackbar("warning", res.message)
        return
      }
      walletQuery.setWallet(res.data.wallet)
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
          paymentMethod,
          qrAccountId:
            paymentMethod === "khqr_direct" && selectedQrAccountId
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
        ) : null}

        <div className="hangbong-tma-bottom-dock">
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
                  className="tabular-nums"
                  onClick={() => {
                    triggerHaptic("light")
                    setCheckoutOpen(true)
                  }}
                >
                  Checkout · {formatMoney(cartSummary.totalMinor, store.currency)}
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
              <HugeiconsIcon icon={ShoppingBag01Icon} strokeWidth={2} aria-hidden="true" className="size-7" />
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
                <HugeiconsIcon icon={ShoppingCart01Icon} strokeWidth={2} aria-hidden="true" className="size-7" />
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
        modifierSelectionByVariant={modifierSelectionByVariant}
        onModifierSelectionChange={handleModifierSelectionChange}
        backInStockAlerts={backInStockAlerts}
        onToggleBackInStockAlert={handleToggleBackInStockAlert}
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
        selectedRateSupportsCod={
          effectiveFulfillmentMode === "pickup" ||
          !selectedRate ||
          selectedRate.supportsCod
        }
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
        qrAccounts={storeQrAccounts}
        selectedQrAccountId={selectedQrAccountId}
        onSelectQrAccountId={setSelectedQrAccountId}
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
        onRetryWallet={() => void walletQuery.refetch()}
        toppingUpAmount={toppingUpAmount}
        onStaticTopup={(amount) => void handleStaticTopup(amount)}
        phone={phone}
        onPhoneChange={setPhone}
        address={address}
        onAddressChange={setAddress}
        deliveryLocation={deliveryLocation}
        onDeliveryLocationChange={handleDeliveryLocationChange}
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
