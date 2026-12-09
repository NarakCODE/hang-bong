"use client"

import * as React from "react"
import Link from "next/link"
import {
  calculateOrderDeliveryFee,
  formatMinor,
  hasStorePermission,
  type Currency,
  type DeliveryQuoteExpectation,
  type DeliveryZoneDto,
  type InboxConversationItem,
  type InboxMessage,
  type InboxProductItem,
  type OrderDraft,
  type PaymentRequest,
  type StoreDeliverySettingsBundle,
} from "@hangbong/contracts"
import {
  PackageIcon,
  TruckIcon
} from "lucide-react"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Checkbox } from "@workspace/ui/components/ui/checkbox"
import { Combobox } from "@workspace/ui/components/ui/combobox"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { useDrawerStore } from "@workspace/ui/components/ui/drawer"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { ScrollArea } from "@workspace/ui/components/ui/scroll-area"
import { RadioGroup, RadioGroupItem } from "@workspace/ui/components/ui/radio-group"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import {
  SegmentedTabs,
  SegmentedToggleGroup,
} from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { toast } from "@workspace/ui/components/ui/toast"
import { CustomerContextBody } from "@/components/inbox/customer-context-panel"
import { DeliveryProviderLogo } from "@/components/delivery/delivery-provider-logo"
import {
  containsKhmer,
  formatCustomerName,
} from "@/components/inbox/inbox-utils"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { runServerAction } from "@/hooks"
import {
  cancelOrderDraft,
  confirmOrderDraft,
  createConversationOrderDraft,
  createStorePaymentRequest,
  updateConversationOrderDraft,
} from "@/lib/api/chat-commerce"
import { clientReads } from "@/lib/api/client-reads"
import type {
  InboxCustomerOrderSummary,
  InboxCustomerStats,
} from "@/lib/api/inbox"
import {
  buildPublicPayUrl,
  parseMinorAmountInput,
} from "@/lib/chat-commerce-state"
import type { Locale, ProductRecord } from "@/lib/hangbong-types"
import {
  addVariantToDraftLines,
  buildInboxOrderChatSummary,
  computeInboxOrderTotals,
  firstAddableInboxVariant,
  getInboxOrderBlocker,
  hydrateDraftLinesFromOrderDraft,
  inboxProductMatchesQuery,
  updateDraftLineQty,
  type DraftOrderLine,
  type DraftPaymentMethod,
  type FulfillmentMode,
} from "@/lib/inbox-order-state"
import { toSafeMediaUrl } from "@/lib/media-url"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUpRightIcon, Tick02Icon, ArrowDown01Icon, MinusSignIcon, Add01Icon, FloppyDiskIcon, SentIcon, Delete02Icon, Cancel01Icon } from "@hugeicons/core-free-icons";

export type RightPaneTab = "order" | "customer"

export interface InboxRightWorkspaceProps {
  open: boolean
  activeTab: RightPaneTab
  onOpenChange: (open: boolean) => void
  onTabChange: (tab: RightPaneTab) => void
  storeId: string
  storeName: string
  storeCurrency: Currency
  displayCurrency: Currency
  locale: Locale
  impersonationSessionId?: string
  canReply: boolean
  khqrAvailable: boolean
  conversation: InboxConversationItem | null
  activeDrafts: readonly OrderDraft[]
  selectedDraftId: string | null
  lines: readonly DraftOrderLine[]
  onLinesChange: React.Dispatch<React.SetStateAction<DraftOrderLine[]>>
  onSelectDraft: (draft: OrderDraft | null) => void
  customerOrders: readonly InboxCustomerOrderSummary[]
  customerStats: InboxCustomerStats | null
  customerContextLoading: boolean
  deliveryZones: readonly DeliveryZoneDto[]
  deliveryBundle?: StoreDeliverySettingsBundle | null
  onRefreshDeliverySettings?: () => void
  storeProducts: readonly ProductRecord[]
  resizable?: boolean
  onSendSummaryMessage: (text: string) => Promise<boolean>
  onDraftSaved: (draft: OrderDraft) => void
  onDraftCancelled: (draft: OrderDraft) => void
  onDraftConfirmed: (result: {
    draft: OrderDraft
    orderId: string
    alreadyConfirmed: boolean
    paymentRequestResult?: {
      paymentRequest: PaymentRequest
      message: InboxMessage | null
      conversation: InboxConversationItem | null
    }
  }) => void
}

const PAST_ORDER_BADGE: Record<string, { label: string; type: BadgeType }> = {
  awaiting_verification: { label: "Awaiting slip", type: "amber" },
  pending_payment: { label: "Pending QR", type: "gray" },
  paid: { label: "Paid", type: "green" },
  preparing: { label: "Preparing", type: "blue" },
  shipped: { label: "Shipped", type: "cyan" },
  completed: { label: "Completed", type: "green" },
  rejected: { label: "Rejected", type: "red" },
  cancelled: { label: "Cancelled", type: "gray" },
  expired: { label: "Expired", type: "gray" },
}

const PAYMENT_OPTIONS: Array<{
  id: DraftPaymentMethod
  label: string
  labelKm: string
}> = [
  { id: "khqr_direct", label: "KHQR", labelKm: "KHQR" },
  { id: "aba_payway", label: "PayWay", labelKm: "PayWay" },
  { id: "cod", label: "COD", labelKm: "ទូទាត់ពេលដល់" },
  { id: "wallet", label: "Wallet", labelKm: "កាបូប" },
]

export function productRecordToInboxProduct(
  product: ProductRecord,
  currency: Currency
): InboxProductItem {
  const variants = product.variants.map((v) => {
    const availableQty = Math.max(0, v.onHand - v.reserved)
    return {
      id: v.id,
      title: v.title,
      sku: v.sku,
      priceMinor: v.priceMinor,
      currency,
      stockQty: v.onHand,
      reservedQty: v.reserved,
      availableQty,
    }
  })
  const prices = variants.map((v) => v.priceMinor)
  return {
    id: product.id,
    name: product.name,
    nameKm: product.nameKm,
    description: product.description,
    fulfillmentType: "physical",
    active: product.active,
    imageUrl: product.imageUrl ?? null,
    currency,
    minPriceMinor: prices.length > 0 ? Math.min(...prices) : 0,
    maxPriceMinor: prices.length > 0 ? Math.max(...prices) : 0,
    totalAvailableQty: variants.reduce((sum, v) => sum + v.availableQty, 0),
    deepLink: null,
    variants,
  }
}

function formatMinorInputValue(minor: number, currency: Currency): string {
  if (minor <= 0) return ""
  return currency === "KHR" ? String(minor) : (minor / 100).toFixed(2)
}

function subscribeDesktopXl(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {}
  const mq = window.matchMedia("(min-width: 1440px)")
  mq.addEventListener("change", callback)
  return () => mq.removeEventListener("change", callback)
}

export function useIsDesktopXl(): boolean {
  return React.useSyncExternalStore(
    subscribeDesktopXl,
    () => window.matchMedia("(min-width: 1440px)").matches,
    () => false
  )
}

export function InboxRightWorkspace(props: InboxRightWorkspaceProps) {
  const isDesktopXl = useIsDesktopXl()
  const { open, onOpenChange } = props
  const paneKey = `${props.conversation?.id ?? "none"}-${props.selectedDraftId ?? "new"}`

  const INBOX_ORDER_DRAWER_ID = "inbox-order-panel"
  const onOpenChangeRef = React.useRef(onOpenChange)
  const wasOpenRef = React.useRef(false)
  const programmaticCloseRef = React.useRef(false)

  React.useEffect(() => {
    onOpenChangeRef.current = onOpenChange
  }, [onOpenChange])

  const shouldRenderDrawer = !isDesktopXl && open
  const drawerContent = (
    <InboxRightPaneContent
      key={paneKey}
      {...props}
      inDrawer
      onClose={() => onOpenChangeRef.current(false)}
    />
  )

  React.useEffect(() => {
    if (!shouldRenderDrawer) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        programmaticCloseRef.current = true
        useDrawerStore.getState().closeDrawer(INBOX_ORDER_DRAWER_ID)
        programmaticCloseRef.current = false
      }
      return
    }

    const header = {
      title:
        props.locale === "km"
          ? "ផ្ទាំងបញ្ជាទិញ និងអតិថិជន"
          : "Order builder and customer details",
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true
      useDrawerStore.getState().openDrawer({
        id: INBOX_ORDER_DRAWER_ID,
        placement: "right",
        width: 800,
        hideHeader: true,
        header,
        content: drawerContent,
        contentClassName: "p-0 h-full",
        scrollAreaClassName: "flex flex-col",
        onClose: () => {
          wasOpenRef.current = false
          if (!programmaticCloseRef.current) {
            onOpenChangeRef.current(false)
          }
        },
      })
    } else {
      useDrawerStore.getState().updateDrawer(INBOX_ORDER_DRAWER_ID, {
        width: 800,
        header,
        content: drawerContent,
      })
    }
  })

  React.useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        programmaticCloseRef.current = true
        useDrawerStore.getState().closeDrawer(INBOX_ORDER_DRAWER_ID)
        programmaticCloseRef.current = false
      }
    }
  }, [])

  if (isDesktopXl) {
    if (!open) return null
    return (
      <aside
        aria-label={
          props.locale === "km"
            ? "ផ្ទាំងបញ្ជាទិញ និងអតិថិជន"
            : "Order builder and customer panel"
        }
        className={cn(
          "flex h-full min-h-0 flex-col bg-bg-primary",
          props.resizable
            ? "w-full"
            : "w-96 shrink-0 border-l border-border-gray"
        )}
      >
        <InboxRightPaneContent
          key={paneKey}
          {...props}
          onClose={() => onOpenChange(false)}
        />
      </aside>
    )
  }

  return null
}

function InboxRightPaneContent({
  activeTab,
  onTabChange,
  onClose,
  storeId,
  storeName,
  storeCurrency,
  displayCurrency,
  locale,
  impersonationSessionId,
  canReply,
  khqrAvailable,
  conversation,
  activeDrafts,
  selectedDraftId,
  lines,
  onLinesChange,
  onSelectDraft,
  customerOrders,
  customerStats,
  customerContextLoading,
  deliveryZones,
  deliveryBundle,
  onRefreshDeliverySettings,
  storeProducts,
  onSendSummaryMessage,
  onDraftSaved,
  onDraftCancelled,
  onDraftConfirmed,
  inDrawer = false,
}: InboxRightWorkspaceProps & { onClose: () => void; inDrawer?: boolean }) {
  const { activeStore, role } = useHangBong()
  const isKm = locale === "km"
  const loadedDraft =
    selectedDraftId && activeDrafts.length > 0
      ? activeDrafts.find((d) => d.id === selectedDraftId) ?? null
      : null

  const activeCurrency = loadedDraft?.currency ?? storeCurrency
  const deliverySettings = deliveryBundle?.settings ?? null
  const activeProviders = React.useMemo(
    () => (deliveryBundle?.providers ?? []).filter((p) => p.active),
    [deliveryBundle]
  )
  const rateOptions = React.useMemo(
    () =>
      activeProviders.flatMap((provider) =>
        provider.rates
          .filter((rate) => rate.active)
          .map((rate) => ({ provider, rate }))
      ),
    [activeProviders]
  )
  const effectiveZones = React.useMemo(
    () =>
      (deliveryBundle?.zones ?? deliveryZones).filter((zone) => zone.active),
    [deliveryBundle?.zones, deliveryZones]
  )
  const canOverrideDeliveryFee =
    hasStorePermission(role, "orders:override_delivery_fee") &&
    Boolean(deliverySettings?.allowStaffManualOverride)

  type DeliveryChoiceValue =
    | `rate:${string}`
    | `zone:${string}`
    | "fallback"
    | "manual"

  const resolveDefaultDeliveryChoice = React.useCallback((): {
    choice: DeliveryChoiceValue
    fulfillmentMode: FulfillmentMode
    freeShipping: boolean
    feeInput: string
  } => {
    if (loadedDraft) {
      const mode: FulfillmentMode = loadedDraft.fulfillmentMode ?? "delivery"
      if (loadedDraft.deliveryRateId) {
        return {
          choice: `rate:${loadedDraft.deliveryRateId}`,
          fulfillmentMode: mode,
          freeShipping: Boolean(loadedDraft.freeShippingOverride),
          feeInput:
            loadedDraft.manualDeliveryFeeMinor !== null
              ? formatMinorInputValue(
                  loadedDraft.manualDeliveryFeeMinor,
                  loadedDraft.currency
                )
              : "",
        }
      }
      if (loadedDraft.deliveryZoneId) {
        return {
          choice: `zone:${loadedDraft.deliveryZoneId}`,
          fulfillmentMode: mode,
          freeShipping: Boolean(loadedDraft.freeShippingOverride),
          feeInput:
            loadedDraft.manualDeliveryFeeMinor !== null
              ? formatMinorInputValue(
                  loadedDraft.manualDeliveryFeeMinor,
                  loadedDraft.currency
                )
              : "",
        }
      }
      if (
        loadedDraft.deliveryFeeSource === "manual_override" ||
        loadedDraft.freeShippingOverride ||
        loadedDraft.manualDeliveryFeeMinor !== null
      ) {
        return {
          choice: "manual",
          fulfillmentMode: mode,
          freeShipping: Boolean(loadedDraft.freeShippingOverride),
          feeInput:
            loadedDraft.manualDeliveryFeeMinor !== null
              ? formatMinorInputValue(
                  loadedDraft.manualDeliveryFeeMinor,
                  loadedDraft.currency
                )
              : formatMinorInputValue(
                  loadedDraft.deliveryFeeMinor,
                  loadedDraft.currency
                ),
        }
      }
      return {
        choice: "fallback",
        fulfillmentMode: mode,
        freeShipping: false,
        feeInput: "",
      }
    }

    if (
      deliverySettings?.defaultRateId &&
      rateOptions.some((r) => r.rate.id === deliverySettings.defaultRateId)
    ) {
      return {
        choice: `rate:${deliverySettings.defaultRateId}`,
        fulfillmentMode: "delivery",
        freeShipping: false,
        feeInput: "",
      }
    }
    if (rateOptions[0]) {
      return {
        choice: `rate:${rateOptions[0].rate.id}`,
        fulfillmentMode: "delivery",
        freeShipping: false,
        feeInput: "",
      }
    }
    if (effectiveZones[0]) {
      return {
        choice: `zone:${effectiveZones[0].id}`,
        fulfillmentMode: "delivery",
        freeShipping: false,
        feeInput: "",
      }
    }
    return {
      choice: "fallback",
      fulfillmentMode: "delivery",
      freeShipping: false,
      feeInput: "",
    }
  }, [deliverySettings?.defaultRateId, effectiveZones, loadedDraft, rateOptions])

  const initialDelivery = resolveDefaultDeliveryChoice()
  const [catalogProducts, setCatalogProducts] = React.useState<
    InboxProductItem[]
  >([])
  const [loadingCatalog, setLoadingCatalog] = React.useState(false)
  const [searchInput, setSearchInput] = React.useState("")
  const [debouncedSearch, setDebouncedSearch] = React.useState("")

  const [fulfillmentMode, setFulfillmentMode] = React.useState<FulfillmentMode>(
    initialDelivery.fulfillmentMode
  )
  const [deliveryChoice, setDeliveryChoice] = React.useState<string>(
    initialDelivery.choice
  )
  const [freeShipping, setFreeShipping] = React.useState(
    initialDelivery.freeShipping
  )
  const [deliveryFeeInput, setDeliveryFeeInput] = React.useState(
    initialDelivery.feeInput
  )
  const [phone, setPhone] = React.useState(
    () => conversation?.customer.phone?.trim() ?? ""
  )
  const [address, setAddress] = React.useState("")
  const [note, setNote] = React.useState(() => loadedDraft?.note ?? "")
  const [paymentMethod, setPaymentMethod] =
    React.useState<DraftPaymentMethod>("khqr_direct")
  const [sendKhqrNow, setSendKhqrNow] = React.useState(true)

  React.useEffect(() => {
    if (!loadedDraft && deliveryChoice === "fallback") {
      if (
        deliverySettings?.defaultRateId &&
        rateOptions.some((r) => r.rate.id === deliverySettings.defaultRateId)
      ) {
        setDeliveryChoice(`rate:${deliverySettings.defaultRateId}`)
      } else if (rateOptions[0]) {
        setDeliveryChoice(`rate:${rateOptions[0].rate.id}`)
      } else if (effectiveZones[0]) {
        setDeliveryChoice(`zone:${effectiveZones[0].id}`)
      }
    }
  }, [
    deliveryChoice,
    deliverySettings?.defaultRateId,
    effectiveZones,
    loadedDraft,
    rateOptions,
  ])

  const deliveryLabelId = React.useId()
  const deliveryTriggerId = React.useId()
  const [deliveryComboboxOpen, setDeliveryComboboxOpen] = React.useState(false)
  const [pastOrdersExpanded, setPastOrdersExpanded] = React.useState(false)
  const [customExpanded, setCustomExpanded] = React.useState(false)
  const [customTitle, setCustomTitle] = React.useState("")
  const [customQty, setCustomQty] = React.useState("1")
  const [customPriceInput, setCustomPriceInput] = React.useState("")
  const [customError, setCustomError] = React.useState<string | null>(null)
  const [lineFeedback, setLineFeedback] = React.useState<string | null>(null)

  const [submitting, setSubmitting] = React.useState<
    "save" | "confirm" | "summary" | "cancel" | null
  >(null)
  const [cancelDraftTarget, setCancelDraftTarget] =
    React.useState<OrderDraft | null>(null)
  const submittingRef = React.useRef(false)

  const fallbackCatalog = React.useMemo(
    () =>
      storeProducts
        .filter((p) => p.active)
        .map((p) => productRecordToInboxProduct(p, activeCurrency)),
    [storeProducts, activeCurrency]
  )

  const mergedCatalog = React.useMemo(() => {
    if (catalogProducts.length === 0) return fallbackCatalog
    const byId = new Map(fallbackCatalog.map((item) => [item.id, item]))
    for (const item of catalogProducts) byId.set(item.id, item)
    return Array.from(byId.values())
  }, [catalogProducts, fallbackCatalog])

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
    }, 180)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  React.useEffect(() => {
    if (!storeId) return
    let active = true
    void (async () => {
      setLoadingCatalog(true)
      const res = await runServerAction(() =>
        clientReads.searchInboxProducts(
          storeId,
          { search: debouncedSearch || undefined, limit: 20 },
          impersonationSessionId
        )
      )
      if (!active) return
      if (res.ok) {
        setCatalogProducts(res.data)
      }
      setLoadingCatalog(false)
    })()
    return () => {
      active = false
    }
  }, [debouncedSearch, impersonationSessionId, storeId])

  const handleAddVariant = React.useCallback(
    (
      product: InboxProductItem,
      variant: InboxProductItem["variants"][number]
    ) => {
      onLinesChange((prev) => {
        const res = addVariantToDraftLines(prev, product, variant, activeCurrency)
        if (res.error) {
          setLineFeedback(res.error)
        } else {
          setLineFeedback(null)
        }
        return res.lines
      })
    },
    [activeCurrency, onLinesChange]
  )

  const visibleSearchResults = React.useMemo(() => {
    const q = searchInput.trim()
    if (!q) return mergedCatalog.slice(0, 5)
    return mergedCatalog
      .filter((item) => inboxProductMatchesQuery(item, q))
      .slice(0, 6)
  }, [mergedCatalog, searchInput])

  const selectedRateEntry = React.useMemo(() => {
    if (!deliveryChoice.startsWith("rate:")) return null
    const rateId = deliveryChoice.slice("rate:".length)
    return rateOptions.find((item) => item.rate.id === rateId) ?? null
  }, [deliveryChoice, rateOptions])

  const selectedZone = React.useMemo(() => {
    if (deliveryChoice.startsWith("zone:")) {
      const zoneId = deliveryChoice.slice("zone:".length)
      return effectiveZones.find((z) => z.id === zoneId) ?? null
    }
    if (selectedRateEntry?.rate.zoneId) {
      return (
        effectiveZones.find((z) => z.id === selectedRateEntry.rate.zoneId) ??
        null
      )
    }
    return null
  }, [deliveryChoice, effectiveZones, selectedRateEntry])

  const linesSubtotal = React.useMemo(
    () =>
      lines.reduce((sum, line) => sum + line.qty * line.unitPriceMinor, 0),
    [lines]
  )

  const manualFeeMinor = React.useMemo(() => {
    if (!deliveryFeeInput.trim()) return 0
    return parseMinorAmountInput(deliveryFeeInput, activeCurrency) ?? 0
  }, [activeCurrency, deliveryFeeInput])

  const deliveryQuote = React.useMemo(() => {
    const manualRequested =
      canOverrideDeliveryFee && (deliveryChoice === "manual" || freeShipping)
    return calculateOrderDeliveryFee({
      orderCurrency: activeCurrency,
      subtotalMinor: linesSubtotal,
      usdToKhrRate: 4100,
      fulfillmentMode,
      settings: {
        pickupEnabled: deliverySettings?.pickupEnabled ?? true,
        allowStaffManualOverride:
          deliverySettings?.allowStaffManualOverride ?? false,
        fallbackFlatFeeMinor: deliverySettings?.fallbackFlatFeeMinor ?? 0,
        fallbackCurrency: deliverySettings?.fallbackCurrency ?? activeCurrency,
        quoteVersion: deliverySettings?.quoteVersion ?? 1,
      },
      provider: selectedRateEntry
        ? {
            id: selectedRateEntry.provider.id,
            code: selectedRateEntry.provider.code,
            name: selectedRateEntry.provider.name,
            nameKm: selectedRateEntry.provider.nameKm,
            supportsCod: selectedRateEntry.provider.supportsCod,
            active: selectedRateEntry.provider.active,
            archivedAt: selectedRateEntry.provider.archivedAt,
          }
        : null,
      rate: selectedRateEntry ? selectedRateEntry.rate : null,
      zone: selectedZone,
      staffOverride: manualRequested
        ? {
            freeShipping,
            manualFeeMinor:
              deliveryChoice === "manual" ? manualFeeMinor : null,
            canOverridePermission: canOverrideDeliveryFee,
          }
        : null,
    })
  }, [
    activeCurrency,
    canOverrideDeliveryFee,
    deliveryChoice,
    deliverySettings,
    freeShipping,
    fulfillmentMode,
    linesSubtotal,
    manualFeeMinor,
    selectedRateEntry,
    selectedZone,
  ])

  const deliveryCalc = React.useMemo(
    () => ({
      feeMinor: deliveryQuote.chargedFeeMinor,
      courierPayableFeeMinor: deliveryQuote.courierPayableFeeMinor,
      qualifiedFreeShipping: deliveryQuote.freeShippingApplied,
    }),
    [
      deliveryQuote.chargedFeeMinor,
      deliveryQuote.courierPayableFeeMinor,
      deliveryQuote.freeShippingApplied,
    ]
  )

  const totals = React.useMemo(
    () =>
      computeInboxOrderTotals({
        lines,
        deliveryFeeMinor: deliveryCalc.feeMinor,
        paymentMethod,
      }),
    [deliveryCalc.feeMinor, lines, paymentMethod]
  )

  const baseBlocker = React.useMemo(
    () =>
      getInboxOrderBlocker({
        lines,
        paymentMethod,
        khqrAvailable,
        walletEnabled: activeStore.plan !== "Free",
        locale,
      }),
    [activeStore.plan, khqrAvailable, lines, locale, paymentMethod]
  )

  const blocker =
    baseBlocker ??
    (fulfillmentMode === "delivery" &&
    paymentMethod === "cod" &&
    selectedRateEntry &&
    !selectedRateEntry.provider.supportsCod
      ? isKm
        ? `${selectedRateEntry.provider.name} មិនគាំទ្រការទូទាត់ COD ទេ`
        : `${selectedRateEntry.provider.name} does not support Cash on Delivery`
      : null)

  const handleAddCustom = () => {
    const cleanTitle = customTitle.trim()
    const qtyNum = Number(customQty.trim())
    const parsedPrice = parseMinorAmountInput(customPriceInput, activeCurrency)
    if (!cleanTitle) {
      setCustomError(isKm ? "បញ្ចូលឈ្មោះទំនិញ" : "Enter an item name.")
      return
    }
    if (!Number.isInteger(qtyNum) || qtyNum < 1 || qtyNum > 999) {
      setCustomError(
        isKm ? "ចំនួនត្រូវនៅចន្លោះ 1 ដល់ 999" : "Quantity must be 1–999."
      )
      return
    }
    if (parsedPrice === null) {
      setCustomError(
        activeCurrency === "KHR"
          ? "បញ្ចូលតម្លៃជាប្រាក់រៀល (ឧ. 18000)"
          : "Enter USD amount (e.g. 4.50)"
      )
      return
    }
    setCustomError(null)
    onLinesChange((prev) => [
      ...prev,
      {
        key: `custom:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: "custom",
        title: cleanTitle,
        qty: qtyNum,
        unitPriceMinor: parsedPrice,
      },
    ])
    setCustomTitle("")
    setCustomQty("1")
    setCustomPriceInput("")
    setCustomExpanded(false)
  }

  const buildPayloadItems = () =>
    lines.map((line) =>
      line.kind === "catalog"
        ? {
            kind: "catalog" as const,
            variantId: line.variantId,
            qty: line.qty,
          }
        : {
            kind: "custom" as const,
            title: line.title,
            qty: line.qty,
            unitPriceMinor: line.unitPriceMinor,
          }
    )

  const buildDeliveryExpectation = (): DeliveryQuoteExpectation => ({
    quoteVersion: deliveryQuote.quoteVersion,
    rateId: deliveryQuote.rateId,
    rateVersion: deliveryQuote.rateVersion,
    zoneId: deliveryQuote.zoneId,
    fulfillmentMode: deliveryQuote.fulfillmentMode,
    feeCollectionMode: deliveryQuote.feeCollectionMode,
    currency: deliveryQuote.orderCurrency,
    chargedFeeMinor: deliveryQuote.chargedFeeMinor,
    courierPayableFeeMinor: deliveryQuote.courierPayableFeeMinor,
  })

  const buildDraftDeliveryFields = () => {
    const isManual = canOverrideDeliveryFee && deliveryChoice === "manual"
    const freeOverride = canOverrideDeliveryFee && freeShipping
    return {
      fulfillmentMode,
      deliveryProviderId:
        fulfillmentMode === "delivery" && selectedRateEntry
          ? selectedRateEntry.provider.id
          : null,
      deliveryRateId:
        fulfillmentMode === "delivery" && selectedRateEntry
          ? selectedRateEntry.rate.id
          : null,
      deliveryZoneId:
        fulfillmentMode === "delivery" && selectedZone
          ? selectedZone.id
          : null,
      freeShipping: freeOverride ? true : undefined,
      manualDeliveryFeeMinor: isManual ? manualFeeMinor : null,
      deliveryQuote: buildDeliveryExpectation(),
    }
  }

  const handleSaveOrUpdateDraft = async (): Promise<OrderDraft | null> => {
    if (!conversation || lines.length === 0) return null
    const body = {
      items: buildPayloadItems(),
      currency: activeCurrency,
      ...buildDraftDeliveryFields(),
      deliveryFeeMinor: deliveryCalc.feeMinor,
      note: note.trim() || undefined,
    }
    const res = await runServerAction(() =>
      loadedDraft
        ? updateConversationOrderDraft(
            storeId,
            loadedDraft.id,
            body,
            impersonationSessionId
          )
        : createConversationOrderDraft(
            storeId,
            conversation.id,
            body,
            impersonationSessionId
          )
    )
    if (!res.ok) {
      if (
        res.code === "DELIVERY_QUOTE_STALE" ||
        res.code === "DELIVERY_RATE_UNAVAILABLE"
      ) {
        onRefreshDeliverySettings?.()
      }
      toast.warning({ heading: res.message })
      return null
    }
    onDraftSaved(res.data)
    onSelectDraft(res.data)
    return res.data
  }

  const handleSaveDraftClick = async () => {
    if (!conversation || submittingRef.current || lines.length === 0) return
    submittingRef.current = true
    setSubmitting("save")
    try {
      const saved = await handleSaveOrUpdateDraft()
      if (saved) {
        toast.success({
          heading: loadedDraft
            ? isKm
              ? "បានកែប្រែព្រាងការបញ្ជាទិញ"
              : "Order draft updated"
            : isKm
              ? "បានរក្សាទុកព្រាងការបញ្ជាទិញ"
              : "Order draft saved",
        })
      }
    } finally {
      submittingRef.current = false
      setSubmitting(null)
    }
  }

  const handlePostSummaryClick = async () => {
    if (!conversation || submittingRef.current || lines.length === 0) return
    submittingRef.current = true
    setSubmitting("summary")
    try {
      const summaryText = buildInboxOrderChatSummary({
        storeName,
        customerName: formatCustomerName(conversation.customer),
        lines,
        subtotalMinor: totals.subtotalMinor,
        deliveryFeeMinor: totals.deliveryFeeMinor,
        courierPayableFeeMinor: deliveryQuote.courierPayableFeeMinor,
        totalMinor: totals.totalMinor,
        currency: activeCurrency,
        fulfillmentMode,
        phone,
        address,
        zoneName: selectedZone?.name,
        providerName: deliveryQuote.providerName,
        rateName: deliveryQuote.rateName,
        note,
        locale,
      })
      const sent = await onSendSummaryMessage(summaryText)
      if (sent) {
        toast.success({
          heading: isKm
            ? "បានផ្ញើសង្ខេបទៅការជជែក"
            : "Order summary posted to chat",
        })
      }
    } finally {
      submittingRef.current = false
      setSubmitting(null)
    }
  }

  const handleCancelDraftClick = async (draftId: string) => {
    if (submittingRef.current) return
    submittingRef.current = true
    setSubmitting("cancel")
    try {
      const res = await runServerAction(() =>
        cancelOrderDraft(storeId, draftId, impersonationSessionId)
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      onDraftCancelled(res.data)
      if (selectedDraftId === draftId) {
        onSelectDraft(null)
        onLinesChange([])
        setNote("")
        setDeliveryFeeInput("")
      }
      setCancelDraftTarget(null)
      toast.success({ heading: "Order draft cancelled" })
    } finally {
      submittingRef.current = false
      setSubmitting(null)
    }
  }

  const handleConfirmOrderClick = async () => {
    if (!conversation || submittingRef.current || blocker) return
    submittingRef.current = true
    setSubmitting("confirm")
    try {
      const savedDraft = await handleSaveOrUpdateDraft()
      if (!savedDraft) return

      const confirmRes = await runServerAction(() =>
        confirmOrderDraft(
          storeId,
          savedDraft.id,
          {
            paymentMethod,
            ...buildDraftDeliveryFields(),
            deliveryZoneId:
              fulfillmentMode === "delivery" && selectedZone
                ? selectedZone.id
                : undefined,
            phone: phone.trim() || undefined,
            address:
              fulfillmentMode === "delivery"
                ? address.trim() || undefined
                : "Store pickup",
            note: note.trim() || undefined,
          },
          impersonationSessionId
        )
      )
      if (!confirmRes.ok) {
        if (
          confirmRes.code === "DELIVERY_QUOTE_STALE" ||
          confirmRes.code === "DELIVERY_RATE_UNAVAILABLE"
        ) {
          onRefreshDeliverySettings?.()
        }
        toast.warning({ heading: confirmRes.message })
        return
      }

      let paymentRequestResult:
        | {
            paymentRequest: PaymentRequest
            message: InboxMessage | null
            conversation: InboxConversationItem | null
          }
        | undefined

      if (paymentMethod === "khqr_direct" && sendKhqrNow) {
        const titlePreview =
          savedDraft.items[0]?.title?.slice(0, 100) ?? "Order payment"
        const prRes = await runServerAction(() =>
          createStorePaymentRequest(
            storeId,
            {
              conversationId: conversation.id,
              orderId: confirmRes.data.orderId,
              title: titlePreview,
              expiresInMinutes: 15,
            },
            impersonationSessionId
          )
        )
        if (!prRes.ok) {
          toast.warning({
            heading: "Order created, but KHQR link failed",
            description: prRes.message,
          })
        } else {
          paymentRequestResult = {
            paymentRequest: prRes.data.paymentRequest,
            message: prRes.data.message,
            conversation: prRes.data.conversation
              ? {
                  ...conversation,
                  ...prRes.data.conversation,
                  customer: conversation.customer,
                }
              : null,
          }
          if (typeof window !== "undefined" && navigator.clipboard) {
            const url = buildPublicPayUrl(
              window.location.origin,
              prRes.data.paymentRequest.publicToken
            )
            void navigator.clipboard.writeText(url)
          }
        }
      }

      onDraftConfirmed({
        ...confirmRes.data,
        paymentRequestResult,
      })

      onSelectDraft(null)
      onLinesChange([])
      setNote("")
      setDeliveryFeeInput("")

      toast.success({
        heading: paymentRequestResult
          ? isKm
            ? "បានបង្កើតការបញ្ជាទិញ និងផ្ញើ KHQR"
            : "Order confirmed and KHQR sent"
          : isKm
            ? "បានបញ្ជាក់ការបញ្ជាទិញ"
            : "Order created",
      })
    } finally {
      submittingRef.current = false
      setSubmitting(null)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-primary">
      <div className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border-gray px-4">
        <SegmentedToggleGroup.Root
          value={activeTab}
          onValueChange={(next) => onTabChange(next as RightPaneTab)}
          size="regular"
          aria-label="Conversation right pane view"
        >
          <SegmentedToggleGroup.Item value="order">
            <span
              className={cn(
                "inline-flex items-center gap-1.5",
                isKm && "leading-relaxed"
              )}
            >
              <span>{isKm ? "ការបញ្ជាទិញ" : "Order"}</span>
              {totals.itemCount > 0 || activeDrafts.length > 0 ? (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-blue-muted-fill px-1.5 text-body-micro-medium text-blue-emphasis tabular-nums">
                  {totals.itemCount > 0
                    ? totals.itemCount
                    : activeDrafts.length}
                </span>
              ) : null}
            </span>
          </SegmentedToggleGroup.Item>
          <SegmentedToggleGroup.Item value="customer">
            <span
              className={cn(
                "inline-flex items-center gap-1.5",
                isKm && "leading-relaxed"
              )}
            >
              <span>{isKm ? "អតិថិជន" : "Customer"}</span>
              {customerOrders.length > 0 ? (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-bg-tertiary px-1.5 text-body-micro-medium text-text-secondary tabular-nums">
                  {customerOrders.length}
                </span>
              ) : null}
            </span>
          </SegmentedToggleGroup.Item>
        </SegmentedToggleGroup.Root>

        <Button
          type="button"
          mode="ghost"
          size="icon-sm"
          aria-label="Close workspace panel"
          onClick={onClose}
        >
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" className="size-4" />
        </Button>
      </div>

      {!conversation ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            size="inline"
            icon="user-plus"
            title="No conversation selected"
            description="Select a Telegram conversation to build an order or view customer history."
          />
        </div>
      ) : activeTab === "customer" ? (
        <ScrollArea className="min-h-0 flex-1">
          <CustomerContextBody
            conversation={conversation}
            orders={customerOrders}
            stats={customerStats}
            loading={customerContextLoading}
            currency={displayCurrency}
            locale={locale}
          />
        </ScrollArea>
      ) : !canReply ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            size="inline"
            icon="lock"
            title="Read-only inbox access"
            description="Switch to a role with inbox reply permissions to create and confirm orders."
          />
        </div>
      ) : (
        <>
          <ScrollArea className="min-h-0 min-w-0 flex-1">
            <div className="flex flex-col gap-5 px-4 py-5">
              {activeDrafts.length > 0 ? (
                <div className="flex flex-col gap-2 rounded-xl bg-bg-secondary p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-body-mini-medium text-text-secondary">
                      {isKm ? "ព្រាងរក្សាទុក" : "Saved drafts"}
                    </span>
                    {loadedDraft ? (
                      <Button
                        type="button"
                        mode="ghost"
                        size="micro"
                        onClick={() => {
                          onSelectDraft(null)
                          onLinesChange([])
                          setNote("")
                          setDeliveryFeeInput("")
                        }}
                      >
                        {isKm ? "បង្កើតថ្មី" : "New order"}
                      </Button>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {activeDrafts.map((draft) => {
                      const active = draft.id === loadedDraft?.id
                      return (
                        <div
                          key={draft.id}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-body-mini-regular transition-none",
                            active
                              ? "bg-bg-primary text-text-primary ring-1 ring-inset ring-border"
                              : "bg-transparent text-text-secondary hover:bg-control-hover/70"
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectDraft(draft)}
                            className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 text-left"
                          >
                            <span className="truncate font-medium">
                              {draft.items.length}{" "}
                              {draft.items.length === 1 ? "item" : "items"}
                            </span>
                            <span className="shrink-0 tabular-nums">
                              {formatMinor(draft.totalMinor, draft.currency)}
                            </span>
                          </button>
                          <Button
                            type="button"
                            mode="ghost"
                            size="icon-xs"
                            aria-label="Cancel draft"
                            disabled={submitting !== null}
                            onClick={() => setCancelDraftTarget(draft)}
                          >
                            <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                          </Button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : null}

              {customerOrders.length > 0 ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <button
                      type="button"
                      aria-expanded={pastOrdersExpanded}
                      onClick={() => setPastOrdersExpanded((v) => !v)}
                      className="-mx-2 flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-body-mini-medium text-text-secondary transition-none hover:bg-control-hover/50 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>
                        {isKm ? "ការបញ្ជាទិញមុនៗ" : "Past orders"} (
                        <span className="tabular-nums">
                          {customerOrders.length}
                        </span>
                        )
                      </span>
                      <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} aria-hidden="true" className={cn(
                                                                                "size-3.5 transition-transform duration-150 ease-out motion-reduce:transition-none",
                                                                                !pastOrdersExpanded && "-rotate-90"
                                                                              )} />
                    </button>
                    {pastOrdersExpanded ? (
                      <div className="flex flex-col divide-y divide-border-gray">
                        {customerOrders.slice(0, 4).map((ord) => {
                          const badge = PAST_ORDER_BADGE[ord.status] ?? {
                            label: ord.status,
                            type: "gray" as const,
                          }
                          return (
                            <Link
                              key={ord.id}
                              href={`/dashboard/orders?order=${ord.id}`}
                              className="-mx-2 flex items-center justify-between gap-2 rounded-lg px-2 py-2 text-body-mini-regular transition-none hover:bg-control-hover/60"
                            >
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="font-mono text-text-primary tabular-nums">
                                  #{ord.orderNumber}
                                </span>
                                <Badge
                                  title={badge.label}
                                  type={badge.type}
                                  size="micro"
                                />
                              </div>
                              <span className="inline-flex shrink-0 items-center gap-1 font-medium text-text-primary tabular-nums">
                                {formatMoneyOrFallback(
                                  ord.totalMinor,
                                  ord.currency as Currency
                                )}
                                <HugeiconsIcon icon={ArrowUpRightIcon} strokeWidth={2} aria-hidden="true" className="size-3.5 text-text-tertiary" />
                              </span>
                            </Link>
                          )
                        })}
                      </div>
                    ) : null}
                  </div>
                  <Separator />
                </>
              ) : null}

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "truncate text-body-small-medium text-text-primary",
                      containsKhmer(formatCustomerName(conversation.customer)) &&
                        "leading-relaxed"
                    )}
                  >
                    {formatCustomerName(conversation.customer)}
                  </span>
                  <SegmentedTabs.Root
                    size="micro"
                    value={
                      deliverySettings?.pickupEnabled === false
                        ? "delivery"
                        : fulfillmentMode
                    }
                    onValueChange={(next) =>
                      setFulfillmentMode(next as FulfillmentMode)
                    }
                  >
                    <SegmentedTabs.List aria-label="Fulfillment mode">
                      <SegmentedTabs.Trigger value="delivery">
                        {isKm ? "ដឹកជញ្ជូន" : "Delivery"}
                      </SegmentedTabs.Trigger>
                      {deliverySettings?.pickupEnabled !== false ? (
                        <SegmentedTabs.Trigger value="pickup">
                          {isKm ? "ទទួលនៅហាង" : "Pickup"}
                        </SegmentedTabs.Trigger>
                      ) : null}
                    </SegmentedTabs.List>
                  </SegmentedTabs.Root>
                </div>

                <Input
                  label={isKm ? "លេខទូរស័ព្ទ" : "Phone"}
                  placeholder="012 345 678"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />

                {fulfillmentMode === "delivery" ? (
                  <div className="flex flex-col gap-3">
                    <Input
                      label={isKm ? "អាសយដ្ឋានដឹកជញ្ជូន" : "Delivery address"}
                      placeholder="Street, sangkat, khan"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                    />
                    <div className="flex flex-col gap-1.5">
                      <label
                        id={deliveryLabelId}
                        htmlFor={deliveryTriggerId}
                        className="text-body-mini-medium text-text-secondary"
                      >
                        {isKm ? "ក្រុមហ៊ុនដឹក និងតម្លៃ" : "Delivery carrier & rate"}
                      </label>
                      <Combobox.Root
                        open={deliveryComboboxOpen}
                        onOpenChange={setDeliveryComboboxOpen}
                      >
                        <Combobox.Trigger
                          id={deliveryTriggerId}
                          aria-labelledby={`${deliveryLabelId} ${deliveryTriggerId}`}
                          fullSizeAndButtonWithChevronToTheRight
                          className="w-full"
                          iconStart={
                            selectedRateEntry ? (
                              <DeliveryProviderLogo
                                code={selectedRateEntry.provider.code}
                                name={selectedRateEntry.provider.name}
                                size="xs"
                              />
                            ) : (
                              <TruckIcon
                                aria-hidden="true"
                                className="size-3.5 shrink-0 text-text-tertiary"
                              />
                            )
                          }
                        >
                          {selectedRateEntry
                            ? `${selectedRateEntry.provider.name} — ${selectedRateEntry.rate.name}`
                            : selectedZone
                              ? `Zone: ${selectedZone.name}`
                              : deliveryChoice === "manual" &&
                                  canOverrideDeliveryFee
                                ? isKm
                                  ? "កំណត់តម្លៃដឹកដោយដៃ"
                                  : "Manual override"
                                : isKm
                                  ? "ថ្លៃដឹកស្តង់ដារ"
                                  : "Store flat delivery rate"}
                        </Combobox.Trigger>
                        <Combobox.Content
                          align="start"
                          fullWidth
                          sideOffset={6}
                          className="border border-border-gray"
                        >
                          <Combobox.Command>
                            <Combobox.Input
                              placeholder={
                                isKm
                                  ? "ស្វែងរកក្រុមហ៊ុនដឹក..."
                                  : "Search carriers or rates"
                              }
                              autoFocus
                            />
                            <Combobox.List height={240}>
                              <Combobox.Empty>
                                {isKm
                                  ? "រកមិនឃើញក្រុមហ៊ុនដឹកទេ"
                                  : "No carriers or rates found"}
                              </Combobox.Empty>
                              <Combobox.Group>
                                {rateOptions.map(({ provider, rate }) => {
                                  const optionValue = `rate:${rate.id}`
                                  const selected =
                                    deliveryChoice === optionValue
                                  return (
                                    <Combobox.Item
                                      key={rate.id}
                                      value={optionValue}
                                      keywords={[
                                        provider.name,
                                        provider.nameKm,
                                        rate.name,
                                      ]}
                                      disableTooltip
                                      start={
                                        <DeliveryProviderLogo
                                          code={provider.code}
                                          name={provider.name}
                                          size="sm"
                                        />
                                      }
                                      end={
                                        selected ? (
                                          {
                                            name: "check",
                                            className: "text-text-secondary",
                                          }
                                        ) : (
                                          <span
                                            aria-hidden="true"
                                            className="size-4 shrink-0"
                                          />
                                        )
                                      }
                                      onSelect={() => {
                                        setDeliveryChoice(optionValue)
                                        setFreeShipping(false)
                                        setDeliveryComboboxOpen(false)
                                      }}
                                    >
                                      <span className="flex w-full items-center justify-between gap-2">
                                        <span className="truncate">
                                          {provider.name} — {rate.name}
                                        </span>
                                        <span className="shrink-0 text-text-tertiary tabular-nums">
                                          {formatMinor(
                                            rate.feeMinor,
                                            rate.currency
                                          )}
                                          {rate.feeCollectionMode ===
                                          "pay_to_courier"
                                            ? " (courier)"
                                            : ""}
                                        </span>
                                      </span>
                                    </Combobox.Item>
                                  )
                                })}
                                {effectiveZones.map((zone) => {
                                  const optionValue = `zone:${zone.id}`
                                  const selected =
                                    deliveryChoice === optionValue
                                  return (
                                    <Combobox.Item
                                      key={zone.id}
                                      value={optionValue}
                                      keywords={[zone.name, "zone"]}
                                      disableTooltip
                                      start={
                                        <span className="inline-flex size-5 shrink-0 items-center justify-center text-text-tertiary">
                                          <TruckIcon
                                            aria-hidden="true"
                                            className="size-4 shrink-0"
                                          />
                                        </span>
                                      }
                                      end={
                                        selected ? (
                                          {
                                            name: "check",
                                            className: "text-text-secondary",
                                          }
                                        ) : (
                                          <span
                                            aria-hidden="true"
                                            className="size-4 shrink-0"
                                          />
                                        )
                                      }
                                      onSelect={() => {
                                        setDeliveryChoice(optionValue)
                                        setFreeShipping(false)
                                        setDeliveryComboboxOpen(false)
                                      }}
                                    >
                                      <span className="flex w-full items-center justify-between gap-2">
                                        <span className="truncate">
                                          Zone: {zone.name}
                                        </span>
                                        <span className="shrink-0 text-text-tertiary tabular-nums">
                                          {formatMinor(
                                            zone.feeMinor,
                                            zone.currency ?? activeCurrency
                                          )}
                                        </span>
                                      </span>
                                    </Combobox.Item>
                                  )
                                })}
                                <Combobox.Item
                                  value="fallback"
                                  keywords={["store flat rate", "fallback"]}
                                  disableTooltip
                                  start={
                                    <span className="inline-flex size-5 shrink-0 items-center justify-center text-text-tertiary">
                                      <TruckIcon
                                        aria-hidden="true"
                                        className="size-4 shrink-0"
                                      />
                                    </span>
                                  }
                                  end={
                                    deliveryChoice === "fallback" ? (
                                      {
                                        name: "check",
                                        className: "text-text-secondary",
                                      }
                                    ) : (
                                      <span
                                        aria-hidden="true"
                                        className="size-4 shrink-0"
                                      />
                                    )
                                  }
                                  onSelect={() => {
                                    setDeliveryChoice("fallback")
                                    setFreeShipping(false)
                                    setDeliveryComboboxOpen(false)
                                  }}
                                >
                                  <span className="flex w-full items-center justify-between gap-2">
                                    <span className="truncate">
                                      Store flat rate
                                    </span>
                                    <span className="shrink-0 text-text-tertiary tabular-nums">
                                      {formatMinor(
                                        deliverySettings?.fallbackFlatFeeMinor ??
                                          0,
                                        deliverySettings?.fallbackCurrency ??
                                          activeCurrency
                                      )}
                                    </span>
                                  </span>
                                </Combobox.Item>
                                {canOverrideDeliveryFee ? (
                                  <Combobox.Item
                                    value="manual"
                                    keywords={[
                                      "manual",
                                      "custom",
                                      "override",
                                      "កំណត់តម្លៃដឹកដោយដៃ",
                                    ]}
                                    start={
                                      <span className="inline-flex size-5 shrink-0 items-center justify-center text-text-tertiary">
                                        <TruckIcon
                                          aria-hidden="true"
                                          className="size-4 shrink-0"
                                        />
                                      </span>
                                    }
                                    end={
                                      deliveryChoice === "manual"
                                        ? {
                                            name: "check",
                                            className: "text-text-secondary",
                                          }
                                        : undefined
                                    }
                                    onSelect={() => {
                                      setDeliveryChoice("manual")
                                      setFreeShipping(false)
                                      setDeliveryComboboxOpen(false)
                                    }}
                                  >
                                    {isKm
                                      ? "កំណត់តម្លៃដឹកដោយដៃ"
                                      : "Custom manual fee"}
                                  </Combobox.Item>
                                ) : null}
                              </Combobox.Group>
                            </Combobox.List>
                          </Combobox.Command>
                        </Combobox.Content>
                      </Combobox.Root>
                    </div>

                    {canOverrideDeliveryFee ? (
                      <div className="flex items-end gap-2">
                        {deliveryChoice === "manual" ? (
                          <div className="min-w-0 flex-1">
                            <Input
                              label={
                                isKm
                                  ? `ថ្លៃដឹក (${activeCurrency})`
                                  : `Manual fee (${activeCurrency})`
                              }
                              placeholder={activeCurrency === "KHR" ? "0" : "0.00"}
                              inputMode="decimal"
                              disabled={freeShipping}
                              value={freeShipping ? "0" : deliveryFeeInput}
                              onChange={(e) => setDeliveryFeeInput(e.target.value)}
                            />
                          </div>
                        ) : null}
                        <Button
                          type="button"
                          mode={freeShipping ? "secondary" : "ghost"}
                          onClick={() => setFreeShipping((v) => !v)}
                        >
                          {isKm ? "ដឹកហ្វ្រី" : "Free shipping"}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <Separator />

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-body-small-medium text-text-primary">
                    {isKm ? "ទំនិញ" : "Items"} (
                    <span className="tabular-nums">{totals.itemCount}</span>)
                  </span>
                  <Button
                    type="button"
                    mode="ghost"
                    size="micro"
                    onClick={() => setCustomExpanded((v) => !v)}
                  >
                    <HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                    <span>{isKm ? "ទំនិញផ្ទាល់ខ្លួន" : "Custom item"}</span>
                  </Button>
                </div>

                <SearchField
                  value={searchInput}
                  placeholder={
                    isKm
                      ? "ស្វែងរកទំនិញ (Enter ដើម្បីបន្ថែម)"
                      : "Add product by name or SKU (Enter)"
                  }
                  clearLabel="Clear product search"
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      const match = firstAddableInboxVariant(
                        visibleSearchResults,
                        searchInput,
                        activeCurrency
                      )
                      if (match) {
                        handleAddVariant(match.product, match.variant)
                        setSearchInput("")
                      }
                    }
                  }}
                />

                {searchInput.trim() || lines.length === 0 ? (
                  <ScrollArea
                    className="rounded-xl bg-bg-secondary"
                    viewportClassName="max-h-48"
                  >
                    <div className="divide-y divide-border-gray">
                    {loadingCatalog && visibleSearchResults.length === 0 ? (
                      <div className="px-3 py-3 text-body-mini-regular text-text-tertiary">
                        Loading store catalog...
                      </div>
                    ) : visibleSearchResults.length === 0 ? (
                      <div className="px-3 py-3 text-body-mini-regular text-text-tertiary">
                        {isKm ? "រកមិនឃើញទំនិញទេ" : "No matching items"}
                      </div>
                    ) : (
                      visibleSearchResults.map((product) => {
                        const primaryVariant = product.variants[0]
                        if (!primaryVariant) return null
                        const outOfStock =
                          product.fulfillmentType === "physical" &&
                          product.variants.every((v) => v.availableQty <= 0)
                        const thumbUrl = toSafeMediaUrl(product.imageUrl)

                        return (
                          <div
                            key={product.id}
                            className="flex flex-col gap-1.5 px-3 py-2.5"
                          >
                            <div className="flex items-center gap-2.5">
                              {thumbUrl ? (
                                <div className="size-9 shrink-0 overflow-hidden rounded-lg bg-bg-primary ring-1 ring-inset ring-border">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={thumbUrl}
                                    alt={product.name}
                                    className="block size-full object-cover"
                                  />
                                </div>
                              ) : (
                                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-bg-primary text-text-tertiary ring-1 ring-inset ring-border">
                                  <PackageIcon
                                    aria-hidden="true"
                                    className="size-4"
                                  />
                                </div>
                              )}
                              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span
                                  className={cn(
                                    "truncate text-body-mini-medium text-text-primary",
                                    (isKm || containsKhmer(product.name)) &&
                                      "leading-relaxed"
                                  )}
                                >
                                  {isKm && product.nameKm.trim()
                                    ? product.nameKm
                                    : product.name}
                                </span>
                                <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                                  {outOfStock
                                    ? isKm
                                      ? "អស់ស្តុក"
                                      : "Out of stock"
                                    : `${product.totalAvailableQty} left`}
                                </span>
                              </div>
                              {product.variants.length === 1 ? (
                                <Button
                                  type="button"
                                  mode="secondary"
                                  size="micro"
                                  disabled={outOfStock}
                                  onClick={() => {
                                    handleAddVariant(product, primaryVariant)
                                    setSearchInput("")
                                  }}
                                >
                                  <span className="tabular-nums">
                                    {formatMinor(
                                      primaryVariant.priceMinor,
                                      primaryVariant.currency
                                    )}
                                  </span>
                                </Button>
                              ) : null}
                            </div>

                            {product.variants.length > 1 ? (
                              <div className="flex flex-wrap gap-1.5 pl-11">
                                {product.variants.map((variant) => {
                                  const variantOos =
                                    product.fulfillmentType === "physical" &&
                                    variant.availableQty <= 0
                                  return (
                                    <Button
                                      key={variant.id}
                                      type="button"
                                      mode="secondary"
                                      size="micro"
                                      disabled={variantOos}
                                      onClick={() => {
                                        handleAddVariant(product, variant)
                                        setSearchInput("")
                                      }}
                                    >
                                      <span className="tabular-nums">
                                        {variant.title} ·{" "}
                                        {formatMinor(
                                          variant.priceMinor,
                                          variant.currency
                                        )}
                                      </span>
                                    </Button>
                                  )
                                })}
                              </div>
                            ) : null}
                          </div>
                        )
                      })
                    )}
                    </div>
                  </ScrollArea>
                ) : null}

                {customExpanded ? (
                  <div className="flex flex-col gap-2.5 rounded-xl bg-bg-secondary p-3">
                    <Input
                      label={isKm ? "ឈ្មោះទំនិញ" : "Item name"}
                      placeholder={
                        isKm ? "ឧ. ដឹកជញ្ជូនរហ័ស" : "e.g. Gift wrap"
                      }
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                    />
                    <div className="grid grid-cols-2 items-start gap-2.5">
                      <Input
                        label={isKm ? "ចំនួន" : "Qty"}
                        placeholder="1"
                        inputMode="numeric"
                        value={customQty}
                        onChange={(e) => setCustomQty(e.target.value)}
                      />
                      <Input
                        label={
                          isKm
                            ? `តម្លៃ (${activeCurrency})`
                            : `Price (${activeCurrency})`
                        }
                        placeholder={
                          activeCurrency === "KHR" ? "18000" : "4.50"
                        }
                        inputMode="decimal"
                        value={customPriceInput}
                        onChange={(e) => setCustomPriceInput(e.target.value)}
                      />
                    </div>
                    {customError ? (
                      <span className="text-body-micro-regular text-red-emphasis">
                        {customError}
                      </span>
                    ) : null}
                    <div className="flex justify-end gap-1.5">
                      <Button
                        type="button"
                        mode="ghost"
                        size="micro"
                        onClick={() => setCustomExpanded(false)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        mode="secondary"
                        size="micro"
                        onClick={handleAddCustom}
                      >
                        Add line
                      </Button>
                    </div>
                  </div>
                ) : null}

                {lineFeedback ? (
                  <span className="text-body-micro-regular text-amber-emphasis">
                    {lineFeedback}
                  </span>
                ) : null}

                {lines.length > 0 ? (
                  <div className="flex flex-col divide-y divide-border-gray">
                    {lines.map((line) => (
                      <div
                        key={line.key}
                        className="flex items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span
                            className={cn(
                              "truncate text-body-small-medium text-text-primary",
                              containsKhmer(line.title) && "leading-relaxed"
                            )}
                          >
                            {line.title}
                          </span>
                          <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                            {formatMinor(line.unitPriceMinor, activeCurrency)}{" "}
                            {line.kind === "custom" ? "· custom" : "each"}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <div className="inline-flex items-center rounded-lg bg-bg-secondary p-0.5">
                            <Button
                              type="button"
                              mode="ghost"
                              size="icon-xs"
                              aria-label={`Decrease quantity for ${line.title}`}
                              onClick={() =>
                                onLinesChange((prev) =>
                                  updateDraftLineQty(prev, line.key, -1)
                                )
                              }
                            >
                              <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                            </Button>
                            <span className="min-w-6 text-center text-body-mini-medium text-text-primary tabular-nums">
                              {line.qty}
                            </span>
                            <Button
                              type="button"
                              mode="ghost"
                              size="icon-xs"
                              aria-label={`Increase quantity for ${line.title}`}
                              onClick={() =>
                                onLinesChange((prev) =>
                                  updateDraftLineQty(prev, line.key, 1)
                                )
                              }
                            >
                              <HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                            </Button>
                          </div>
                          <span className="min-w-14 text-right text-body-small-medium text-text-primary tabular-nums">
                            {formatMinor(
                              line.qty * line.unitPriceMinor,
                              activeCurrency
                            )}
                          </span>
                          <Button
                            type="button"
                            mode="ghost"
                            size="icon-xs"
                            aria-label={`Remove ${line.title}`}
                            onClick={() =>
                              onLinesChange((prev) =>
                                prev.filter((item) => item.key !== line.key)
                              )
                            }
                          >
                            <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              <Separator />

              <div className="flex flex-col gap-3">
                <span className="text-body-small-medium text-text-primary">
                  {isKm ? "វិធីទូទាត់" : "Payment method"}
                </span>
                <RadioGroup
                  aria-label={isKm ? "វិធីទូទាត់" : "Payment method"}
                  value={paymentMethod}
                  onValueChange={(next) =>
                    setPaymentMethod(next as DraftPaymentMethod)
                  }
                >
                  <div className="grid w-full grid-cols-2 gap-x-3 gap-y-2.5">
                    {PAYMENT_OPTIONS.map((option) => (
                      <RadioGroupItem key={option.id} value={option.id}>
                        {isKm ? option.labelKm : option.label}
                      </RadioGroupItem>
                    ))}
                  </div>
                </RadioGroup>

                {paymentMethod === "khqr_direct" ? (
                  <div className="rounded-lg bg-bg-secondary">
                    <Checkbox
                      checked={sendKhqrNow}
                      onCheckedChange={(checked) =>
                        setSendKhqrNow(checked === true)
                      }
                      className="w-full px-3 py-2.5 text-body-mini-regular text-text-primary"
                    >
                      {isKm
                        ? "ផ្ញើកូដ KHQR ចូលការជជែកភ្លាមៗ"
                        : "Send KHQR payment link to chat right away"}
                    </Checkbox>
                  </div>
                ) : null}

                <Input
                  label={isKm ? "ចំណាំការបញ្ជាទិញ" : "Order note"}
                  placeholder={
                    isKm
                      ? "ម៉ោងដឹក ឬព័ត៌មានបន្ថែម"
                      : "Delivery instructions or customer request"
                  }
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            </div>
          </ScrollArea>

          <div className="shrink-0 border-t border-border-gray bg-bg-secondary px-4 py-4">
            <div className="flex flex-col gap-1.5 text-body-mini-regular">
              <div className="flex items-baseline justify-between gap-2 text-text-secondary">
                <span>{isKm ? "តម្លៃទំនិញ" : "Subtotal"}</span>
                <span className="tabular-nums">
                  {formatMinor(totals.subtotalMinor, activeCurrency)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 text-text-secondary">
                <span className="truncate">
                  {isKm ? "ការដឹកជញ្ជូន" : "Delivery"}
                  {deliveryQuote.providerName
                    ? ` (${deliveryQuote.providerName})`
                    : ""}
                  {deliveryCalc.qualifiedFreeShipping ? " · Free" : ""}
                </span>
                <span className="shrink-0 tabular-nums">
                  {deliveryQuote.feeCollectionMode === "pay_to_courier" &&
                  deliveryQuote.courierPayableFeeMinor > 0
                    ? isKm
                      ? "ទូទាត់ឱ្យអ្នកដឹក"
                      : "Pay to courier"
                    : totals.deliveryFeeMinor === 0
                      ? "Free"
                      : formatMinor(totals.deliveryFeeMinor, activeCurrency)}
                </span>
              </div>
              {deliveryQuote.courierPayableFeeMinor > 0 ? (
                <div className="flex items-baseline justify-between gap-2 text-text-tertiary">
                  <span>
                    {isKm ? "ថ្លៃដឹកបង់ឱ្យអ្នកដឹក" : "Pay to courier"}
                  </span>
                  <span className="tabular-nums">
                    {formatMinor(
                      deliveryQuote.courierPayableFeeMinor,
                      activeCurrency
                    )}
                  </span>
                </div>
              ) : null}
              <div className="mt-1 flex items-baseline justify-between gap-2 border-t border-border-gray pt-2 text-body-regular-medium text-text-primary">
                <span>
                  {isKm ? "សរុប" : "Total"} ({activeCurrency})
                </span>
                <span className="tabular-nums">
                  {formatMinor(totals.totalMinor, activeCurrency)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 text-body-micro-regular text-text-tertiary">
                <span>{isKm ? "ត្រូវទទួលបន្ថែម" : "Still to collect"}</span>
                <span className="tabular-nums">
                  {formatMinor(totals.stillToCollectMinor, activeCurrency)}
                </span>
              </div>
            </div>

            {blocker ? (
              <p className="mt-3 rounded-lg bg-amber-muted-fill px-3 py-2 text-body-micro-regular text-amber-emphasis">
                {blocker}
              </p>
            ) : null}

            <div className="mt-3.5 flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  mode="secondary"
                  iconStart={<HugeiconsIcon icon={SentIcon} strokeWidth={2} aria-hidden="true" />}
                  loading={{ isLoading: submitting === "summary" }}
                  disabled={submitting !== null || lines.length === 0}
                  onClick={() => void handlePostSummaryClick()}
                >
                  {isKm ? "ផ្ញើសង្ខេប" : "Post summary"}
                </Button>
                <Button
                  type="button"
                  mode="secondary"
                  iconStart={<HugeiconsIcon icon={FloppyDiskIcon} strokeWidth={2} aria-hidden="true" />}
                  loading={{ isLoading: submitting === "save" }}
                  disabled={submitting !== null || lines.length === 0}
                  onClick={() => void handleSaveDraftClick()}
                >
                  {loadedDraft
                    ? isKm
                      ? "រក្សាទុកកែប្រែ"
                      : "Save changes"
                    : isKm
                      ? "រក្សាទុកព្រាង"
                      : "Save draft"}
                </Button>
              </div>
              <Button
                type="button"
                mode="primary"
                iconStart={<HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" />}
                loading={{ isLoading: submitting === "confirm" }}
                disabled={submitting !== null || Boolean(blocker)}
                onClick={() => void handleConfirmOrderClick()}
              >
                {paymentMethod === "khqr_direct" && sendKhqrNow
                  ? isKm
                    ? "បញ្ជាក់ និងផ្ញើ KHQR"
                    : "Confirm & send KHQR"
                  : isKm
                    ? "បញ្ជាក់ការបញ្ជាទិញ"
                    : "Confirm order"}
              </Button>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={cancelDraftTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && submitting !== "cancel") {
            setCancelDraftTarget(null)
          }
        }}
        variant="destructive"
        overlayZIndex={inDrawer ? "drawer" : "dialog"}
        title={isKm ? "បោះបង់ព្រាងការបញ្ជាទិញ?" : "Cancel order draft?"}
        description={
          isKm
            ? "សកម្មភាពនេះនឹងបោះបង់ព្រាងនេះ និងបញ្ចេញស្តុកដែលបានបម្រុងទុក។"
            : "This cancels the saved order draft and releases any reserved stock."
        }
        confirmText={isKm ? "បោះបង់ព្រាង" : "Cancel draft"}
        cancelText={isKm ? "រក្សាទុក" : "Keep draft"}
        isLoading={submitting === "cancel"}
        onConfirm={() => {
          if (cancelDraftTarget) {
            void handleCancelDraftClick(cancelDraftTarget.id)
          }
        }}
      />
    </div>
  )
}

function formatMoneyOrFallback(minor: number, currency: Currency): string {
  try {
    return formatMinor(minor, currency)
  } catch {
    return `${minor}`
  }
}
