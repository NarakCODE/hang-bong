"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { RiFileCopyLine } from "@remixicon/react"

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
import { TextNextLink } from "@/components/ui/links"
import { useDeletePlannedPost, useMarkPlannedPostPosted } from "@/hooks"
import { resolveClientAppOrigin } from "@/lib/app-url"
import { chipColor } from "@/lib/chip-color"
import {
  formatPostDateTime,
  NETWORK_LABELS,
  POST_STATUS,
  PROBLEM_LABELS,
  type CalendarItem,
} from "@/lib/content-calendar"
import { formatMoney } from "@/lib/hangbong-types"
import { buildProductPostPreview } from "@/lib/product-post"
import { toast } from "@/lib/toast"

/** One post of the calendar: what it says, how it did, and what to do next. */
export function CalendarPostModal({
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
  const remove = useDeletePlannedPost(activeStore.id)
  const markPosted = useMarkPlannedPostPosted(activeStore.id)

  const { planned, channelPost } = item
  const status = POST_STATUS[item.status]
  const stats = channelPost?.stats
  const product = products.find((entry) => entry.id === planned?.productId)
  const canChange =
    planned !== null &&
    ["scheduled", "stopped", "reminded"].includes(planned.status)
  const isReminder = planned?.status === "reminded"

  const handleCopy = async () => {
    if (!product || !planned) return
    const { copyText } = buildProductPostPreview({
      product,
      currency: activeStore.currency,
      caption: planned.caption,
      shopLink: `${resolveClientAppOrigin()}/s/${encodeURIComponent(activeStore.slug)}?product=${product.id}`,
    })
    try {
      await navigator.clipboard.writeText(copyText)
      toast.success(isKm ? "បានចម្លងការផុស" : "Post copied")
    } catch {
      toast.warning(isKm ? "មិនអាចចម្លងបានទេ" : "Could not copy the post")
    }
  }

  const handlePosted = async () => {
    if (!planned) return
    const result = await markPosted.mutate({
      postId: planned.id,
      impersonationSessionId,
    })
    if (result.ok) onClose()
    else {
      toast.warning(isKm ? "មិនអាចរក្សាទុកបានទេ" : result.message)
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
          <Chip
            variant="bold"
            color={chipColor(status.tone)}
            className={cx("self-start", isKm && "leading-relaxed")}
          >
            {isKm ? status.km : status.en}
          </Chip>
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
            <p className="max-h-60 overflow-y-auto rounded-xl bg-background-secondary-default px-3 py-2.5 text-body-regular leading-relaxed wrap-break-word whitespace-pre-wrap text-text-primary">
              {item.caption}
            </p>
          ) : null}
          {stats ? (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-4">
              {[
                [isKm ? "អ្នកចុច" : "People", String(stats.visitorCount)],
                [isKm ? "បញ្ជាទិញ" : "Orders", String(stats.orderCount)],
                [
                  isKm ? "បានបង់ប្រាក់" : "Paid orders",
                  String(stats.paidOrderCount),
                ],
                [
                  isKm ? "ចំណូល" : "Paid revenue",
                  stats.paidRevenue.length > 0
                    ? stats.paidRevenue
                        .map((entry) =>
                          formatMoney(entry.amountMinor, entry.currency)
                        )
                        .join(" + ")
                    : formatMoney(0, activeStore.currency),
                ],
              ].map(([label, value]) => (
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
          {channelPost?.postUrl ? (
            <TextNextLink
              href={channelPost.postUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="self-start"
            >
              {isKm ? "បើកក្នុង Telegram" : "Open in Telegram"}
            </TextNextLink>
          ) : null}
          {isReminder && product ? (
            <Button
              variant="secondary"
              className="self-start"
              leadingIcon={RiFileCopyLine}
              onClick={() => void handleCopy()}
            >
              {isKm ? "ចម្លងការផុស" : "Copy post"}
            </Button>
          ) : null}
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
                `/dashboard/products/${planned.productId}/post?planned=${planned.id}`
              )
            }
          >
            {isKm ? "កែ" : "Edit"}
          </Button>
          {isReminder ? (
            <LoadingButton
              isLoading={markPosted.pending}
              onClick={() => void handlePosted()}
            >
              {isKm ? "បានផុសហើយ" : "Mark as posted"}
            </LoadingButton>
          ) : null}
        </ModalFooter>
      ) : null}
    </Modal>
  )
}
