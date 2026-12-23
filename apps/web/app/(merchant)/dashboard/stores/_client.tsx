"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { getBusinessPreset, type StoreRole } from "@hangbong/contracts"
import {
  RiAddLine,
  RiBankCardLine,
  RiChat3Line,
  RiDeleteBinLine,
  RiExternalLinkLine,
  RiEyeLine,
  RiFileCopyLine,
  RiMoreLine,
  RiPencilLine,
  RiRefreshLine,
  RiTelegram2Line,
} from "@remixicon/react"

import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { Hint } from "@workspace/ui/components/base/tooltip/hint"
import { Tab, TabList, Tabs } from "@workspace/ui/components/base/tabs/tabs"
import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { Input } from "@workspace/ui/components/base/input/input"
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSection,
  ActionMenuSeparator,
} from "@workspace/ui/components/base/dropdown/action-menu"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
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
import { useDeleteStore, useMyStores } from "@/hooks"
import { resolveClientAppOrigin } from "@/lib/app-url"
import { STORE_ROLE_META, getStoreLogoUrl } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { toSafeMediaUrl } from "@/lib/media-url"
import type { StoreMembership } from "@/lib/models/workspace"
import { useAppQueryClient } from "@/lib/query/hooks"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { queryKeys } from "@/lib/query/keys"
import {
  canEditStoreBasics,
  computeStoresSummary,
  filterManagedStores,
  isStorePaymentConfigured,
  type StoreStatusFilter,
} from "@/lib/stores-management"
import { ButtonNextLink } from "@/components/ui/links"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

const PLAN_LABELS: Record<StoreMembership["plan"], string> = {
  free: "Free",
  starter: "Starter",
  growth: "Growth",
  pro: "Pro",
}

function StoresTableSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading stores"
      className="overflow-hidden rounded-3xl border border-border-button-default bg-background-full"
    >
      <div className="divide-y divide-separator-border">
        {[0, 1, 2, 3].map((row) => (
          <div
            key={row}
            className="flex items-center justify-between gap-4 px-4 py-3.5"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Skeleton
                className="shrink-0 rounded-full"
                style={{ width: "32px", height: "32px" }}
              />
              <div className="flex flex-col gap-1.5">
                <Skeleton style={{ width: "160px", height: "14px" }} />
                <Skeleton style={{ width: "110px", height: "12px" }} />
              </div>
            </div>
            <Skeleton style={{ width: "96px", height: "22px" }} />
            <Skeleton style={{ width: "76px", height: "18px" }} />
          </div>
        ))}
      </div>
    </div>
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
    search.trim().length > 0 || statusFilter !== "all" || roleFilter !== "all"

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
    toast.success(isKm ? "បានចម្លងតំណហាង" : `Copied ${url}`)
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
      toast.error(isKm ? "មិនអាចលុបហាងបានទេ" : "Could not delete store", {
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
    toast.success(isKm ? `បានលុបហាង ${target.name}` : `Deleted ${target.name}`)
    if (remainingCount === 0) {
      router.push("/onboarding")
    }
    router.refresh()
  }

  const kpiItems: ResourceIndexKpiItemProps[] = [
    {
      label: isKm ? "ហាងសរុប" : "Total stores",
      value: summary.total,
      detail: isKm
        ? `${summary.ownedCount} ជាម្ចាស់`
        : `${summary.ownedCount} owned`,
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
                <Hint
                  label={isKm ? "ផ្ទុកឡើងវិញ" : "Refresh stores"}
                  placement="bottom"
                >
                  <IconButton
                    icon={RiRefreshLine}
                    isLoading={myStoresQuery.refreshing}
                    type="button"
                    aria-label={isKm ? "ផ្ទុកឡើងវិញ" : "Refresh stores"}
                    disabled={myStoresQuery.loading}
                    onClick={() => void handleRefresh()}
                  />
                </Hint>
              ) : null}
              {!isImpersonating ? (
                <ButtonNextLink
                  size="small"
                  leadingIcon={RiAddLine}
                  href="/onboarding?mode=new-store"
                >
                  {isKm ? "បន្ថែមហាងថ្មី" : "New store"}
                </ButtonNextLink>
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
              <Tabs
                selectedKey={statusFilter}
                onSelectionChange={(next) =>
                  setStatusFilter(next as StoreStatusFilter)
                }
              >
                <TabList
                  aria-label={
                    isKm ? "ត្រងតាមស្ថានភាពហាង" : "Filter stores by status"
                  }
                >
                  {statusTabs.map((option) => (
                    <Tab key={option.id} id={option.id}>
                      <span>{option.label}</span>
                      {option.id === "needs_setup" && option.count > 0 ? (
                        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-status-yellow-background px-1.5 py-0.5 text-caption-1-medium text-status-yellow-text tabular-nums">
                          {option.count}
                        </span>
                      ) : (
                        <span className="text-body-2-regular text-text-tertiary tabular-nums">
                          {option.count}
                        </span>
                      )}
                    </Tab>
                  ))}
                </TabList>
              </Tabs>
            }
          />

          <ResourceIndexToolbar
            search={
              <SearchField
                value={search}
                placeholder={
                  isKm
                    ? "ស្វែងរកឈ្មោះហាង slug ទីតាំង ឬ @bot"
                    : "Search store name, slug, location, or @bot"
                }
                clearLabel={isKm ? "សម្អាតការស្វែងរក" : "Clear store search"}
                onChange={(value) => setSearch(value)}
              />
            }
            filters={
              <>
                {distinctRoles.length > 1 ? (
                  <Select
                    size="sm"
                    renderValue={
                      roleFilter === "all"
                        ? isKm
                          ? "តួនាទី"
                          : "Role"
                        : STORE_ROLE_META[roleFilter].label
                    }
                    aria-label={isKm ? "ត្រងតាមតួនាទី" : "Filter stores by role"}
                    selectedKey={roleFilter}
                    onSelectionChange={(key) => {
                      const next = String(key)
                      setRoleFilter(next as StoreRole | "all")
                    }}
                  >
                    <SelectItem
                      id="all"
                      textValue={isKm ? "គ្រប់តួនាទី" : "All roles"}
                    >
                      {isKm ? "គ្រប់តួនាទី" : "All roles"}
                    </SelectItem>
                    {distinctRoles.map((roleOption) => (
                      <SelectItem
                        id={roleOption}
                        key={roleOption}
                        textValue={STORE_ROLE_META[roleOption].label}
                      >
                        {STORE_ROLE_META[roleOption].label}
                      </SelectItem>
                    ))}
                  </Select>
                ) : null}

                {hasActiveFilters ? (
                  <Button
                    variant="secondary"
                    size="small"
                    type="button"
                    onClick={resetFilters}
                  >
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
                actions={
                  hasActiveFilters ? (
                    <Button size="small" onClick={resetFilters}>
                      {isKm ? "កំណត់តម្រងឡើងវិញ" : "Reset filters"}
                    </Button>
                  ) : !isImpersonating ? (
                    <ButtonNextLink
                      size="small"
                      href="/onboarding?mode=new-store"
                    >
                      {isKm ? "បន្ថែមហាងថ្មី" : "New store"}
                    </ButtonNextLink>
                  ) : undefined
                }
              />
            </ResourceIndexEmptyFrame>
          ) : (
            <div className="overflow-hidden rounded-3xl border border-border-button-default bg-background-full">
              {/* Mobile stacked list */}
              <div className="divide-y divide-separator-border md:hidden">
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
                      className={cx(
                        "flex flex-col gap-2.5 p-4",
                        isActive && "bg-status-blue-background/25"
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <Link
                          href={`/dashboard/stores/${store.id}`}
                          className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-start focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                        >
                          <StoreLogo
                            src={logoSrc}
                            name={store.name}
                            size="md"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-body-medium text-text-primary">
                                {store.name}
                              </span>
                              {isActive ? (
                                <Chip variant="caption" color="blue">
                                  {isKm ? "កំពុងប្រើ" : "Active"}
                                </Chip>
                              ) : null}
                            </div>
                            <p className="truncate font-mono text-body-2-regular text-text-tertiary">
                              /s/{store.slug}
                              {store.location ? ` · ${store.location}` : ""}
                            </p>
                          </div>
                        </Link>

                        <div className="flex shrink-0 items-center gap-1">
                          {!isActive ? (
                            <Button
                              variant="secondary"
                              size="small"
                              type="button"
                              onClick={() => handleSwitchStore(store)}
                            >
                              {isKm ? "ប្តូរ" : "Switch"}
                            </Button>
                          ) : null}
                          <StoreRowActionMenu
                            store={store}
                            canManage={canManage}
                            isKm={isKm}
                            onEdit={() =>
                              router.push(`/dashboard/stores/${store.id}`)
                            }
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

                      <div className="flex flex-wrap items-center gap-1.5 text-body-2-regular text-text-secondary">
                        <Chip
                          variant="caption"
                          color={store.botConnected ? "lime" : "yellow"}
                        >
                          {store.botConnected
                            ? store.botUsername ||
                              (isKm ? "Bot រួចរាល់" : "Bot connected")
                            : isKm
                              ? "គ្មាន Bot"
                              : "No bot"}
                        </Chip>
                        <Chip
                          variant="caption"
                          color={paymentReady ? "lime" : "soft"}
                        >
                          {paymentReady
                            ? isKm
                              ? "QR រួចរាល់"
                              : "QR ready"
                            : isKm
                              ? "ខ្វះ QR"
                              : "QR pending"}
                        </Chip>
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
                <Table
                  aria-label={isKm ? "តារាងហាងទាំងអស់" : "Stores table"}
                  className="w-full min-w-192 table-fixed"
                >
                  <TableHeader>
                    <TableColumn isRowHeader className="w-[34%]">
                      {isKm ? "ហាង" : "Store"}
                    </TableColumn>
                    <TableColumn className="w-[24%]">
                      {isKm ? "Bot និងការទូទាត់" : "Bot & payment"}
                    </TableColumn>
                    <TableColumn className="w-[16%]">
                      {isKm ? "គម្រោង និងរូបិយប័ណ្ណ" : "Plan & currency"}
                    </TableColumn>
                    <TableColumn className="w-[11%]">
                      {isKm ? "តួនាទី" : "Role"}
                    </TableColumn>
                    <TableColumn className="w-[15%] text-end">
                      {isKm ? "សកម្មភាព" : "Actions"}
                    </TableColumn>
                  </TableHeader>
                  <TableBody>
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
                        <TableRow
                          key={store.id}
                          id={store.id}
                          onAction={() =>
                            router.push(`/dashboard/stores/${store.id}`)
                          }
                          className="cursor-pointer hover:bg-background-secondary-default"
                        >
                          <TableCell>
                            <Link
                              href={`/dashboard/stores/${store.id}`}
                              onClick={(event) => event.stopPropagation()}
                              className="flex min-w-0 items-center gap-3 rounded-md focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                            >
                              <StoreLogo
                                src={logoSrc}
                                name={store.name}
                                size="md"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-body-medium text-text-primary">
                                    {store.name}
                                  </span>
                                  {isActive ? (
                                    <Chip variant="caption" color="blue">
                                      {isKm ? "កំពុងប្រើ" : "Active"}
                                    </Chip>
                                  ) : store.status === "draft" ? (
                                    <Chip variant="caption" color="soft">
                                      {isKm ? "ព្រាង" : "Draft"}
                                    </Chip>
                                  ) : null}
                                </div>
                                <div className="flex min-w-0 items-center gap-1.5 text-body-2-regular text-text-tertiary">
                                  <span className="truncate font-mono">
                                    /s/{store.slug}
                                  </span>
                                  <span>·</span>
                                  <span className="truncate">
                                    {store.location || preset.label}
                                  </span>
                                </div>
                              </div>
                            </Link>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Chip
                                variant="caption"
                                color={store.botConnected ? "lime" : "yellow"}
                              >
                                {store.botConnected
                                  ? store.botUsername ||
                                    (isKm ? "Bot រួចរាល់" : "Bot connected")
                                  : isKm
                                    ? "គ្មាន Bot"
                                    : "No bot"}
                              </Chip>
                              <Chip
                                variant="caption"
                                color={paymentReady ? "lime" : "soft"}
                              >
                                {paymentReady
                                  ? isKm
                                    ? "QR រួចរាល់"
                                    : "QR ready"
                                  : isKm
                                    ? "ខ្វះ QR"
                                    : "QR pending"}
                              </Chip>
                            </div>
                          </TableCell>
                          <TableCell className="tabular-nums">
                            <span className="text-text-primary">
                              {PLAN_LABELS[store.plan]}
                            </span>{" "}
                            · {store.currency}
                          </TableCell>
                          <TableCell>
                            {STORE_ROLE_META[store.role].label}
                          </TableCell>
                          <TableCell className="text-end whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {isActive ? (
                                <span className="px-2 text-body-2-medium text-accent-600">
                                  {isKm ? "កំពុងប្រើ" : "Current"}
                                </span>
                              ) : (
                                <Button
                                  variant="secondary"
                                  size="small"
                                  type="button"
                                  onClick={() => handleSwitchStore(store)}
                                >
                                  {isKm ? "ប្តូរ" : "Switch"}
                                </Button>
                              )}
                              <StoreRowActionMenu
                                store={store}
                                canManage={canManage}
                                isKm={isKm}
                                onEdit={() =>
                                  router.push(`/dashboard/stores/${store.id}`)
                                }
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
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </ResourceIndexTableFrame>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-button-default bg-background-secondary-default/40 px-4 py-2.5 text-body-2-regular text-text-secondary tabular-nums">
                <span>
                  {isKm
                    ? `បង្ហាញ ${filteredStores.length} ក្នុងចំណោម ${displayedStores.length} ហាង`
                    : `Showing ${filteredStores.length} of ${displayedStores.length} ${displayedStores.length === 1 ? "store" : "stores"}`}
                </span>
                {hasActiveFilters ? (
                  <Button
                    variant="secondary"
                    size="small"
                    type="button"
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

      <ConfirmModal
        variant="danger"
        isOpen={Boolean(deleteTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setDeleteTarget(null)
            setDeleteConfirmText("")
          }
        }}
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
        confirmLabel={isKm ? "លុបហាង" : "Delete store"}
        cancelLabel={isKm ? "បោះបង់" : "Cancel"}
        isLoading={deleteStoreMutation.pending}
        isConfirmDisabled={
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
            onChange={(value) => setDeleteConfirmText(value)}
          />
        ) : null}
      </ConfirmModal>
    </>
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
    <ActionMenu
      aria-label={`Actions for ${store.name}`}
      trigger={
        <IconButton
          icon={RiMoreLine}
          type="button"
          aria-label={`Actions for ${store.name}`}
        />
      }
    >
      <ActionMenuSection>
        <ActionMenuItem
          icon={canManage ? RiPencilLine : RiEyeLine}
          onAction={onEdit}
          textValue={
            canManage
              ? isKm
                ? "កែសម្រួលព័ត៌មានហាង"
                : "Edit store details"
              : isKm
                ? "មើលព័ត៌មានហាង"
                : "View store details"
          }
        >
          {canManage
            ? isKm
              ? "កែសម្រួលព័ត៌មានហាង"
              : "Edit store details"
            : isKm
              ? "មើលព័ត៌មានហាង"
              : "View store details"}
        </ActionMenuItem>
        <ActionMenuItem
          icon={RiFileCopyLine}
          onAction={onCopyLink}
          textValue={isKm ? "ចម្លងតំណហាង" : "Copy storefront link"}
        >
          {isKm ? "ចម្លងតំណហាង" : "Copy storefront link"}
        </ActionMenuItem>
        <ActionMenuItem
          icon={RiExternalLinkLine}
          onAction={onOpenStorefront}
          textValue={isKm ? "បើកហាងសាធារណៈ" : "Open storefront"}
        >
          {isKm ? "បើកហាងសាធារណៈ" : "Open storefront"}
        </ActionMenuItem>
      </ActionMenuSection>
      <ActionMenuSeparator />
      <ActionMenuSection>
        <ActionMenuItem
          icon={RiChat3Line}
          onAction={() => onQuickNavigate("/dashboard/builder")}
          textValue={isKm ? "កែឆាតបូត" : "Chat bot builder"}
        >
          {isKm ? "កែឆាតបូត" : "Chat bot builder"}
        </ActionMenuItem>
        <ActionMenuItem
          icon={RiTelegram2Line}
          onAction={() => onQuickNavigate("/settings/channels")}
          textValue={isKm ? "ការកំណត់ Bot និងឆានែល" : "Channel settings"}
        >
          {isKm ? "ការកំណត់ Bot និងឆានែល" : "Channel settings"}
        </ActionMenuItem>
        <ActionMenuItem
          icon={RiBankCardLine}
          onAction={() => onQuickNavigate("/settings/payments")}
          textValue={isKm ? "ការកំណត់ការទូទាត់" : "Payment settings"}
        >
          {isKm ? "ការកំណត់ការទូទាត់" : "Payment settings"}
        </ActionMenuItem>
      </ActionMenuSection>
      {canManage ? (
        <>
          <ActionMenuSeparator />
          <ActionMenuItem
            icon={RiDeleteBinLine}
            variant="danger"
            onAction={onDelete}
            textValue={isKm ? "លុបហាង" : "Delete store"}
          >
            {isKm ? "លុបហាង" : "Delete store"}
          </ActionMenuItem>
        </>
      ) : null}
    </ActionMenu>
  )
}
