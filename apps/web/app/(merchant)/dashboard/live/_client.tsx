"use client"

import * as React from "react"
import type {
  CreateLiveCaptureBody,
  CreateLiveSessionBody,
  LiveBuyerMergedCartDto,
  LiveCommentCaptureDto,
  LiveSessionDto,
  ReplyLiveCaptureBody,
} from "@hangbong/contracts"
import {
  RiEyeOffLine,
  RiLinkM,
  RiReplyLine,
  RiShoppingCart2Line,
  RiStopCircleLine,
} from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import {
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "@workspace/ui/components/base/tabs/tabs"
import { cx } from "@workspace/ui/utils/cx"
import { DashboardQueryError } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  RecordLiveCommentModal,
  ReplyLiveCaptureModal,
  StartLiveSessionModal,
} from "@/components/dashboard/live/live-modals"
import { LiveProductsCard } from "@/components/dashboard/live/live-products-card"
import {
  ResourceIndexHeader,
  ResourceIndexKpiStrip,
  ResourceIndexPage,
} from "@/components/dashboard/resource-index-layout"
import {
  DataTableCard,
  DataTableList,
  DataTableMessage,
  DataTableSearch,
} from "@/components/ui/data-table"
import {
  useLiveComments,
  useLiveSellingMutations,
  useLiveSellingRealtime,
  useLiveSessionDetail,
  useLiveSessions,
} from "@/hooks"
import { useIsInBrowser } from "@/hooks/use-is-in-browser"
import { resolveClientAppOrigin } from "@/lib/app-url"
import { chipColor } from "@/lib/chip-color"
import { formatPostDateTime } from "@/lib/content-calendar"
import { formatMoney, hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  LIVE_CAPTURE_FILTER_TABS,
  LIVE_CAPTURE_STATUS_META,
  LIVE_PLATFORM_LABELS,
  countLiveCapturesByTab,
  filterLiveCaptures,
  formatHoldRemaining,
  type LiveCaptureFilterTab,
} from "@/lib/live-selling"
import { toast } from "@/lib/toast"

const FILTER_TAB_LABELS: Record<
  LiveCaptureFilterTab,
  { en: string; km: string }
> = {
  captured: { en: "Captured", km: "បានចាប់យក" },
  waitlisted: { en: "Waitlisted", km: "រង់ចាំស្តុក" },
  unmatched: { en: "Unmatched", km: "មិនទាន់ផ្គូផ្គង" },
  all: { en: "All", km: "ទាំងអស់" },
}

export default function LiveSellingPageClient() {
  return useIsInBrowser() ? (
    <LiveSellingWorkspace />
  ) : (
    <ResourceIndexPage>
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-32 w-full rounded-2xl" />
      <Skeleton className="h-80 w-full rounded-2xl" />
    </ResourceIndexPage>
  )
}

function LiveSellingWorkspace() {
  const { activeStore, locale, role } = useHangBong()
  const impersonationSessionId = useImpersonationSession()?.id
  const isKm = locale === "km"
  const storeId = activeStore.id

  const canManage =
    (hasStorePermission(role, "orders:fulfill") ||
      hasStorePermission(role, "catalog:edit")) &&
    !impersonationSessionId

  const sessionsQuery = useLiveSessions(storeId, { impersonationSessionId })
  const sessions = React.useMemo(
    () => sessionsQuery.data ?? [],
    [sessionsQuery.data]
  )

  const [chosenSessionId, setChosenSessionId] = React.useState<string | null>(
    null
  )

  const activeOrLatestSession = React.useMemo<LiveSessionDto | null>(() => {
    if (chosenSessionId) {
      const matched = sessions.find((s) => s.id === chosenSessionId)
      if (matched) return matched
    }
    return sessions.find((s) => s.status === "active") ?? sessions[0] ?? null
  }, [chosenSessionId, sessions])

  const selectedSessionId = activeOrLatestSession?.id ?? null

  const detailQuery = useLiveSessionDetail(storeId, selectedSessionId, {
    impersonationSessionId,
  })
  const fallbackCommentsQuery = useLiveComments(
    storeId,
    { limit: 50 },
    { impersonationSessionId },
    { enabled: !selectedSessionId }
  )

  const { connectionState } = useLiveSellingRealtime({
    storeId,
    sessionId: selectedSessionId,
    impersonationSessionId,
  })

  const mutations = useLiveSellingMutations(storeId, {
    impersonationSessionId,
  })

  const [activeTab, setActiveTab] =
    React.useState<LiveCaptureFilterTab>("captured")
  const [search, setSearch] = React.useState("")
  const [confirmEndOpen, setConfirmEndOpen] = React.useState(false)
  const [replyTarget, setReplyTarget] =
    React.useState<LiveCommentCaptureDto | null>(null)
  const [dismissingId, setDismissingId] = React.useState<string | null>(null)

  const detail = detailQuery.data ?? null
  const session = detail?.session ?? activeOrLatestSession
  const variants = detail?.variants ?? []
  const captures = React.useMemo(
    () => detail?.captures ?? fallbackCommentsQuery.data ?? [],
    [detail?.captures, fallbackCommentsQuery.data]
  )
  const carts = React.useMemo(() => detail?.carts ?? [], [detail?.carts])

  const hasActiveHold = React.useMemo(
    () => carts.some((c) => Boolean(c.holdExpiresAt) && c.status === "draft"),
    [carts]
  )
  const [nowMs, setNowMs] = React.useState(() => Date.now())
  React.useEffect(() => {
    if (!hasActiveHold) return
    const timer = window.setInterval(() => setNowMs(Date.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [hasActiveHold])

  const cartByDraftId = React.useMemo(() => {
    const map = new Map<string, LiveBuyerMergedCartDto>()
    for (const cart of carts) map.set(cart.draftId, cart)
    return map
  }, [carts])

  const cartByBuyerId = React.useMemo(() => {
    const map = new Map<string, LiveBuyerMergedCartDto>()
    for (const cart of carts) {
      if (!map.has(cart.externalUserId)) map.set(cart.externalUserId, cart)
    }
    return map
  }, [carts])

  const tabCounts = React.useMemo(
    () => countLiveCapturesByTab(captures),
    [captures]
  )

  const visibleCaptures = React.useMemo(() => {
    const bucketed = filterLiveCaptures(captures, activeTab)
    const q = search.trim().toLowerCase()
    if (!q) return bucketed
    return bucketed.filter((c) =>
      [
        c.buyerName,
        c.commentText,
        ...c.matchedItems.map((m) => `${m.code} ${m.productName}`),
      ].some((text) => text.toLowerCase().includes(q))
    )
  }, [activeTab, captures, search])

  const copyCheckoutLink = async (
    cart: Pick<LiveBuyerMergedCartDto, "draftId" | "checkoutUrl" | "items">
  ) => {
    const raw =
      cart.checkoutUrl?.trim() ||
      `/s/${encodeURIComponent(activeStore.slug)}?draft=${encodeURIComponent(cart.draftId)}`
    const fullUrl = raw.startsWith("http")
      ? raw
      : `${resolveClientAppOrigin()}${raw.startsWith("/") ? "" : "/"}${raw}`
    try {
      await navigator.clipboard.writeText(fullUrl)
      toast.success(
        isKm ? "បានចម្លងតំណទូទាត់" : "Checkout link copied",
        { description: fullUrl }
      )
    } catch {
      toast.warning(isKm ? "មិនអាចចម្លងតំណបានទេ" : "Could not copy link")
    }
  }

  const handleStartSession = async (
    body: CreateLiveSessionBody
  ): Promise<boolean> => {
    const res = await mutations.createSession.mutate(body)
    if (!res.ok) {
      toast.warning(res.message)
      return false
    }
    setChosenSessionId(res.data.id)
    toast.success(
      isKm ? "បានចាប់ផ្តើមវគ្គលក់ផ្ទាល់" : "Live session started",
      { description: res.data.title }
    )
    return true
  }

  const handleEndSession = async () => {
    if (!session) return
    const res = await mutations.endSession.mutate({ sessionId: session.id })
    setConfirmEndOpen(false)
    if (!res.ok) {
      toast.warning(res.message)
      return
    }
    toast.success(isKm ? "បានបញ្ចប់វគ្គផ្សាយផ្ទាល់" : "Live session ended")
  }

  const handleCaptureComment = async (
    body: CreateLiveCaptureBody
  ): Promise<boolean> => {
    if (!session) return false
    const res = await mutations.captureComment.mutate({
      sessionId: session.id,
      ...body,
    })
    if (!res.ok) {
      toast.warning(res.message)
      return false
    }
    const status = res.data.capture.status
    if (status === "captured") {
      setActiveTab("captured")
      toast.success(
        isKm
          ? "បានចាប់យកមតិ និងរក្សាស្តុក"
          : "Comment captured & stock held"
      )
    } else if (status === "waitlisted") {
      setActiveTab("waitlisted")
      toast.warning(
        isKm
          ? "អស់ស្តុក — បានដាក់ក្នុងបញ្ជីរង់ចាំ"
          : "Out of stock — buyer waitlisted"
      )
    } else {
      setActiveTab("unmatched")
      toast.info(
        isKm
          ? "បានកត់ត្រាមតិមិនទាន់ផ្គូផ្គង"
          : "Recorded as unmatched comment"
      )
    }
    return true
  }

  const handleDismissCapture = async (captureId: string) => {
    setDismissingId(captureId)
    try {
      const res = await mutations.dismissCapture.mutate({ captureId })
      if (!res.ok) {
        toast.warning(res.message)
        return
      }
      toast.success(isKm ? "បានបោះបង់មតិ" : "Comment dismissed")
    } finally {
      setDismissingId(null)
    }
  }

  const handleReplyCapture = async (
    captureId: string,
    body: ReplyLiveCaptureBody
  ): Promise<boolean> => {
    const res = await mutations.replyCapture.mutate({ captureId, ...body })
    if (!res.ok) {
      toast.warning(res.message)
      return false
    }
    toast.success(isKm ? "បានផ្ញើការឆ្លើយតប" : "Reply sent")
    return true
  }

  if (sessionsQuery.error && !sessionsQuery.data) {
    return (
      <ResourceIndexPage>
        <DashboardQueryError
          title={
            isKm
              ? "មិនអាចផ្ទុកផ្ទាំងលក់ផ្ទាល់បានទេ"
              : "Could not load Live selling"
          }
          message={sessionsQuery.error.message}
          onRetry={() => void sessionsQuery.refresh()}
          retrying={sessionsQuery.refreshing}
        />
      </ResourceIndexPage>
    )
  }

  const isLiveActive = session?.status === "active"
  const streamTone =
    connectionState === "connected"
      ? "lime"
      : connectionState === "offline"
        ? "rose"
        : "yellow"
  const streamLabel =
    connectionState === "connected"
      ? isKm
        ? "ផ្ទាល់"
        : "Realtime"
      : connectionState === "offline"
        ? isKm
          ? "គ្មានអ៊ីនធឺណិត"
          : "Offline"
        : isKm
          ? "កំពុងភ្ជាប់…"
          : "Syncing…"

  return (
    <ResourceIndexPage>
      <ResourceIndexHeader
        khmer={isKm}
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            <span>{isKm ? "លក់ផ្ទាល់" : "Live selling"}</span>
            {session ? (
              <Chip variant="bold" color={isLiveActive ? "rose" : "neutral"}>
                {isLiveActive
                  ? isKm
                    ? "LIVE"
                    : "LIVE"
                  : isKm
                    ? "បានបញ្ចប់"
                    : "Ended"}
              </Chip>
            ) : null}
            <Chip variant="caption" color={streamTone}>
              {streamLabel}
            </Chip>
          </span>
        }
        description={
          session ? (
            <span className={cx(isKm && "leading-relaxed")}>
              {session.title} ·{" "}
              {LIVE_PLATFORM_LABELS[session.platform][isKm ? "km" : "en"]} ·{" "}
              {isKm
                ? `រក្សាស្តុក ${session.reservationTtlMinutes} នាទី`
                : `${session.reservationTtlMinutes}m stock hold`}
              {session.externalVideoId ? ` · ${session.externalVideoId}` : ""}
            </span>
          ) : (
            <span className={cx(isKm && "leading-relaxed")}>
              {isKm
                ? "ចាប់យកមតិកម្មង់ពីការផ្សាយផ្ទាល់ រក្សាស្តុកស្វ័យប្រវត្តិ និងបញ្ចូលកន្ត្រកអ្នកទិញ។"
                : "Capture live order comments, hold stock automatically, and merge buyer carts."}
            </span>
          )
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {sessions.length > 1 && session ? (
              <Select
                aria-label={isKm ? "ជ្រើសវគ្គផ្សាយផ្ទាល់" : "Select live session"}
                selectedKey={session.id}
                onSelectionChange={(key) => setChosenSessionId(String(key))}
              >
                {sessions.map((item) => {
                  const text = `${item.title} (${item.status === "active" ? (isKm ? "ផ្ទាល់" : "Live") : isKm ? "បានបញ្ចប់" : "Ended"})`
                  return (
                    <SelectItem key={item.id} id={item.id} textValue={text}>
                      {text}
                    </SelectItem>
                  )
                })}
              </Select>
            ) : null}
            {canManage && isLiveActive && session ? (
              <>
                <RecordLiveCommentModal
                  isKm={isKm}
                  pending={mutations.captureComment.pending}
                  onSubmit={handleCaptureComment}
                />
                <Button
                  variant="secondary"
                  leadingIcon={RiStopCircleLine}
                  onClick={() => setConfirmEndOpen(true)}
                >
                  {isKm ? "បញ្ចប់វគ្គ" : "End session"}
                </Button>
              </>
            ) : null}
            {canManage ? (
              <StartLiveSessionModal
                isKm={isKm}
                pending={mutations.createSession.pending}
                buttonVariant={isLiveActive ? "secondary" : "primary"}
                buttonLabel={
                  isLiveActive
                    ? isKm
                      ? "វគ្គថ្មី"
                      : "New session"
                    : isKm
                      ? "ចាប់ផ្តើមផ្សាយផ្ទាល់"
                      : "Start live session"
                }
                onSubmit={handleStartSession}
              />
            ) : null}
          </div>
        }
      />

      {session ? (
        <ResourceIndexKpiStrip
          ariaLabel={isKm ? "សង្ខេបការលក់ផ្ទាល់" : "Live session summary"}
          items={[
            {
              label: isKm ? "បានចាប់យក" : "Captured",
              value: (
                session.stats?.capturedCount ?? tabCounts.captured
              ).toLocaleString("en-US"),
              tone: "green",
            },
            {
              label: isKm ? "រង់ចាំស្តុក" : "Waitlisted",
              value: (
                session.stats?.waitlistedCount ?? tabCounts.waitlisted
              ).toLocaleString("en-US"),
              tone: "amber",
            },
            {
              label: isKm ? "មិនទាន់ផ្គូផ្គង" : "Unmatched",
              value: (
                session.stats?.unmatchedCount ?? tabCounts.unmatched
              ).toLocaleString("en-US"),
              tone: tabCounts.unmatched > 0 ? "red" : "primary",
            },
            {
              label: isKm ? "កន្ត្រកអ្នកទិញ" : "Merged carts",
              value: (
                session.stats?.activeCartCount ?? carts.length
              ).toLocaleString("en-US"),
              detail: isKm
                ? `បានបញ្ជាទិញ ${session.stats?.convertedCount ?? 0}`
                : `${session.stats?.convertedCount ?? 0} converted`,
              tone: "blue",
            },
          ]}
        />
      ) : null}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <section className="flex min-w-0 flex-col gap-3">
          <Tabs
            selectedKey={activeTab}
            onSelectionChange={(key) =>
              setActiveTab(key as LiveCaptureFilterTab)
            }
          >
            <TabList
              aria-label={isKm ? "តម្រងមតិផ្សាយផ្ទាល់" : "Live comment filters"}
              className="overflow-x-auto [scrollbar-width:none]"
            >
              {LIVE_CAPTURE_FILTER_TABS.map((tab) => (
                <Tab key={tab} id={tab} count={tabCounts[tab]}>
                  <span className={cx(isKm && "leading-relaxed")}>
                    {FILTER_TAB_LABELS[tab][isKm ? "km" : "en"]}
                  </span>
                </Tab>
              ))}
            </TabList>

            {LIVE_CAPTURE_FILTER_TABS.map((tab) => (
              <TabPanel key={tab} id={tab}>
                <DataTableCard
                  isBusy={detailQuery.refreshing}
                  search={
                    <DataTableSearch
                      aria-label={
                        isKm ? "ស្វែងរកអ្នកទិញ ឬមតិ" : "Search comments"
                      }
                      placeholder={
                        isKm
                          ? "ស្វែងរកឈ្មោះអ្នកទិញ មតិ ឬកូដ"
                          : "Search buyer, comment, or code"
                      }
                      shape="rounded"
                      value={search}
                      onChange={setSearch}
                    />
                  }
                >
                  {detailQuery.loading && selectedSessionId ? (
                    <div className="flex flex-col gap-3 p-4">
                      {[0, 1, 2].map((i) => (
                        <Skeleton key={i} className="h-24 w-full rounded-xl" />
                      ))}
                    </div>
                  ) : visibleCaptures.length === 0 ? (
                    <DataTableMessage>
                      <EmptyState
                        figure="no-results"
                        size="section"
                        title={
                          search.trim()
                            ? isKm
                              ? "រកមិនឃើញមតិ"
                              : "No matching comments"
                            : !session
                              ? isKm
                                ? "មិនទាន់មានវគ្គផ្សាយផ្ទាល់ទេ"
                                : "No live session active"
                              : isKm
                                ? "មិនមានមតិក្នុងផ្នែកនេះទេ"
                                : "No comments in this tab yet"
                        }
                        description={
                          !session
                            ? isKm
                              ? "ចាប់ផ្តើមវគ្គផ្សាយផ្ទាល់ ដើម្បីចាប់យកមតិកម្មង់ រក្សាស្តុក និងបង្កើតតំណទូទាត់ភ្លាមៗ។"
                              : "Start a live session to auto-capture order codes, hold stock, and merge buyer carts."
                            : isKm
                              ? "មតិថ្មីពី Facebook, Instagram ឬ Telegram នឹងបង្ហាញនៅទីនេះភ្លាមៗ។"
                              : "Incoming comments and manual captures appear here in real time."
                        }
                      />
                    </DataTableMessage>
                  ) : (
                    <DataTableList>
                      {visibleCaptures.map((capture) => {
                        const statusMeta =
                          LIVE_CAPTURE_STATUS_META[capture.status]
                        const linkedCart =
                          (capture.orderDraftId
                            ? cartByDraftId.get(capture.orderDraftId)
                            : undefined) ??
                          cartByBuyerId.get(capture.externalUserId)
                        const holdInfo = linkedCart
                          ? formatHoldRemaining(
                              linkedCart.holdExpiresAt,
                              nowMs,
                              isKm
                            )
                          : null

                        return (
                          <div
                            key={capture.id}
                            className="flex flex-col gap-3 px-4 py-3.5"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex min-w-0 flex-wrap items-center gap-2">
                                <span
                                  className={cx(
                                    "text-body-medium text-text-primary",
                                    isKm && "leading-relaxed"
                                  )}
                                >
                                  {capture.buyerName}
                                </span>
                                <Chip variant="caption" color="neutral">
                                  {capture.provider}
                                </Chip>
                                <Chip
                                  variant="bold"
                                  color={chipColor(statusMeta.tone)}
                                >
                                  {isKm ? statusMeta.km : statusMeta.en}
                                </Chip>
                                {capture.phoneHidden ? (
                                  <Chip variant="caption" color="yellow">
                                    <RiEyeOffLine
                                      aria-hidden
                                      className="me-1 size-3.5"
                                    />
                                    {isKm ? "បានលាក់លេខទូរសព្ទ" : "Phone hidden"}
                                  </Chip>
                                ) : null}
                              </div>
                              <span className="text-caption-1-regular text-text-tertiary tabular-nums">
                                {formatPostDateTime(
                                  new Date(capture.createdAt),
                                  isKm
                                )}
                              </span>
                            </div>

                            <p
                              className={cx(
                                "text-body-regular wrap-break-word text-text-primary",
                                isKm && "leading-relaxed"
                              )}
                            >
                              {capture.commentText}
                            </p>

                            {capture.matchedItems.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {capture.matchedItems.map((item, idx) => (
                                  <Chip
                                    key={`${item.variantId}-${idx}`}
                                    variant="caption"
                                    color={
                                      item.status === "waitlisted"
                                        ? "yellow"
                                        : item.status === "partial"
                                          ? "orange"
                                          : "lime"
                                    }
                                    className="tabular-nums"
                                  >
                                    {item.code} × {item.requestedQty}
                                    {item.waitlistedQty > 0
                                      ? isKm
                                        ? ` (រង់ចាំ ${item.waitlistedQty})`
                                        : ` (${item.waitlistedQty} waitlisted)`
                                      : ""}
                                  </Chip>
                                ))}
                              </div>
                            ) : null}

                            {linkedCart ? (
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-background-secondary-default px-3 py-2">
                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                  <RiShoppingCart2Line
                                    aria-hidden
                                    className="size-4 shrink-0 text-foreground-icon-secondary"
                                  />
                                  <span
                                    className={cx(
                                      "text-body-2-medium text-text-primary tabular-nums",
                                      isKm && "leading-relaxed"
                                    )}
                                  >
                                    {linkedCart.items
                                      .map(
                                        (it) =>
                                          `${it.liveCode ? `${it.liveCode} ` : ""}${it.title} ×${it.qty}`
                                      )
                                      .join(", ")}
                                  </span>
                                  <Chip
                                    variant="subtle"
                                    color="gray"
                                    className="tabular-nums"
                                  >
                                    {formatMoney(
                                      linkedCart.totalMinor,
                                      linkedCart.currency
                                    )}
                                  </Chip>
                                  {holdInfo ? (
                                    <Chip
                                      variant="caption"
                                      color={
                                        holdInfo.expired ? "rose" : "cyan"
                                      }
                                      className="tabular-nums"
                                    >
                                      {holdInfo.label}
                                    </Chip>
                                  ) : null}
                                </div>
                                <Button
                                  variant="secondary"
                                  size="small"
                                  leadingIcon={RiLinkM}
                                  onClick={() =>
                                    void copyCheckoutLink(linkedCart)
                                  }
                                >
                                  {isKm ? "ចម្លងតំណទូទាត់" : "Copy checkout link"}
                                </Button>
                              </div>
                            ) : null}

                            {capture.replyText ? (
                              <p
                                className={cx(
                                  "rounded-xl bg-background-tertiary-default px-3 py-2 text-body-2-regular wrap-break-word text-text-secondary",
                                  isKm && "leading-relaxed"
                                )}
                              >
                                {isKm ? "បានឆ្លើយតប៖ " : "Replied: "}
                                {capture.replyText}
                              </p>
                            ) : null}

                            {canManage && capture.status !== "dismissed" ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <Button
                                  variant="secondary"
                                  size="small"
                                  leadingIcon={RiReplyLine}
                                  onClick={() => setReplyTarget(capture)}
                                >
                                  {isKm ? "ឆ្លើយតប" : "Reply"}
                                </Button>
                                <LoadingButton
                                  variant="ghost"
                                  size="small"
                                  isLoading={dismissingId === capture.id}
                                  disabled={dismissingId !== null}
                                  onClick={() =>
                                    void handleDismissCapture(capture.id)
                                  }
                                >
                                  {isKm ? "បោះបង់" : "Dismiss"}
                                </LoadingButton>
                              </div>
                            ) : null}
                          </div>
                        )
                      })}
                    </DataTableList>
                  )}
                </DataTableCard>
              </TabPanel>
            ))}
          </Tabs>

          {carts.length > 0 ? (
            <section className="flex flex-col gap-3 pt-2">
              <h2
                className={cx(
                  "text-headline-medium text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                {isKm ? "កន្ត្រកអ្នកទិញដែលបានបញ្ចូល" : "Merged buyer carts"}
              </h2>
              <div className="divide-y divide-separator-border overflow-hidden rounded-2xl surface-card">
                {carts.map((cart) => {
                  const holdInfo = formatHoldRemaining(
                    cart.holdExpiresAt,
                    nowMs,
                    isKm
                  )
                  return (
                    <div
                      key={cart.draftId}
                      className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cx(
                              "text-body-medium text-text-primary",
                              isKm && "leading-relaxed"
                            )}
                          >
                            {cart.buyerName}
                          </span>
                          <Chip
                            variant="subtle"
                            color="gray"
                            className="tabular-nums"
                          >
                            {formatMoney(cart.totalMinor, cart.currency)}
                          </Chip>
                          {holdInfo ? (
                            <Chip
                              variant="caption"
                              color={holdInfo.expired ? "rose" : "cyan"}
                              className="tabular-nums"
                            >
                              {holdInfo.label}
                            </Chip>
                          ) : null}
                        </div>
                        <p className="truncate text-body-2-regular text-text-secondary tabular-nums">
                          {cart.items
                            .map(
                              (item) =>
                                `${item.liveCode ? `${item.liveCode} ` : ""}${item.title} ×${item.qty}`
                            )
                            .join(" · ")}
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="small"
                        leadingIcon={RiLinkM}
                        className="shrink-0 self-start sm:self-center"
                        onClick={() => void copyCheckoutLink(cart)}
                      >
                        {isKm ? "ចម្លងតំណទូទាត់" : "Copy checkout link"}
                      </Button>
                    </div>
                  )
                })}
              </div>
            </section>
          ) : null}
        </section>

        <LiveProductsCard variants={variants} isKm={isKm} />
      </div>

      <ConfirmModal
        isOpen={confirmEndOpen}
        variant="danger"
        onOpenChange={setConfirmEndOpen}
        title={isKm ? "បញ្ចប់វគ្គលក់ផ្ទាល់?" : "End this live session?"}
        description={
          isKm
            ? "វគ្គផ្សាយផ្ទាល់នឹងឈប់ចាប់យកមតិថ្មី។ កន្ត្រកដែលមានស្រាប់នៅតែអាចបន្តទូទាត់រហូតដល់ផុតកំណត់។"
            : "New live comments will stop attaching to this session. Existing holds stay valid until their timer expires."
        }
        confirmLabel={isKm ? "បញ្ចប់វគ្គ" : "End session"}
        cancelLabel={isKm ? "រក្សាទុក" : "Keep live"}
        isLoading={mutations.endSession.pending}
        onConfirm={() => void handleEndSession()}
      />

      <ReplyLiveCaptureModal
        key={replyTarget?.id ?? "closed"}
        capture={replyTarget}
        isKm={isKm}
        pending={mutations.replyCapture.pending}
        onClose={() => setReplyTarget(null)}
        onSubmit={handleReplyCapture}
      />
    </ResourceIndexPage>
  )
}
