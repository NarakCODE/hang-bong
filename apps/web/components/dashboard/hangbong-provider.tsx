"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import { useLocale } from "next-intl"

import {
  defaultAiAutoReplyConfig,
  defaultBotUiConfig,
  getBusinessPreset,
  type AiAutoReplyConfig,
  type BotUiConfig,
  type StructuredLocationInputDto,
} from "@hangbong/contracts"
import { toast } from "@workspace/ui/components/ui/toast"
import { useMerchantWorkspace } from "@/components/auth/access-provider"
import { useNotifications } from "@/components/notifications/notifications-provider"
import {
  runServerAction,
  useCategories,
  useCursorQueryStatus,
  useInvitations,
  useMembers,
  useOrders,
  usePendingKeys,
  useProductPage,
  useProducts,
  useQueryStatus,
  useStore,
  type CursorQueryStatus,
  type QueryStatus,
} from "@/hooks"
import { useAppQueryClient } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { createMerchantScope } from "@/lib/query/scope"
import {
  createCategory as createCategoryAction,
  createProduct as createProductAction,
  postProductToChannel as postProductToChannelAction,
} from "@/lib/api/catalog"
import {
  buildPaymentConfigPatch,
  mapApiCategoryToUi,
  mapApiMemberToStaff,
  mapApiOrderToUi,
  mapApiProductToUi,
  mapStockReasonToApi,
  mapStoreRecordToWorkspace,
} from "@/lib/api/mappers"
import { clientReads } from "@/lib/api/client-reads"
import {
  connectStoreBot as connectStoreBotAction,
  createOwnerTelegramLink as createOwnerTelegramLinkAction,
  updateStoreBasics as updateStoreBasicsAction,
  updateStorefront as updateStorefrontAction,
} from "@/lib/api/stores"
import {
  cancelInvitation as cancelInvitationAction,
  createInvitation as createInvitationAction,
  resendInvitation as resendInvitationAction,
} from "@/lib/api/team"
import { openInvitations } from "@/lib/models/invitation"
import type { CreatedInvitation, InvitationRecord } from "@/lib/api/schemas"
import { toSafeMediaUrl } from "@/lib/media-url"
import { useWorkspaceSync,
  type WorkspaceSyncController,
} from "@/lib/sync/use-workspace-sync"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { MerchantPersistenceBridge } from "@/components/providers/merchant-persistence-bridge"
import {
  isSettingsPathname,
  rememberSettingsReturnHref,
} from "@/lib/settings-navigation"
import {
  applyLocaleToDocument,
  resolveSupportedLocale,
  setLocaleCookie,
} from "@/src/i18n/config"
import {
  formatMoney,
  getStoreLogoUrl,
  hasStorePermission,
  type CategoryRecord,
  type CodStatus,
  type Currency,
  type Locale,
  type OrderRecord,
  type OrderStatus,
  type OwnerProfile,
  type ProductRecord,
  type StaffMember,
  type StockAdjustmentReason,
  type StoreRole,
  type StoreWorkspace,
} from "@/lib/hangbong-types"

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type CatalogScope = {
  storeId: string
  principalId?: string
  impersonationSessionId?: string
  enabled: boolean
}

export interface HangBongContextValue {
  ownerProfile: OwnerProfile
  stores: StoreWorkspace[]
  activeStore: StoreWorkspace
  setActiveStoreId: (id: string) => void
  isSwitchingStore: boolean
  role: StoreRole
  locale: Locale
  setLocale: (locale: Locale) => void
  currency: Currency
  setCurrency: (currency: Currency) => void
  storeStatus: QueryStatus
  orders: OrderRecord[]
  ordersStatus: CursorQueryStatus
  ordersRevision: number
  awaitingVerificationCount: number
  inboxUnreadCount: number
  setInboxUnreadCount: (count: number) => void
  refreshInboxUnreadCount: () => Promise<void>
  approveOrderPayment: (orderId: string) => Promise<boolean>
  rejectOrderPayment: (orderId: string, reason: string) => Promise<boolean>
  advanceOrderStatus: (
    orderId: string,
    nextStatus: OrderStatus,
    options?: {
      deliveryProviderId?: string
      trackingNumber?: string
      trackingUrl?: string
    }
  ) => Promise<boolean>
  refundOrder: (
    orderId: string,
    input: { amountMinor?: number; reason?: string }
  ) => Promise<boolean>
  updateOrderCodStatus: (
    orderId: string,
    input: { codStatus: CodStatus; note?: string }
  ) => Promise<boolean>
  products: ProductRecord[]
  productsStatus: CursorQueryStatus
  categories: CategoryRecord[]
  categoriesStatus: QueryStatus
  /** Scope for page-level catalog queries (paged products, stock history). */
  catalogScope: CatalogScope
  adjustStock: (input: {
    productId: string
    variantId: string
    delta: number
    reason: StockAdjustmentReason
    note?: string
  }) => Promise<boolean>
  addProduct: (
    product: Omit<ProductRecord, "id"> & { postToChannel?: boolean }
  ) => Promise<boolean>
  updateProduct: (
    productId: string,
    patch: Partial<Omit<ProductRecord, "id">>
  ) => Promise<boolean>
  deleteProduct: (productId: string) => Promise<boolean>
  postProductToChannel: (productId: string) => Promise<boolean>
  toggleCategory: (categoryId: string) => Promise<boolean>
  reorderCategory: (
    categoryId: string,
    direction: "up" | "down"
  ) => Promise<boolean>
  addCategory: (
    name: string,
    nameKm?: string,
    parentId?: string | null
  ) => Promise<CategoryRecord | null>
  botUiConfig: BotUiConfig
  updateStoreBotUiConfig: (
    config: BotUiConfig,
    options?: { quiet?: boolean }
  ) => Promise<boolean>
  aiAutoReplyConfig: AiAutoReplyConfig
  updateStoreAiAutoReplyConfig: (
    config: AiAutoReplyConfig,
    options?: { quiet?: boolean }
  ) => Promise<boolean>
  updateStorefrontUi: (
    patch: Partial<StoreWorkspace["uiConfig"]>,
    options?: { quiet?: boolean }
  ) => Promise<boolean>
  updateStoreSettings: (
    patch: Partial<
      Pick<
        StoreWorkspace,
        | "name"
        | "slug"
        | "location"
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
    > & { locationDetail?: StructuredLocationInputDto | null },
    options?: { quiet?: boolean }
  ) => Promise<boolean>
  connectStoreBotToken: (
    botToken: string
  ) => Promise<
    { ok: true; botUsername: string | null } | { ok: false; message: string }
  >
  dismissOnboarding: () => void
  staff: StaffMember[]
  membersStatus: QueryStatus
  toggleStaffAlerts: (staffId: string) => Promise<boolean>
  linkCurrentStaffTelegram: () => Promise<boolean>
  invitations: InvitationRecord[]
  invitationsStatus: QueryStatus
  inviteStaff: (input: {
    email: string
    role: StoreRole
  }) => Promise<
    { ok: true; data: CreatedInvitation } | { ok: false; message: string }
  >
  resendStaffInvitation: (
    invitationId: string
  ) => Promise<CreatedInvitation | null>
  cancelStaffInvitation: (invitationId: string) => Promise<boolean>
  pendingKeys: ReadonlySet<string>
  isActionPending: (key: string) => boolean
  isRefreshingData: boolean
  lastSyncedAt: number | null
  refreshWorkspace: () => Promise<void>
  sync: WorkspaceSyncController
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
  aiAutoReplyConfig: defaultAiAutoReplyConfig(),
}

export const HangBongContext = React.createContext<HangBongContextValue | null>(
  null
)

/** Live API-backed merchant provider mounted inside DashboardLayout (within AccessProvider). */
export function MerchantHangBongProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const intlLocale = resolveSupportedLocale(useLocale())
  const merchant = useMerchantWorkspace()
  const impersonation = useImpersonationSession()
  const [localeOverride, setLocaleOverride] = React.useState<Locale | null>(
    null
  )
  const locale: Locale = localeOverride ?? intlLocale
  const [currencyOverride, setCurrencyOverride] =
    React.useState<Currency | null>(null)

  const setLocale = React.useCallback(
    (nextLocale: Locale) => {
      const resolved = resolveSupportedLocale(nextLocale)
      setLocaleOverride(resolved)
      setLocaleCookie(resolved)
      applyLocaleToDocument(resolved)
      router.refresh()
    },
    [router]
  )

  React.useEffect(() => {
    applyLocaleToDocument(locale)
  }, [locale])

  React.useEffect(() => {
    if (!pathname || isSettingsPathname(pathname)) return
    const suffix =
      typeof window !== "undefined"
        ? `${window.location.search}${window.location.hash}`
        : ""
    rememberSettingsReturnHref(`${pathname}${suffix}`)
  }, [pathname])

  const principalId = merchant?.user.id ?? ""
  const storeId = impersonation?.storeId ?? merchant?.active.id ?? ""
  const role: StoreRole = merchant?.role ?? "owner"
  const impersonationSessionId = impersonation?.id
  const queryClient = useAppQueryClient()
  const merchantScope = React.useMemo(
    () =>
      createMerchantScope({
        principalId,
        storeId,
        impersonationSessionId,
      }),
    [impersonationSessionId, principalId, storeId]
  )
  const callScope = React.useMemo(
    () => (impersonationSessionId ? { impersonationSessionId } : undefined),
    [impersonationSessionId]
  )

  const canViewOrders =
    Boolean(impersonation) || hasStorePermission(role, "orders:view")
  const canViewInbox =
    Boolean(impersonation) || hasStorePermission(role, "inbox:view")
  const canViewCatalog =
    Boolean(impersonation) || hasStorePermission(role, "catalog:view")
  const canViewTeam =
    Boolean(impersonation) || hasStorePermission(role, "team:view")

  // The products list page pages against the API itself; only detail/new
  // routes still read the preloaded catalog.
  const needsProducts =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/products/") ||
    pathname.startsWith("/dashboard/categories") ||
    pathname.startsWith("/dashboard/orders") ||
    pathname.startsWith("/dashboard/builder")
  const needsCategories =
    pathname.startsWith("/dashboard/products") ||
    pathname.startsWith("/dashboard/categories")
  const needsMembers =
    pathname.startsWith("/dashboard/team") || pathname.startsWith("/settings/team")

  const pending = usePendingKeys()
  const runAction = pending.run
  const isSwitchingStore = merchant?.isSwitchingStore ?? false

  const storeQuery = useStore(storeId, {
    enabled: Boolean(storeId),
    principalId,
    impersonationSessionId,
  })
  const ordersQuery = useOrders(storeId, {
    enabled: Boolean(storeId) && canViewOrders,
    principalId,
    impersonationSessionId,
    limit: 100,
  })
  const productsQuery = useProducts(storeId, {
    enabled: Boolean(storeId) && canViewCatalog && needsProducts,
    principalId,
    impersonationSessionId,
    limit: 100,
  })
  const categoriesQuery = useCategories(storeId, {
    enabled: Boolean(storeId) && canViewCatalog && needsCategories,
    principalId,
    impersonationSessionId,
  })
  // Keep the default product list warm on both catalog routes so switching
  // between them renders from the client cache instead of a route skeleton.
  useProductPage(
    storeId,
    { page: 1, limit: 10, q: "", status: "all" },
    {
      enabled: Boolean(storeId) && canViewCatalog && needsCategories,
      principalId,
      impersonationSessionId,
    }
  )
  const membersQuery = useMembers(storeId, {
    enabled: Boolean(storeId) && canViewTeam && needsMembers,
    principalId,
    impersonationSessionId,
  })

  const invitationsQuery = useInvitations(storeId, {
    enabled: Boolean(storeId) && canViewTeam && needsMembers,
    principalId,
    impersonationSessionId,
  })

  const storeStatus = useQueryStatus(storeQuery)
  const ordersStatus = useCursorQueryStatus(ordersQuery)
  const productsStatus = useCursorQueryStatus(productsQuery)
  const categoriesStatus = useQueryStatus(categoriesQuery)
  const membersStatus = useQueryStatus(membersQuery)
  const invitationsStatus = useQueryStatus(invitationsQuery)

  const refreshStore = storeQuery.refresh
  const refreshOrders = ordersQuery.refresh
  const refreshProducts = productsQuery.refresh
  const refreshCategories = categoriesQuery.refresh
  const refreshMembers = membersQuery.refresh
  const refreshInvitations = invitationsQuery.refresh

  const catalogScope = React.useMemo<CatalogScope>(
    () => ({
      storeId,
      principalId,
      impersonationSessionId,
      enabled: Boolean(storeId) && canViewCatalog,
    }),
    [canViewCatalog, impersonationSessionId, principalId, storeId]
  )

  const invalidateProducts = React.useCallback(() => {
    if (!storeId || !principalId) return
    void queryClient.invalidateQueries({
      queryKey: queryKeys.products(merchantScope),
    })
  }, [merchantScope, principalId, queryClient, storeId])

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

  const [ordersRevision, setOrdersRevision] = React.useState(0)
  const seenOrdersRef = React.useRef<{
    storeId: string
    seeded: boolean
    statuses: Map<string, OrderStatus>
    awaitLoad: boolean
    staleItems: typeof ordersQuery.items | null
  }>({
    storeId: "",
    seeded: false,
    statuses: new Map(),
    awaitLoad: false,
    staleItems: null,
  })

  const { subscribeStore, subscribeInbox } = useNotifications()
  const [inboxUnreadState, setInboxUnreadState] = React.useState<{
    storeId: string
    count: number
  }>({ storeId: "", count: 0 })

  const inboxUnreadCount =
    inboxUnreadState.storeId === storeId ? inboxUnreadState.count : 0

  const setInboxUnreadCount = React.useCallback(
    (count: number) => {
      const safeCount = Math.max(0, Math.floor(count))
      setInboxUnreadState({ storeId, count: safeCount })
    },
    [storeId]
  )

  const refreshInboxUnreadCount = React.useCallback(async () => {
    if (!storeId || !canViewInbox) return
    const res = await runServerAction(() =>
      clientReads.listConversations(storeId, { limit: 1 }, impersonationSessionId)
    )
    if (res.ok) {
      setInboxUnreadState({
        storeId,
        count: Math.max(0, res.data.meta.unreadTotal),
      })
    }
  }, [canViewInbox, impersonationSessionId, storeId])

  const pathnameRef = React.useRef(pathname)
  React.useEffect(() => {
    pathnameRef.current = pathname
  }, [pathname])

  React.useEffect(() => {
    if (!storeId || !canViewInbox) return
    let active = true
    const seenInboundIds = new Set<string>()
    void (async () => {
      const res = await runServerAction(() =>
        clientReads.listConversations(
          storeId,
          { limit: 1 },
          impersonationSessionId
        )
      )
      if (active && res.ok) {
        setInboxUnreadState({
          storeId,
          count: Math.max(0, res.data.meta.unreadTotal),
        })
      }
    })()
    const unsubscribe = subscribeInbox(storeId, impersonationSessionId, (frame) => {
      if (frame.type === "inbox.connected" || frame.type === "inbox.unread_count") {
        setInboxUnreadState({
          storeId,
          count: Math.max(0, frame.unreadTotal),
        })
      } else if (
        frame.type === "inbox.message.created" &&
        frame.message.direction === "inbound"
      ) {
        if (seenInboundIds.has(frame.message.id)) return
        seenInboundIds.add(frame.message.id)
        if (seenInboundIds.size > 200) {
          const oldest = seenInboundIds.values().next().value
          if (oldest !== undefined) seenInboundIds.delete(oldest)
        }
        if (!pathnameRef.current.startsWith("/dashboard/inbox")) {
          setInboxUnreadState((prev) => ({
            storeId,
            count: (prev.storeId === storeId ? prev.count : 0) + 1,
          }))
        }
      }
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [canViewInbox, impersonationSessionId, storeId, subscribeInbox])

  const rawLastSyncedAt = React.useMemo(() => {
    const timestamps = [
      storeStatus.updatedAt,
      ordersStatus.updatedAt,
      productsStatus.updatedAt,
      categoriesStatus.updatedAt,
      membersStatus.updatedAt,
    ].filter((t): t is number => typeof t === "number" && t > 0)
    return timestamps.length > 0 ? Math.max(...timestamps) : null
  }, [
    categoriesStatus.updatedAt,
    membersStatus.updatedAt,
    ordersStatus.updatedAt,
    productsStatus.updatedAt,
    storeStatus.updatedAt,
  ])

  const sync = useWorkspaceSync({
    scope: merchantScope,
    storeId,
    impersonationSessionId,
    canViewOrders,
    canViewCatalog,
    canViewInbox,
    canViewTeam,
    lastQueryUpdatedAt: rawLastSyncedAt,
  })

  const { notifyOrderChanged } = sync

  React.useEffect(() => {
    if (!storeId || !canViewOrders) return
    return subscribeStore(
      storeId,
      impersonationSessionId,
      (event) => {
        setOrdersRevision((n) => n + 1)
        if (event?.orderId) {
          notifyOrderChanged(event.orderId)
        }
        if (principalId) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.orders(merchantScope),
          })
          void queryClient.invalidateQueries({
            queryKey: queryKeys.analyticsRoot(merchantScope),
          })
          void queryClient.invalidateQueries({
            queryKey: queryKeys.finance(merchantScope),
          })
        }
      },
      () => {
        if (!principalId) return
        void queryClient.invalidateQueries({
          queryKey: queryKeys.deliverySettings(merchantScope),
        })
        void queryClient.invalidateQueries({
          queryKey: queryKeys.deliveryZones(merchantScope),
        })
        void queryClient.invalidateQueries({
          queryKey: queryKeys.store(merchantScope),
        })
      }
    )
  }, [
    canViewOrders,
    impersonationSessionId,
    merchantScope,
    notifyOrderChanged,
    principalId,
    queryClient,
    storeId,
    subscribeStore,
  ])

  React.useEffect(() => {
    if (!storeId || !canViewOrders) return
    let current = seenOrdersRef.current
    if (current.storeId !== storeId) {
      current = {
        storeId,
        seeded: false,
        statuses: new Map(),
        awaitLoad: current.storeId !== "",
        staleItems: ordersQuery.items,
      }
      seenOrdersRef.current = current
    }

    if (ordersStatus.loading || ordersStatus.refreshing || ordersStatus.error) {
      current.awaitLoad = false
      current.staleItems = null
      return
    }
    if (current.awaitLoad) {
      if (ordersQuery.items === current.staleItems) {
        return
      }
      current.awaitLoad = false
      current.staleItems = null
    }

    if (!current.seeded) {
      for (const order of orders) {
        current.statuses.set(order.id, order.status)
      }
      current.seeded = true
      return
    }

    const newOrders: OrderRecord[] = []
    let changed = false
    for (const order of orders) {
      const prevStatus = current.statuses.get(order.id)
      if (prevStatus === undefined) {
        newOrders.push(order)
      } else if (prevStatus !== order.status) {
        changed = true
      }
      current.statuses.set(order.id, order.status)
    }

    if (newOrders.length > 0 || changed) {
      setOrdersRevision((n) => n + 1)
    }

    if (newOrders.length === 1) {
      const incoming = newOrders[0]!
      toast.success({
        id: `order:new:${incoming.id}`,
        heading: `New order ${incoming.orderNumber}`,
        description: `${incoming.customerName} · ${formatMoney(incoming.totalMinor, currency)}`,
        duration: 6000,
      })
    } else if (newOrders.length > 1) {
      const latest = newOrders[0]!
      toast.success({
        id: `order:batch:${latest.id}`,
        heading: `${newOrders.length} new orders received`,
        description: `Latest: ${latest.orderNumber} (${latest.customerName})`,
        duration: 6000,
      })
    }
  }, [
    canViewOrders,
    currency,
    orders,
    ordersQuery.items,
    ordersStatus.error,
    ordersStatus.loading,
    ordersStatus.refreshing,
    storeId,
  ])

  const products = React.useMemo(
    () => productsQuery.items.map(mapApiProductToUi),
    [productsQuery.items]
  )

  const categories = React.useMemo(
    () => (categoriesQuery.data ?? []).map(mapApiCategoryToUi),
    [categoriesQuery.data]
  )

  const staff = React.useMemo(() => {
    const currentUser = merchant?.user
    return (membersQuery.data ?? []).map((member) => {
      const mapped = mapApiMemberToStaff(member)
      if (
        currentUser?.id &&
        member.userId === currentUser.id &&
        currentUser.avatarUrl !== undefined
      ) {
        return {
          ...mapped,
          avatarUrl: toSafeMediaUrl(currentUser.avatarUrl),
        }
      }
      return mapped
    })
  }, [membersQuery.data, merchant?.user])

  const invitations = React.useMemo(
    () => openInvitations(invitationsQuery.data ?? []),
    [invitationsQuery.data]
  )

  const ownerProfile = React.useMemo<OwnerProfile>(() => {
    const selfMember = membersQuery.data?.find(
      (member) => member.userId === merchant?.user.id
    )
    return {
      name: merchant?.user.displayName ?? "",
      contact:
        merchant?.user.email ??
        (selfMember?.telegramUsername
          ? selfMember.telegramUsername.startsWith("@")
            ? selfMember.telegramUsername
            : `@${selfMember.telegramUsername}`
          : "Telegram account"),
      avatarUrl: toSafeMediaUrl(merchant?.user.avatarUrl) ?? null,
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

  const aiAutoReplyConfig = React.useMemo<AiAutoReplyConfig>(
    () =>
      storeQuery.data?.aiAutoReplyConfig ?? activeStore.aiAutoReplyConfig,
    [activeStore.aiAutoReplyConfig, storeQuery.data?.aiAutoReplyConfig]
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

  const invalidateOrdersAndFinance = React.useCallback(
    (includeProducts = false) => {
      if (!storeId || !principalId) return
      void queryClient.invalidateQueries({
        queryKey: queryKeys.orders(merchantScope),
      })
      void queryClient.invalidateQueries({
        queryKey: queryKeys.analyticsRoot(merchantScope),
      })
      void queryClient.invalidateQueries({
        queryKey: queryKeys.finance(merchantScope),
      })
      if (includeProducts) {
        invalidateProducts()
      }
    },
    [invalidateProducts, merchantScope, principalId, queryClient, storeId]
  )

  const approveOrderPayment = React.useCallback(
    async (orderId: string): Promise<boolean> => {
      const res = await runAction(`order:${orderId}`, async () => {
        const expectedUpdatedAt =
          ordersQuery.items.find((o) => o.id === orderId)?.updatedAt ??
          ordersQuery.items.find((o) => o.id === orderId)?.createdAt ??
          null
        const outcome = await sync.runMutation({
          kind: "order.verify_payment",
          label: "Approve order payment",
          dedupeKey: `order.verify:${storeId}:${orderId}`,
          dedupeMode: "dedupe_identical",
          critical: true,
          entityRef: {
            entityType: "order",
            entityId: orderId,
            expectedUpdatedAt,
          },
          payload: {
            storeId,
            orderId,
            decision: "approve",
            ...callScope,
          },
        })
        if (outcome.status === "rejected") {
          toast.warning({
            heading: outcome.conflict
              ? `Order conflict: ${outcome.failure.message}`
              : outcome.failure.message,
          })
          return false
        }
        if (outcome.status === "queued") {
          toast.info({
            heading: "Payment approval queued offline",
            description:
              "Will validate with the server once your connection recovers.",
          })
          return true
        }
        toast.success({
          heading: "Payment verified — customer notified on Telegram",
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, ordersQuery.items, runAction, storeId, sync]
  )

  const rejectOrderPayment = React.useCallback(
    async (orderId: string, reason: string): Promise<boolean> => {
      const res = await runAction(`order:${orderId}`, async () => {
        const expectedUpdatedAt =
          ordersQuery.items.find((o) => o.id === orderId)?.updatedAt ??
          ordersQuery.items.find((o) => o.id === orderId)?.createdAt ??
          null
        const outcome = await sync.runMutation({
          kind: "order.verify_payment",
          label: "Reject order payment",
          dedupeKey: `order.verify:${storeId}:${orderId}`,
          dedupeMode: "dedupe_identical",
          critical: true,
          entityRef: {
            entityType: "order",
            entityId: orderId,
            expectedUpdatedAt,
          },
          payload: {
            storeId,
            orderId,
            decision: "reject",
            reason,
            ...callScope,
          },
        })
        if (outcome.status === "rejected") {
          toast.warning({
            heading: outcome.conflict
              ? `Order conflict: ${outcome.failure.message}`
              : outcome.failure.message,
          })
          return false
        }
        if (outcome.status === "queued") {
          toast.info({
            heading: "Payment rejection queued offline",
            description:
              "Will validate with the server once your connection recovers.",
          })
          return true
        }
        toast.warning({ heading: `Payment slip rejected (${reason})` })
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, ordersQuery.items, runAction, storeId, sync]
  )

  const advanceOrderStatus = React.useCallback(
    async (
      orderId: string,
      nextStatus: OrderStatus,
      options?: {
        deliveryProviderId?: string
        trackingNumber?: string
        trackingUrl?: string
      }
    ): Promise<boolean> => {
      const expectedUpdatedAt =
        ordersQuery.items.find((o) => o.id === orderId)?.updatedAt ??
        ordersQuery.items.find((o) => o.id === orderId)?.createdAt ??
        null
      if (nextStatus === "expired") {
        const res = await runAction(`order:${orderId}`, async () => {
          const outcome = await sync.runMutation({
            kind: "order.cancel",
            label: "Cancel order",
            dedupeKey: `order.cancel:${storeId}:${orderId}`,
            dedupeMode: "dedupe_identical",
            critical: true,
            entityRef: {
              entityType: "order",
              entityId: orderId,
              expectedUpdatedAt,
            },
            payload: {
              storeId,
              orderId,
              ...callScope,
            },
          })
          if (outcome.status === "rejected") {
            toast.warning({
              heading: outcome.conflict
                ? `Order conflict: ${outcome.failure.message}`
                : outcome.failure.message,
            })
            return false
          }
          if (outcome.status === "queued") {
            toast.info({
              heading: "Order cancellation queued offline",
              description:
                "Will validate with the server once your connection recovers.",
            })
            return true
          }
          toast.success({ heading: "Order cancelled" })
          return true
        })
        return res.ok ? res.value : false
      }
      if (
        nextStatus !== "preparing" &&
        nextStatus !== "shipped" &&
        nextStatus !== "ready_for_pickup" &&
        nextStatus !== "completed"
      ) {
        return false
      }
      const res = await runAction(`order:${orderId}`, async () => {
        const outcome = await sync.runMutation({
          kind: "order.fulfill",
          label: `Mark order ${nextStatus}`,
          dedupeKey: `order.fulfill:${storeId}:${orderId}:${nextStatus}`,
          dedupeMode: "dedupe_identical",
          critical: true,
          entityRef: {
            entityType: "order",
            entityId: orderId,
            expectedUpdatedAt,
          },
          payload: {
            storeId,
            orderId,
            status: nextStatus,
            ...(options?.deliveryProviderId
              ? { deliveryProviderId: options.deliveryProviderId }
              : {}),
            ...(options?.trackingNumber
              ? { trackingNumber: options.trackingNumber }
              : {}),
            ...(options?.trackingUrl
              ? { trackingUrl: options.trackingUrl }
              : {}),
            ...callScope,
          },
        })
        if (outcome.status === "rejected") {
          toast.warning({
            heading: outcome.conflict
              ? `Order conflict: ${outcome.failure.message}`
              : outcome.failure.message,
          })
          return false
        }
        if (outcome.status === "queued") {
          toast.info({
            heading: "Order status update queued offline",
            description:
              "Will validate with the server once your connection recovers.",
          })
          return true
        }
        const labelMap: Record<
          "preparing" | "shipped" | "ready_for_pickup" | "completed",
          string
        > = {
          preparing: "Order marked as preparing",
          shipped: "Order marked as out for delivery",
          ready_for_pickup: "Order marked as ready for pickup",
          completed: "Order completed",
        }
        toast.success({ heading: labelMap[nextStatus] })
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, ordersQuery.items, runAction, storeId, sync]
  )

  const refundOrder = React.useCallback(
    async (
      orderId: string,
      input: { amountMinor?: number; reason?: string }
    ): Promise<boolean> => {
      const res = await runAction(`order:${orderId}`, async () => {
        const expectedUpdatedAt =
          ordersQuery.items.find((o) => o.id === orderId)?.updatedAt ??
          ordersQuery.items.find((o) => o.id === orderId)?.createdAt ??
          null
        const outcome = await sync.runMutation({
          kind: "order.refund",
          label: "Refund order",
          dedupeKey: `order.refund:${storeId}:${orderId}`,
          dedupeMode: "dedupe_identical",
          critical: true,
          entityRef: {
            entityType: "order",
            entityId: orderId,
            expectedUpdatedAt,
          },
          payload: {
            storeId,
            orderId,
            amountMinor: input.amountMinor,
            reason: input.reason,
            ...callScope,
          },
        })
        if (outcome.status === "rejected") {
          toast.warning({
            heading: outcome.conflict
              ? `Refund conflict: ${outcome.failure.message}`
              : outcome.failure.message,
          })
          return false
        }
        if (outcome.status === "queued") {
          toast.info({
            heading: "Refund queued offline",
            description:
              "Will validate with the server once your connection recovers.",
          })
          return true
        }
        toast.success({ heading: "Refund recorded" })
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, ordersQuery.items, runAction, storeId, sync]
  )

  const updateOrderCodStatus = React.useCallback(
    async (
      orderId: string,
      input: { codStatus: CodStatus; note?: string }
    ): Promise<boolean> => {
      const res = await runAction(`order:${orderId}`, async () => {
        const expectedUpdatedAt =
          ordersQuery.items.find((o) => o.id === orderId)?.updatedAt ??
          ordersQuery.items.find((o) => o.id === orderId)?.createdAt ??
          null
        const outcome = await sync.runMutation({
          kind: "order.cod_status",
          label: "Update COD status",
          dedupeKey: `order.cod:${storeId}:${orderId}:${input.codStatus}`,
          dedupeMode: "dedupe_identical",
          critical: true,
          entityRef: {
            entityType: "order",
            entityId: orderId,
            expectedUpdatedAt,
          },
          payload: {
            storeId,
            orderId,
            codStatus: input.codStatus,
            note: input.note,
            ...callScope,
          },
        })
        if (outcome.status === "rejected") {
          toast.warning({
            heading: outcome.conflict
              ? `Order conflict: ${outcome.failure.message}`
              : outcome.failure.message,
          })
          return false
        }
        if (outcome.status === "queued") {
          toast.info({
            heading: "COD update queued offline",
            description:
              "Will validate with the server once your connection recovers.",
          })
          return true
        }
        toast.success({
          heading:
            input.codStatus === "collected"
              ? "Cash on delivery marked collected"
              : input.codStatus === "failed"
                ? "Cash on delivery marked failed"
                : "Cash on delivery status updated",
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, ordersQuery.items, runAction, storeId, sync]
  )

  const adjustStock = React.useCallback(
    async (input: {
      productId: string
      variantId: string
      delta: number
      reason: StockAdjustmentReason
      note?: string
    }): Promise<boolean> => {
      const res = await runAction(`stock:${input.variantId}`, async () => {
        const expectedUpdatedAt =
          productsQuery.items.find((p) => p.id === input.productId)?.updatedAt ??
          null
        const sign = input.delta > 0 ? `+${input.delta}` : `${input.delta}`
        const outcome = await sync.runMutation({
          kind: "inventory.adjust_stock",
          label: `Adjust stock (${sign})`,
          dedupeKey: `stock.adjust:${storeId}:${input.variantId}:${crypto.randomUUID()}`,
          dedupeMode: "dedupe_identical",
          critical: true,
          entityRef: {
            entityType: "product",
            entityId: input.productId,
            expectedUpdatedAt,
          },
          payload: {
            storeId,
            variantId: input.variantId,
            delta: input.delta,
            reason: mapStockReasonToApi(input.reason),
            note: input.note,
            ...callScope,
          },
        })
        if (outcome.status === "rejected") {
          toast.warning({
            heading: outcome.conflict
              ? `Inventory conflict: ${outcome.failure.message}`
              : outcome.failure.message,
          })
          return false
        }
        if (outcome.status === "queued") {
          toast.info({
            heading: "Stock adjustment queued offline",
            description:
              "Will validate server inventory once your connection recovers.",
          })
          return true
        }
        toast.success({
          heading: `Stock adjusted (${sign}) · ${input.reason}`,
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, productsQuery.items, runAction, storeId, sync]
  )

  const addProduct = React.useCallback(
    async (
      product: Omit<ProductRecord, "id"> & { postToChannel?: boolean }
    ): Promise<boolean> => {
      const res = await runAction("product:create", async () => {
        const result = await runServerAction(() =>
          createProductAction(
            storeId,
            {
              name: product.name,
              nameKm: product.nameKm,
              description: product.description,
              categoryId: product.categoryId || null,
              fulfillmentType: getBusinessPreset(activeStore.businessType)
                .defaultFulfillmentType,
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
                ...(variant.barcode !== undefined ? { barcode: variant.barcode } : {}),
                ...(variant.liveCode !== undefined ? { liveCode: variant.liveCode } : {}),
              })),
            },
            callScope
          )
        )
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        invalidateProducts()
        if (result.data.channelPostError) {
          toast.warning({
            heading: `Added ${result.data.name}, but channel post failed`,
            description: result.data.channelPostError,
          })
          return true
        }
        toast.success({
          heading: result.data.telegramChannelMessageId
            ? `Published ${result.data.name} to Telegram channel`
            : `Added ${result.data.name}`,
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [activeStore.businessType, callScope, invalidateProducts, runAction, storeId]
  )

  const postProductToChannel = React.useCallback(
    async (productId: string): Promise<boolean> => {
      const res = await runAction(`product:channel:${productId}`, async () => {
        const result = await runServerAction(() =>
          postProductToChannelAction(storeId, productId, callScope)
        )
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        invalidateProducts()
        toast.success({
          heading: `Posted ${result.data.name} to Telegram channel`,
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, invalidateProducts, runAction, storeId]
  )

  const updateProduct = React.useCallback(
    async (
      productId: string,
      patch: Partial<Omit<ProductRecord, "id">>
    ): Promise<boolean> => {
      const res = await runAction(`product:${productId}`, async () => {
        const outcome = await sync.runMutation<
          "product.update",
          { name: string }
        >({
          kind: "product.update",
          label: patch.name ? `Save ${patch.name}` : "Save product",
          dedupeKey: `product.update:${storeId}:${productId}`,
          dedupeMode: "replace",
          critical: false,
          entityRef: { entityType: "product", entityId: productId },
          payload: {
            storeId,
            productId,
            patch: {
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
                ...(variant.barcode !== undefined ? { barcode: variant.barcode } : {}),
                ...(variant.liveCode !== undefined ? { liveCode: variant.liveCode } : {}),
              })),
            },
            ...callScope,
          },
        })
        if (outcome.status === "rejected") {
          toast.warning({ heading: outcome.failure.message })
          return false
        }
        if (outcome.status === "queued") {
          toast.info({ heading: "Product changes queued offline" })
          return true
        }
        toast.success({ heading: `Saved ${outcome.data.name}` })
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, runAction, storeId, sync]
  )

  const deleteProduct = React.useCallback(
    async (productId: string): Promise<boolean> => {
      const res = await runAction(`product:${productId}`, async () => {
        const outcome = await sync.runMutation<
          "product.delete",
          { deleted: boolean }
        >({
          kind: "product.delete",
          label: "Delete product",
          dedupeKey: `product.delete:${storeId}:${productId}`,
          dedupeMode: "dedupe_identical",
          critical: false,
          entityRef: { entityType: "product", entityId: productId },
          payload: { storeId, productId, ...callScope },
        })
        if (outcome.status === "rejected") {
          toast.warning({ heading: outcome.failure.message })
          return false
        }
        if (outcome.status === "queued") {
          toast.info({ heading: "Product removal queued offline" })
          return true
        }
        toast.success({
          heading: outcome.data.deleted ? "Product deleted" : "Product archived",
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, runAction, storeId, sync]
  )

  const toggleCategory = React.useCallback(
    async (categoryId: string): Promise<boolean> => {
      const res = await runAction(`category:${categoryId}`, async () => {
        const target = categoriesRef.current.find(
          (cat) => cat.id === categoryId
        )
        if (!target) return false
        const outcome = await sync.runMutation({
          kind: "category.toggle",
          label: `Toggle category "${target.name}"`,
          dedupeKey: `category.toggle:${storeId}:${categoryId}`,
          dedupeMode: "replace",
          critical: false,
          entityRef: { entityType: "category", entityId: categoryId },
          payload: {
            storeId,
            categoryId,
            active: !target.active,
            ...callScope,
          },
        })
        if (outcome.status === "rejected") {
          toast.warning({ heading: outcome.failure.message })
          return false
        }
        if (outcome.status === "queued") {
          toast.info({ heading: "Category toggle queued offline" })
        }
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, runAction, storeId, sync]
  )

  const reorderCategory = React.useCallback(
    async (categoryId: string, direction: "up" | "down"): Promise<boolean> => {
      const res = await runAction("category:reorder", async () => {
        const sorted = [...categoriesRef.current].sort(
          (a, b) => a.order - b.order
        )
        const idx = sorted.findIndex((cat) => cat.id === categoryId)
        const swapIdx = direction === "up" ? idx - 1 : idx + 1
        if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return false
        const current = sorted[idx]!
        const target = sorted[swapIdx]!
        const outcome = await sync.runMutation({
          kind: "category.reorder",
          label: "Reorder categories",
          dedupeKey: `category.reorder:${storeId}`,
          dedupeMode: "replace",
          critical: false,
          payload: {
            storeId,
            updates: [
              { categoryId: current.id, sortOrder: target.order },
              { categoryId: target.id, sortOrder: current.order },
            ],
            ...callScope,
          },
        })
        if (outcome.status === "rejected") {
          toast.warning({ heading: outcome.failure.message })
          return false
        }
        if (outcome.status === "queued") {
          toast.info({ heading: "Category reorder queued offline" })
        }
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, runAction, storeId, sync]
  )

  const addCategory = React.useCallback(
    async (
      name: string,
      nameKm = "",
      parentId: string | null = null
    ): Promise<CategoryRecord | null> => {
      const trimmedName = name.trim()
      const trimmedKm = nameKm.trim()
      if (!trimmedName) return null
      const res = await runAction("category:create", async () => {
        const result = await runServerAction(() =>
          createCategoryAction(
            storeId,
            {
              name: trimmedName,
              nameKm: trimmedKm || trimmedName,
              parentId: parentId || null,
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
        void queryClient.invalidateQueries({
          queryKey: queryKeys.categories(merchantScope),
        })
        toast.success({ heading: `Category "${created.name}" added` })
        return created
      })
      return res.ok ? res.value : null
    },
    [callScope, merchantScope, queryClient, runAction, storeId]
  )

  const updateStoreBotUiConfig = React.useCallback(
    async (
      config: BotUiConfig,
      options?: { quiet?: boolean }
    ): Promise<boolean> => {
      const res = await runAction("store:bot-ui", async () => {
        const outcome = await sync.runMutation<
          "store.bot_ui",
          { telegramSynced: boolean }
        >({
          kind: "store.bot_ui",
          label: "Save bot chat UI",
          dedupeKey: `store.bot_ui:${storeId}`,
          dedupeMode: "replace",
          critical: false,
          entityRef: { entityType: "store", entityId: storeId },
          payload: { storeId, config, ...callScope },
        })
        if (outcome.status === "rejected") {
          toast.warning({ heading: outcome.failure.message })
          return false
        }
        if (outcome.status === "queued") {
          if (!options?.quiet) {
            toast.info({ heading: "Bot chat UI saved offline — pending sync" })
          }
          return true
        }
        if (!options?.quiet) {
          toast.success({
            heading: "Bot chat UI saved",
            description: outcome.data.telegramSynced
              ? "Commands and menu button synced to Telegram."
              : "Saved locally. Connect a bot with HTTPS to sync live to Telegram.",
          })
        }
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, runAction, storeId, sync]
  )

  const updateStoreAiAutoReplyConfig = React.useCallback(
    async (
      config: AiAutoReplyConfig,
      options?: { quiet?: boolean }
    ): Promise<boolean> => {
      const res = await runAction("store:ai-auto-reply", async () => {
        const outcome = await sync.runMutation({
          kind: "store.ai_config",
          label: "Save AI auto-reply settings",
          dedupeKey: `store.ai_config:${storeId}`,
          dedupeMode: "replace",
          critical: false,
          entityRef: { entityType: "store", entityId: storeId },
          payload: { storeId, config, ...callScope },
        })
        if (outcome.status === "rejected") {
          toast.warning({ heading: outcome.failure.message })
          return false
        }
        if (outcome.status === "queued") {
          if (!options?.quiet) {
            toast.info({
              heading: "AI auto-reply settings saved offline — pending sync",
            })
          }
          return true
        }
        if (!options?.quiet) {
          toast.success({
            heading: "AI auto-reply settings saved",
          })
        }
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, runAction, storeId, sync]
  )

  const updateStoreSettings = React.useCallback(
    async (
      patch: Partial<
        Pick<
          StoreWorkspace,
          | "name"
          | "slug"
          | "location"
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
      > & { locationDetail?: StructuredLocationInputDto | null },
      options?: { quiet?: boolean }
    ): Promise<boolean> => {
      const actionKey =
        patch.botConnected !== undefined ? "store:bot" : "store:settings"
      const res = await runAction(actionKey, async () => {
        if (patch.botConnected === false) {
          const outcome = await sync.runMutation({
            kind: "store.settings",
            label: "Disconnect Telegram bot",
            dedupeKey: `store.bot_action:${storeId}`,
            dedupeMode: "replace",
            critical: false,
            entityRef: { entityType: "store", entityId: storeId },
            payload: { storeId, action: "disconnect_bot", ...callScope },
          })
          if (outcome.status === "rejected") {
            toast.error({
              heading: "Could not disconnect Telegram bot",
              description: outcome.failure.message,
            })
            return false
          }
          if (outcome.status === "queued") {
            toast.info({ heading: "Bot disconnect queued offline" })
            return true
          }
          toast.warning({ heading: "Telegram bot disconnected" })
          return true
        }

        if (patch.botConnected === true) {
          const outcome = await sync.runMutation({
            kind: "store.settings",
            label: "Reconnect Telegram bot",
            dedupeKey: `store.bot_action:${storeId}`,
            dedupeMode: "replace",
            critical: false,
            entityRef: { entityType: "store", entityId: storeId },
            payload: { storeId, action: "reconnect_bot", ...callScope },
          })
          if (outcome.status === "rejected") {
            toast.error({
              heading: "Could not reconnect Telegram bot",
              description: outcome.failure.message,
            })
            return false
          }
          if (outcome.status === "queued") {
            toast.info({ heading: "Bot reconnect queued offline" })
            return true
          }
          toast.success({ heading: "Telegram webhook connected" })
          return true
        }

        const hasBasics =
          patch.name !== undefined ||
          patch.slug !== undefined ||
          patch.location !== undefined ||
          patch.locationDetail !== undefined ||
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
        const basicsPatch = hasBasics
          ? {
              name: patch.name,
              slug: patch.slug,
              location:
                patch.location !== undefined
                  ? patch.location.trim() || null
                  : undefined,
              locationDetail: patch.locationDetail,
              currency: patch.currency,
              supportHandle:
                patch.supportHandle !== undefined
                  ? patch.supportHandle || null
                  : undefined,
              telegramChannelId:
                patch.telegramChannelId !== undefined
                  ? patch.telegramChannelId || null
                  : undefined,
            }
          : undefined
        const paymentPatch = hasPayment
          ? buildPaymentConfigPatch(paymentConfigRef.current, {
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
            })
          : undefined

        if (patch.currency) {
          setCurrencyOverride(patch.currency)
        }

        const outcome = await sync.runMutation({
          kind: "store.settings",
          label: "Save store settings",
          dedupeKey: `store.settings:${storeId}`,
          dedupeMode: "replace",
          critical: false,
          entityRef: { entityType: "store", entityId: storeId },
          payload: {
            storeId,
            basicsPatch,
            paymentPatch,
            ...callScope,
          },
        })
        if (outcome.status === "rejected") {
          toast.warning({ heading: outcome.failure.message })
          return false
        }
        if (outcome.status === "queued") {
          if (!options?.quiet) {
            toast.info({ heading: "Store settings saved offline — pending sync" })
          }
          return true
        }
        if (!options?.quiet) {
          toast.success({ heading: "Store settings saved" })
        }
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, runAction, storeId, sync]
  )

  const updateStorefrontUi = React.useCallback(
    async (
      patch: Partial<StoreWorkspace["uiConfig"]>,
      options?: { quiet?: boolean }
    ): Promise<boolean> => {
      const res = await runAction("store:ui-config", async () => {
        const current = activeStoreRef.current
        const nextUi = {
          ...current.uiConfig,
          displayName: current.uiConfig.displayName || current.name,
          ...patch,
        }
        const result = await runServerAction(() =>
          updateStorefrontAction(storeId, nextUi, callScope)
        )
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        queryClient.setQueryData(queryKeys.store(merchantScope), result.data)
        await queryClient.invalidateQueries({
          queryKey: queryKeys.store(merchantScope),
        })
        if (!options?.quiet) {
          toast.success({ heading: "Storefront appearance updated" })
        }
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, merchantScope, queryClient, runAction, storeId]
  )

  const connectStoreBotToken = React.useCallback(
    async (
      botToken: string
    ): Promise<
      { ok: true; botUsername: string | null } | { ok: false; message: string }
    > => {
      const res = await runAction("store:bot-connect", async () => {
        const result = await runServerAction(() =>
          connectStoreBotAction(storeId, { botToken }, callScope)
        )
        if (!result.ok) {
          return { ok: false as const, message: result.message }
        }
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: queryKeys.store(merchantScope),
          }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.channels(merchantScope),
          }),
        ])
        return { ok: true as const, botUsername: result.data.botUsername }
      })
      if (!res.ok) {
        return { ok: false, message: "Bot connection is already in progress." }
      }
      return res.value
    },
    [callScope, merchantScope, queryClient, runAction, storeId]
  )

  const dismissOnboarding = React.useCallback(() => {
    if (!storeId) return
    merchant?.dismiss(storeId)
    void runServerAction(() =>
      updateStoreBasicsAction(
        storeId,
        { onboardingMeta: { dismissedAt: new Date().toISOString() } },
        callScope
      )
    )
  }, [callScope, merchant, storeId])

  const toggleStaffAlerts = React.useCallback(
    async (staffId: string): Promise<boolean> => {
      const res = await runAction(`staff:${staffId}`, async () => {
        const target = staffRef.current.find((member) => member.id === staffId)
        if (!target) return false
        const outcome = await sync.runMutation({
          kind: "staff.toggle_alerts",
          label: `Update order alerts for ${target.name}`,
          dedupeKey: `staff.alerts:${storeId}:${staffId}`,
          dedupeMode: "replace",
          critical: false,
          entityRef: { entityType: "staff", entityId: staffId },
          payload: {
            storeId,
            staffId,
            receiveOrderAlerts: !target.receiveOrderAlerts,
            ...callScope,
          },
        })
        if (outcome.status === "rejected") {
          toast.warning({ heading: outcome.failure.message })
          return false
        }
        if (outcome.status === "queued") {
          toast.info({ heading: "Staff alert update queued offline" })
        }
        return true
      })
      return res.ok ? res.value : false
    },
    [callScope, runAction, storeId, sync]
  )

  const linkCurrentStaffTelegram = React.useCallback(async (): Promise<boolean> => {
    const res = await runAction("staff:telegram-link", async () => {
      const result = await runServerAction(() =>
        createOwnerTelegramLinkAction(storeId, callScope)
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return false
      }
      window.open(result.data.url, "_blank", "noopener,noreferrer")
      toast.success({
        heading: "Telegram link opened",
        description: "Tap Start in Telegram to receive instant order alerts.",
      })
      return true
    })
    return res.ok ? res.value : false
  }, [callScope, runAction, storeId])

  const refreshTeam = React.useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.team(merchantScope),
    })
  }, [merchantScope, queryClient])

  const inviteStaff = React.useCallback<HangBongContextValue["inviteStaff"]>(
    async (input) => {
      const result = await runServerAction(() =>
        createInvitationAction(storeId, input, callScope)
      )
      if (result.ok) refreshTeam()
      return result
    },
    [callScope, refreshTeam, storeId]
  )

  const resendStaffInvitation = React.useCallback(
    async (invitationId: string): Promise<CreatedInvitation | null> => {
      const res = await runAction(`invitation:${invitationId}`, () =>
        runServerAction(() =>
          resendInvitationAction(storeId, invitationId, callScope)
        )
      )
      if (!res.ok) return null
      refreshTeam()
      if (!res.value.ok) {
        toast.warning({ heading: res.value.message })
        return null
      }
      return res.value.data
    },
    [callScope, refreshTeam, runAction, storeId]
  )

  const cancelStaffInvitation = React.useCallback(
    async (invitationId: string): Promise<boolean> => {
      const res = await runAction(`invitation:${invitationId}`, () =>
        runServerAction(() =>
          cancelInvitationAction(storeId, invitationId, callScope)
        )
      )
      if (!res.ok) return false
      refreshTeam()
      if (!res.value.ok) {
        toast.warning({ heading: res.value.message })
        return false
      }
      toast.success({ heading: "Invitation cancelled" })
      return true
    },
    [callScope, refreshTeam, runAction, storeId]
  )

  const isRefreshingData =
    storeStatus.refreshing ||
    ordersStatus.refreshing ||
    productsStatus.refreshing ||
    categoriesStatus.refreshing ||
    membersStatus.refreshing

  const lastSyncedAt = sync.lastSyncedAt ?? rawLastSyncedAt

  const refreshWorkspace = React.useCallback(async () => {
    await sync.syncNow()
    if (!storeId) return
    const tasks: Promise<unknown>[] = [refreshStore()]
    if (canViewOrders) tasks.push(refreshOrders())
    if (canViewCatalog && needsProducts) tasks.push(refreshProducts())
    if (canViewCatalog && needsCategories) tasks.push(refreshCategories())
    if (canViewTeam && needsMembers) {
      tasks.push(refreshMembers(), refreshInvitations())
    }
    await Promise.all(tasks)
  }, [
    canViewCatalog,
    canViewOrders,
    canViewTeam,
    needsCategories,
    needsMembers,
    needsProducts,
    refreshCategories,
    refreshInvitations,
    refreshMembers,
    refreshOrders,
    refreshProducts,
    refreshStore,
    storeId,
    sync,
  ])

  const value = React.useMemo<HangBongContextValue>(
    () => ({
      ownerProfile,
      stores,
      activeStore,
      setActiveStoreId,
      isSwitchingStore,
      role,
      locale,
      setLocale,
      currency,
      setCurrency,
      storeStatus,
      orders,
      ordersStatus,
      ordersRevision,
      awaitingVerificationCount,
      inboxUnreadCount,
      setInboxUnreadCount,
      refreshInboxUnreadCount,
      approveOrderPayment,
      rejectOrderPayment,
      advanceOrderStatus,
      refundOrder,
      updateOrderCodStatus,
      products,
      productsStatus,
      categories,
      categoriesStatus,
      catalogScope,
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
      aiAutoReplyConfig,
      updateStoreAiAutoReplyConfig,
      updateStorefrontUi,
      updateStoreSettings,
      connectStoreBotToken,
      dismissOnboarding,
      staff,
      membersStatus,
      toggleStaffAlerts,
      linkCurrentStaffTelegram,
      invitations,
      invitationsStatus,
      inviteStaff,
      resendStaffInvitation,
      cancelStaffInvitation,
      pendingKeys: pending.pendingKeys,
      isActionPending: pending.isPending,
      isRefreshingData,
      lastSyncedAt,
      refreshWorkspace,
      sync,
    }),
    [
      ownerProfile,
      stores,
      activeStore,
      setActiveStoreId,
      isSwitchingStore,
      role,
      locale,
      setLocale,
      currency,
      setCurrency,
      storeStatus,
      orders,
      ordersStatus,
      ordersRevision,
      awaitingVerificationCount,
      inboxUnreadCount,
      setInboxUnreadCount,
      refreshInboxUnreadCount,
      approveOrderPayment,
      rejectOrderPayment,
      advanceOrderStatus,
      refundOrder,
      updateOrderCodStatus,
      products,
      productsStatus,
      categories,
      categoriesStatus,
      catalogScope,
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
      aiAutoReplyConfig,
      updateStoreAiAutoReplyConfig,
      updateStorefrontUi,
      updateStoreSettings,
      connectStoreBotToken,
      dismissOnboarding,
      staff,
      membersStatus,
      toggleStaffAlerts,
      linkCurrentStaffTelegram,
      invitations,
      invitationsStatus,
      inviteStaff,
      resendStaffInvitation,
      cancelStaffInvitation,
      pending.pendingKeys,
      pending.isPending,
      isRefreshingData,
      lastSyncedAt,
      refreshWorkspace,
      sync,
    ]
  )

  return (
    <HangBongContext.Provider value={value}>
      <MerchantPersistenceBridge scope={merchantScope} />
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
