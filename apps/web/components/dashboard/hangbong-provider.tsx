"use client"

import * as React from "react"

import { defaultBotUiConfig, type BotUiConfig } from "@hangbong/contracts"
import { toast } from "@workspace/ui/components/ui/toast"
import { useAdmin } from "@/components/admin/admin-provider"
import { useMerchantWorkspace } from "@/components/auth/access-provider"
import {
  useAdjustStock,
  useCancelOrder,
  useCategories,
  useConnectBot,
  useCreateCategory,
  useCreateInvitation,
  useCreateProduct,
  useDeleteProduct,
  useDisconnectBot,
  useFulfillOrder,
  useMembers,
  useOrders,
  useOwnerLink,
  usePostProductToChannel,
  useProducts,
  useReconnectBot,
  useStockHistory,
  useStore,
  useUpdateBotUi,
  useUpdateCategory,
  useUpdateMember,
  useUpdatePayment,
  useUpdateProduct,
  useUpdateStoreBasics,
  useUpdateStorefront,
  useVerifyPayment,
} from "@/hooks"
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
  getStoreLogoUrl,
  hasStorePermission,
  type CategoryRecord,
  type CreateStoreOnboardingInput,
  type Currency,
  type Locale,
  type OrderRecord,
  type OrderStatus,
  type OwnerProfile,
  type PaymentMode,
  type ProductRecord,
  type StaffMember,
  type StockAdjustmentReason,
  type StockHistoryEntry,
  type StorefrontUiConfig,
  type StoreRole,
  type StoreWorkspace,
} from "@/lib/hangbong-types"

interface HangBongContextValue {
  ownerProfile: OwnerProfile
  stores: StoreWorkspace[]
  activeStore: StoreWorkspace
  setActiveStoreId: (id: string) => void
  role: StoreRole
  setRole: (role: StoreRole) => void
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
  updateStoreUiConfig: (config: StorefrontUiConfig) => void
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
  ) => Promise<{ ok: true; botUsername: string | null } | { ok: false; message: string }>
  registerStoreFromOnboarding: (
    input: CreateStoreOnboardingInput
  ) => StoreWorkspace
  updateStoreOnboarding: (
    storeId: string,
    input: Partial<CreateStoreOnboardingInput>
  ) => void
  completeOnboardingStep: (step: "basicsDone" | "botDone" | "khqrDone") => void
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

function noop() {
  return undefined
}

/** Lightweight shell provider mounted in RootLayout for non-dashboard routes (/login, /onboarding, /admin). */
export function HangBongProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = React.useState<Locale>("en")
  const [currency, setCurrency] = React.useState<Currency>("USD")

  const value = React.useMemo<HangBongContextValue>(
    () => ({
      ownerProfile: {
        name: "",
        contact: "",
        telegramLinked: false,
        receiveOrderAlerts: true,
      },
      stores: [],
      activeStore: EMPTY_STORE,
      setActiveStoreId: noop,
      role: "owner",
      setRole: noop,
      locale,
      setLocale,
      currency,
      setCurrency,
      orders: [],
      awaitingVerificationCount: 0,
      approveOrderPayment: noop,
      rejectOrderPayment: noop,
      advanceOrderStatus: noop,
      products: [],
      categories: [],
      stockHistory: [],
      adjustStock: noop,
      addProduct: noop,
      updateProduct: async () => false,
      deleteProduct: async () => false,
      postProductToChannel: async () => false,
      toggleCategory: noop,
      reorderCategory: noop,
      addCategory: async () => null,
      updateStoreUiConfig: noop,
      botUiConfig: defaultBotUiConfig("HangBong"),
      updateStoreBotUiConfig: async () => false,
      updateStoreSettings: noop,
      connectStoreBotToken: async () => ({
        ok: false as const,
        message: "No active store",
      }),
      registerStoreFromOnboarding: () => EMPTY_STORE,
      updateStoreOnboarding: noop,
      completeOnboardingStep: noop,
      dismissOnboarding: noop,
      staff: [],
      toggleStaffAlerts: noop,
      linkCurrentStaffTelegram: noop,
      inviteStaff: noop,
    }),
    [currency, locale]
  )

  return (
    <HangBongContext.Provider value={value}>
      {children}
    </HangBongContext.Provider>
  )
}

/** Live API-backed merchant provider mounted inside DashboardLayout (within AccessProvider). */
export function MerchantHangBongProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const merchant = useMerchantWorkspace()
  const { impersonation } = useAdmin()
  const [locale, setLocale] = React.useState<Locale>("en")
  const [currencyOverride, setCurrencyOverride] =
    React.useState<Currency | null>(null)

  const storeId = impersonation?.storeId ?? merchant?.active.id ?? ""
  const role: StoreRole = merchant?.role ?? "owner"
  const impersonationSessionId = impersonation?.id
  const callScope = React.useMemo(
    () => (impersonationSessionId ? { impersonationSessionId } : {}),
    [impersonationSessionId]
  )

  const canViewOrders =
    Boolean(impersonation) || hasStorePermission(role, "orders:view")
  const canViewCatalog =
    Boolean(impersonation) || hasStorePermission(role, "catalog:view")
  const canViewTeam =
    Boolean(impersonation) || hasStorePermission(role, "team:view")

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
    enabled: Boolean(storeId) && canViewCatalog,
    impersonationSessionId,
    limit: 100,
  })
  const categoriesQuery = useCategories(storeId, {
    enabled: Boolean(storeId) && canViewCatalog,
    impersonationSessionId,
  })
  const membersQuery = useMembers(storeId, {
    enabled: Boolean(storeId) && canViewTeam,
    impersonationSessionId,
  })
  const stockHistoryQuery = useStockHistory(storeId, {
    enabled: Boolean(storeId) && canViewCatalog,
    impersonationSessionId,
    limit: 50,
  })

  const verifyPaymentMutation = useVerifyPayment(storeId)
  const fulfillOrderMutation = useFulfillOrder(storeId)
  const cancelOrderMutation = useCancelOrder(storeId)
  const adjustStockMutation = useAdjustStock(storeId)
  const createProductMutation = useCreateProduct(storeId)
  const updateProductMutation = useUpdateProduct(storeId)
  const deleteProductMutation = useDeleteProduct(storeId)
  const postProductToChannelMutation = usePostProductToChannel(storeId)
  const createCategoryMutation = useCreateCategory(storeId)
  const updateCategoryMutation = useUpdateCategory(storeId)
  const updateStorefrontMutation = useUpdateStorefront(storeId)
  const updateBotUiMutation = useUpdateBotUi(storeId)
  const updateStoreBasicsMutation = useUpdateStoreBasics(storeId)
  const connectBotMutation = useConnectBot(storeId)
  const disconnectBotMutation = useDisconnectBot(storeId)
  const reconnectBotMutation = useReconnectBot(storeId)
  const updatePaymentMutation = useUpdatePayment(storeId)
  const ownerLinkMutation = useOwnerLink(storeId)
  const updateMemberMutation = useUpdateMember(storeId)
  const createInvitationMutation = useCreateInvitation(storeId)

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

  const approveOrderPayment = React.useCallback(
    (orderId: string) => {
      void verifyPaymentMutation
        .mutate({ orderId, decision: "approve", ...callScope })
        .then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void ordersQuery.refresh()
          toast.success({
            heading: "Payment verified — customer notified on Telegram",
          })
        })
    },
    [callScope, ordersQuery, verifyPaymentMutation]
  )

  const rejectOrderPayment = React.useCallback(
    (orderId: string, reason: string) => {
      void verifyPaymentMutation
        .mutate({ orderId, decision: "reject", reason, ...callScope })
        .then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void ordersQuery.refresh()
          toast.warning({ heading: `Payment slip rejected (${reason})` })
        })
    },
    [callScope, ordersQuery, verifyPaymentMutation]
  )

  const advanceOrderStatus = React.useCallback(
    (orderId: string, nextStatus: OrderStatus) => {
      if (nextStatus === "expired") {
        void cancelOrderMutation
          .mutate({ orderId, ...callScope })
          .then((result) => {
            if (!result.ok) {
              toast.warning({ heading: result.message })
              return
            }
            void ordersQuery.refresh()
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
      void fulfillOrderMutation
        .mutate({ orderId, status: nextStatus, ...callScope })
        .then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void ordersQuery.refresh()
          const labelMap: Record<"preparing" | "shipped" | "completed", string> =
            {
              preparing: "Order marked as preparing",
              shipped: "Order marked as out for delivery",
              completed: "Order completed",
            }
          toast.success({ heading: labelMap[nextStatus] })
        })
    },
    [callScope, cancelOrderMutation, fulfillOrderMutation, ordersQuery]
  )

  const adjustStock = React.useCallback(
    (input: {
      productId: string
      variantId: string
      delta: number
      reason: StockAdjustmentReason
      note?: string
    }) => {
      void adjustStockMutation
        .mutate({
          variantId: input.variantId,
          delta: input.delta,
          reason: mapStockReasonToApi(input.reason),
          note: input.note,
          ...callScope,
        })
        .then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void productsQuery.refresh()
          void stockHistoryQuery.refresh()
          const sign = input.delta > 0 ? `+${input.delta}` : `${input.delta}`
          toast.success({
            heading: `Stock adjusted (${sign}) · ${input.reason}`,
          })
        })
    },
    [adjustStockMutation, callScope, productsQuery, stockHistoryQuery]
  )

  const addProduct = React.useCallback(
    (product: Omit<ProductRecord, "id"> & { postToChannel?: boolean }) => {
      void createProductMutation
        .mutate({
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
          ...callScope,
        })
        .then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void productsQuery.refresh()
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
    [callScope, createProductMutation, productsQuery]
  )

  const postProductToChannel = React.useCallback(
    async (productId: string): Promise<boolean> => {
      const result = await postProductToChannelMutation.mutate({
        productId,
        ...callScope,
      })
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return false
      }
      void productsQuery.refresh()
      toast.success({
        heading: `Posted ${result.data.name} to Telegram channel`,
      })
      return true
    },
    [callScope, postProductToChannelMutation, productsQuery]
  )

  const updateProduct = React.useCallback(
    async (
      productId: string,
      patch: Partial<Omit<ProductRecord, "id">>
    ): Promise<boolean> => {
      const result = await updateProductMutation.mutate({
        productId,
        name: patch.name,
        nameKm: patch.nameKm,
        description: patch.description,
        categoryId:
          patch.categoryId !== undefined ? patch.categoryId || null : undefined,
        active: patch.active,
        imageLabel: patch.imageLabel,
        imageUrl: patch.imageUrl,
        galleryUrls: patch.galleryUrls,
        variants: patch.variants?.map((variant) => ({
          ...(variant.id &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            variant.id
          )
            ? { id: variant.id }
            : {}),
          title: variant.title,
          sku: variant.sku,
          priceMinor: variant.priceMinor,
          stockQty: variant.onHand,
          lowStockThreshold: variant.lowStockThreshold,
        })),
        ...callScope,
      })
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return false
      }
      void productsQuery.refresh()
      toast.success({ heading: `Saved ${result.data.name}` })
      return true
    },
    [callScope, productsQuery, updateProductMutation]
  )

  const deleteProduct = React.useCallback(
    async (productId: string): Promise<boolean> => {
      const result = await deleteProductMutation.mutate({
        productId,
        ...callScope,
      })
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return false
      }
      void productsQuery.refresh()
      toast.success({
        heading: result.data.deleted ? "Product deleted" : "Product archived",
      })
      return true
    },
    [callScope, deleteProductMutation, productsQuery]
  )

  const toggleCategory = React.useCallback(
    (categoryId: string) => {
      const target = categories.find((cat) => cat.id === categoryId)
      if (!target) return
      void updateCategoryMutation
        .mutate({
          categoryId,
          active: !target.active,
          ...callScope,
        })
        .then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void categoriesQuery.refresh()
        })
    },
    [callScope, categories, categoriesQuery, updateCategoryMutation]
  )

  const reorderCategory = React.useCallback(
    (categoryId: string, direction: "up" | "down") => {
      const sorted = [...categories].sort((a, b) => a.order - b.order)
      const idx = sorted.findIndex((cat) => cat.id === categoryId)
      const swapIdx = direction === "up" ? idx - 1 : idx + 1
      if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return
      const current = sorted[idx]!
      const target = sorted[swapIdx]!
      void Promise.all([
        updateCategoryMutation.mutate({
          categoryId: current.id,
          sortOrder: target.order,
          ...callScope,
        }),
        updateCategoryMutation.mutate({
          categoryId: target.id,
          sortOrder: current.order,
          ...callScope,
        }),
      ]).then(([first, second]) => {
        if (!first.ok) {
          toast.warning({ heading: first.message })
          return
        }
        if (!second.ok) {
          toast.warning({ heading: second.message })
          return
        }
        void categoriesQuery.refresh()
      })
    },
    [callScope, categories, categoriesQuery, updateCategoryMutation]
  )

  const addCategory = React.useCallback(
    async (name: string, nameKm = ""): Promise<CategoryRecord | null> => {
      const trimmedName = name.trim()
      const trimmedKm = nameKm.trim()
      if (!trimmedName) return null
      const result = await createCategoryMutation.mutate({
        name: trimmedName,
        nameKm: trimmedKm || trimmedName,
        sortOrder: categories.length,
        active: true,
        ...callScope,
      })
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return null
      }
      const created = mapApiCategoryToUi(result.data)
      void categoriesQuery.refresh()
      toast.success({ heading: `Category "${created.name}" added` })
      return created
    },
    [callScope, categories.length, categoriesQuery, createCategoryMutation]
  )

  const botUiConfig = React.useMemo<BotUiConfig>(
    () => storeQuery.data?.botUiConfig ?? defaultBotUiConfig(activeStore.name),
    [activeStore.name, storeQuery.data?.botUiConfig]
  )

  const updateStoreBotUiConfig = React.useCallback(
    async (config: BotUiConfig): Promise<boolean> => {
      const result = await updateBotUiMutation.mutate({
        ...config,
        ...callScope,
      })
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return false
      }
      void storeQuery.refresh()
      toast.success({
        heading: "Bot chat UI saved",
        description: result.data.telegramSynced
          ? "Commands and menu button synced to Telegram."
          : "Saved locally. Connect a bot with HTTPS to sync live to Telegram.",
      })
      return true
    },
    [callScope, storeQuery, updateBotUiMutation]
  )

  const updateStoreUiConfig = React.useCallback(
    (config: StorefrontUiConfig) => {
      void updateStorefrontMutation
        .mutate({ ...config, ...callScope })
        .then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void storeQuery.refresh()
          toast.success({
            heading: "Storefront design published to Telegram Mini App",
          })
        })
    },
    [callScope, storeQuery, updateStorefrontMutation]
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
        void disconnectBotMutation.mutate(callScope).then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void storeQuery.refresh()
          toast.warning({ heading: "Telegram bot disconnected" })
        })
        return
      }

      if (patch.botConnected === true) {
        void reconnectBotMutation.mutate(callScope).then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void storeQuery.refresh()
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

      void (async () => {
        if (hasBasics) {
          const basicsResult = await updateStoreBasicsMutation.mutate({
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
            ...callScope,
          })
          if (!basicsResult.ok) {
            toast.warning({ heading: basicsResult.message })
            return
          }
        }
        if (hasPayment) {
          const paymentPayload = buildPaymentConfigPatch(
            storeQuery.data?.paymentConfig,
            {
              merchantName: patch.name ?? activeStore.name,
              currency: patch.currency ?? activeStore.currency,
              paymentMode: patch.paymentMode ?? activeStore.paymentMode,
              bakongAccountId:
                patch.bakongAccountId ?? activeStore.bakongAccountId,
              accountInformation:
                patch.accountInformation ?? activeStore.accountInformation,
              acquiringBank:
                patch.acquiringBank ?? activeStore.acquiringBank,
              staticQrImageUrl:
                patch.staticQrImageUrl ?? activeStore.staticQrImageUrl,
            }
          )
          const paymentResult = await updatePaymentMutation.mutate({
            ...paymentPayload,
            ...callScope,
          })
          if (!paymentResult.ok) {
            toast.warning({ heading: paymentResult.message })
            return
          }
        }
        if (patch.currency) {
          setCurrencyOverride(patch.currency)
        }
        void storeQuery.refresh()
        toast.success({ heading: "Store settings saved" })
      })()
    },
    [
      activeStore.accountInformation,
      activeStore.acquiringBank,
      activeStore.bakongAccountId,
      activeStore.staticQrImageUrl,
      activeStore.currency,
      activeStore.name,
      activeStore.paymentMode,
      callScope,
      disconnectBotMutation,
      reconnectBotMutation,
      storeQuery,
      updatePaymentMutation,
      updateStoreBasicsMutation,
    ]
  )

  const connectStoreBotToken = React.useCallback(
    async (
      botToken: string
    ): Promise<
      { ok: true; botUsername: string | null } | { ok: false; message: string }
    > => {
      const result = await connectBotMutation.mutate({
        botToken,
        ...callScope,
      })
      if (!result.ok) {
        return { ok: false, message: result.message }
      }
      await storeQuery.refresh()
      return { ok: true, botUsername: result.data.botUsername }
    },
    [callScope, connectBotMutation, storeQuery]
  )

  const dismissOnboarding = React.useCallback(() => {
    if (storeId) merchant?.dismiss(storeId)
  }, [merchant, storeId])

  const toggleStaffAlerts = React.useCallback(
    (staffId: string) => {
      const target = staff.find((member) => member.id === staffId)
      if (!target) return
      void updateMemberMutation
        .mutate({
          memberId: staffId,
          receiveOrderAlerts: !target.receiveOrderAlerts,
          ...callScope,
        })
        .then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void membersQuery.refresh()
        })
    },
    [callScope, membersQuery, staff, updateMemberMutation]
  )

  const linkCurrentStaffTelegram = React.useCallback(() => {
    void ownerLinkMutation.mutate(callScope).then((result) => {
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
  }, [callScope, ownerLinkMutation])

  const inviteStaff = React.useCallback(
    (input: { name: string; email: string; role: StoreRole }) => {
      void createInvitationMutation
        .mutate({
          email: input.email,
          role: input.role,
          ...callScope,
        })
        .then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void membersQuery.refresh()
          toast.success({ heading: `Invitation sent to ${result.data.email}` })
        })
    },
    [callScope, createInvitationMutation, membersQuery]
  )

  const value = React.useMemo<HangBongContextValue>(
    () => ({
      ownerProfile,
      stores,
      activeStore,
      setActiveStoreId,
      role,
      setRole: noop,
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
      updateStoreUiConfig,
      botUiConfig,
      updateStoreBotUiConfig,
      updateStoreSettings,
      connectStoreBotToken,
      registerStoreFromOnboarding: () => activeStore,
      updateStoreOnboarding: noop,
      completeOnboardingStep: noop,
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
      updateStoreUiConfig,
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
    throw new Error("useHangBong must be used within a HangBongProvider.")
  }
  return ctx
}

export const PAYMENT_MODE_LABELS: Record<
  PaymentMode,
  { title: string; description: string }
> = {
  static_qr: {
    title: "Static QR image",
    description:
      "Upload your bank QR image. Shoppers upload a transfer slip for 1-tap Telegram approval.",
  },
  emvco_khqr: {
    title: "EMVCo KHQR (Bakong ID)",
    description:
      "Generates an exact-amount KHQR code per order from your Bakong account ID.",
  },
  dynamic_khqr_pro: {
    title: "Automated dynamic KHQR",
    description:
      "Instant Bakong payment confirmation with zero manual slip verification (Pro + KYC).",
  },
}
