"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { getBusinessPreset, type StoreRole } from "@hangbong/contracts"
import {
  Add01Icon,
  Copy01Icon,
  CreditCardIcon,
  Delete02Icon,
  LinkSquare02Icon,
  Message01Icon,
  MoreHorizontalIcon,
  PencilEdit02Icon,
  RefreshIcon,
  TelegramIcon,
  ViewIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { toast } from "@workspace/ui/components/ui/toast"
import { Tooltip } from "@workspace/ui/components/ui/tooltip"
import { useAccess } from "@/components/auth/access-provider"
import { StoreLogo } from "@/components/brand/store-logo"
import {
  DashboardInlineError,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  ResourceIndexEmptyFrame,
  ResourceIndexHeader,
  ResourceIndexKpiStrip,
  ResourceIndexPage,
  ResourceIndexTableFrame,
  ResourceIndexToolbar,
  ResourceIndexViewBar,
  type ResourceIndexKpiItemProps,
} from "@/components/dashboard/resource-index-layout"
import {
  CreateStoreDialog,
  EditStoreDialog,
} from "@/components/dashboard/store-form-dialogs"
import { useDeleteStore, useMyStores } from "@/hooks"
import { resolveClientAppOrigin } from "@/lib/app-url"
import { STORE_ROLE_META, getStoreLogoUrl } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { toSafeMediaUrl } from "@/lib/media-url"
import type { StoreMembership } from "@/lib/models/workspace"
import { useAppQueryClient } from "@/lib/query/hooks"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { queryKeys } from "@/lib/query/keys"
import { createMerchantScope } from "@/lib/query/scope"
import {
  canEditStoreBasics,
  computeStoresSummary,
  filterManagedStores,
  isStorePaymentConfigured,
  type StoreStatusFilter,
} from "@/lib/stores-management"
import { cn } from "@/lib/utils"

const PLAN_LABELS: Record<StoreMembership["plan"], string> = {
  free: "Free",
  starter: "Starter",
  growth: "Growth",
  pro: "Pro",
}

function StoresTableSkeleton() {
  return (
    <SkeletonGroup
      label="Loading stores"
      className="overflow-hidden rounded-xl border border-border-gray bg-bg-primary"
    >
      <div className="divide-y divide-border-gray">
        {[0, 1, 2, 3].map((row) => (
          <div
            key={row}
            className="flex items-center justify-between gap-4 px-4 py-3.5"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Skeleton className="shrink-0 rounded-full" width="32px" height="32px" />
              <div className="flex flex-col gap-1.5">
                <Skeleton width="160px" height="14px" />
                <Skeleton width="110px" height="12px" />
              </div>
            </div>
            <Skeleton width="96px" height="22px" />
            <Skeleton width="76px" height="18px" />
          </div>
        ))}
      </div>
    </SkeletonGroup>
  )
}

export default function StoresPageClient() {
  const router = useRouter()
  const queryClient = useAppQueryClient()
  const access = useAccess()
  const impersonation = useImpersonationSession()
  const { activeStore, locale, setActiveStoreId } = useHangBong()

  const isKm = locale === "km"
  const isImpersonating = Boolean(impersonation)
  const principalId = access?.user.id ?? ""

  const myStoresQuery = useMyStores(principalId, !isImpersonating)
  const deleteStoreMutation = useDeleteStore()

  const [statusFilter, setStatusFilter] =
    React.useState<StoreStatusFilter>("all")
  const [roleFilter, setRoleFilter] = React.useState<StoreRole | "all">("all")
  const [search, setSearch] = React.useState("")
  const [createOpen, setCreateOpen] = React.useState(false)
  const [editTarget, setEditTarget] = React.useState<StoreMembership | null>(null)
  const [deleteTarget, setDeleteTarget] =
    React.useState<StoreMembership | null>(null)
  const [deleteConfirmText, setDeleteConfirmText] = React.useState("")

  const displayedStores = React.useMemo(
    () => myStoresQuery.data ?? access?.memberships ?? [],
    [access?.memberships, myStoresQuery.data]
  )

  const summary = React.useMemo(
    () => computeStoresSummary(displayedStores),
    [displayedStores]
  )

  const distinctRoles = React.useMemo(() => {
    const seen = new Set<StoreRole>()
    for (const store of displayedStores) {
      seen.add(store.role)
    }
    return [...seen]
  }, [displayedStores])

  const filteredStores = React.useMemo(
    () =>
      filterManagedStores(displayedStores, {
        query: search,
        status: statusFilter,
        role: roleFilter,
      }),
    [displayedStores, roleFilter, search, statusFilter]
  )

  const hasActiveFilters =
    search.trim().length > 0 ||
    statusFilter !== "all" ||
    roleFilter !== "all"

  const resetFilters = () => {
    setSearch("")
    setStatusFilter("all")
    setRoleFilter("all")
  }

  const handleRefresh = async () => {
    if (isImpersonating) return
    const res = await myStoresQuery.refresh()
    if (res.ok) {
      access?.replaceMemberships(res.data)
    }
  }

  const handleStoreCreated = (created: StoreMembership) => {
    access?.upsertStore(created, { activate: true })
    if (principalId) {
      queryClient.setQueryData<StoreMembership[]>(
        queryKeys.myStores(principalId),
        (prev) =>
          prev
            ? [...prev.filter((item) => item.id !== created.id), created]
            : [created]
      )
      void queryClient.invalidateQueries({
        queryKey: queryKeys.myStores(principalId),
      })
    }
    router.refresh()
  }

  const handleStoreUpdated = (updated: StoreMembership) => {
    access?.upsertStore(updated)
    if (principalId) {
      queryClient.setQueryData<StoreMembership[]>(
        queryKeys.myStores(principalId),
        (prev) =>
          prev
            ? prev.map((item) => (item.id === updated.id ? updated : item))
            : [updated]
      )
      void queryClient.invalidateQueries({
        queryKey: queryKeys.myStores(principalId),
      })
    }
    if (updated.id === activeStore.id && principalId) {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.store(
          createMerchantScope({
            principalId,
            storeId: updated.id,
            impersonationSessionId: impersonation?.id,
          })
        ),
      })
    }
    router.refresh()
  }

  const handleSwitchStore = (store: StoreMembership) => {
    if (store.id === activeStore.id) return
    if (access && !access.memberships.some((item) => item.id === store.id)) {
      access.upsertStore(store, { activate: true, notify: true })
    } else {
      setActiveStoreId(store.id)
    }
    router.refresh()
  }

  const handleQuickNavigate = (storeId: string, href: string) => {
    setEditTarget(null)
    if (storeId !== activeStore.id) {
      if (access && !access.memberships.some((item) => item.id === storeId)) {
        const target = displayedStores.find((item) => item.id === storeId)
        if (target) {
          access.upsertStore(target, { activate: true, notify: true })
        } else {
          setActiveStoreId(storeId)
        }
      } else {
        setActiveStoreId(storeId)
      }
    }
    router.push(href)
  }

  const handleCopyStorefrontLink = (store: StoreMembership) => {
    const url = `${resolveClientAppOrigin()}/s/${store.slug}`
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url)
    }
    toast.success({
      heading: isKm ? "បានចម្លងតំណហាង" : `Copied ${url}`,
    })
  }

  const handleOpenStorefront = (store: StoreMembership) => {
    const url = `/s/${encodeURIComponent(store.slug)}`
    window.open(url, "_blank", "noopener,noreferrer")
  }

  const handleConfirmDeleteStore = async () => {
    if (!deleteTarget || deleteStoreMutation.pending) return
    if (deleteConfirmText.trim() !== deleteTarget.name) return

    const target = deleteTarget
    const res = await deleteStoreMutation.mutate({ storeId: target.id })
    if (!res.ok) {
      toast.error({
        heading: isKm ? "មិនអាចលុបហាងបានទេ" : "Could not delete store",
        description: res.message,
      })
      return
    }

    const remainingCount = displayedStores.filter(
      (store) => store.id !== target.id
    ).length
    if (target.id === activeStore.id) {
      document.cookie = "hb_active_store=; Path=/; Max-Age=0; SameSite=Lax"
      resetPrivateQueries(queryClient)
    }
    access?.removeStore(target.id)
    if (principalId) {
      queryClient.setQueryData<StoreMembership[]>(
        queryKeys.myStores(principalId),
        (prev) => (prev ? prev.filter((item) => item.id !== target.id) : prev)
      )
      void queryClient.invalidateQueries({
        queryKey: queryKeys.myStores(principalId),
      })
    }
    setDeleteTarget(null)
    setDeleteConfirmText("")
    toast.success({
      heading: isKm
        ? `បានលុបហាង ${target.name}`
        : `Deleted ${target.name}`,
    })
    if (remainingCount === 0) {
      router.push("/onboarding")
    }
    router.refresh()
  }

  const kpiItems: ResourceIndexKpiItemProps[] = [
    {
      label: isKm ? "ហាងសរុប" : "Total stores",
      value: summary.total,
      detail: isKm ? `${summary.ownedCount} ជាម្ចាស់` : `${summary.ownedCount} owned`,
      tone: "primary",
    },
    {
      label: isKm ? "បានភ្ជាប់ Bot" : "Bot connected",
      value: summary.botConnected,
      detail: isKm ? `ក្នុងចំណោម ${summary.total}` : `of ${summary.total}`,
      tone:
        summary.botConnected === summary.total && summary.total > 0
          ? "green"
          : "primary",
    },
    {
      label: isKm ? "ការទូទាត់រួចរាល់" : "Payment ready",
      value: summary.paymentReady,
      detail: isKm ? "បានដំឡើង QR" : "QR configured",
      tone:
        summary.paymentReady === summary.total && summary.total > 0
          ? "green"
          : "primary",
    },
    {
      label: isKm ? "ត្រូវការដំឡើងបន្ថែម" : "Needs setup",
      value: summary.needsSetupCount,
      detail: isKm ? "Bot ឬ QR មិនទាន់រួច" : "Bot or QR pending",
      tone: summary.needsSetupCount > 0 ? "amber" : "primary",
    },
  ]

  const statusTabs: Array<{
    id: StoreStatusFilter
    label: string
    count: number
  }> = [
    {
      id: "all",
      label: isKm ? "ទាំងអស់" : "All",
      count: summary.total,
    },
    {
      id: "needs_setup",
      label: isKm ? "ត្រូវការដំឡើង" : "Needs setup",
      count: summary.needsSetupCount,
    },
    {
      id: "active",
      label: isKm ? "សកម្ម" : "Active",
      count: summary.activeCount,
    },
    {
      id: "draft",
      label: isKm ? "ព្រាង" : "Draft",
      count: summary.draftCount,
    },
  ]

  const showSkeleton =
    !isImpersonating && myStoresQuery.loading && displayedStores.length === 0

  return (
    <>
      <ResourceIndexPage>
        <ResourceIndexHeader
          title={isKm ? "ហាងទាំងអស់" : "Stores"}
          khmer={isKm}
          actions={
            <>
              {!isImpersonating ? (
                <Tooltip
                  content={isKm ? "ផ្ទុកឡើងវិញ" : "Refresh stores"}
                  side="bottom"
                >
                  <Button
                    type="button"
                    mode="ghost"
                    size="icon"
                    aria-label={isKm ? "ផ្ទុកឡើងវិញ" : "Refresh stores"}
                    loading={{ isLoading: myStoresQuery.refreshing }}
                    disabled={myStoresQuery.loading}
                    onClick={() => void handleRefresh()}
                    iconStart={
                      <HugeiconsIcon
                        icon={RefreshIcon}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    }
                  />
                </Tooltip>
              ) : null}
              {!isImpersonating ? (
                <Button
                  type="button"
                  mode="primary"
                  size="small"
                  iconStart={
                    <HugeiconsIcon
                      icon={Add01Icon}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  }
                  onClick={() => setCreateOpen(true)}
                >
                  {isKm ? "បន្ថែមហាងថ្មី" : "New store"}
                </Button>
              ) : null}
            </>
          }
        />

        <ResourceIndexKpiStrip
          items={kpiItems}
          ariaLabel={isKm ? "ស្ថិតិហាង" : "Store portfolio metrics"}
        />

        <section className="flex flex-col gap-3">
          <ResourceIndexViewBar
            tabs={
              <Tabs.Root
                value={statusFilter}
                onValueChange={(next) =>
                  setStatusFilter(next as StoreStatusFilter)
                }
              >
                <Tabs.List
                  variant="line"
                  size="small"
                  divider="bottom"
                  aria-label={isKm ? "ត្រងតាមស្ថានភាពហាង" : "Filter stores by status"}
                  className="w-full"
                >
                  {statusTabs.map((option) => (
                    <Tabs.Trigger
                      key={option.id}
                      value={option.id}
                      className="gap-1.5"
                    >
                      <span>{option.label}</span>
                      {option.id === "needs_setup" && option.count > 0 ? (
                        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-amber-muted-fill px-1.5 py-0.5 text-body-micro-medium text-amber-emphasis tabular-nums">
                          {option.count}
                        </span>
                      ) : (
                        <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                          {option.count}
                        </span>
                      )}
                    </Tabs.Trigger>
                  ))}
                </Tabs.List>
              </Tabs.Root>
            }
          />

          <ResourceIndexToolbar
            search={
              <SearchField
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={
                  isKm
                    ? "ស្វែងរកឈ្មោះហាង slug ទីតាំង ឬ @bot"
                    : "Search store name, slug, location, or @bot"
                }
                clearLabel={isKm ? "សម្អាតការស្វែងរក" : "Clear store search"}
              />
            }
            filters={
              <>
                {distinctRoles.length > 1 ? (
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      buttonWithChevron
                      mode="secondary"
                      iconStart={
                        roleFilter !== "all" ? (
                          <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full bg-blue-base"
                          />
                        ) : undefined
                      }
                      aria-label={
                        isKm ? "ត្រងតាមតួនាទី" : "Filter stores by role"
                      }
                    >
                      {roleFilter === "all"
                        ? isKm
                          ? "តួនាទី"
                          : "Role"
                        : STORE_ROLE_META[roleFilter].label}
                    </Dropdown.Trigger>
                    <Dropdown.Content align="end" sideOffset={6} size={180}>
                      <Dropdown.Label>
                        {isKm ? "តួនាទីរបស់អ្នក" : "Your role"}
                      </Dropdown.Label>
                      <Dropdown.RadioGroup
                        value={roleFilter}
                        onValueChange={(next) =>
                          setRoleFilter(next as StoreRole | "all")
                        }
                      >
                        <Dropdown.RadioItem value="all">
                          {isKm ? "គ្រប់តួនាទី" : "All roles"}
                        </Dropdown.RadioItem>
                        {distinctRoles.map((roleOption) => (
                          <Dropdown.RadioItem
                            key={roleOption}
                            value={roleOption}
                          >
                            {STORE_ROLE_META[roleOption].label}
                          </Dropdown.RadioItem>
                        ))}
                      </Dropdown.RadioGroup>
                    </Dropdown.Content>
                  </Dropdown.Root>
                ) : null}

                {hasActiveFilters ? (
                  <Button type="button" mode="ghost" onClick={resetFilters}>
                    {isKm ? "សម្អាត" : "Clear"}
                  </Button>
                ) : null}
              </>
            }
          />

          {myStoresQuery.error && displayedStores.length > 0 ? (
            <DashboardInlineError
              message={myStoresQuery.error.message}
              onRetry={() => void handleRefresh()}
              retrying={myStoresQuery.refreshing}
            />
          ) : null}

          {showSkeleton ? (
            <StoresTableSkeleton />
          ) : myStoresQuery.error && displayedStores.length === 0 ? (
            <DashboardQueryError
              title={isKm ? "មិនអាចផ្ទុកហាងបានទេ" : "Could not load stores"}
              message={myStoresQuery.error.message}
              onRetry={() => void handleRefresh()}
              retrying={myStoresQuery.refreshing}
            />
          ) : filteredStores.length === 0 ? (
            <ResourceIndexEmptyFrame>
              <EmptyState
                size="section"
                icon="shopping"
                title={
                  hasActiveFilters
                    ? isKm
                      ? "គ្មានហាងត្រូវនឹងការស្វែងរក"
                      : "No matching stores"
                    : isKm
                      ? "មិនទាន់មានហាងនៅឡើយទេ"
                      : "No stores yet"
                }
                description={
                  hasActiveFilters
                    ? isKm
                      ? "សូមកែប្រែពាក្យស្វែងរក ឬតម្រងស្ថានភាពហាង។"
                      : "Try adjusting your search query, status tab, or role filter."
                    : isKm
                      ? "បង្កើតហាងដំបូងរបស់អ្នកដើម្បីចាប់ផ្តើមលក់លើ Telegram។"
                      : "Create your first store workspace to start selling on Telegram."
                }
                action={
                  hasActiveFilters ? (
                    <Button mode="primary" onClick={resetFilters}>
                      {isKm ? "កំណត់តម្រងឡើងវិញ" : "Reset filters"}
                    </Button>
                  ) : !isImpersonating ? (
                    <Button mode="primary" onClick={() => setCreateOpen(true)}>
                      {isKm ? "បន្ថែមហាងថ្មី" : "New store"}
                    </Button>
                  ) : undefined
                }
              />
            </ResourceIndexEmptyFrame>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border-gray bg-bg-primary">
              {/* Mobile stacked list */}
              <div className="divide-y divide-border-gray md:hidden">
                {filteredStores.map((store) => {
                  const isActive = store.id === activeStore.id
                  const paymentReady = isStorePaymentConfigured(store)
                  const preset = getBusinessPreset(store.businessType)
                  const logoSrc =
                    toSafeMediaUrl(store.logoUrl) || getStoreLogoUrl(store.slug)
                  const canManage = canEditStoreBasics(
                    store.role,
                    isImpersonating
                  )

                  return (
                    <div
                      key={store.id}
                      className={cn(
                        "flex flex-col gap-2.5 p-4",
                        isActive && "bg-blue-muted-fill/25"
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setEditTarget(store)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <StoreLogo
                            src={logoSrc}
                            name={store.name}
                            size="md"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-body-small-medium text-text-primary">
                                {store.name}
                              </span>
                              {isActive ? (
                                <Badge
                                  title={isKm ? "កំពុងប្រើ" : "Active"}
                                  type="blue"
                                  size="micro"
                                />
                              ) : null}
                            </div>
                            <p className="truncate font-mono text-body-mini-regular text-text-tertiary">
                              /s/{store.slug}
                              {store.location ? ` · ${store.location}` : ""}
                            </p>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          {!isActive ? (
                            <Button
                              type="button"
                              mode="secondary"
                              size="small"
                              onClick={() => handleSwitchStore(store)}
                            >
                              {isKm ? "ប្តូរ" : "Switch"}
                            </Button>
                          ) : null}
                          <StoreRowActionMenu
                            store={store}
                            canManage={canManage}
                            isKm={isKm}
                            onEdit={() => setEditTarget(store)}
                            onCopyLink={() => handleCopyStorefrontLink(store)}
                            onOpenStorefront={() => handleOpenStorefront(store)}
                            onQuickNavigate={(href) =>
                              handleQuickNavigate(store.id, href)
                            }
                            onDelete={() => {
                              setDeleteConfirmText("")
                              setDeleteTarget(store)
                            }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-body-mini-regular text-text-secondary">
                        <Badge
                          title={
                            store.botConnected
                              ? store.botUsername ||
                                (isKm ? "Bot រួចរាល់" : "Bot connected")
                              : isKm
                                ? "គ្មាន Bot"
                                : "No bot"
                          }
                          type={store.botConnected ? "green" : "amber"}
                          size="micro"
                        />
                        <Badge
                          title={
                            paymentReady
                              ? isKm
                                ? "QR រួចរាល់"
                                : "QR ready"
                              : isKm
                                ? "ខ្វះ QR"
                                : "QR pending"
                          }
                          type={paymentReady ? "green" : "gray"}
                          size="micro"
                        />
                        <span>
                          {preset.label} · {PLAN_LABELS[store.plan]} ·{" "}
                          {store.currency}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Desktop table */}
              <ResourceIndexTableFrame
                ariaLabel={isKm ? "តារាងហាងទាំងអស់" : "Stores table"}
                className="hidden md:block"
              >
                <table className="w-full min-w-192 table-fixed border-collapse text-start">
                  <thead>
                    <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                      <th className="w-[34%] py-2.5 ps-4 pe-3 text-start font-medium">
                        {isKm ? "ហាង" : "Store"}
                      </th>
                      <th className="w-[24%] px-3 py-2.5 text-start font-medium">
                        {isKm ? "Bot និងការទូទាត់" : "Bot & payment"}
                      </th>
                      <th className="w-[16%] px-3 py-2.5 text-start font-medium">
                        {isKm ? "គម្រោង និងរូបិយប័ណ្ណ" : "Plan & currency"}
                      </th>
                      <th className="w-[11%] px-3 py-2.5 text-start font-medium">
                        {isKm ? "តួនាទី" : "Role"}
                      </th>
                      <th className="w-[15%] py-2.5 ps-2 pe-4 text-end font-medium">
                        {isKm ? "សកម្មភាព" : "Actions"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-gray">
                    {filteredStores.map((store) => {
                      const isActive = store.id === activeStore.id
                      const paymentReady = isStorePaymentConfigured(store)
                      const preset = getBusinessPreset(store.businessType)
                      const logoSrc =
                        toSafeMediaUrl(store.logoUrl) ||
                        getStoreLogoUrl(store.slug)
                      const canManage = canEditStoreBasics(
                        store.role,
                        isImpersonating
                      )

                      return (
                        <tr
                          key={store.id}
                          onClick={() => setEditTarget(store)}
                          className={cn(
                            "cursor-pointer transition-colors duration-150 ease-out motion-reduce:transition-none hover:bg-bg-secondary/50",
                            isActive && "bg-blue-muted-fill/25"
                          )}
                        >
                          <td className="py-3 ps-4 pe-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <StoreLogo
                                src={logoSrc}
                                name={store.name}
                                size="md"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-body-small-medium text-text-primary">
                                    {store.name}
                                  </span>
                                  {isActive ? (
                                    <Badge
                                      title={isKm ? "កំពុងប្រើ" : "Active"}
                                      type="blue"
                                      size="micro"
                                    />
                                  ) : store.status === "draft" ? (
                                    <Badge
                                      title={isKm ? "ព្រាង" : "Draft"}
                                      type="gray"
                                      size="micro"
                                    />
                                  ) : null}
                                </div>
                                <div className="flex min-w-0 items-center gap-1.5 text-body-mini-regular text-text-tertiary">
                                  <span className="truncate font-mono">
                                    /s/{store.slug}
                                  </span>
                                  <span>·</span>
                                  <span className="truncate">
                                    {store.location || preset.label}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                title={
                                  store.botConnected
                                    ? store.botUsername ||
                                      (isKm ? "Bot រួចរាល់" : "Bot connected")
                                    : isKm
                                      ? "គ្មាន Bot"
                                      : "No bot"
                                }
                                type={store.botConnected ? "green" : "amber"}
                                size="micro"
                              />
                              <Badge
                                title={
                                  paymentReady
                                    ? isKm
                                      ? "QR រួចរាល់"
                                      : "QR ready"
                                    : isKm
                                      ? "ខ្វះ QR"
                                      : "QR pending"
                                }
                                type={paymentReady ? "green" : "gray"}
                                size="micro"
                              />
                            </div>
                          </td>
                          <td className="px-3 py-3 text-body-mini-regular text-text-secondary tabular-nums">
                            <span className="text-text-primary">
                              {PLAN_LABELS[store.plan]}
                            </span>{" "}
                            · {store.currency}
                          </td>
                          <td className="px-3 py-3 text-body-mini-regular text-text-secondary">
                            {STORE_ROLE_META[store.role].label}
                          </td>
                          <td
                            className="py-3 ps-2 pe-4 text-end whitespace-nowrap"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {isActive ? (
                                <span className="px-2 text-body-mini-medium text-blue-emphasis">
                                  {isKm ? "កំពុងប្រើ" : "Current"}
                                </span>
                              ) : (
                                <Button
                                  type="button"
                                  mode="secondary"
                                  size="small"
                                  onClick={() => handleSwitchStore(store)}
                                >
                                  {isKm ? "ប្តូរ" : "Switch"}
                                </Button>
                              )}
                              <StoreRowActionMenu
                                store={store}
                                canManage={canManage}
                                isKm={isKm}
                                onEdit={() => setEditTarget(store)}
                                onCopyLink={() =>
                                  handleCopyStorefrontLink(store)
                                }
                                onOpenStorefront={() =>
                                  handleOpenStorefront(store)
                                }
                                onQuickNavigate={(href) =>
                                  handleQuickNavigate(store.id, href)
                                }
                                onDelete={() => {
                                  setDeleteConfirmText("")
                                  setDeleteTarget(store)
                                }}
                              />
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </ResourceIndexTableFrame>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-gray bg-bg-secondary/40 px-4 py-2.5 text-body-mini-regular text-text-secondary tabular-nums">
                <span>
                  {isKm
                    ? `បង្ហាញ ${filteredStores.length} ក្នុងចំណោម ${displayedStores.length} ហាង`
                    : `Showing ${filteredStores.length} of ${displayedStores.length} ${displayedStores.length === 1 ? "store" : "stores"}`}
                </span>
                {hasActiveFilters ? (
                  <Button
                    type="button"
                    mode="ghost"
                    size="small"
                    onClick={resetFilters}
                  >
                    {isKm ? "កំណត់តម្រងឡើងវិញ" : "Reset filters"}
                  </Button>
                ) : null}
              </div>
            </div>
          )}
        </section>
      </ResourceIndexPage>

      <CreateStoreDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        isKm={isKm}
        onCreated={handleStoreCreated}
      />

      <EditStoreDialog
        store={editTarget}
        open={Boolean(editTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setEditTarget(null)
        }}
        canEdit={
          editTarget
            ? canEditStoreBasics(editTarget.role, isImpersonating)
            : false
        }
        isKm={isKm}
        onSaved={handleStoreUpdated}
        onQuickNavigate={handleQuickNavigate}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setDeleteTarget(null)
            setDeleteConfirmText("")
          }
        }}
        variant="destructive"
        title={
          deleteTarget
            ? isKm
              ? `លុបហាង ${deleteTarget.name}?`
              : `Delete ${deleteTarget.name}?`
            : "Delete store?"
        }
        description={
          isKm
            ? "សកម្មភាពនេះនឹងលុបទិន្នន័យហាង កាតាឡុក និងប្រវត្តិផ្សារភ្ជាប់ទាំងអស់ជាអចិន្ត្រៃយ៍។"
            : "This permanently removes the store workspace, catalog, and bot connection."
        }
        confirmText={isKm ? "លុបហាង" : "Delete store"}
        cancelText={isKm ? "បោះបង់" : "Cancel"}
        isLoading={deleteStoreMutation.pending}
        confirmDisabled={
          !deleteTarget || deleteConfirmText.trim() !== deleteTarget.name
        }
        onConfirm={() => void handleConfirmDeleteStore()}
      >
        {deleteTarget ? (
          <Input
            label={
              isKm
                ? `វាយ "${deleteTarget.name}" ដើម្បីបញ្ជាក់`
                : `Type "${deleteTarget.name}" to confirm`
            }
            placeholder={deleteTarget.name}
            value={deleteConfirmText}
            onChange={(event) => setDeleteConfirmText(event.target.value)}
          />
        ) : null}
      </ConfirmDialog>
    </>
  )
}

function rowMenuIcon(
  icon: React.ComponentProps<typeof HugeiconsIcon>["icon"],
  destructive = false
) {
  return (
    <HugeiconsIcon
      icon={icon}
      strokeWidth={2}
      aria-hidden="true"
      className={
        destructive
          ? "size-4 shrink-0 text-red-emphasis"
          : "size-4 shrink-0 text-text-secondary group-data-[highlighted]/item:text-text-primary"
      }
    />
  )
}

function StoreRowActionMenu({
  store,
  canManage,
  isKm,
  onEdit,
  onCopyLink,
  onOpenStorefront,
  onQuickNavigate,
  onDelete,
}: {
  store: StoreMembership
  canManage: boolean
  isKm: boolean
  onEdit: () => void
  onCopyLink: () => void
  onOpenStorefront: () => void
  onQuickNavigate: (href: string) => void
  onDelete: () => void
}) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        <Button
          type="button"
          mode="ghost"
          size="icon-sm"
          aria-label={`Actions for ${store.name}`}
          className="text-text-secondary hover:text-text-primary data-[state=open]:bg-control-selected data-[state=open]:text-text-primary"
        >
          <HugeiconsIcon
            icon={MoreHorizontalIcon}
            strokeWidth={2}
            aria-hidden="true"
          />
        </Button>
      </Dropdown.Trigger>
      <Dropdown.Content align="end" sideOffset={6} size={208}>
        <Dropdown.Group>
          <Dropdown.Item
            start={rowMenuIcon(canManage ? PencilEdit02Icon : ViewIcon)}
            onSelect={onEdit}
          >
            {canManage
              ? isKm
                ? "កែសម្រួលព័ត៌មានហាង"
                : "Edit store details"
              : isKm
                ? "មើលព័ត៌មានហាង"
                : "View store details"}
          </Dropdown.Item>
          <Dropdown.Item start={rowMenuIcon(Copy01Icon)} onSelect={onCopyLink}>
            {isKm ? "ចម្លងតំណហាង" : "Copy storefront link"}
          </Dropdown.Item>
          <Dropdown.Item
            start={rowMenuIcon(LinkSquare02Icon)}
            onSelect={onOpenStorefront}
          >
            {isKm ? "បើកហាងសាធារណៈ" : "Open storefront"}
          </Dropdown.Item>
        </Dropdown.Group>
        <Dropdown.Separator />
        <Dropdown.Group>
          <Dropdown.Item
            start={rowMenuIcon(Message01Icon)}
            onSelect={() => onQuickNavigate("/dashboard/builder")}
          >
            {isKm ? "កែឆាតបូត" : "Chat bot builder"}
          </Dropdown.Item>
          <Dropdown.Item
            start={rowMenuIcon(TelegramIcon)}
            onSelect={() => onQuickNavigate("/settings/channels")}
          >
            {isKm ? "ការកំណត់ Bot និងឆានែល" : "Channel settings"}
          </Dropdown.Item>
          <Dropdown.Item
            start={rowMenuIcon(CreditCardIcon)}
            onSelect={() => onQuickNavigate("/settings/payments")}
          >
            {isKm ? "ការកំណត់ការទូទាត់" : "Payment settings"}
          </Dropdown.Item>
        </Dropdown.Group>
        {canManage ? (
          <>
            <Dropdown.Separator />
            <Dropdown.Item
              destructive
              start={rowMenuIcon(Delete02Icon, true)}
              onSelect={onDelete}
            >
              {isKm ? "លុបហាង" : "Delete store"}
            </Dropdown.Item>
          </>
        ) : null}
      </Dropdown.Content>
    </Dropdown.Root>
  )
}
