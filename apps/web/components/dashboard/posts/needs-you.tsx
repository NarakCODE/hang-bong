"use client"

import * as React from "react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { cx } from "@workspace/ui/utils/cx"
import { PostSummary } from "@/components/dashboard/posts/post-parts"
import { usePostActions } from "@/components/dashboard/posts/use-post-actions"
import { ButtonNextLink } from "@/components/ui/links"
import {
  formatPostDateTime,
  NETWORK_LABELS,
  type CalendarItem,
} from "@/lib/content-calendar"
import { writePostHref } from "@/lib/posts"

const SHOWN_AT_FIRST = 3

/** Why a post was held, short enough for one line. The dialog says more. */
function describe(item: CalendarItem, isKm: boolean): [string, string] {
  const name = (isKm && item.productNameKm) || item.productName
  const network = NETWORK_LABELS[item.network]
  const time = formatPostDateTime(item.at, isKm)
  if (item.status === "reminded") {
    return isKm
      ? [`ដល់ពេលផុស ${name} លើ ${network}`, `${time} · ចម្លងអត្ថបទ រួចផុសវា`]
      : [
          `Time to post ${name} on ${network}`,
          `${time} · Copy the text and post it`,
        ]
  }
  const reasons: Partial<Record<string, [string, string]>> = {
    sold_out: ["Out of stock", "អស់ស្តុក"],
    product_hidden: ["The product is a draft", "ផលិតផលជាសេចក្តីព្រាង"],
    shop_suspended: ["The shop was paused", "ហាងត្រូវបានផ្អាក"],
    missed: ["HangBong missed the time", "HangBong ផុសមិនទាន់ពេល"],
    bot_missing: ["No Telegram bot", "មិនមានបូត Telegram"],
    channel_missing: ["No Telegram channel", "មិនមានឆានែល Telegram"],
    refused: ["Telegram refused it", "Telegram បានបដិសេធ"],
    unavailable: ["Telegram didn't answer", "Telegram មិនឆ្លើយតប"],
    unconfirmed: [
      "Check your channel, it may be there",
      "សូមពិនិត្យឆានែល វាអាចនៅទីនោះហើយ",
    ],
  }
  const reason = reasons[item.planned?.problem ?? ""]?.[isKm ? 1 : 0]
  return [
    isKm ? `${name} មិនបានផុស` : `${name} was not posted`,
    reason ? `${time} · ${reason}` : time,
  ]
}

/** Reminders and held posts of any day, so none is lost in the calendar. */
export function NeedsYou({
  items,
  isKm,
  photoOf,
  impersonationSessionId,
  onOpen,
}: {
  items: readonly CalendarItem[]
  isKm: boolean
  photoOf: (productId: string | null) => string | null
  impersonationSessionId?: string
  onOpen: (item: CalendarItem) => void
}) {
  const headingId = React.useId()
  const [showsAll, setShowsAll] = React.useState(false)
  const [confirmingKey, setConfirmingKey] = React.useState<string | null>(null)
  const { copyPost, confirmPosted } = usePostActions(
    isKm,
    impersonationSessionId
  )
  if (items.length === 0) return null

  // The newest first: old ones matter less.
  const newest = [...items].reverse()
  const shown = showsAll ? newest : newest.slice(0, SHOWN_AT_FIRST)

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2
        id={headingId}
        className={cx(
          "text-body-medium text-text-secondary",
          isKm && "leading-relaxed"
        )}
      >
        {isKm ? "ត្រូវការអ្នក" : "Needs you"}
      </h2>
      <ul className="flex flex-col divide-y divide-separator-border overflow-hidden rounded-2xl surface-card">
        {shown.map((item) => {
          const { planned } = item
          if (!planned) return null
          const [title, detail] = describe(item, isKm)
          return (
            <li
              key={item.key}
              className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center"
            >
              <button
                type="button"
                onClick={() => onOpen(item)}
                className="flex min-w-0 flex-1 cursor-pointer rounded-lg text-start outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
              >
                <PostSummary
                  photo={photoOf(item.productId)}
                  title={title}
                  detail={detail}
                />
              </button>
              <div className="flex shrink-0 flex-wrap gap-2 ps-13 sm:ps-0">
                {item.status === "reminded" ? (
                  <>
                    <Button
                      variant="secondary"
                      size="small"
                      onClick={() => void copyPost(planned)}
                    >
                      {isKm ? "ចម្លងអត្ថបទ" : "Copy text"}
                    </Button>
                    <LoadingButton
                      variant="secondary"
                      size="small"
                      isLoading={confirmingKey === item.key}
                      disabled={confirmingKey !== null}
                      onClick={async () => {
                        setConfirmingKey(item.key)
                        await confirmPosted(planned)
                        setConfirmingKey(null)
                      }}
                    >
                      {isKm ? "បានផុសហើយ" : "Mark as posted"}
                    </LoadingButton>
                  </>
                ) : (
                  <ButtonNextLink
                    variant="secondary"
                    size="small"
                    href={writePostHref({
                      productId: planned.productId,
                      plannedId: planned.id,
                    })}
                  >
                    {isKm ? "ជ្រើសម៉ោងថ្មី" : "Choose new time"}
                  </ButtonNextLink>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {items.length > shown.length ? (
        <Button
          variant="ghost"
          size="small"
          className="self-start"
          onClick={() => setShowsAll(true)}
        >
          {isKm ? `បង្ហាញទាំង ${items.length}` : `Show all ${items.length}`}
        </Button>
      ) : null}
    </section>
  )
}
