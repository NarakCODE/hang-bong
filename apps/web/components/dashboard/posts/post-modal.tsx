"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  RiFileCopyLine,
  RiLinkM,
  RiReplyLine,
} from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { cx } from "@workspace/ui/utils/cx"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  PostStatusChip,
  PostThumb,
  productPhoto,
} from "@/components/dashboard/posts/post-parts"
import { usePostActions } from "@/components/dashboard/posts/use-post-actions"
import { ButtonNextLink, TextNextLink } from "@/components/ui/links"
import { useDeletePlannedPost } from "@/hooks"
import { autoReplyPostRuleHref } from "@/lib/auto-replies"
import {
  formatPostDateTime,
  NETWORK_LABELS,
  PROBLEM_LABELS,
  type CalendarItem,
} from "@/lib/content-calendar"
import {
  formatConversionRate,
  formatPaidRevenue,
  keepPostCopy,
  storeTrackedPostLink,
  writePostHref,
} from "@/lib/posts"
import { toast } from "@/lib/toast"

/** One post: what it says, how it did, and what to do next. */
export function PostModal({
  item,
  isKm,
  impersonationSessionId,
  onClose,
}: {
  item: CalendarItem
  isKm: boolean
  impersonationSessionId?: string
  onClose: () => void
}) {
  const router = useRouter()
  const { activeStore, products } = useHangBong()
  const [confirmDelete, setConfirmDelete] = React.useState(false)
  const remove = useDeletePlannedPost(activeStore.id, impersonationSessionId)
  const { copyPost, confirmPosted, isConfirming } = usePostActions(
    isKm,
    impersonationSessionId
  )

  const { planned, channelPost } = item
  const stats = item.postedStats ?? channelPost?.stats ?? null
  const trackedUrl = item.trackingToken
    ? storeTrackedPostLink(activeStore.slug, item.trackingToken)
    : null
  const product = products.find((entry) => entry.id === item.productId)
  const canChange =
    planned !== null &&
    ["scheduled", "stopped", "reminded"].includes(planned.status)
  const isReminder = planned?.status === "reminded"

  const copyTrackedLink = async () => {
    if (!trackedUrl) return
    try {
      await navigator.clipboard.writeText(trackedUrl)
      toast.success(isKm ? "បានចម្លងតំណតាមដាន" : "Tracked link copied", {
        description: trackedUrl,
      })
    } catch {
      toast.warning(isKm ? "មិនអាចចម្លងតំណបានទេ" : "Could not copy link")
    }
  }

  const handleDelete = async () => {
    if (!planned) return
    const result = await remove.mutate({
      postId: planned.id,
      impersonationSessionId,
    })
    setConfirmDelete(false)
    if (result.ok) {
      toast.success(isKm ? "បានលុបការផុស" : "Post removed")
      onClose()
    } else {
      toast.warning(isKm ? "មិនអាចលុបបានទេ" : result.message)
    }
  }

  if (confirmDelete) {
    return (
      <ConfirmModal
        isOpen
        variant="danger"
        onOpenChange={setConfirmDelete}
        title={isKm ? "លុបការផុសនេះ?" : "Remove this post?"}
        description={
          isKm
            ? "វានឹងមិនត្រូវបានផុសទេ ហើយអត្ថបទរបស់វានឹងបាត់បង់។"
            : "It won't be posted, and its caption will be lost."
        }
        confirmLabel={isKm ? "លុប" : "Remove"}
        cancelLabel={isKm ? "រក្សាទុក" : "Keep"}
        isLoading={remove.pending}
        onConfirm={() => void handleDelete()}
      />
    )
  }

  return (
    <Modal isOpen size="md" onOpenChange={(open) => !open && onClose()}>
      <ModalHeader
        title={(isKm && item.productNameKm) || item.productName}
        description={`${NETWORK_LABELS[item.network]} · ${formatPostDateTime(item.at, isKm)}`}
      />
      <ModalBody>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <PostStatusChip status={item.status} isKm={isKm} />
            {item.externalPostId ? (
              <Chip variant="caption" color="neutral" className="font-mono">
                {item.externalPostId}
              </Chip>
            ) : null}
          </div>
          {planned?.problem ? (
            <p
              className={cx(
                "text-body-regular text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {PROBLEM_LABELS[planned.problem][isKm ? "km" : "en"]}
            </p>
          ) : null}
          {item.caption ? (
            <div className="flex min-w-0 items-start gap-3">
              <PostThumb src={productPhoto(product)} className="size-20" />
              <p className="max-h-60 min-w-0 flex-1 overflow-y-auto rounded-xl bg-background-secondary-default px-3 py-2.5 text-body-regular leading-relaxed wrap-break-word whitespace-pre-wrap text-text-primary">
                {item.caption}
              </p>
            </div>
          ) : null}
          {stats ? (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3">
              {(item.postedStats
                ? [
                    [
                      isKm ? "ចុចតំណ" : "Clicks",
                      item.postedStats.clickCount.toLocaleString("en-US"),
                    ],
                    [
                      isKm ? "ព្រាងកម្មង់" : "Drafts",
                      item.postedStats.draftCount.toLocaleString("en-US"),
                    ],
                    [
                      isKm ? "បញ្ជាទិញ" : "Orders",
                      item.postedStats.orderCount.toLocaleString("en-US"),
                    ],
                    [
                      isKm ? "បានបង់" : "Paid",
                      item.postedStats.paidOrderCount.toLocaleString("en-US"),
                    ],
                    [
                      isKm ? "អត្រាបំប្លែង" : "Conv %",
                      formatConversionRate(item.postedStats.conversionRatePct),
                    ],
                    [
                      isKm ? "ចំណូល" : "Revenue",
                      formatPaidRevenue(
                        item.postedStats.paidRevenue,
                        activeStore.currency
                      ),
                    ],
                  ]
                : [
                    [isKm ? "អ្នកចុច" : "People", String(stats.visitorCount)],
                    [isKm ? "បញ្ជាទិញ" : "Orders", String(stats.orderCount)],
                    [
                      isKm ? "បានបង់ប្រាក់" : "Paid orders",
                      String(stats.paidOrderCount),
                    ],
                    [
                      isKm ? "ចំណូល" : "Paid revenue",
                      formatPaidRevenue(
                        stats.paidRevenue,
                        activeStore.currency
                      ),
                    ],
                  ]
              ).map(([label, value]) => (
                <div key={label} className="flex min-w-0 flex-col">
                  <dt
                    className={cx(
                      "text-body-2-regular text-text-secondary",
                      isKm && "leading-relaxed"
                    )}
                  >
                    {label}
                  </dt>
                  <dd className="text-headline-medium text-text-primary tabular-nums">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {trackedUrl ? (
              <Button
                variant="secondary"
                size="small"
                leadingIcon={RiLinkM}
                onClick={() => void copyTrackedLink()}
              >
                {isKm ? "ចម្លងតំណតាមដាន" : "Copy tracked link"}
              </Button>
            ) : null}
            {planned?.id || item.externalPostId ? (
              <ButtonNextLink
                variant="secondary"
                size="small"
                leadingIcon={RiReplyLine}
                href={autoReplyPostRuleHref({
                  plannedPostId: planned?.id ?? null,
                  externalPostId: item.externalPostId ?? null,
                })}
              >
                {isKm ? "កំណត់ការឆ្លើយតបការផុស" : "Set post auto-reply"}
              </ButtonNextLink>
            ) : null}
            {channelPost?.postUrl ? (
              <TextNextLink
                href={channelPost.postUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {isKm ? "បើកក្នុង Telegram" : "Open in Telegram"}
              </TextNextLink>
            ) : null}
            {planned && isReminder && product ? (
              <Button
                variant="secondary"
                size="small"
                leadingIcon={RiFileCopyLine}
                onClick={() => void copyPost(planned)}
              >
                {isKm ? "ចម្លងការផុស" : "Copy post"}
              </Button>
            ) : null}
          </div>
        </div>
      </ModalBody>
      {canChange ? (
        <ModalFooter>
          <Button variant="secondary" onClick={() => setConfirmDelete(true)}>
            {isKm ? "លុប" : "Remove"}
          </Button>
          <Button
            variant={isReminder ? "secondary" : "primary"}
            onClick={() =>
              router.push(
                writePostHref({
                  productId: planned.productId,
                  plannedId: planned.id,
                })
              )
            }
          >
            {isKm ? "កែ" : "Edit"}
          </Button>
          {isReminder ? (
            <LoadingButton
              isLoading={isConfirming}
              onClick={async () => {
                if (await confirmPosted(planned)) onClose()
              }}
            >
              {isKm ? "បានផុសហើយ" : "Mark as posted"}
            </LoadingButton>
          ) : null}
        </ModalFooter>
      ) : item.status === "published" && product ? (
        <ModalFooter>
          <Button
            variant="secondary"
            onClick={() => {
              keepPostCopy(item.caption ?? "")
              router.push(
                writePostHref({ productId: product.id, isCopy: true })
              )
            }}
          >
            {isKm ? "ប្រើជាការផុសថ្មី" : "Use as a new post"}
          </Button>
        </ModalFooter>
      ) : null}
    </Modal>
  )
}
