"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  PLANNED_POST_NETWORKS,
  POSTED_POST_SORTS,
  type PlannedPostNetwork,
  type PostedPostDto,
  type PostedPostSort,
} from "@hangbong/contracts"
import {
  RiFileCopyLine,
  RiLinkM,
  RiReplyLine,
} from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSection,
} from "@workspace/ui/components/base/dropdown/action-menu"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { cx } from "@workspace/ui/utils/cx"
import { DashboardQueryError } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { PostModal } from "@/components/dashboard/posts/post-modal"
import {
  NETWORK_ICONS,
  PostSummary,
} from "@/components/dashboard/posts/post-parts"
import {
  DataTableCard,
  DataTableList,
  DataTableMessage,
  DataTableSearch,
  DataTableSkeleton,
  RowMenuButton,
} from "@/components/ui/data-table"
import { ListPagination } from "@/components/ui/list-pagination"
import { usePostedPosts } from "@/hooks"
import {
  formatCalendarDate,
  formatPostDateTime,
  NETWORK_LABELS,
  postedItem,
} from "@/lib/content-calendar"
import type { Currency } from "@/lib/hangbong-types"
import { autoReplyPostRuleHref } from "@/lib/auto-replies"
import {
  formatConversionRate,
  formatPaidRevenue,
  keepPostCopy,
  storeTrackedPostLink,
  writePostHref,
} from "@/lib/posts"
import { toast } from "@/lib/toast"

const PAGE_SIZE = 20

const SORT_LABELS: Record<PostedPostSort, { en: string; km: string }> = {
  newest: { en: "Newest first", km: "ថ្មីបំផុតមុន" },
  revenue: { en: "Most revenue", km: "ចំណូលច្រើនបំផុត" },
}

export function PostedTab({
  storeId,
  currency,
  isKm,
  photoOf,
  impersonationSessionId,
}: {
  storeId: string
  currency: Currency
  isKm: boolean
  photoOf: (productId: string | null) => string | null
  impersonationSessionId?: string
}) {
  const router = useRouter()
  const { activeStore } = useHangBong()
  const [search, setSearch] = React.useState("")
  const [network, setNetwork] = React.useState<PlannedPostNetwork | null>(null)
  const [sort, setSort] = React.useState<PostedPostSort>("newest")
  const [page, setPage] = React.useState(1)
  const [openPost, setOpenPost] = React.useState<PostedPostDto | null>(null)

  // Asks the server once typing stops.
  const [sentSearch, setSentSearch] = React.useState("")
  React.useEffect(() => {
    if (search.trim() === sentSearch) return
    const timer = window.setTimeout(() => {
      setSentSearch(search.trim())
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [search, sentSearch])

  const query = usePostedPosts(
    storeId,
    {
      page,
      limit: PAGE_SIZE,
      search: sentSearch,
      network: network ?? undefined,
      sort,
    },
    { impersonationSessionId }
  )
  const { data } = query
  const isFiltered = sentSearch !== "" || network !== null

  if (query.error && !data) {
    return (
      <DashboardQueryError
        title={isKm ? "មិនអាចផ្ទុកការផុសបានទេ" : "Could not load the posts"}
        message={query.error.message}
        onRetry={() => void query.refresh()}
        retrying={query.refreshing}
      />
    )
  }

  const labels = isKm
    ? {
        table: "ការផុសដែលបានផុស",
        post: "ការផុស",
        posted: "បានផុសនៅ",
        clicks: "ចុចតំណ",
        drafts: "ព្រាង",
        orders: "បញ្ជាទិញ",
        paid: "បានបង់",
        conv: "អត្រាបំប្លែង",
        revenue: "ចំណូល",
        untracked: "មិនតាមដាន",
        search: "ស្វែងរកការផុស",
        actions: "សកម្មភាព",
        copyLink: "ចម្លងតំណ",
      }
    : {
        table: "Posted",
        post: "Post",
        posted: "Posted",
        clicks: "Clicks",
        drafts: "Drafts",
        orders: "Orders",
        paid: "Paid",
        conv: "Conv %",
        revenue: "Revenue",
        untracked: "Not tracked",
        search: "Search posts",
        actions: "Actions",
        copyLink: "Copy link",
      }
  const summary = data?.summary
  const best = summary?.best
  const nameOf = (post: { productName: string; productNameKm: string }) =>
    (isKm && post.productNameKm) || post.productName
  const reuse = (post: PostedPostDto) => {
    keepPostCopy(post.caption ?? "")
    // A deleted product leaves only the words: the form asks for another.
    router.push(writePostHref({ productId: post.productId, isCopy: true }))
  }
  const copyTrackedLink = async (post: PostedPostDto) => {
    const url = storeTrackedPostLink(activeStore.slug, post.trackingToken)
    try {
      await navigator.clipboard.writeText(url)
      toast.success(isKm ? "បានចម្លងតំណតាមដាន" : "Tracked link copied", {
        description: url,
      })
    } catch {
      toast.warning(isKm ? "មិនអាចចម្លងតំណបានទេ" : "Could not copy link")
    }
  }
  const menu = (post: PostedPostDto) => (
    <ActionMenu
      aria-label={labels.actions}
      trigger={
        <RowMenuButton
          aria-label={
            isKm
              ? `សកម្មភាពសម្រាប់ការផុស ${nameOf(post)}`
              : `Actions for the ${nameOf(post)} post`
          }
        />
      }
    >
      <ActionMenuSection>
        <ActionMenuItem
          icon={RiLinkM}
          onAction={() => void copyTrackedLink(post)}
        >
          {isKm ? "ចម្លងតំណតាមដាន" : "Copy tracked link"}
        </ActionMenuItem>
        {post.plannedPostId || post.externalPostId ? (
          <ActionMenuItem
            icon={RiReplyLine}
            onAction={() =>
              router.push(
                autoReplyPostRuleHref({
                  plannedPostId: post.plannedPostId,
                  externalPostId: post.externalPostId,
                })
              )
            }
          >
            {isKm ? "កំណត់ការឆ្លើយតបការផុស" : "Set post auto-reply"}
          </ActionMenuItem>
        ) : null}
        <ActionMenuItem icon={RiFileCopyLine} onAction={() => reuse(post)}>
          {isKm ? "ប្រើជាការផុសថ្មី" : "Use as a new post"}
        </ActionMenuItem>
      </ActionMenuSection>
    </ActionMenu>
  )

  return (
    <div className="flex flex-col gap-4">
      {summary && summary.postCount > 0 ? (
        <section
          aria-label={isKm ? "លទ្ធផលការផុសគ្រប់បណ្តាញ" : "Cross-platform post funnel"}
          className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-separator-border sm:grid-cols-3 lg:grid-cols-6"
        >
          {[
            {
              label: labels.clicks,
              value: summary.clickCount.toLocaleString("en-US"),
              detail: isKm
                ? `ការផុស ${summary.postCount}`
                : `${summary.postCount} ${summary.postCount === 1 ? "post" : "posts"}`,
            },
            {
              label: labels.drafts,
              value: summary.draftCount.toLocaleString("en-US"),
            },
            {
              label: labels.orders,
              value: summary.orderCount.toLocaleString("en-US"),
            },
            {
              label: labels.paid,
              value: summary.paidOrderCount.toLocaleString("en-US"),
            },
            {
              label: labels.conv,
              value: formatConversionRate(summary.conversionRatePct),
            },
            {
              label: labels.revenue,
              value: formatPaidRevenue(summary.paidRevenue, currency),
              detail: best ? nameOf(best) : undefined,
            },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="flex min-w-0 flex-col justify-between gap-1.5 surface-card px-4 py-3.5 text-start"
            >
              <span
                className={cx(
                  "truncate text-body-2-medium text-text-secondary",
                  isKm && "leading-relaxed"
                )}
              >
                {kpi.label}
              </span>
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="text-title-1-medium text-text-primary tabular-nums">
                  {kpi.value}
                </span>
                {kpi.detail ? (
                  <span
                    className={cx(
                      "truncate text-body-2-regular text-text-tertiary tabular-nums",
                      isKm && "leading-relaxed"
                    )}
                  >
                    {kpi.detail}
                  </span>
                ) : null}
              </div>
            </div>
          ))}
        </section>
      ) : null}
      <DataTableCard
        isBusy={query.isPlaceholderData}
        search={
          <DataTableSearch
            aria-label={labels.search}
            placeholder={labels.search}
            shape="rounded"
            value={search}
            onChange={setSearch}
          />
        }
        filters={
          <>
            <Select
              aria-label={isKm ? "បណ្តាញ" : "Network"}
              selectedKey={network ?? "all"}
              onSelectionChange={(key) => {
                setNetwork(
                  PLANNED_POST_NETWORKS.find((item) => item === key) ?? null
                )
                setPage(1)
              }}
            >
              <SelectItem
                id="all"
                textValue={isKm ? "គ្រប់បណ្តាញ" : "All networks"}
              >
                {isKm ? "គ្រប់បណ្តាញ" : "All networks"}
              </SelectItem>
              {PLANNED_POST_NETWORKS.map((item) => (
                <SelectItem
                  key={item}
                  id={item}
                  textValue={NETWORK_LABELS[item]}
                >
                  {NETWORK_LABELS[item]}
                </SelectItem>
              ))}
            </Select>
            {summary ? (
              <Select
                aria-label={isKm ? "តម្រៀប" : "Sort"}
                selectedKey={sort}
                onSelectionChange={(key) => {
                  setSort(
                    POSTED_POST_SORTS.find((item) => item === key) ?? "newest"
                  )
                  setPage(1)
                }}
              >
                {POSTED_POST_SORTS.map((item) => {
                  const label = SORT_LABELS[item][isKm ? "km" : "en"]
                  return (
                    <SelectItem key={item} id={item} textValue={label}>
                      {label}
                    </SelectItem>
                  )
                })}
              </Select>
            ) : null}
          </>
        }
        footer={
          data && data.total > PAGE_SIZE ? (
            <ListPagination
              page={page}
              limit={PAGE_SIZE}
              totalItems={data.total}
              onPageChange={setPage}
              isLoading={query.isPlaceholderData}
              aria-label={labels.table}
            />
          ) : undefined
        }
      >
        {!data ? (
          <DataTableSkeleton label={isKm ? "កំពុងផ្ទុកការផុស" : "Loading posts"} />
        ) : data.posts.length === 0 ? (
          <DataTableMessage>
            <EmptyState
              figure="no-results"
              size="section"
              title={
                isFiltered
                  ? isKm
                    ? "រកមិនឃើញការផុស"
                    : "No posts match"
                  : isKm
                    ? "មិនទាន់មានការផុសទេ"
                    : "Nothing posted yet"
              }
              description={
                isFiltered
                  ? isKm
                    ? "សូមសាកពាក្យ ឬបណ្តាញផ្សេង។"
                    : "Try another word or network."
                  : isKm
                    ? "ការផុសរបស់អ្នក និងការលក់ពីវា នឹងបង្ហាញនៅទីនេះ។"
                    : "Your posts, and what they sold, show up here."
              }
            />
          </DataTableMessage>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <Table aria-label={labels.table}>
                <TableHeader>
                  <TableColumn isRowHeader>{labels.post}</TableColumn>
                  <TableColumn>{labels.posted}</TableColumn>
                  {summary ? (
                    <>
                      <TableColumn className="text-end">
                        {labels.clicks}
                      </TableColumn>
                      <TableColumn className="text-end">
                        {labels.drafts}
                      </TableColumn>
                      <TableColumn className="text-end">
                        {labels.orders}
                      </TableColumn>
                      <TableColumn className="text-end">
                        {labels.paid}
                      </TableColumn>
                      <TableColumn className="text-end">
                        {labels.conv}
                      </TableColumn>
                      <TableColumn className="text-end whitespace-nowrap">
                        {labels.revenue}
                      </TableColumn>
                    </>
                  ) : null}
                  <TableColumn>
                    <span className="sr-only">{labels.actions}</span>
                  </TableColumn>
                </TableHeader>
                <TableBody>
                  {data.posts.map((post) => {
                    const Icon = NETWORK_ICONS[post.network]
                    const { stats } = post
                    return (
                      <TableRow
                        key={post.id}
                        id={post.id}
                        textValue={nameOf(post)}
                        className="cursor-pointer"
                        onAction={() => setOpenPost(post)}
                      >
                        <TableCell className="w-full max-w-0">
                          <PostSummary
                            photo={photoOf(post.productId)}
                            title={post.caption ?? nameOf(post)}
                            detail={
                              post.externalPostId
                                ? `${nameOf(post)} · ${post.externalPostId}`
                                : nameOf(post)
                            }
                          />
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <span className="flex items-center gap-2 text-text-secondary tabular-nums">
                            <Icon
                              role="img"
                              aria-label={NETWORK_LABELS[post.network]}
                              className="size-4.5 shrink-0"
                            />
                            {formatPostDateTime(new Date(post.postedAt), isKm)}
                          </span>
                        </TableCell>
                        {summary ? (
                          <>
                            <TableCell className="text-end tabular-nums">
                              {stats ? stats.clickCount : "–"}
                            </TableCell>
                            <TableCell className="text-end tabular-nums">
                              {stats ? stats.draftCount : "–"}
                            </TableCell>
                            <TableCell className="text-end tabular-nums">
                              {stats ? stats.orderCount : "–"}
                            </TableCell>
                            <TableCell className="text-end tabular-nums">
                              {stats ? stats.paidOrderCount : "–"}
                            </TableCell>
                            <TableCell className="text-end tabular-nums">
                              {stats
                                ? formatConversionRate(stats.conversionRatePct)
                                : "–"}
                            </TableCell>
                            <TableCell className="text-end whitespace-nowrap">
                              {stats ? (
                                <Chip
                                  variant="subtle"
                                  color="gray"
                                  className="tabular-nums"
                                >
                                  {formatPaidRevenue(
                                    stats.paidRevenue,
                                    currency
                                  )}
                                </Chip>
                              ) : (
                                <span className="text-text-tertiary">
                                  {labels.untracked}
                                </span>
                              )}
                            </TableCell>
                          </>
                        ) : null}
                        <TableCell className="whitespace-nowrap">
                          <span className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="secondary"
                              size="small"
                              leadingIcon={RiLinkM}
                              onClick={() => void copyTrackedLink(post)}
                            >
                              {labels.copyLink}
                            </Button>
                            {menu(post)}
                          </span>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
            <DataTableList className="md:hidden">
              {data.posts.map((post) => {
                const { stats } = post
                const when = formatCalendarDate(
                  new Date(post.postedAt),
                  "short",
                  isKm
                )
                return (
                  <div
                    key={post.id}
                    className="flex flex-col gap-2 px-3 py-3"
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setOpenPost(post)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg text-start outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                      >
                        <PostSummary
                          photo={photoOf(post.productId)}
                          title={nameOf(post)}
                          detail={
                            stats
                              ? `${when} · ${NETWORK_LABELS[post.network]} · ${
                                  isKm
                                    ? `ចុច ${stats.clickCount} · បញ្ជាទិញ ${stats.orderCount}`
                                    : `${stats.clickCount} clicks · ${stats.orderCount} orders`
                                }`
                              : `${when} · ${NETWORK_LABELS[post.network]}`
                          }
                        />
                        {stats ? (
                          <Chip
                            variant="subtle"
                            color="gray"
                            className="shrink-0 tabular-nums"
                          >
                            {formatPaidRevenue(stats.paidRevenue, currency)}
                          </Chip>
                        ) : null}
                      </button>
                      {menu(post)}
                    </div>
                    <div className="flex items-center justify-between gap-2 ps-13">
                      {stats ? (
                        <span
                          className={cx(
                            "text-caption-1-regular text-text-secondary tabular-nums",
                            isKm && "leading-relaxed"
                          )}
                        >
                          {isKm
                            ? `ព្រាង ${stats.draftCount} · បង់ ${stats.paidOrderCount} · ${formatConversionRate(stats.conversionRatePct)}`
                            : `${stats.draftCount} drafts · ${stats.paidOrderCount} paid · ${formatConversionRate(stats.conversionRatePct)}`}
                        </span>
                      ) : (
                        <span className="text-caption-1-regular text-text-tertiary">
                          {labels.untracked}
                        </span>
                      )}
                      <Button
                        variant="secondary"
                        size="small"
                        leadingIcon={RiLinkM}
                        onClick={() => void copyTrackedLink(post)}
                      >
                        {labels.copyLink}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </DataTableList>
          </>
        )}
      </DataTableCard>
      {openPost ? (
        <PostModal
          key={openPost.id}
          item={postedItem(openPost)}
          isKm={isKm}
          impersonationSessionId={impersonationSessionId}
          onClose={() => setOpenPost(null)}
        />
      ) : null}
    </div>
  )
}
