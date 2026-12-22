"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useTheme } from "@/components/theme-provider"

import {
  defaultBotUiConfig,
  type StoreMediaAssetDto,
  type StoreMediaListResponse,
} from "@hangbong/contracts"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  HangBongContext,
  type HangBongContextValue,
} from "@/components/dashboard/hangbong-provider"
import { ProductFormPage } from "@/components/dashboard/product-form-page"
import { queryKeys } from "@/lib/query/keys"
import { createMerchantScope } from "@/lib/query/scope"
import type {
  CategoryRecord,
  Currency,
  Locale,
  ProductRecord,
} from "@/lib/hangbong-types"
import type { WorkspaceSyncController } from "@/lib/sync/use-workspace-sync"
import { cn } from "@/lib/utils"

import {
  getProductFormScenario,
  type BreakUiDataset,
} from "./fixtures"

const DATASETS: { id: BreakUiDataset; label: string }[] = [
  { id: "demo", label: "Demo" },
  { id: "worst", label: "Worst (KHR)" },
  { id: "worst-usd", label: "Worst (USD)" },
  { id: "empty", label: "Empty" },
  { id: "readonly", label: "Read-only" },
]

const IDLE_QUERY_STATUS = {
  loading: false,
  refreshing: false,
  error: null,
  isStale: false,
  retry: async () => undefined,
}

const IDLE_CURSOR_STATUS = {
  ...IDLE_QUERY_STATUS,
  hasMore: false,
  loadingMore: false,
  loadMore: async () => undefined,
}

const NOOP_SYNC = {
  online: true,
  state: "synced",
  pendingCount: 0,
  failedCount: 0,
  lastSyncedAt: null,
  lastError: null,
  retryNow: async () => undefined,
  runMutation: async () => ({
    status: "committed" as const,
    data: { name: "Saved", deleted: true },
  }),
} as unknown as WorkspaceSyncController

function parseDataset(raw: string | null): BreakUiDataset {
  if (
    raw === "demo" ||
    raw === "worst" ||
    raw === "worst-usd" ||
    raw === "empty" ||
    raw === "readonly"
  ) {
    return raw
  }
  return "demo"
}

function parseMode(raw: string | null): "create" | "edit" {
  return raw === "create" ? "create" : "edit"
}

function parseLocale(raw: string | null): Locale {
  return raw === "km" ? "km" : "en"
}

function ProductFormPrototypeInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const { resolvedTheme, setTheme } = useTheme()

  const dataset = parseDataset(searchParams.get("data"))
  const mode = parseMode(searchParams.get("mode"))
  const locale = parseLocale(searchParams.get("locale"))
  const zoom200 = searchParams.get("zoom") === "200"
  const themeParam = searchParams.get("theme")

  React.useEffect(() => {
    if (themeParam === "dark" || themeParam === "light") {
      setTheme(themeParam)
    }
  }, [setTheme, themeParam])

  React.useEffect(() => {
    const root = document.documentElement
    const prev = root.style.fontSize
    if (zoom200) {
      root.style.fontSize = "200%"
    }
    return () => {
      root.style.fontSize = prev
    }
  }, [zoom200])

  const scenario = React.useMemo(
    () => getProductFormScenario(dataset),
    [dataset]
  )

  React.useEffect(() => {
    const scope = createMerchantScope({
      principalId: "",
      storeId: scenario.store.id,
    })
    const baseUrls = scenario.product?.galleryUrls ?? []
    const sampleItems: StoreMediaAssetDto[] = Array.from(
      { length: 15 },
      (_, idx) => {
        const isExisting = idx < baseUrls.length
        const seed = `hangbong-item-${idx + 1}`
        const url = isExisting
          ? baseUrls[idx]!
          : `https://api.dicebear.com/9.x/shapes/svg?seed=${seed}`
        return {
          id: `00000000-0000-4000-8000-${String(idx + 1).padStart(12, "0")}`,
          storeId: scenario.store.id,
          objectKey: `stores/${scenario.store.id}/products/${seed}.jpg`,
          url,
          filename: isExisting
            ? `pandan-latte-${idx + 1}.jpg`
            : `store-photo-${idx + 1}.jpg`,
          altText: isExisting ? "Iced pandan latte" : `Store product ${idx + 1}`,
          source: "product",
          mimeType: "image/jpeg",
          byteSize: 220_000 + idx * 45_000,
          width: 1200,
          height: 1200,
          usageCount: idx < 4 ? (idx === 0 ? 2 : 1) : 0,
          createdAt: new Date(Date.UTC(2026, 11, 17 - idx, 8, 0)).toISOString(),
        }
      }
    )
    const quota = {
      plan: "free" as const,
      usedBytes: 42 * 1024 * 1024,
      limitBytes: 50 * 1024 * 1024,
      maxStorageMb: 50,
      assetCount: 15,
      maxAssets: 150,
    }
    const allPage: StoreMediaListResponse = {
      data: sampleItems,
      meta: { nextCursor: null, hasMore: false },
      quota,
    }
    const unusedPage: StoreMediaListResponse = {
      data: sampleItems.filter((item) => item.usageCount === 0),
      meta: { nextCursor: null, hasMore: false },
      quota,
    }
    queryClient.setQueryData(
      queryKeys.storeMediaInfinite(scope, {
        q: undefined,
        filter: "all",
        limit: 24,
      }),
      { pages: [allPage], pageParams: [undefined] }
    )
    queryClient.setQueryData(
      queryKeys.storeMediaInfinite(scope, {
        q: undefined,
        filter: "unused",
        limit: 24,
      }),
      { pages: [unusedPage], pageParams: [undefined] }
    )
  }, [queryClient, scenario.product?.galleryUrls, scenario.store.id])

  const [stateByDataset, setStateByDataset] = React.useState<{
    dataset: BreakUiDataset
    currencyOverride: Currency | null
    categories: CategoryRecord[]
    product: ProductRecord
  }>(() => ({
    dataset,
    currencyOverride: null,
    categories: scenario.categories,
    product: scenario.product,
  }))

  const activeState =
    stateByDataset.dataset === dataset
      ? stateByDataset
      : {
          dataset,
          currencyOverride: null,
          categories: scenario.categories,
          product: scenario.product,
        }
  const currency = activeState.currencyOverride ?? scenario.displayCurrency
  const localCategories = activeState.categories
  const localProduct = activeState.product

  const updateQuery = (patch: Record<string, string>) => {
    const next = new URLSearchParams(searchParams.toString())
    for (const [k, v] of Object.entries(patch)) {
      next.set(k, v)
    }
    router.replace(`/prototypes/product-form?${next.toString()}`, {
      scroll: false,
    })
  }

  const contextValue = React.useMemo<HangBongContextValue>(
    () => ({
      ownerProfile: {
        name: "Sokha Meas",
        contact: "sokha@example.com",
        telegramLinked: true,
        telegramHandle: "@sokha",
        receiveOrderAlerts: true,
      },
      stores: [scenario.store],
      activeStore: scenario.store,
      setActiveStoreId: () => undefined,
      isSwitchingStore: false,
      role: scenario.role,
      locale,
      setLocale: (next) => updateQuery({ locale: next }),
      currency,
      setCurrency: (next) =>
        setStateByDataset({
          ...activeState,
          currencyOverride: next,
        }),
      storeStatus: IDLE_QUERY_STATUS,
      orders: [],
      ordersStatus: IDLE_CURSOR_STATUS,
      ordersRevision: 0,
      awaitingVerificationCount: 0,
      inboxUnreadCount: 0,
      setInboxUnreadCount: () => undefined,
      refreshInboxUnreadCount: async () => undefined,
      approveOrderPayment: async () => true,
      rejectOrderPayment: async () => true,
      advanceOrderStatus: async () => true,
      refundOrder: async () => true,
      updateOrderCodStatus: async () => true,
      products: [localProduct],
      productsStatus: IDLE_CURSOR_STATUS,
      categories: localCategories,
      categoriesStatus: IDLE_QUERY_STATUS,
      catalogScope: { storeId: scenario.store.id, enabled: false },
      adjustStock: async ({ variantId, delta }) => {
        setStateByDataset((prev) => {
          const base =
            prev.dataset === dataset
              ? prev
              : {
                  dataset,
                  currencyOverride: null,
                  categories: scenario.categories,
                  product: scenario.product,
                }
          return {
            ...base,
            product: {
              ...base.product,
              variants: base.product.variants.map((v) =>
                v.id === variantId
                  ? { ...v, onHand: Math.max(v.reserved, v.onHand + delta) }
                  : v
              ),
            },
          }
        })
        toast.success({ heading: "Mock stock updated" })
        return true
      },
      addProduct: async (input) => {
        toast.info({
          heading: `Mock create (${input.variants.length} variants)`,
          description: `name=${input.name.length}ch · imageLabel=${input.imageLabel.length}ch`,
        })
        return false
      },
      updateProduct: async (_id, patch) => {
        toast.info({
          heading: `Mock update (${patch.variants?.length ?? 0} variants)`,
        })
        return false
      },
      deleteProduct: async () => {
        toast.info({ heading: "Mock delete intercepted" })
        return false
      },
      postProductToChannel: async () => {
        toast.success({ heading: "Mock posted to channel" })
        return true
      },
      toggleCategory: async () => true,
      reorderCategory: async () => true,
      addCategory: async (catName, catNameKm) => {
        const created: CategoryRecord = {
          id: `99999999-9999-4999-8999-${String(Date.now()).slice(-12)}`,
          name: catName,
          nameKm: catNameKm ?? "",
          active: true,
          order: localCategories.length,
        }
        setStateByDataset((prev) => {
          const base =
            prev.dataset === dataset
              ? prev
              : {
                  dataset,
                  currencyOverride: null,
                  categories: scenario.categories,
                  product: scenario.product,
                }
          return { ...base, categories: [...base.categories, created] }
        })
        return created
      },
      botUiConfig: defaultBotUiConfig(scenario.store.name),
      updateStoreBotUiConfig: async () => true,
      aiAutoReplyConfig: scenario.store.aiAutoReplyConfig,
      updateStoreAiAutoReplyConfig: async () => true,
      updateStorefrontUi: async () => true,
      updateStoreSettings: async () => true,
      connectStoreBotToken: async () => ({ ok: true, botUsername: null }),
      dismissOnboarding: () => undefined,
      staff: [],
      membersStatus: IDLE_QUERY_STATUS,
      toggleStaffAlerts: async () => true,
      linkCurrentStaffTelegram: async () => true,
      invitations: [],
      invitationsStatus: IDLE_QUERY_STATUS,
      inviteStaff: async () => ({ ok: false, message: "Not available" }),
      resendStaffInvitation: async () => null,
      cancelStaffInvitation: async () => true,
      pendingKeys: new Set<string>(),
      isActionPending: () => false,
      isRefreshingData: false,
      lastSyncedAt: null,
      refreshWorkspace: async () => undefined,
      sync: NOOP_SYNC,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currency, localCategories, localProduct, locale, scenario]
  )

  return (
    <HangBongContext.Provider value={contextValue}>
      <div className="min-h-svh bg-bg-canvas pb-20">
        <ProductFormPage
          key={`${dataset}-${mode}-${scenario.store.currency}`}
          mode={mode}
          product={mode === "edit" ? localProduct : undefined}
        />
      </div>

      {/* Dev-only break-ui fixture toggle */}
      <div
        role="region"
        aria-label="Break UI fixture controls"
        className="fixed bottom-3 left-1/2 z-50 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-lg border border-border-gray bg-bg-secondary p-1 text-body-mini-medium"
      >
        <div className="flex flex-wrap items-center gap-0.5">
          {DATASETS.map((item) => {
            const active = dataset === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => updateQuery({ data: item.id })}
                className={cn(
                  "cursor-pointer rounded-md px-2 py-1 text-body-mini-medium transition-none",
                  active
                    ? "bg-bg-primary text-text-primary"
                    : "text-text-secondary hover:text-text-primary"
                )}
              >
                {item.label}
              </button>
            )
          })}
        </div>

        <span aria-hidden="true" className="h-4 w-px bg-border-gray" />

        <div className="flex items-center gap-0.5">
          {(["create", "edit"] as const).map((m) => {
            const active = mode === m
            return (
              <button
                key={m}
                type="button"
                aria-pressed={active}
                onClick={() => updateQuery({ mode: m })}
                className={cn(
                  "cursor-pointer rounded-md px-2 py-1 text-body-mini-medium transition-none",
                  active
                    ? "bg-bg-primary text-text-primary"
                    : "text-text-secondary hover:text-text-primary"
                )}
              >
                {m === "create" ? "Create" : "Edit"}
              </button>
            )
          })}
        </div>

        <span aria-hidden="true" className="h-4 w-px bg-border-gray" />

        <button
          type="button"
          onClick={() => updateQuery({ locale: locale === "en" ? "km" : "en" })}
          className="cursor-pointer rounded-md bg-bg-primary px-2 py-1 text-body-mini-medium text-text-primary transition-none"
        >
          {locale === "en" ? "EN" : "KM"}
        </button>

        <button
          type="button"
          onClick={() => {
            const nextTheme = resolvedTheme === "dark" ? "light" : "dark"
            setTheme(nextTheme)
            updateQuery({ theme: nextTheme })
          }}
          className="cursor-pointer rounded-md bg-bg-primary px-2 py-1 text-body-mini-medium text-text-primary transition-none"
        >
          {resolvedTheme === "dark" ? "Dark" : "Light"}
        </button>

        <button
          type="button"
          aria-pressed={zoom200}
          onClick={() => updateQuery({ zoom: zoom200 ? "100" : "200" })}
          className={cn(
            "cursor-pointer rounded-md px-2 py-1 text-body-mini-medium transition-none",
            zoom200
              ? "bg-bg-primary text-text-primary"
              : "text-text-secondary hover:text-text-primary"
          )}
        >
          {zoom200 ? "200%" : "100%"}
        </button>
      </div>
    </HangBongContext.Provider>
  )
}

export default function ProductFormPrototypeClient() {
  return (
    <React.Suspense fallback={null}>
      <ProductFormPrototypeInner />
    </React.Suspense>
  )
}
