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
import { RiFileCopyLine } from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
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
import { DashboardQueryError } from "@/components/dashboard/dashboard-skeletons"
import { PostModal } from "@/components/dashboard/posts/post-modal"
import {
  NETWORK_ICONS,
  PostSummary,
} from "@/components/dashboard/posts/post-parts"
import { ResourceIndexKpiStrip } from "@/components/dashboard/resource-index-layout"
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
import { formatPaidRevenue, keepPostCopy, writePostHref } from "@/lib/posts"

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
        people: "អ្នកចុច",
        orders: "បញ្ជាទិញ",
        revenue: "ចំណូល",
        untracked: "មិនតាមដាន",
        search: "ស្វែងរកការផុស",
        actions: "សកម្មភាព",
      }
    : {
        table: "Posted",
        post: "Post",
        posted: "Posted",
        people: "People",
        orders: "Orders",
        revenue: "Paid revenue",
        untracked: "Not tracked",
        search: "Search posts",
        actions: "Actions",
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
        <ActionMenuItem icon={RiFileCopyLine} onAction={() => reuse(post)}>
          {isKm ? "ប្រើជាការផុសថ្មី" : "Use as a new post"}
        </ActionMenuItem>
      </ActionMenuSection>
    </ActionMenu>
  )

  return (
    <div className="flex flex-col gap-4">
      {summary && summary.postCount > 0 ? (
        <ResourceIndexKpiStrip
          ariaLabel={isKm ? "លទ្ធផលការផុស Telegram" : "Results of Telegram posts"}
          items={[
            {
              label: isKm ? "អ្នកដែលបានចុច" : "People who tapped",
              value: summary.visitorCount.toLocaleString("en-US"),
              detail: isKm
                ? `ការផុស Telegram ${summary.postCount}`
                : `${summary.postCount} Telegram ${summary.postCount === 1 ? "post" : "posts"}`,
            },
            {
              label: isKm ? "ការបញ្ជាទិញ" : "Orders",
              value: summary.orderCount.toLocaleString("en-US"),
              detail: isKm
                ? `បានបង់ ${summary.paidOrderCount}`
                : `${summary.paidOrderCount} paid`,
            },
            {
              label: labels.revenue,
              value: formatPaidRevenue(summary.paidRevenue, currency),
            },
            {
              label: isKm ? "ការផុសល្អបំផុត" : "Best post",
              value: best ? formatPaidRevenue(best.paidRevenue, currency) : "–",
              detail: best ? nameOf(best) : undefined,
            },
          ]}
        />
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
            <div className="hidden md:block">
              <Table aria-label={labels.table}>
                <TableHeader>
                  <TableColumn isRowHeader>{labels.post}</TableColumn>
                  <TableColumn>{labels.posted}</TableColumn>
                  {summary ? (
                    <>
                      <TableColumn className="text-end">
                        {labels.people}
                      </TableColumn>
                      <TableColumn className="text-end">
                        {labels.orders}
                      </TableColumn>
                      <TableColumn className="text-end whitespace-nowrap">
                        {labels.revenue}
                      </TableColumn>
                    </>
                  ) : null}
                  <TableColumn className="w-14">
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
                            detail={nameOf(post)}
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
                              {stats ? stats.visitorCount : "–"}
                            </TableCell>
                            <TableCell className="text-end tabular-nums">
                              {stats ? stats.orderCount : "–"}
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
                        <TableCell>
                          <span className="flex justify-end">{menu(post)}</span>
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
                    className="flex items-center gap-2 px-3 py-3"
                  >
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
                            ? `${when} · ${
                                isKm
                                  ? `បញ្ជាទិញ ${stats.orderCount}`
                                  : `${stats.orderCount} ${stats.orderCount === 1 ? "order" : "orders"}`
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
