"use client"

import * as React from "react"
import { CHANNEL_POST_ATTRIBUTION_DAYS } from "@hangbong/contracts"
import type { ChannelPostStatsDto } from "@hangbong/contracts"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { cx } from "@workspace/ui/utils/cx"
import { DataTableCard, DataTableList } from "@/components/ui/data-table"
import { ListPagination } from "@/components/ui/list-pagination"
import { CHANNEL_POSTS_PAGE_SIZE, useChannelPosts } from "@/hooks"
import { formatMoney, type Currency } from "@/lib/hangbong-types"

function formatPostedAt(value: string, isKm: boolean): string {
  return new Intl.DateTimeFormat(isKm ? "km-KH" : "en-US", {
    dateStyle: "medium",
    timeZone: "Asia/Phnom_Penh",
  }).format(new Date(value))
}

function formatRevenue(post: ChannelPostStatsDto, currency: Currency): string {
  if (post.paidRevenue.length === 0) return formatMoney(0, currency)
  return post.paidRevenue
    .map((entry) => formatMoney(entry.amountMinor, entry.currency))
    .join(" + ")
}

function PostName({
  post,
  isKm,
}: {
  post: ChannelPostStatsDto
  isKm: boolean
}) {
  const name = (isKm && post.productNameKm) || post.productName
  const className =
    "block w-fit max-w-full truncate text-body-medium leading-relaxed text-text-primary"
  if (!post.postUrl) return <span className={className}>{name}</span>
  return (
    <a
      href={post.postUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={cx(
        className,
        "rounded-sm hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
      )}
    >
      {name}
    </a>
  )
}

/** What each product post in the Telegram channel brought in. */
export function ChannelPostsSection({
  storeId,
  currency,
  isKm,
  impersonationSessionId,
}: {
  storeId: string
  currency: Currency
  isKm: boolean
  impersonationSessionId?: string
}) {
  const [page, setPage] = React.useState(1)
  const query = useChannelPosts(storeId, page, { impersonationSessionId })
  const data = query.data
  // Shops that never posted to a channel have nothing to read here.
  if (!data || data.total === 0) return null

  const { fromPosts, other } = data.last30Days
  const paid = fromPosts + other
  const label = isKm ? "ការផុសក្នុងឆានែល Telegram" : "Telegram channel posts"
  const labels = isKm
    ? {
        post: "ការផុស",
        people: "អ្នកចុច",
        orders: "ការបញ្ជាទិញ",
        paid: "បានបង់ប្រាក់",
        revenue: "ចំណូល",
      }
    : {
        post: "Post",
        people: "People",
        orders: "Orders",
        paid: "Paid orders",
        revenue: "Paid revenue",
      }

  return (
    <section
      aria-labelledby="channel-posts-heading"
      className="flex flex-col gap-3"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2
          id="channel-posts-heading"
          className={cx(
            "text-headline-medium wrap-anywhere text-text-primary",
            isKm && "leading-relaxed"
          )}
        >
          {label}
        </h2>
        <p
          className={cx(
            "text-body-regular text-text-secondary",
            isKm && "leading-relaxed"
          )}
        >
          {isKm
            ? `ការបញ្ជាទិញបានបង់ប្រាក់ ${fromPosts} ក្នុងចំណោម ${paid} ក្នុងរយៈពេល 30 ថ្ងៃចុងក្រោយ មកពីការផុស។ រាប់ចូលការផុសចុងក្រោយដែលអតិថិជនបានចុចក្នុងរយៈពេល ${CHANNEL_POST_ATTRIBUTION_DAYS} ថ្ងៃមុនបញ្ជាទិញ។`
            : `${fromPosts} of ${paid} paid ${paid === 1 ? "order" : "orders"} in the last 30 days came from a post. An order counts for the last post the customer tapped in the ${CHANNEL_POST_ATTRIBUTION_DAYS} days before ordering.`}
        </p>
      </div>
      <DataTableCard
        isBusy={query.isPlaceholderData}
        footer={
          data.total > CHANNEL_POSTS_PAGE_SIZE ? (
            <ListPagination
              page={page}
              limit={CHANNEL_POSTS_PAGE_SIZE}
              totalItems={data.total}
              onPageChange={setPage}
              isLoading={query.isPlaceholderData}
              aria-label={label}
            />
          ) : undefined
        }
      >
        <DataTableList className="md:hidden">
          {data.posts.map((post) => (
            <div key={post.id} className="flex flex-col gap-1.5 px-3 py-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <PostName post={post} isKm={isKm} />
                </div>
                <Chip
                  variant="subtle"
                  color="gray"
                  className="shrink-0 tabular-nums"
                >
                  {formatRevenue(post, currency)}
                </Chip>
              </div>
              <p
                className={cx(
                  "text-body-2-regular text-text-secondary tabular-nums",
                  isKm && "leading-relaxed"
                )}
              >
                {isKm
                  ? `អ្នកចុច ${post.visitorCount} · បញ្ជាទិញ ${post.orderCount} · បានបង់ ${post.paidOrderCount}`
                  : `${post.visitorCount} ${post.visitorCount === 1 ? "person" : "people"} · ${post.orderCount} ${post.orderCount === 1 ? "order" : "orders"} · ${post.paidOrderCount} paid`}
              </p>
              <p className="text-body-2-regular text-text-tertiary">
                {formatPostedAt(post.postedAt, isKm)}
              </p>
            </div>
          ))}
        </DataTableList>
        <div className="hidden md:block">
          <Table aria-label={label} className="table-fixed">
            <TableHeader>
              <TableColumn isRowHeader className="w-[40%]">
                {labels.post}
              </TableColumn>
              <TableColumn className="w-[13%] text-end">
                {labels.people}
              </TableColumn>
              <TableColumn className="w-[13%] text-end">
                {labels.orders}
              </TableColumn>
              <TableColumn className="w-[14%] text-end">
                {labels.paid}
              </TableColumn>
              <TableColumn className="w-[20%] text-end">
                {labels.revenue}
              </TableColumn>
            </TableHeader>
            <TableBody>
              {data.posts.map((post) => (
                <TableRow key={post.id} id={post.id}>
                  <TableCell>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <PostName post={post} isKm={isKm} />
                      <span className="truncate text-body-2-regular text-text-tertiary">
                        {formatPostedAt(post.postedAt, isKm)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {post.visitorCount}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {post.orderCount}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {post.paidOrderCount}
                  </TableCell>
                  <TableCell className="text-end">
                    <Chip
                      variant="subtle"
                      color="gray"
                      className="tabular-nums"
                    >
                      {formatRevenue(post, currency)}
                    </Chip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </DataTableCard>
    </section>
  )
}
