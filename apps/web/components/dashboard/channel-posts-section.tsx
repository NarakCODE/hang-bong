"use client"

import * as React from "react"
import { CHANNEL_POST_ATTRIBUTION_DAYS } from "@hangbong/contracts"

import { cx } from "@workspace/ui/utils/cx"
import { ButtonNextLink } from "@/components/ui/links"
import { useChannelPosts } from "@/hooks"
import type { Currency } from "@/lib/hangbong-types"

/** Compact overview summary linking to the single Marketing posted-attribution view. */
export function ChannelPostsSection({
  storeId,
  isKm,
  impersonationSessionId,
}: {
  storeId: string
  currency: Currency
  isKm: boolean
  impersonationSessionId?: string
}) {
  const query = useChannelPosts(storeId, 1, { impersonationSessionId })
  const data = query.data
  if (!data || data.total === 0) return null

  const { fromPosts, other } = data.last30Days
  const paid = fromPosts + other

  return (
    <section
      aria-labelledby="channel-posts-heading"
      className="flex flex-col gap-3 rounded-2xl surface-card p-4 sm:flex-row sm:items-center sm:justify-between md:p-5"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2
          id="channel-posts-heading"
          className={cx(
            "text-headline-medium wrap-anywhere text-text-primary",
            isKm && "leading-relaxed"
          )}
        >
          {isKm ? "លទ្ធផលការផុស" : "Post-driven sales"}
        </h2>
        <p
          className={cx(
            "text-body-regular text-text-secondary tabular-nums",
            isKm && "leading-relaxed"
          )}
        >
          {isKm
            ? `${fromPosts} នៃការបញ្ជាទិញបានបង់ប្រាក់ ${paid} ក្នុងរយៈពេល ${CHANNEL_POST_ATTRIBUTION_DAYS} ថ្ងៃចុងក្រោយ មកពីការផុស ${data.total}។`
            : `${fromPosts} of ${paid} verified paid orders in the last ${CHANNEL_POST_ATTRIBUTION_DAYS} days came from ${data.total} tracked posts.`}
        </p>
      </div>
      <ButtonNextLink
        variant="secondary"
        size="small"
        href="/dashboard/marketing?tab=posted"
        className="shrink-0 self-start sm:self-auto"
      >
        {isKm ? "មើលក្នុងទីផ្សារ" : "View in Marketing"}
      </ButtonNextLink>
    </section>
  )
}
