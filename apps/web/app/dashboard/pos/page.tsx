"use client"

import * as React from "react"
import {
  ReceiptTextIcon,
  TagIcon,
} from "lucide-react"

import { DEFAULT_USD_TO_KHR_RATE, type Currency } from "@hangbong/contracts"
import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Checkbox } from "@workspace/ui/components/ui/checkbox"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@workspace/ui/components/ui/radio-group"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/ui/sheet"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  OrderPrintDialog,
  type PrintableOrderData,
} from "@/components/pos/order-print-dialog"
import {
  formatMoney,
  type CategoryRecord,
  type ProductRecord,
} from "@/lib/hangbong-types"
import { generateQrMatrix } from "@/lib/qr-svg"
import {
  calculateOrderPricing,
  type CashierShiftRecord,
  type CrmCustomerRecord,
  type ModifierGroup,
  type PosOrderRecord,
  type PriceTier,
  type ProductCatalogExtras,
  type PromotionRule,
} from "@/lib/static-mvp-helpers"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, MinusSignIcon, Add01Icon, Delete02Icon, Alert02Icon } from "@hugeicons/core-free-icons";

const DEMO_CATEGORIES: CategoryRecord[] = [
  {
    id: "demo_cat_coffee",
    name: "Coffee & drinks",
    nameKm: "កាហ្វេ និងភេសជ្ជៈ",
    active: true,
    order: 1,
  },
  {
    id: "demo_cat_beans",
    name: "Roast beans",
    nameKm: "គ្រាប់កាហ្វេលីង",
    active: true,
    order: 2,
  },
  {
    id: "demo_cat_gear",
    name: "Brew gear",
    nameKm: "ឧបករណ៍ឆុងកាហ្វេ",
    active: true,
    order: 3,
  },
]

const DEMO_PRODUCTS: ProductRecord[] = [
  {
    id: "demo_p2",
    name: "Iced Matcha Oat Latte",
    nameKm: "ម៉ាត់ឆាទឹកដោះគោអូតទឹកកក",
    categoryId: "demo_cat_coffee",
    description: "Ceremonial Uji matcha poured over chilled oat milk.",
    active: true,
    imageLabel: "Matcha",
    variants: [
      {
        id: "demo_v2_r",
        title: "Regular 16oz",
        sku: "MTC-OAT-R",
        priceMinor: 340,
        onHand: 24,
        reserved: 0,
        lowStockThreshold: 5,
      },
      {
        id: "demo_v2",
        title: "Large 22oz",
        sku: "MTC-OAT-L",
        priceMinor: 390,
        onHand: 18,
        reserved: 0,
        lowStockThreshold: 5,
      },
    ],
  },
  {
    id: "demo_p4",
    name: "Iced Pandan Latte",
    nameKm: "កាហ្វេតើយទឹកកក",
    categoryId: "demo_cat_coffee",
    description: "House-infused pandan cream with double espresso.",
    active: true,
    imageLabel: "Pandan",
    variants: [
      {
        id: "demo_v4",
        title: "Standard 16oz",
        sku: "PDN-LAT-16",
        priceMinor: 325,
        onHand: 30,
        reserved: 0,
        lowStockThreshold: 6,
      },
    ],
  },
  {
    id: "demo_p1",
    name: "Mondulkiri Arabica Roast",
    nameKm: "កាហ្វេមណ្ឌលគិរីលីង",
    categoryId: "demo_cat_beans",
    description: "Medium roast single-origin Cambodian Arabica.",
    active: true,
    imageLabel: "Arabica",
    variants: [
      {
        id: "demo_v1",
        title: "500g Whole Bean",
        sku: "MK-ARB-500",
        priceMinor: 1200,
        onHand: 52,
        reserved: 2,
        lowStockThreshold: 8,
      },
      {
        id: "demo_v1_250",
        title: "250g Ground",
        sku: "MK-ARB-250",
        priceMinor: 680,
        onHand: 16,
        reserved: 0,
        lowStockThreshold: 6,
      },
    ],
  },
  {
    id: "demo_p3",
    name: "Ceramic Pour-Over Dripper",
    nameKm: "ពែងច្រោះកាហ្វេសេរ៉ាមិច",
    categoryId: "demo_cat_gear",
    description: "Ribbed V60 ceramic cone for clean extraction.",
    active: true,
    imageLabel: "Dripper",
    variants: [
      {
        id: "demo_v3",
        title: "Matte White",
        sku: "DRP-WHT-01",
        priceMinor: 1850,
        onHand: 4,
        reserved: 0,
        lowStockThreshold: 5,
      },
    ],
  },
]

const DEMO_MODIFIERS_BY_PRODUCT: Record<string, ModifierGroup[]> = {
  demo_p2: [
    {
      id: "mod_ice",
      name: "Ice level",
      nameKm: "កម្រិតទឹកកក",
      required: true,
      minSelect: 1,
      maxSelect: 1,
      options: [
        {
          id: "ice_normal",
          name: "Normal ice",
          nameKm: "ទឹកកកធម្មតា",
          priceDeltaMinor: 0,
          active: true,
        },
        {
          id: "ice_less",
          name: "Less ice",
          nameKm: "ទឹកកកតិច",
          priceDeltaMinor: 0,
          active: true,
        },
        {
          id: "ice_none",
          name: "No ice",
          nameKm: "គ្មានទឹកកក",
          priceDeltaMinor: 0,
          active: true,
        },
      ],
    },
    {
      id: "mod_addons",
      name: "Add-ons",
      nameKm: "បន្ថែម",
      required: false,
      minSelect: 0,
      maxSelect: 3,
      options: [
        {
          id: "add_shot",
          name: "Extra matcha shot",
          nameKm: "បន្ថែមម៉ាត់ឆា",
          priceDeltaMinor: 75,
          active: true,
        },
        {
          id: "add_oat",
          name: "Barista oat milk",
          nameKm: "ទឹកដោះគោអូត",
          priceDeltaMinor: 50,
          active: true,
        },
        {
          id: "add_jelly",
          name: "Coffee jelly",
          nameKm: "ជេលីកាហ្វេ",
          priceDeltaMinor: 60,
          active: true,
        },
      ],
    },
  ],
}

const DEMO_TIERS_BY_VARIANT: Record<string, PriceTier[]> = {
  demo_v1: [
    { id: "tier_mk_3", minQty: 3, unitPriceMinor: 1100 },
    { id: "tier_mk_6", minQty: 6, unitPriceMinor: 1000 },
  ],
}

interface CatalogTile {
  product: ProductRecord
  variantId: string
  variantTitle: string
  sku: string
  basePriceMinor: number
  availableStock: number
  lowStockThreshold: number
  modifierGroups: ModifierGroup[]
  priceTiers: PriceTier[]
}

interface PosCartLine {
  key: string
  productId: string
  variantId: string
  name: string
  variantTitle: string
  sku: string
  quantity: number
  baseUnitPriceMinor: number
  priceTiers: PriceTier[]
  modifierDeltaMinor: number
  modifierSummary: string
}

const DISPLAY_USD_TO_KHR_RATE = 4000

function formatInputAmount(minorUsd: number, currency: Currency): string {
  if (currency === "KHR") {
    return String(Math.round((minorUsd / 100) * DISPLAY_USD_TO_KHR_RATE))
  }
  return (minorUsd / 100).toFixed(2)
}

function parseInputAmount(raw: string, currency: Currency): number {
  const cleaned = raw.replace(/,/g, "").trim()
  const val = Number.parseFloat(cleaned)
  if (!Number.isFinite(val) || val < 0) return 0
  if (currency === "KHR") {
    return Math.round((val / DISPLAY_USD_TO_KHR_RATE) * 100)
  }
  return Math.round(val * 100)
}

function toPrintablePosOrder(
  order: PosOrderRecord,
  storeName: string,
  storeLocation: string,
  storeHandle: string,
  currency: Currency
): PrintableOrderData {
  return {
    orderNumber: order.orderNumber,
    createdAt: order.createdAt,
    storeName,
    storeLocation,
    storePhoneOrHandle: storeHandle,
    currency,
    exchangeRateKhr: DEFAULT_USD_TO_KHR_RATE,
    source: "pos",
    statusLabel: order.status === "paid" ? "Paid" : "Pending QR",
    paymentMethodLabel:
      order.paymentMethod === "cash" ? "Cash" : "ABA PayWay KHQR",
    customerName: order.customerName,
    cashierName: order.cashierName,
    promoCode: order.promoCode,
    subtotalMinor: order.subtotalMinor,
    discountMinor: order.discountMinor,
    deliveryFeeMinor: order.deliveryFeeMinor,
    totalMinor: order.totalMinor,
    tenderedMinor: order.tenderedMinor,
    changeMinor: order.changeMinor,
    paidMinor: order.status === "paid" ? order.totalMinor : 0,
    items: order.items.map((item) => ({
      id: item.id,
      name: item.name,
      variantTitle: item.variantTitle,
      sku: item.sku,
      quantity: item.quantity,
      unitPriceMinor: item.unitPriceMinor,
      modifierSummary: item.modifierSummary,
    })),
  }
}

function ScannableKhqrSvg({
  payload,
  label,
}: {
  payload: string
  label: string
}) {
  const matrix = React.useMemo(() => generateQrMatrix(payload), [payload])
  const quiet = 2
  const viewSize = matrix.size + quiet * 2

  return (
    <div className="inline-flex flex-col items-center gap-2 rounded-xl border border-border-gray bg-text-white p-3.5 text-text-black">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${viewSize} ${viewSize}`}
        className="size-40 shrink-0"
        shapeRendering="crispEdges"
      >
        <rect
          x={0}
          y={0}
          width={viewSize}
          height={viewSize}
          className="fill-text-white"
        />
        {matrix.modules.map((dark, index) => {
          if (!dark) return null
          const x = index % matrix.size
          const y = Math.floor(index / matrix.size)
          return (
            <rect
              key={index}
              x={x + quiet}
              y={y + quiet}
              width={1}
              height={1}
              className="fill-text-black"
            />
          )
        })}
      </svg>
      <span className="font-mono text-body-micro-medium text-text-black">
        ABA PayWay KHQR
      </span>
    </div>
  )
}

export default function PosPage() {
  const {
    activeStore,
    ownerProfile,
    orders,
    products: storeProducts,
    categories: storeCategories,
    currency,
    locale,
  } = useHangBong()
  const [promotions] = React.useState<PromotionRule[]>([])
  const [productExtras] = React.useState<Record<string, ProductCatalogExtras>>(
    {}
  )
  const [posOrders, setPosOrders] = React.useState<PosOrderRecord[]>([])
  const [shifts] = React.useState<CashierShiftRecord[]>([])

  const customers = React.useMemo<CrmCustomerRecord[]>(() => {
    const grouped = new Map<string, CrmCustomerRecord>()
    for (const order of orders) {
      const key =
        order.telegramUserId != null
          ? `tg_${order.telegramUserId}`
          : order.telegramHandle
            ? `handle_${order.telegramHandle}`
            : `name_${order.customerName || order.id}`
      const existing = grouped.get(key)
      const [firstName = "Customer", ...rest] = (
        order.customerName || "Customer"
      )
        .trim()
        .split(/\s+/)
      const lastName = rest.join(" ")
      const spend =
        order.status !== "rejected" && order.status !== "expired"
          ? order.totalMinor
          : 0
      if (!existing) {
        grouped.set(key, {
          id: key,
          telegramUserId: order.telegramUserId ?? 0,
          telegramUsername: order.telegramHandle || "",
          firstName,
          lastName,
          phone: order.phone || "",
          languageCode: order.customerLanguage === "km" ? "km" : "en",
          tags: [],
          isVip: spend >= 25000,
          isBlacklisted: false,
          blacklistReason: "",
          savedAddresses: [],
          loyaltyPoints: 0,
          walletBalanceMinor: 0,
          lifetimeSpendMinor: spend,
          orderCount: 1,
          lastOrderAt: order.createdAt,
          purchasedCategories: [],
          loyaltyLedger: [],
          walletLedger: [],
          recentOrders: [],
        })
      } else {
        existing.orderCount += 1
        existing.lifetimeSpendMinor += spend
      }
    }
    return Array.from(grouped.values())
  }, [orders])

  const getVariantCostMinor = React.useCallback(
    (_productId: string, _variantId: string, fallbackPriceMinor: number) =>
      Math.round(fallbackPriceMinor * 0.48),
    []
  )

  const recordPosOrder = React.useCallback(
    (
      input: Omit<
        PosOrderRecord,
        "id" | "orderNumber" | "storeId" | "createdAt" | "source"
      >
    ): PosOrderRecord => {
      const created: PosOrderRecord = {
        ...input,
        id: `pos_ord_${Date.now().toString(36)}`,
        orderNumber: `POS-${Math.floor(10000 + Math.random() * 89999)}`,
        storeId: activeStore.id,
        source: "pos",
        createdAt: new Date().toISOString(),
      }
      setPosOrders((prev) => [created, ...prev])
      return created
    },
    [activeStore.id]
  )

  const usingDemoCatalog =
    storeProducts.length === 0 && activeStore.businessType === "food_beverage"
  const effectiveProducts = usingDemoCatalog ? DEMO_PRODUCTS : storeProducts
  const effectiveCategories = usingDemoCatalog
    ? DEMO_CATEGORIES
    : storeCategories

  const [search, setSearch] = React.useState("")
  const [selectedCategoryId, setSelectedCategoryId] = React.useState("all")
  const [cart, setCart] = React.useState<PosCartLine[]>([])
  const [selectedCustomerId, setSelectedCustomerId] =
    React.useState<string>("walk_in")
  const [promoInput, setPromoInput] = React.useState("")
  const [appliedPromoCode, setAppliedPromoCode] = React.useState<string | null>(
    null
  )
  const [paymentMode, setPaymentMode] = React.useState<"cash" | "aba_payway">(
    "cash"
  )
  const [tenderedInput, setTenderedInput] = React.useState("")
  const [localSoldByVariant, setLocalSoldByVariant] = React.useState<
    Record<string, number>
  >({})

  const [modifierTile, setModifierTile] = React.useState<CatalogTile | null>(
    null
  )
  const [retainedModifierTile, setRetainedModifierTile] =
    React.useState<CatalogTile | null>(null)
  if (modifierTile && retainedModifierTile !== modifierTile) {
    setRetainedModifierTile(modifierTile)
  }
  const activeModifierTile = modifierTile ?? retainedModifierTile
  const [selectedModOptions, setSelectedModOptions] = React.useState<
    Record<string, string[]>
  >({})

  const [printOrder, setPrintOrder] = React.useState<PrintableOrderData | null>(
    null
  )
  const [printOpen, setPrintOpen] = React.useState(false)
  const [recentSalesOpen, setRecentSalesOpen] = React.useState(false)

  const searchWrapperRef = React.useRef<HTMLDivElement | null>(null)

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) {
        return
      }
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return
      }
      event.preventDefault()
      const input = searchWrapperRef.current?.querySelector("input")
      input?.focus()
      input?.select()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const catalogTiles = React.useMemo<CatalogTile[]>(() => {
    return effectiveProducts
      .filter((product) => product.active)
      .flatMap((product) => {
        const extras = productExtras[product.id]
        const modifierGroups =
          extras?.modifierGroups && extras.modifierGroups.length > 0
            ? extras.modifierGroups
            : (DEMO_MODIFIERS_BY_PRODUCT[product.id] ?? [])

        return product.variants.map((variant) => {
          const soldLocally = localSoldByVariant[variant.id] ?? 0
          const availableStock = Math.max(
            0,
            variant.onHand - variant.reserved - soldLocally
          )
          const priceTiers =
            extras?.priceTiersByVariantId?.[variant.id] ??
            DEMO_TIERS_BY_VARIANT[variant.id] ??
            []
          return {
            product,
            variantId: variant.id,
            variantTitle: variant.title,
            sku: variant.sku,
            basePriceMinor: variant.priceMinor,
            availableStock,
            lowStockThreshold: variant.lowStockThreshold,
            modifierGroups,
            priceTiers,
          }
        })
      })
  }, [effectiveProducts, localSoldByVariant, productExtras])

  const filteredTiles = React.useMemo(() => {
    const query = search.trim().toLowerCase()
    return catalogTiles.filter((tile) => {
      if (
        selectedCategoryId !== "all" &&
        tile.product.categoryId !== selectedCategoryId
      ) {
        return false
      }
      if (!query) return true
      return (
        tile.sku.toLowerCase().includes(query) ||
        tile.product.name.toLowerCase().includes(query) ||
        tile.product.nameKm.toLowerCase().includes(query) ||
        tile.variantTitle.toLowerCase().includes(query)
      )
    })
  }, [catalogTiles, search, selectedCategoryId])

  const openModifierPicker = React.useCallback((tile: CatalogTile) => {
    const defaults: Record<string, string[]> = {}
    for (const group of tile.modifierGroups) {
      const activeOptions = group.options.filter((opt) => opt.active)
      if (group.required && activeOptions[0]) {
        defaults[group.id] = [activeOptions[0].id]
      } else {
        defaults[group.id] = []
      }
    }
    setSelectedModOptions(defaults)
    setModifierTile(tile)
  }, [])

  const addTileToCart = React.useCallback(
    (tile: CatalogTile, modifierDeltaMinor = 0, modifierSummary = "") => {
      if (tile.availableStock <= 0) {
        toast.warning({ heading: `${tile.product.name} is out of stock` })
        return
      }
      const lineKey = `${tile.variantId}::${modifierSummary}`
      setCart((prev) => {
        const existing = prev.find((line) => line.key === lineKey)
        const currentQtyForVariant = prev
          .filter((line) => line.variantId === tile.variantId)
          .reduce((sum, line) => sum + line.quantity, 0)
        if (currentQtyForVariant + 1 > tile.availableStock) {
          toast.warning({
            heading: `Only ${tile.availableStock} available for ${tile.sku}`,
          })
          return prev
        }
        if (existing) {
          return prev.map((line) =>
            line.key === lineKey
              ? { ...line, quantity: line.quantity + 1 }
              : line
          )
        }
        return [
          ...prev,
          {
            key: lineKey,
            productId: tile.product.id,
            variantId: tile.variantId,
            name: tile.product.name,
            variantTitle: tile.variantTitle,
            sku: tile.sku,
            quantity: 1,
            baseUnitPriceMinor: tile.basePriceMinor,
            priceTiers: tile.priceTiers,
            modifierDeltaMinor,
            modifierSummary,
          },
        ]
      })
    },
    []
  )

  const handleTileSelect = React.useCallback(
    (tile: CatalogTile) => {
      if (tile.availableStock <= 0) {
        toast.warning({ heading: `${tile.product.name} is out of stock` })
        return
      }
      if (tile.modifierGroups.length > 0) {
        openModifierPicker(tile)
        return
      }
      addTileToCart(tile)
    },
    [addTileToCart, openModifierPicker]
  )

  const handleSearchKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (event.key !== "Enter") return
    const query = search.trim().toLowerCase()
    if (!query || filteredTiles.length === 0) return
    event.preventDefault()
    const exactSku = filteredTiles.find(
      (tile) => tile.sku.toLowerCase() === query && tile.availableStock > 0
    )
    const target =
      exactSku ?? filteredTiles.find((tile) => tile.availableStock > 0)
    if (target) {
      handleTileSelect(target)
      if (exactSku) setSearch("")
    }
  }

  const updateCartQty = (lineKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((line) => {
          if (line.key !== lineKey) return line
          const nextQty = line.quantity + delta
          if (delta > 0) {
            const tile = catalogTiles.find(
              (t) => t.variantId === line.variantId
            )
            const otherQty = prev
              .filter(
                (item) =>
                  item.variantId === line.variantId && item.key !== lineKey
              )
              .reduce((sum, item) => sum + item.quantity, 0)
            if (tile && otherQty + nextQty > tile.availableStock) {
              toast.warning({
                heading: `Max stock reached (${tile.availableStock})`,
              })
              return line
            }
          }
          return { ...line, quantity: nextQty }
        })
        .filter((line) => line.quantity > 0)
    )
  }

  const pricing = React.useMemo(
    () =>
      calculateOrderPricing({
        lines: cart.map((line) => ({
          variantId: line.variantId,
          productId: line.productId,
          quantity: line.quantity,
          baseUnitPriceMinor: line.baseUnitPriceMinor,
          priceTiers: line.priceTiers,
          selectedModifierDeltaMinor: line.modifierDeltaMinor,
        })),
        promotions,
        promoCode: appliedPromoCode,
        fallbackDeliveryFeeMinor: 0,
        usdToKhrRate: DEFAULT_USD_TO_KHR_RATE,
      }),
    [appliedPromoCode, cart, promotions]
  )

  const selectedCustomer = React.useMemo(
    () =>
      selectedCustomerId === "walk_in"
        ? null
        : (customers.find((c) => c.id === selectedCustomerId) ?? null),
    [customers, selectedCustomerId]
  )
  const isBlacklistedCustomer = Boolean(selectedCustomer?.isBlacklisted)

  const tenderedMinor = parseInputAmount(tenderedInput, currency)
  const effectiveTenderedMinor =
    tenderedInput.trim() === "" ? pricing.totalMinor : tenderedMinor
  const changeMinor = Math.max(0, effectiveTenderedMinor - pricing.totalMinor)
  const cashShortfall =
    paymentMode === "cash" &&
    cart.length > 0 &&
    effectiveTenderedMinor < pricing.totalMinor

  const openShift = shifts.find((shift) => shift.status === "open") ?? null

  const quickBills = React.useMemo(() => {
    if (currency === "KHR") {
      return [
        { label: "Exact", minor: pricing.totalMinor },
        { label: "20,000៛", minor: 500 },
        { label: "50,000៛", minor: 1250 },
        { label: "100,000៛", minor: 2500 },
      ]
    }
    return [
      { label: "Exact", minor: pricing.totalMinor },
      { label: "$5", minor: 500 },
      { label: "$10", minor: 1000 },
      { label: "$20", minor: 2000 },
      { label: "$50", minor: 5000 },
    ]
  }, [currency, pricing.totalMinor])

  const khqrPayload = React.useMemo(() => {
    const merchant = (activeStore.slug || "hangbong").slice(0, 20)
    const amt =
      currency === "KHR"
        ? String(pricing.khrEquivalentMinor)
        : (pricing.totalMinor / 100).toFixed(2)
    return `00020101021229340016abaakhpp@abaa0110${merchant}520459995303${currency === "KHR" ? "116" : "840"}54${String(amt.length).padStart(2, "0")}${amt}5802KH59${String(merchant.length).padStart(2, "0")}${merchant}6304AB12`
  }, [
    activeStore.slug,
    currency,
    pricing.khrEquivalentMinor,
    pricing.totalMinor,
  ])

  const handleConfirmModifiers = () => {
    if (!modifierTile) return
    for (const group of modifierTile.modifierGroups) {
      const picked = selectedModOptions[group.id] ?? []
      if (group.required && picked.length < Math.max(1, group.minSelect)) {
        toast.warning({ heading: `Select ${group.name}` })
        return
      }
    }
    let deltaMinor = 0
    const labels: string[] = []
    for (const group of modifierTile.modifierGroups) {
      const pickedIds = selectedModOptions[group.id] ?? []
      for (const opt of group.options) {
        if (pickedIds.includes(opt.id)) {
          deltaMinor += opt.priceDeltaMinor
          labels.push(opt.name)
        }
      }
    }
    addTileToCart(modifierTile, deltaMinor, labels.join(", "))
    setModifierTile(null)
  }

  const toggleModifierOption = (group: ModifierGroup, optionId: string) => {
    setSelectedModOptions((prev) => {
      const current = prev[group.id] ?? []
      if (group.maxSelect <= 1) {
        if (current.includes(optionId) && !group.required) {
          return { ...prev, [group.id]: [] }
        }
        return { ...prev, [group.id]: [optionId] }
      }
      if (current.includes(optionId)) {
        return { ...prev, [group.id]: current.filter((id) => id !== optionId) }
      }
      if (current.length >= group.maxSelect) {
        toast.warning({
          heading: `Maximum ${group.maxSelect} options for ${group.name}`,
        })
        return prev
      }
      return { ...prev, [group.id]: [...current, optionId] }
    })
  }

  const completeSale = () => {
    if (cart.length === 0) return
    if (isBlacklistedCustomer) {
      toast.warning({
        heading: "Checkout blocked",
        description: "This customer is blacklisted.",
      })
      return
    }
    if (cashShortfall) {
      toast.warning({ heading: "Cash tendered is less than order total" })
      return
    }

    const created = recordPosOrder({
      status: "paid",
      customerId: selectedCustomer?.id ?? null,
      customerName: selectedCustomer
        ? `${selectedCustomer.firstName} ${selectedCustomer.lastName}`.trim()
        : "Walk-in customer",
      paymentMethod: paymentMode,
      subtotalMinor: pricing.subtotalMinor,
      discountMinor: pricing.discountMinor,
      deliveryFeeMinor: 0,
      totalMinor: pricing.totalMinor,
      tenderedMinor:
        paymentMode === "cash" ? effectiveTenderedMinor : pricing.totalMinor,
      changeMinor: paymentMode === "cash" ? changeMinor : 0,
      promoCode: pricing.appliedPromotion?.code ?? null,
      cashierName: ownerProfile.name || "Counter staff",
      items: cart.map((line, index) => {
        const priced = pricing.lines[index]
        return {
          id: `pos_item_${Date.now()}_${index}`,
          productId: line.productId,
          variantId: line.variantId,
          name: line.name,
          variantTitle: line.variantTitle,
          sku: line.sku,
          quantity: line.quantity,
          unitPriceMinor:
            priced?.effectiveUnitPriceMinor ??
            line.baseUnitPriceMinor + line.modifierDeltaMinor,
          unitCostMinor: getVariantCostMinor(
            line.productId,
            line.variantId,
            line.baseUnitPriceMinor
          ),
          modifierSummary: line.modifierSummary || undefined,
        }
      }),
    })

    setLocalSoldByVariant((prev) => {
      const next = { ...prev }
      for (const line of cart) {
        next[line.variantId] = (next[line.variantId] ?? 0) + line.quantity
      }
      return next
    })

    setCart([])
    setPromoInput("")
    setAppliedPromoCode(null)
    setTenderedInput("")

    toast.success({
      heading: `Completed sale #${created.orderNumber}`,
      description: `${formatMoney(created.totalMinor, currency)} via ${
        paymentMode === "cash" ? "Cash" : "ABA PayWay KHQR"
      }`,
    })

    setPrintOrder(
      toPrintablePosOrder(
        created,
        activeStore.name || "HangBong Store",
        activeStore.location,
        activeStore.supportHandle,
        currency
      )
    )
    setPrintOpen(true)
  }

  const activeCategoryLabel =
    selectedCategoryId === "all"
      ? "All categories"
      : (effectiveCategories.find((c) => c.id === selectedCategoryId)?.name ??
        "Category")

  const selectedCustomerLabel = selectedCustomer
    ? `${selectedCustomer.firstName} ${selectedCustomer.lastName}`.trim()
    : "Walk-in customer"

  return (
    <>
      <div className="flex w-full flex-1 flex-col gap-5 p-4 md:p-6 lg:flex-row lg:items-start lg:gap-0 lg:p-0">
        <div className="flex min-w-0 flex-1 flex-col gap-5 lg:p-6">
          {/* Page header */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-0.5">
              <h1
                className={cn(
                  "text-title-mini-medium text-text-primary",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {locale === "km" ? "បញ្ជរលក់ POS" : "Counter POS"}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-body-mini-regular text-text-secondary">
                <span>Press / to search SKU and Enter to add</span>
                {usingDemoCatalog ? (
                  <Badge title="Demo catalog" type="gray" size="micro" />
                ) : null}
                {openShift ? (
                  <Badge
                    title={`Shift open · ${openShift.cashierName}`}
                    type="green"
                    size="micro"
                  />
                ) : (
                  <Badge title="No open shift" type="amber" size="micro" />
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {cart.length > 0 ? (
                <Button
                  type="button"
                  mode="ghost"
                  size="small"
                  onClick={() => {
                    setCart([])
                    setAppliedPromoCode(null)
                    setPromoInput("")
                  }}
                >
                  Clear cart
                </Button>
              ) : null}
              <Button
                type="button"
                mode="secondary"
                size="small"
                iconStart={<ReceiptTextIcon aria-hidden="true" />}
                onClick={() => setRecentSalesOpen(true)}
                className="tabular-nums"
              >
                Recent sales (
                <span className="inline-block min-w-[2ch] text-center tabular-nums">
                  {posOrders.length}
                </span>
                )
              </Button>
            </div>
          </div>

          {/* Left catalog panel */}
          <section className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div ref={searchWrapperRef} className="min-w-0 flex-1">
                <SearchField
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Scan barcode, SKU, or product name (/)"
                  clearLabel="Clear POS search"
                />
              </div>

              <Dropdown.Root>
                <Dropdown.Trigger
                  buttonWithChevron
                  aria-label="Filter category"
                  className="min-w-44 justify-between"
                >
                  {activeCategoryLabel}
                </Dropdown.Trigger>
                <Dropdown.Content align="end" size={200}>
                  <Dropdown.RadioGroup
                    value={selectedCategoryId}
                    onValueChange={setSelectedCategoryId}
                  >
                    <Dropdown.RadioItem value="all">
                      All categories
                    </Dropdown.RadioItem>
                    {effectiveCategories.map((cat) => (
                      <Dropdown.RadioItem key={cat.id} value={cat.id}>
                        {locale === "km" ? cat.nameKm : cat.name}
                      </Dropdown.RadioItem>
                    ))}
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>
            </div>

            {filteredTiles.length === 0 ? (
              <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
                <EmptyState
                  size="section"
                  icon={effectiveProducts.length === 0 ? "box" : "search"}
                  title={
                    effectiveProducts.length === 0
                      ? "No catalog products yet"
                      : "No matching items"
                  }
                  description={
                    effectiveProducts.length === 0
                      ? "Add products to start ringing up walk-in orders at the counter."
                      : "Try a different SKU, product name, or category."
                  }
                  action={
                    effectiveProducts.length === 0 ? (
                      <Button mode="primary" size="small" href="/dashboard/products/new">
                        Add product
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        mode="secondary"
                        size="small"
                        onClick={() => {
                          setSearch("")
                          setSelectedCategoryId("all")
                        }}
                      >
                        Reset filters
                      </Button>
                    )
                  }
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {filteredTiles.map((tile) => {
                  const isOut = tile.availableStock === 0
                  const isLow =
                    !isOut && tile.availableStock <= tile.lowStockThreshold
                  const inCartQty = cart
                    .filter((line) => line.variantId === tile.variantId)
                    .reduce((sum, line) => sum + line.quantity, 0)
                  return (
                    <button
                      key={tile.variantId}
                      type="button"
                      disabled={isOut}
                      onClick={() => handleTileSelect(tile)}
                      className={cn(
                        "flex flex-col gap-2.5 rounded-xl border bg-bg-primary p-3.5 text-left transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
                        inCartQty > 0
                          ? "border-blue-border bg-bg-blue/35"
                          : "border-border-gray",
                        isOut
                          ? "cursor-not-allowed opacity-55"
                          : "cursor-pointer hover:bg-control-hover"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p
                            className={cn(
                              "truncate text-body-small-medium text-text-primary",
                              locale === "km" && "leading-relaxed"
                            )}
                          >
                            {locale === "km"
                              ? tile.product.nameKm
                              : tile.product.name}
                          </p>
                          <p className="truncate text-body-mini-regular text-text-secondary">
                            {tile.variantTitle}
                          </p>
                        </div>
                        <span className="shrink-0 text-body-regular-medium text-text-primary tabular-nums">
                          {formatMoney(tile.basePriceMinor, currency)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="truncate font-mono text-body-micro-regular text-text-tertiary">
                          {tile.sku}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {tile.modifierGroups.length > 0 ? (
                            <Badge title="Options" type="purple" size="micro" />
                          ) : null}
                          {tile.priceTiers.length > 0 ? (
                            <Badge title="Bulk tier" type="blue" size="micro" />
                          ) : null}
                          {inCartQty > 0 ? (
                            <Badge
                              title={`×${inCartQty}`}
                              type="blue"
                              size="micro"
                              className="tabular-nums"
                            />
                          ) : null}
                          <Badge
                            title={
                              isOut
                                ? "Out of stock"
                                : isLow
                                  ? `${tile.availableStock} left`
                                  : `${tile.availableStock} in stock`
                            }
                            type={isOut ? "red" : isLow ? "amber" : "green"}
                            size="micro"
                          />
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </section>
        </div>

        {/* Full-height right checkout & cart panel */}
        <aside className="flex w-full min-w-0 flex-col overflow-hidden rounded-xl border border-border-gray bg-bg-primary lg:sticky lg:top-13 lg:h-[calc(100svh-3.25rem)] lg:w-88 lg:shrink-0 lg:rounded-none lg:border-y-0 lg:border-r-0 lg:border-l xl:w-96">
          <div className="flex shrink-0 flex-col gap-3 border-b border-border-gray p-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-body-regular-medium text-text-primary">
                Current sale
              </h2>
              <span className="text-body-mini-regular text-text-secondary tabular-nums">
                {cart.reduce((sum, item) => sum + item.quantity, 0)} items
              </span>
            </div>

            {/* Customer selector */}
            <div className="flex flex-col gap-1.5">
              <span className="text-body-mini-medium text-text-secondary">
                Customer
              </span>
              <Dropdown.Root>
                <Dropdown.Trigger
                  fullSizeAndButtonWithChevronToTheRight
                  aria-label="Select customer"
                  className="w-full"
                >
                  {selectedCustomerLabel}
                </Dropdown.Trigger>
                <Dropdown.Content align="start" fullWidth>
                  <Dropdown.RadioGroup
                    value={selectedCustomerId}
                    onValueChange={setSelectedCustomerId}
                  >
                    <Dropdown.RadioItem value="walk_in">
                      Walk-in customer
                    </Dropdown.RadioItem>
                    {customers.map((customer) => (
                      <Dropdown.RadioItem key={customer.id} value={customer.id}>
                        {`${customer.firstName} ${customer.lastName}`.trim()}
                        {customer.isBlacklisted
                          ? " (Blacklisted)"
                          : customer.isVip
                            ? " (VIP)"
                            : ""}
                      </Dropdown.RadioItem>
                    ))}
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>

              {selectedCustomer && !selectedCustomer.isBlacklisted ? (
                <div className="flex flex-wrap items-center gap-2 text-body-micro-regular text-text-secondary">
                  {selectedCustomer.isVip ? (
                    <Badge title="VIP" type="purple" size="micro" />
                  ) : null}
                  <span className="tabular-nums">
                    {selectedCustomer.loyaltyPoints} pts
                  </span>
                  <span className="tabular-nums">
                    · Wallet{" "}
                    {formatMoney(selectedCustomer.walletBalanceMinor, currency)}
                  </span>
                </div>
              ) : null}

              {isBlacklistedCustomer && selectedCustomer ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-border bg-red-muted-fill px-3 py-2 text-body-mini-regular text-red-emphasis"
                >
                  <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <div className="flex flex-col gap-0.5">
                    <span className="font-medium">
                      Customer blacklisted — checkout blocked
                    </span>
                    <span>
                      {selectedCustomer.blacklistReason ||
                        "Remove blacklist status in Customers CRM to continue."}
                    </span>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {/* Scrollable cart lines filling available panel height */}
          <div className="min-h-24 flex-1 overflow-y-auto overscroll-contain p-4">
            {cart.length === 0 ? (
              <div className="flex h-full min-h-24 items-center justify-center text-center text-body-small-regular text-text-tertiary">
                Select products on the left or scan a SKU to start a sale.
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-border-gray">
                {cart.map((line, index) => {
                  const priced = pricing.lines[index]
                  const lineTotalMinor =
                    priced?.lineTotalMinor ??
                    (line.baseUnitPriceMinor + line.modifierDeltaMinor) *
                      line.quantity
                  const unitPriceMinor =
                    priced?.effectiveUnitPriceMinor ??
                    line.baseUnitPriceMinor + line.modifierDeltaMinor
                  return (
                    <div
                      key={line.key}
                      className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-body-small-medium text-text-primary">
                              {line.name}
                            </span>
                            {priced?.appliedTierMinQty ? (
                              <Badge
                                title={`Wholesale ${priced.appliedTierMinQty}+`}
                                type="blue"
                                size="micro"
                              />
                            ) : null}
                          </div>
                          <p className="truncate text-body-micro-regular text-text-tertiary">
                            {line.variantTitle}
                            {line.modifierSummary
                              ? ` · ${line.modifierSummary}`
                              : ""}
                          </p>
                        </div>
                        <span className="shrink-0 text-body-small-medium text-text-primary tabular-nums">
                          {formatMoney(lineTotalMinor, currency)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-body-micro-regular text-text-secondary tabular-nums">
                          {formatMoney(unitPriceMinor, currency)} each
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            mode="secondary"
                            size="micro"
                            aria-label={`Decrease quantity of ${line.name}`}
                            onClick={() => updateCartQty(line.key, -1)}
                          >
                            <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2} aria-hidden="true" className="size-3" />
                          </Button>
                          <span className="min-w-6 text-center text-body-small-medium text-text-primary tabular-nums">
                            {line.quantity}
                          </span>
                          <Button
                            type="button"
                            mode="secondary"
                            size="micro"
                            aria-label={`Increase quantity of ${line.name}`}
                            onClick={() => updateCartQty(line.key, 1)}
                          >
                            <HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" className="size-3" />
                          </Button>
                          <Button
                            type="button"
                            mode="ghost"
                            size="micro"
                            aria-label={`Remove ${line.name}`}
                            onClick={() =>
                              setCart((prev) =>
                                prev.filter((item) => item.key !== line.key)
                              )
                            }
                          >
                            <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Pinned bottom checkout controls */}
          <div className="flex shrink-0 flex-col gap-3 border-t border-border-gray bg-bg-primary p-4 lg:max-h-[58%] lg:overflow-y-auto">

            {/* Promo code */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-end gap-2">
                <Input
                  size="small"
                  label="Promo code"
                  placeholder="WELCOME10 or PP2OFF"
                  value={promoInput}
                  onChange={(event) => setPromoInput(event.target.value)}
                  className="flex-1"
                />
                {appliedPromoCode ? (
                  <Button
                    type="button"
                    mode="ghost"
                    size="small"
                    onClick={() => {
                      setAppliedPromoCode(null)
                      setPromoInput("")
                    }}
                  >
                    Remove
                  </Button>
                ) : (
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    iconStart={<TagIcon aria-hidden="true" />}
                    disabled={!promoInput.trim() || cart.length === 0}
                    onClick={() => setAppliedPromoCode(promoInput.trim())}
                  >
                    Apply
                  </Button>
                )}
              </div>
              {pricing.promoError ? (
                <p className="text-body-micro-regular text-red-emphasis">
                  {pricing.promoError}
                </p>
              ) : pricing.appliedPromotion ? (
                <p className="text-body-micro-medium text-green-emphasis">
                  Applied: {pricing.appliedPromotion.name} (-
                  {formatMoney(pricing.discountMinor, currency)})
                </p>
              ) : null}
            </div>

            {/* Totals summary */}
            <div className="flex flex-col gap-1.5 rounded-lg bg-bg-secondary p-3">
              <div className="flex items-baseline justify-between text-body-mini-regular text-text-secondary">
                <span>Subtotal</span>
                <span className="tabular-nums">
                  {formatMoney(pricing.subtotalMinor, currency)}
                </span>
              </div>
              {pricing.discountMinor > 0 ? (
                <div className="flex items-baseline justify-between text-body-mini-regular text-green-emphasis">
                  <span>Discount</span>
                  <span className="tabular-nums">
                    -{formatMoney(pricing.discountMinor, currency)}
                  </span>
                </div>
              ) : null}
              <div className="flex items-baseline justify-between text-body-regular-medium text-text-primary">
                <span>Total</span>
                <span className="text-title-mini-medium tabular-nums">
                  {formatMoney(pricing.totalMinor, currency)}
                </span>
              </div>
              <div className="flex items-baseline justify-between text-body-micro-regular text-text-tertiary">
                <span>KHR equivalent</span>
                <span className="tabular-nums">
                  {pricing.khrEquivalentMinor.toLocaleString("en-US")}៛
                </span>
              </div>
            </div>

            {/* Payment mode */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-2">
                <span className="text-body-mini-medium text-text-secondary">
                  Payment method
                </span>
                <RadioGroup
                  aria-label="Payment method"
                  value={paymentMode}
                  onValueChange={(next) => {
                    if (next === "cash" || next === "aba_payway") {
                      setPaymentMode(next)
                    }
                  }}
                  orientation="horizontal"
                  className="flex flex-wrap items-center gap-x-4 gap-y-2"
                >
                  <RadioGroupItem value="cash">Cash</RadioGroupItem>
                  <RadioGroupItem value="aba_payway">
                    ABA PayWay KHQR
                  </RadioGroupItem>
                </RadioGroup>
              </div>

              {paymentMode === "cash" ? (
                <div className="flex flex-col gap-2.5">
                  <Input
                    size="small"
                    label={`Cash tendered (${currency})`}
                    type="number"
                    min="0"
                    step={currency === "KHR" ? "100" : "0.01"}
                    placeholder={formatInputAmount(
                      pricing.totalMinor,
                      currency
                    )}
                    value={tenderedInput}
                    onChange={(event) => setTenderedInput(event.target.value)}
                    inputClassName="font-mono tabular-nums"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {quickBills.map((bill) => (
                      <Button
                        key={bill.label}
                        type="button"
                        mode="secondary"
                        size="micro"
                        disabled={cart.length === 0}
                        onClick={() =>
                          setTenderedInput(
                            formatInputAmount(bill.minor, currency)
                          )
                        }
                      >
                        {bill.label}
                      </Button>
                    ))}
                  </div>
                  <div className="flex items-baseline justify-between rounded-lg bg-bg-secondary px-3 py-2 text-body-small-medium">
                    <span className="text-text-secondary">Change due</span>
                    <span
                      className={cn(
                        "tabular-nums",
                        cashShortfall
                          ? "text-red-emphasis"
                          : "text-green-emphasis"
                      )}
                    >
                      {cashShortfall
                        ? `Short ${formatMoney(
                            pricing.totalMinor - effectiveTenderedMinor,
                            currency
                          )}`
                        : formatMoney(changeMinor, currency)}
                    </span>
                  </div>
                  <Button
                    type="button"
                    mode="primary"
                    className="w-full"
                    disabled={
                      cart.length === 0 ||
                      isBlacklistedCustomer ||
                      cashShortfall
                    }
                    onClick={completeSale}
                  >
                    Complete cash sale ·{" "}
                    {formatMoney(pricing.totalMinor, currency)}
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 rounded-lg bg-bg-secondary p-4 text-center">
                  {cart.length > 0 ? (
                    <>
                      <ScannableKhqrSvg
                        payload={khqrPayload}
                        label={`ABA PayWay KHQR for ${formatMoney(pricing.totalMinor, currency)}`}
                      />
                      <div className="flex flex-col gap-0.5">
                        <span className="text-body-small-medium text-text-primary tabular-nums">
                          Scan to pay{" "}
                          {formatMoney(pricing.totalMinor, currency)}
                        </span>
                        <span className="text-body-micro-regular text-text-secondary tabular-nums">
                          {pricing.khrEquivalentMinor.toLocaleString("en-US")}៛
                          · {activeStore.name || "HangBong Store"}
                        </span>
                      </div>
                    </>
                  ) : (
                    <p className="py-4 text-body-mini-regular text-text-tertiary">
                      Add items to generate an exact-amount ABA PayWay KHQR.
                    </p>
                  )}
                  <Button
                    type="button"
                    mode="primary"
                    iconStart={<HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" />}
                    className="w-full"
                    disabled={cart.length === 0 || isBlacklistedCustomer}
                    onClick={completeSale}
                  >
                    Simulate instant PayWay confirmation
                  </Button>
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Recent POS sales slide-over drawer */}
      <Sheet open={recentSalesOpen} onOpenChange={setRecentSalesOpen}>
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-y-auto border-border-gray bg-bg-primary p-0 text-text-primary shadow-high duration-200 ease-out data-closed:duration-150 sm:max-w-xl"
        >
          <SheetHeader className="border-b border-border-gray px-5 py-4 pr-12">
            <div className="flex items-center justify-between gap-2">
              <SheetTitle className="text-title-mini-medium text-text-primary">
                Recent POS sales
              </SheetTitle>
              <Badge
                title={`${posOrders.length} recorded`}
                type="gray"
                size="small"
                className="tabular-nums"
              />
            </div>
          </SheetHeader>

          <div className="p-5">
            {posOrders.length === 0 ? (
              <EmptyState
                size="inline"
                icon="receipt"
                title="No counter sales yet"
                description="Completed counter sales appear here for quick receipt reprints."
              />
            ) : (
              <>
                <div className="divide-y divide-border-gray sm:hidden">
                  {posOrders.slice(0, 12).map((sale) => {
                    const unitCount = sale.items.reduce(
                      (sum, item) => sum + item.quantity,
                      0
                    )
                    return (
                      <div
                        key={sale.id}
                        className="flex items-center justify-between gap-3 p-3.5"
                      >
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-mono text-body-mini-medium text-text-primary tabular-nums">
                              {sale.orderNumber}
                            </span>
                            <Badge
                              title={
                                sale.paymentMethod === "cash"
                                  ? "Cash"
                                  : "ABA PayWay"
                              }
                              type={
                                sale.paymentMethod === "cash" ? "gray" : "blue"
                              }
                              size="micro"
                            />
                          </div>
                          <span className="truncate text-body-mini-regular text-text-secondary">
                            {sale.customerName} · {unitCount}{" "}
                            {unitCount === 1 ? "unit" : "units"}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-body-small-medium text-text-primary tabular-nums">
                            {formatMoney(sale.totalMinor, currency)}
                          </span>
                          <Button
                            type="button"
                            mode="secondary"
                            size="micro"
                            onClick={() => {
                              setRecentSalesOpen(false)
                              setPrintOrder(
                                toPrintablePosOrder(
                                  sale,
                                  activeStore.name || "HangBong Store",
                                  activeStore.location,
                                  activeStore.supportHandle,
                                  currency
                                )
                              )
                              setPrintOpen(true)
                            }}
                          >
                            Print
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary sm:block">
                  <table className="w-full table-fixed border-collapse text-left">
                    <thead>
                      <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                        <th className="w-[22%] px-3 py-2 font-medium">Order</th>
                        <th className="w-[24%] px-3 py-2 font-medium">
                          Customer
                        </th>
                        <th className="w-[20%] px-3 py-2 font-medium">
                          Payment
                        </th>
                        <th className="w-[18%] px-3 py-2 text-right font-medium">
                          Total
                        </th>
                        <th className="w-[16%] px-3 py-2 text-right font-medium">
                          Receipt
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-gray text-body-small-regular">
                      {posOrders.slice(0, 12).map((sale) => {
                        const unitCount = sale.items.reduce(
                          (sum, item) => sum + item.quantity,
                          0
                        )
                        return (
                          <tr
                            key={sale.id}
                            className="transition-none hover:bg-control-hover/40"
                          >
                            <td className="px-3 py-2.5">
                              <div className="flex min-w-0 flex-col">
                                <span className="truncate font-mono text-body-mini-medium text-text-primary tabular-nums">
                                  {sale.orderNumber}
                                </span>
                                <span className="truncate text-body-micro-regular text-text-tertiary tabular-nums">
                                  {unitCount}{" "}
                                  {unitCount === 1 ? "unit" : "units"}
                                </span>
                              </div>
                            </td>
                            <td className="truncate px-3 py-2.5 text-text-primary">
                              {sale.customerName}
                            </td>
                            <td className="px-3 py-2.5">
                              <Badge
                                title={
                                  sale.paymentMethod === "cash"
                                    ? "Cash"
                                    : "ABA PayWay"
                                }
                                type={
                                  sale.paymentMethod === "cash" ? "gray" : "blue"
                                }
                                size="micro"
                              />
                            </td>
                            <td className="px-3 py-2.5 text-right font-medium text-text-primary tabular-nums">
                              {formatMoney(sale.totalMinor, currency)}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <Button
                                type="button"
                                mode="ghost"
                                size="micro"
                                onClick={() => {
                                  setRecentSalesOpen(false)
                                  setPrintOrder(
                                    toPrintablePosOrder(
                                      sale,
                                      activeStore.name || "HangBong Store",
                                      activeStore.location,
                                      activeStore.supportHandle,
                                      currency
                                    )
                                  )
                                  setPrintOpen(true)
                                }}
                              >
                                Print
                              </Button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Modifier picker dialog */}
      <Dialog
        open={Boolean(modifierTile)}
        onOpenChange={(open) => {
          if (!open) setModifierTile(null)
        }}
      >
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <DialogTitle className="text-title-mini-medium text-text-primary">
              {activeModifierTile?.product.name ?? "Select options"}
            </DialogTitle>
            <DialogDescription className="text-body-mini-regular text-text-secondary">
              {activeModifierTile?.variantTitle} · Base{" "}
              {activeModifierTile
                ? formatMoney(activeModifierTile.basePriceMinor, currency)
                : ""}
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            {activeModifierTile ? (
              <div className="flex flex-col gap-5">
                {activeModifierTile.modifierGroups.map((group) => {
                  const picked = selectedModOptions[group.id] ?? []
                  return (
                    <div key={group.id} className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-body-small-medium text-text-primary">
                          {locale === "km" && group.nameKm
                            ? group.nameKm
                            : group.name}
                        </span>
                        <Badge
                          title={
                            group.required
                              ? `Required · max ${group.maxSelect}`
                              : `Optional · max ${group.maxSelect}`
                          }
                          type={group.required ? "amber" : "gray"}
                          size="micro"
                        />
                      </div>
                      <div className="flex flex-col divide-y divide-border-gray rounded-lg bg-bg-secondary px-3">
                        {group.options
                          .filter((opt) => opt.active)
                          .map((opt) => {
                            const checked = picked.includes(opt.id)
                            return (
                              <div
                                key={opt.id}
                                className="flex items-center justify-between gap-2 py-2"
                              >
                                <Checkbox
                                  disablePadding
                                  checked={checked}
                                  onCheckedChange={() =>
                                    toggleModifierOption(group, opt.id)
                                  }
                                >
                                  {locale === "km" && opt.nameKm
                                    ? opt.nameKm
                                    : opt.name}
                                </Checkbox>
                                <span className="text-body-mini-medium text-text-secondary tabular-nums">
                                  {opt.priceDeltaMinor > 0
                                    ? `+${formatMoney(opt.priceDeltaMinor, currency)}`
                                    : "Included"}
                                </span>
                              </div>
                            )
                          })}
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : null}
          </DialogBody>

          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              size="small"
              onClick={() => setModifierTile(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              mode="primary"
              size="small"
              onClick={handleConfirmModifiers}
            >
              Add to sale
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <OrderPrintDialog
        open={printOpen}
        onOpenChange={setPrintOpen}
        order={printOrder}
        defaultTemplate="receipt_80mm"
      />
    </>
  )
}
