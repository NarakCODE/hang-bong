"use client"

import * as React from "react"
import { usePathname } from "next/navigation"

import { defaultBotUiConfig, type BotUiConfig } from "@hangbong/contracts"
import { toast } from "@workspace/ui/components/ui/toast"
import { useMerchantWorkspace } from "@/components/auth/access-provider"
import {
  runServerAction,
  useCategories,
  useMembers,
  useOrders,
  useProducts,
  useStockHistory,
  useStore,
} from "@/hooks"
import {
  adjustStock as adjustStockAction,
  createCategory as createCategoryAction,
  createProduct as createProductAction,
  deleteProduct as deleteProductAction,
  postProductToChannel as postProductToChannelAction,
  updateCategory as updateCategoryAction,
  updateProduct as updateProductAction,
} from "@/lib/api/catalog"
import {
  buildPaymentConfigPatch,
  mapApiCategoryToUi,
  mapApiMemberToStaff,
  mapApiOrderToUi,
  mapApiProductToUi,
  mapStockAdjustmentLogToUi,
  mapStockReasonToApi,
  mapStoreRecordToWorkspace,
} from "@/lib/api/mappers"
import {
  cancelOrder as cancelOrderAction,
  fulfillOrder as fulfillOrderAction,
  verifyOrderPayment as verifyOrderPaymentAction,
} from "@/lib/api/orders"
import {
  connectStoreBot as connectStoreBotAction,
  createOwnerTelegramLink as createOwnerTelegramLinkAction,
  disconnectStoreBot as disconnectStoreBotAction,
  reconnectStoreBot as reconnectStoreBotAction,
  updateBotUi as updateBotUiAction,
  updatePaymentConfig as updatePaymentConfigAction,
  updateStoreBasics as updateStoreBasicsAction,
} from "@/lib/api/stores"
import {
  createInvitation as createInvitationAction,
  updateMember as updateMemberAction,
} from "@/lib/api/team"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  getStoreLogoUrl,
  hasStorePermission,
  type CategoryRecord,
  type Currency,
  type Locale,
  type OrderRecord,
  type OrderStatus,
  type OwnerProfile,
  type ProductRecord,
  type StaffMember,
  type StockAdjustmentReason,
  type StockHistoryEntry,
  type StoreRole,
  type StoreWorkspace,
} from "@/lib/hangbong-types"

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface HangBongContextValue {
  ownerProfile: OwnerProfile
  stores: StoreWorkspace[]
  activeStore: StoreWorkspace
  setActiveStoreId: (id: string) => void
  role: StoreRole
  locale: Locale
  setLocale: (locale: Locale) => void
  currency: Currency
  setCurrency: (currency: Currency) => void
  orders: OrderRecord[]
  awaitingVerificationCount: number
  approveOrderPayment: (orderId: string) => void
  rejectOrderPayment: (orderId: string, reason: string) => void
  advanceOrderStatus: (orderId: string, nextStatus: OrderStatus) => void
  products: ProductRecord[]
  categories: CategoryRecord[]
  stockHistory: StockHistoryEntry[]
  adjustStock: (input: {
    productId: string
    variantId: string
    delta: number
    reason: StockAdjustmentReason
    note?: string
  }) => void
  addProduct: (
    product: Omit<ProductRecord, "id"> & { postToChannel?: boolean }
  ) => void
  updateProduct: (
    productId: string,
    patch: Partial<Omit<ProductRecord, "id">>
  ) => Promise<boolean>
  deleteProduct: (productId: string) => Promise<boolean>
  postProductToChannel: (productId: string) => Promise<boolean>
  toggleCategory: (categoryId: string) => void
  reorderCategory: (categoryId: string, direction: "up" | "down") => void
  addCategory: (
    name: string,
    nameKm?: string
  ) => Promise<CategoryRecord | null>
  botUiConfig: BotUiConfig
  updateStoreBotUiConfig: (config: BotUiConfig) => Promise<boolean>
  updateStoreSettings: (
    patch: Partial<
      Pick<
        StoreWorkspace,
        | "name"
        | "slug"
        | "currency"
        | "supportHandle"
        | "telegramChannelId"
        | "botUsername"
        | "botConnected"
        | "webhookHealthy"
        | "paymentMode"
        | "bakongAccountId"
        | "accountInformation"
        | "acquiringBank"
        | "staticQrImageUrl"
      >
    >
  ) => void
  connectStoreBotToken: (
    botToken: string
  ) => Promise<
    { ok: true; botUsername: string | null } | { ok: false; message: string }
  >
  dismissOnboarding: () => void
  staff: StaffMember[]
  toggleStaffAlerts: (staffId: string) => void
  linkCurrentStaffTelegram: () => void
  inviteStaff: (input: { name: string; email: string; role: StoreRole }) => void
}

const EMPTY_STORE: StoreWorkspace = {
  id: "",
  name: "HangBong",
  slug: "hangbong",
  location: "",
  logoUrl: getStoreLogoUrl("hangbong"),
  currency: "USD",
  plan: "Free",
  maxProducts: 15,
  botUsername: "",
  botConnected: false,
  webhookHealthy: false,
  supportHandle: "",
  paymentMode: "emvco_khqr",
  bakongAccountId: "",
  kycStatus: "unsubmitted",
  onboarding: {
    basicsDone: false,
    botDone: false,
    khqrDone: false,
    dismissed: false,
  },
  uiConfig: {
    displayName: "HangBong",
    tagline: "",
    announcement: "",
    showAnnouncement: false,
    accentPreset: "cobalt",
    productLayout: "grid_2col",
    radius: "rounded",
    outOfStockBehavior: "show_badge",
    checkoutFields: {
      phone: true,
      address: true,
      note: true,
    },
  },
}

const HangBongContext = React.createContext<HangBongContextValue | null>(null)

/** Live API-backed merchant provider mounted inside DashboardLayout (within AccessProvider). */
export function MerchantHangBongProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const merchant = useMerchantWorkspace()
  const impersonation = useImpersonationSession()
  const [locale, setLocale] = React.useState<Locale>("en")
  const [currencyOverride, setCurrencyOverride] =
    React.useState<Currency | null>(null)

  const storeId = impersonation?.storeId ?? merchant?.active.id ?? ""
  const role: StoreRole = merchant?.role ?? "owner"
  const impersonationSessionId = impersonation?.id
  const callScope = React.useMemo(
    () => (impersonationSessionId ? { impersonationSessionId } : undefined),
    [impersonationSessionId]
  )

  const canViewOrders =
    Boolean(impersonation) || hasStorePermission(role, "orders:view")
  const canViewCatalog =
    Boolean(impersonation) || hasStorePermission(role, "catalog:view")
  const canViewTeam =
    Boolean(impersonation) || hasStorePermission(role, "team:view")

  const needsProducts =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/products") ||
    pathname.startsWith("/dashboard/categories") ||
    pathname.startsWith("/dashboard/orders") ||
    pathname.startsWith("/dashboard/builder")
  const needsCategories =
    pathname.startsWith("/dashboard/products") ||
    pathname.startsWith("/dashboard/categories")
  const needsStockHistory = pathname.startsWith("/dashboard/products")
  const needsMembers = pathname.startsWith("/dashboard/team")

  const storeQuery = useStore(storeId, {
    enabled: Boolean(storeId),
    impersonationSessionId,
  })
  const ordersQuery = useOrders(storeId, {
    enabled: Boolean(storeId) && canViewOrders,
    impersonationSessionId,
    limit: 100,
  })
  const productsQuery = useProducts(storeId, {
    enabled: Boolean(storeId) && canViewCatalog && needsProducts,
    impersonationSessionId,
    limit: 100,
  })
  const categoriesQuery = useCategories(storeId, {
    enabled: Boolean(storeId) && canViewCatalog && needsCategories,
    impersonationSessionId,
  })
  const membersQuery = useMembers(storeId, {
    enabled: Boolean(storeId) && canViewTeam && needsMembers,
    impersonationSessionId,
  })
  const stockHistoryQuery = useStockHistory(storeId, {
    enabled: Boolean(storeId) && canViewCatalog && needsStockHistory,
    impersonationSessionId,
    limit: 50,
  })

  const refreshStore = storeQuery.refresh
  const refreshOrders = ordersQuery.refresh
  const refreshProducts = productsQuery.refresh
  const refreshCategories = categoriesQuery.refresh
  const refreshMembers = membersQuery.refresh
  const refreshStockHistory = stockHistoryQuery.refresh

  const activeStore = React.useMemo<StoreWorkspace>(() => {
    const fallback =
      merchant?.workspaces.find((store) => store.id === storeId) ??
      merchant?.workspaces[0] ??
      EMPTY_STORE
    if (storeQuery.data && storeQuery.data.id === storeId) {
      return mapStoreRecordToWorkspace(
        storeQuery.data,
        fallback.onboarding.dismissed
      )
    }
    return fallback
  }, [merchant?.workspaces, storeId, storeQuery.data])

  const stores = React.useMemo<StoreWorkspace[]>(() => {
    const base = merchant?.workspaces ?? []
    if (!storeQuery.data) return base
    const live = mapStoreRecordToWorkspace(
      storeQuery.data,
      activeStore.onboarding.dismissed
    )
    const exists = base.some((item) => item.id === live.id)
    if (!exists) return [live, ...base]
    return base.map((item) => (item.id === live.id ? live : item))
  }, [activeStore.onboarding.dismissed, merchant?.workspaces, storeQuery.data])

  const currency: Currency = currencyOverride ?? activeStore.currency

  const setCurrency = React.useCallback((next: Currency) => {
    setCurrencyOverride(next)
  }, [])

  const setActiveStoreId = React.useCallback(
    (id: string) => {
      setCurrencyOverride(null)
      merchant?.setActiveStoreId(id)
    },
    [merchant]
  )

  const orders = React.useMemo(
    () => ordersQuery.items.map(mapApiOrderToUi),
    [ordersQuery.items]
  )

  const awaitingVerificationCount = React.useMemo(
    () =>
      orders.filter((order) => order.status === "awaiting_verification").length,
    [orders]
  )

  const products = React.useMemo(
    () => productsQuery.items.map(mapApiProductToUi),
    [productsQuery.items]
  )

  const categories = React.useMemo(
    () => (categoriesQuery.data ?? []).map(mapApiCategoryToUi),
    [categoriesQuery.data]
  )

  const staff = React.useMemo(
    () => (membersQuery.data ?? []).map(mapApiMemberToStaff),
    [membersQuery.data]
  )

  const stockHistory = React.useMemo(
    () => (stockHistoryQuery.data ?? []).map(mapStockAdjustmentLogToUi),
    [stockHistoryQuery.data]
  )

  const ownerProfile = React.useMemo<OwnerProfile>(() => {
    const selfMember = membersQuery.data?.find(
      (member) => member.userId === merchant?.user.id
    )
    return {
      name: merchant?.user.displayName ?? "",
      contact: merchant?.user.email ?? "",
      telegramLinked: selfMember?.telegramLinked ?? false,
      telegramHandle: selfMember?.telegramUsername
        ? selfMember.telegramUsername.startsWith("@")
          ? selfMember.telegramUsername
          : `@${selfMember.telegramUsername}`
        : undefined,
      receiveOrderAlerts: selfMember?.receiveOrderAlerts ?? true,
    }
  }, [membersQuery.data, merchant?.user])

  const botUiConfig = React.useMemo<BotUiConfig>(
    () => storeQuery.data?.botUiConfig ?? defaultBotUiConfig(activeStore.name),
    [activeStore.name, storeQuery.data?.botUiConfig]
  )

  // Keep refs to volatile state read only inside imperative event handlers
  // so action callbacks stay referentially stable across data refreshes.
  const activeStoreRef = React.useRef(activeStore)
  const paymentConfigRef = React.useRef(storeQuery.data?.paymentConfig)
  const categoriesRef = React.useRef(categories)
  const staffRef = React.useRef(staff)
  React.useEffect(() => {
    activeStoreRef.current = activeStore
    paymentConfigRef.current = storeQuery.data?.paymentConfig
    categoriesRef.current = categories
    staffRef.current = staff
  }, [activeStore, categories, staff, storeQuery.data?.paymentConfig])

  const approveOrderPayment = React.useCallback(
    (orderId: string) => {
      void runServerAction(() =>
        verifyOrderPaymentAction(storeId, orderId, {
          decision: "approve",
          ...callScope,
        })
      ).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void refreshOrders()
        toast.success({
          heading: "Payment verified — customer notified on Telegram",
        })
      })
    },
    [callScope, refreshOrders, storeId]
  )

  const rejectOrderPayment = React.useCallback(
    (orderId: string, reason: string) => {
      void runServerAction(() =>
        verifyOrderPaymentAction(storeId, orderId, {
          decision: "reject",
          reason,
          ...callScope,
        })
      ).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void refreshOrders()
        toast.warning({ heading: `Payment slip rejected (${reason})` })
      })
    },
    [callScope, refreshOrders, storeId]
  )

  const advanceOrderStatus = React.useCallback(
    (orderId: string, nextStatus: OrderStatus) => {
      if (nextStatus === "expired") {
        void runServerAction(() =>
          cancelOrderAction(storeId, orderId, callScope)
        ).then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void refreshOrders()
          toast.success({ heading: "Order cancelled" })
        })
        return
      }
      if (
        nextStatus !== "preparing" &&
        nextStatus !== "shipped" &&
        nextStatus !== "completed"
      ) {
        return
      }
      void runServerAction(() =>
        fulfillOrderAction(storeId, orderId, {
          status: nextStatus,
          ...callScope,
        })
      ).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void refreshOrders()
        const labelMap: Record<"preparing" | "shipped" | "completed", string> =
          {
            preparing: "Order marked as preparing",
            shipped: "Order marked as out for delivery",
            completed: "Order completed",
          }
        toast.success({ heading: labelMap[nextStatus] })
      })
    },
    [callScope, refreshOrders, storeId]
  )

  const adjustStock = React.useCallback(
    (input: {
      productId: string
      variantId: string
      delta: number
      reason: StockAdjustmentReason
      note?: string
    }) => {
      void runServerAction(() =>
        adjustStockAction(storeId, {
          variantId: input.variantId,
          delta: input.delta,
          reason: mapStockReasonToApi(input.reason),
          note: input.note,
          ...callScope,
        })
      ).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void refreshProducts()
        void refreshStockHistory()
        const sign = input.delta > 0 ? `+${input.delta}` : `${input.delta}`
        toast.success({
          heading: `Stock adjusted (${sign}) · ${input.reason}`,
        })
      })
    },
    [callScope, refreshProducts, refreshStockHistory, storeId]
  )

  const addProduct = React.useCallback(
    (product: Omit<ProductRecord, "id"> & { postToChannel?: boolean }) => {
      void runServerAction(() =>
        createProductAction(
          storeId,
          {
            name: product.name,
            nameKm: product.nameKm,
            description: product.description,
            categoryId: product.categoryId || null,
            fulfillmentType: "physical",
            active: product.active,
            imageLabel: product.imageLabel,
            imageUrl: product.imageUrl ?? null,
            galleryUrls: product.galleryUrls,
            postToChannel: product.postToChannel,
            variants: product.variants.map((variant) => ({
              title: variant.title,
              sku: variant.sku,
              priceMinor: variant.priceMinor,
              stockQty: variant.onHand,
              lowStockThreshold: variant.lowStockThreshold,
            })),
          },
          callScope
        )
      ).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void refreshProducts()
        if (result.data.channelPostError) {
          toast.warning({
            heading: `Added ${result.data.name}, but channel post failed`,
            description: result.data.channelPostError,
          })
          return
        }
        toast.success({
          heading: result.data.telegramChannelMessageId
            ? `Published ${result.data.name} to Telegram channel`
            : `Added ${result.data.name}`,
        })
      })
    },
    [callScope, refreshProducts, storeId]
  )

  const postProductToChannel = React.useCallback(
    async (productId: string): Promise<boolean> => {
      const result = await runServerAction(() =>
        postProductToChannelAction(storeId, productId, callScope)
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return false
      }
      void refreshProducts()
      toast.success({
        heading: `Posted ${result.data.name} to Telegram channel`,
      })
      return true
    },
    [callScope, refreshProducts, storeId]
  )

  const updateProduct = React.useCallback(
    async (
      productId: string,
      patch: Partial<Omit<ProductRecord, "id">>
    ): Promise<boolean> => {
      const result = await runServerAction(() =>
        updateProductAction(
          storeId,
          productId,
          {
            name: patch.name,
            nameKm: patch.nameKm,
            description: patch.description,
            categoryId:
              patch.categoryId !== undefined
                ? patch.categoryId || null
                : undefined,
            active: patch.active,
            imageLabel: patch.imageLabel,
            imageUrl: patch.imageUrl,
            galleryUrls: patch.galleryUrls,
            variants: patch.variants?.map((variant) => ({
              ...(variant.id && UUID_PATTERN.test(variant.id)
                ? { id: variant.id }
                : {}),
              title: variant.title,
              sku: variant.sku,
              priceMinor: variant.priceMinor,
              stockQty: variant.onHand,
              lowStockThreshold: variant.lowStockThreshold,
            })),
          },
          callScope
        )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return false
      }
      void refreshProducts()
      toast.success({ heading: `Saved ${result.data.name}` })
      return true
    },
    [callScope, refreshProducts, storeId]
  )

  const deleteProduct = React.useCallback(
    async (productId: string): Promise<boolean> => {
      const result = await runServerAction(() =>
        deleteProductAction(storeId, productId, callScope)
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return false
      }
      void refreshProducts()
      toast.success({
        heading: result.data.deleted ? "Product deleted" : "Product archived",
      })
      return true
    },
    [callScope, refreshProducts, storeId]
  )

  const toggleCategory = React.useCallback(
    (categoryId: string) => {
      const target = categoriesRef.current.find((cat) => cat.id === categoryId)
      if (!target) return
      void runServerAction(() =>
        updateCategoryAction(
          storeId,
          categoryId,
          { active: !target.active },
          callScope
        )
      ).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void refreshCategories()
      })
    },
    [callScope, refreshCategories, storeId]
  )

  const reorderCategory = React.useCallback(
    (categoryId: string, direction: "up" | "down") => {
      const sorted = [...categoriesRef.current].sort((a, b) => a.order - b.order)
      const idx = sorted.findIndex((cat) => cat.id === categoryId)
      const swapIdx = direction === "up" ? idx - 1 : idx + 1
      if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return
      const current = sorted[idx]!
      const target = sorted[swapIdx]!
      void Promise.all([
        runServerAction(() =>
          updateCategoryAction(
            storeId,
            current.id,
            { sortOrder: target.order },
            callScope
          )
        ),
        runServerAction(() =>
          updateCategoryAction(
            storeId,
            target.id,
            { sortOrder: current.order },
            callScope
          )
        ),
      ]).then(([first, second]) => {
        if (!first.ok) {
          toast.warning({ heading: first.message })
          return
        }
        if (!second.ok) {
          toast.warning({ heading: second.message })
          return
        }
        void refreshCategories()
      })
    },
    [callScope, refreshCategories, storeId]
  )

  const addCategory = React.useCallback(
    async (name: string, nameKm = ""): Promise<CategoryRecord | null> => {
      const trimmedName = name.trim()
      const trimmedKm = nameKm.trim()
      if (!trimmedName) return null
      const result = await runServerAction(() =>
        createCategoryAction(
          storeId,
          {
            name: trimmedName,
            nameKm: trimmedKm || trimmedName,
            sortOrder: categoriesRef.current.length,
            active: true,
          },
          callScope
        )
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return null
      }
      const created = mapApiCategoryToUi(result.data)
      void refreshCategories()
      toast.success({ heading: `Category "${created.name}" added` })
      return created
    },
    [callScope, refreshCategories, storeId]
  )

  const updateStoreBotUiConfig = React.useCallback(
    async (config: BotUiConfig): Promise<boolean> => {
      const result = await runServerAction(() =>
        updateBotUiAction(storeId, config, callScope)
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return false
      }
      void refreshStore()
      toast.success({
        heading: "Bot chat UI saved",
        description: result.data.telegramSynced
          ? "Commands and menu button synced to Telegram."
          : "Saved locally. Connect a bot with HTTPS to sync live to Telegram.",
      })
      return true
    },
    [callScope, refreshStore, storeId]
  )

  const updateStoreSettings = React.useCallback(
    (
      patch: Partial<
        Pick<
          StoreWorkspace,
          | "name"
          | "slug"
          | "currency"
          | "supportHandle"
          | "telegramChannelId"
          | "botUsername"
          | "botConnected"
          | "webhookHealthy"
          | "paymentMode"
          | "bakongAccountId"
          | "accountInformation"
          | "acquiringBank"
          | "staticQrImageUrl"
        >
      >
    ) => {
      if (patch.botConnected === false) {
        void runServerAction(() =>
          disconnectStoreBotAction(storeId, callScope)
        ).then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void refreshStore()
          toast.warning({ heading: "Telegram bot disconnected" })
        })
        return
      }

      if (patch.botConnected === true) {
        void runServerAction(() =>
          reconnectStoreBotAction(storeId, callScope)
        ).then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void refreshStore()
          toast.success({ heading: "Telegram webhook connected" })
        })
        return
      }

      const hasBasics =
        patch.name !== undefined ||
        patch.slug !== undefined ||
        patch.currency !== undefined ||
        patch.supportHandle !== undefined ||
        patch.telegramChannelId !== undefined
      const hasPayment =
        patch.paymentMode !== undefined ||
        patch.bakongAccountId !== undefined ||
        patch.accountInformation !== undefined ||
        patch.acquiringBank !== undefined ||
        patch.staticQrImageUrl !== undefined ||
        patch.currency !== undefined

      const currentStore = activeStoreRef.current
      void (async () => {
        if (hasBasics) {
          const basicsResult = await runServerAction(() =>
            updateStoreBasicsAction(
              storeId,
              {
                name: patch.name,
                slug: patch.slug,
                currency: patch.currency,
                supportHandle:
                  patch.supportHandle !== undefined
                    ? patch.supportHandle || null
                    : undefined,
                telegramChannelId:
                  patch.telegramChannelId !== undefined
                    ? patch.telegramChannelId || null
                    : undefined,
              },
              callScope
            )
          )
          if (!basicsResult.ok) {
            toast.warning({ heading: basicsResult.message })
            return
          }
        }
        if (hasPayment) {
          const paymentPayload = buildPaymentConfigPatch(
            paymentConfigRef.current,
            {
              merchantName: patch.name ?? currentStore.name,
              currency: patch.currency ?? currentStore.currency,
              paymentMode: patch.paymentMode ?? currentStore.paymentMode,
              bakongAccountId:
                patch.bakongAccountId ?? currentStore.bakongAccountId,
              accountInformation:
                patch.accountInformation ?? currentStore.accountInformation,
              acquiringBank: patch.acquiringBank ?? currentStore.acquiringBank,
              staticQrImageUrl:
                patch.staticQrImageUrl ?? currentStore.staticQrImageUrl,
            }
          )
          const paymentResult = await runServerAction(() =>
            updatePaymentConfigAction(storeId, paymentPayload, callScope)
          )
          if (!paymentResult.ok) {
            toast.warning({ heading: paymentResult.message })
            return
          }
        }
        if (patch.currency) {
          setCurrencyOverride(patch.currency)
        }
        void refreshStore()
        toast.success({ heading: "Store settings saved" })
      })()
    },
    [callScope, refreshStore, storeId]
  )

  const connectStoreBotToken = React.useCallback(
    async (
      botToken: string
    ): Promise<
      { ok: true; botUsername: string | null } | { ok: false; message: string }
    > => {
      const result = await runServerAction(() =>
        connectStoreBotAction(storeId, { botToken }, callScope)
      )
      if (!result.ok) {
        return { ok: false, message: result.message }
      }
      await refreshStore()
      return { ok: true, botUsername: result.data.botUsername }
    },
    [callScope, refreshStore, storeId]
  )

  const dismissOnboarding = React.useCallback(() => {
    if (storeId) merchant?.dismiss(storeId)
  }, [merchant, storeId])

  const toggleStaffAlerts = React.useCallback(
    (staffId: string) => {
      const target = staffRef.current.find((member) => member.id === staffId)
      if (!target) return
      void runServerAction(() =>
        updateMemberAction(
          storeId,
          staffId,
          { receiveOrderAlerts: !target.receiveOrderAlerts },
          callScope
        )
      ).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void refreshMembers()
      })
    },
    [callScope, refreshMembers, storeId]
  )

  const linkCurrentStaffTelegram = React.useCallback(() => {
    void runServerAction(() =>
      createOwnerTelegramLinkAction(storeId, callScope)
    ).then((result) => {
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      window.open(result.data.url, "_blank", "noopener,noreferrer")
      toast.success({
        heading: "Telegram link opened",
        description: "Tap Start in Telegram to receive instant order alerts.",
      })
    })
  }, [callScope, storeId])

  const inviteStaff = React.useCallback(
    (input: { name: string; email: string; role: StoreRole }) => {
      void runServerAction(() =>
        createInvitationAction(
          storeId,
          { email: input.email, role: input.role },
          callScope
        )
      ).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void refreshMembers()
        toast.success({ heading: `Invitation sent to ${result.data.email}` })
      })
    },
    [callScope, refreshMembers, storeId]
  )

  const value = React.useMemo<HangBongContextValue>(
    () => ({
      ownerProfile,
      stores,
      activeStore,
      setActiveStoreId,
      role,
      locale,
      setLocale,
      currency,
      setCurrency,
      orders,
      awaitingVerificationCount,
      approveOrderPayment,
      rejectOrderPayment,
      advanceOrderStatus,
      products,
      categories,
      stockHistory,
      adjustStock,
      addProduct,
      updateProduct,
      deleteProduct,
      postProductToChannel,
      toggleCategory,
      reorderCategory,
      addCategory,
      botUiConfig,
      updateStoreBotUiConfig,
      updateStoreSettings,
      connectStoreBotToken,
      dismissOnboarding,
      staff,
      toggleStaffAlerts,
      linkCurrentStaffTelegram,
      inviteStaff,
    }),
    [
      ownerProfile,
      stores,
      activeStore,
      setActiveStoreId,
      role,
      locale,
      currency,
      setCurrency,
      orders,
      awaitingVerificationCount,
      approveOrderPayment,
      rejectOrderPayment,
      advanceOrderStatus,
      products,
      categories,
      stockHistory,
      adjustStock,
      addProduct,
      updateProduct,
      deleteProduct,
      postProductToChannel,
      toggleCategory,
      reorderCategory,
      addCategory,
      botUiConfig,
      updateStoreBotUiConfig,
      updateStoreSettings,
      connectStoreBotToken,
      dismissOnboarding,
      staff,
      toggleStaffAlerts,
      linkCurrentStaffTelegram,
      inviteStaff,
    ]
  )

  return (
    <HangBongContext.Provider value={value}>
      {children}
    </HangBongContext.Provider>
  )
}

export function useHangBong() {
  const ctx = React.useContext(HangBongContext)
  if (!ctx) {
    throw new Error(
      "useHangBong must be used within a MerchantHangBongProvider."
    )
  }
  return ctx
}
