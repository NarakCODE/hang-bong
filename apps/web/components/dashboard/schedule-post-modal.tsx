"use client"

import * as React from "react"
import {
  PLANNED_POST_MAX_DAYS_AHEAD,
  PLANNED_POST_NETWORKS,
  type CaptionGoal,
  type PlannedPostDto,
  type PlannedPostNetwork,
} from "@hangbong/contracts"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { cx } from "@workspace/ui/utils/cx"
import { toDateTimeLocalInput } from "@/components/dashboard/broadcast-shared"
import { TextNextLink } from "@/components/ui/links"
import { useContentCalendar, useSavePlannedPost } from "@/hooks"
import {
  defaultPostTime,
  findRepeat,
  formatPostDateTime,
  mergeCalendar,
  NETWORK_LABELS,
  repeatRange,
} from "@/lib/content-calendar"

export type ChannelProblem = { text: string; href: string; link: string }

/** Chooses where and when a post goes out, then puts it on the calendar. */
export function SchedulePostModal({
  onClose,
  onSaved,
  storeId,
  productId,
  caption,
  goal,
  planned,
  initialDay,
  channelProblem,
  isKm,
  impersonationSessionId,
}: {
  onClose: () => void
  onSaved: (post: PlannedPostDto) => void
  storeId: string
  productId: string
  caption: string
  goal: CaptionGoal
  /** The post to change. Without it, a new one is planned. */
  planned: PlannedPostDto | null
  initialDay: Date | null
  /** Why Telegram can't be chosen yet. */
  channelProblem: ChannelProblem | null
  isKm: boolean
  impersonationSessionId?: string
}) {
  const [network, setNetwork] = React.useState<PlannedPostNetwork>(
    planned?.network ?? "telegram"
  )
  const [time, setTime] = React.useState(() => {
    const kept = planned ? new Date(planned.scheduledAt) : null
    return toDateTimeLocalInput(
      (kept && kept > new Date()
        ? kept
        : defaultPostTime(initialDay)
      ).toISOString()
    )
  })
  const [error, setError] = React.useState<string | null>(null)
  const save = useSavePlannedPost(storeId)

  const at = React.useMemo(() => {
    const parsed = time ? new Date(time) : null
    return parsed && !Number.isNaN(parsed.getTime()) ? parsed : null
  }, [time])
  const nearby = useContentCalendar(
    storeId,
    repeatRange(at ?? defaultPostTime(null)),
    { impersonationSessionId }
  )
  const repeat =
    at && nearby.data
      ? findRepeat(mergeCalendar(nearby.data), {
          productId,
          network,
          at,
          ignorePlannedId: planned?.id,
        })
      : null

  const name = NETWORK_LABELS[network]
  const problem = network === "telegram" ? channelProblem : null
  const textClass = cx(
    "text-body-2-regular text-text-secondary",
    isKm && "leading-relaxed"
  )

  const handleSave = async () => {
    const now = Date.now()
    if (!at || at.getTime() <= now) {
      setError(isKm ? "សូមជ្រើសម៉ោងនៅពេលខាងមុខ។" : "Choose a time in the future.")
      return
    }
    if (at.getTime() > now + PLANNED_POST_MAX_DAYS_AHEAD * 86_400_000) {
      setError(
        isKm
          ? `សូមជ្រើសម៉ោងក្នុងរយៈពេល ${PLANNED_POST_MAX_DAYS_AHEAD} ថ្ងៃខាងមុខ។`
          : `Choose a time in the next ${PLANNED_POST_MAX_DAYS_AHEAD} days.`
      )
      return
    }
    const result = await save.mutate({
      postId: planned?.id,
      productId,
      network,
      caption,
      goal,
      scheduledAt: at.toISOString(),
      impersonationSessionId,
    })
    if (result.ok) onSaved(result.data)
    else {
      setError(
        isKm
          ? result.status === 409
            ? "មិនអាចរក្សាទុកបានទេ។ សូមពិនិត្យប្រតិទិនរបស់អ្នក។"
            : "មិនអាចរក្សាទុកបានទេ។ សូមព្យាយាមម្តងទៀត។"
          : result.message
      )
    }
  }

  return (
    <Modal
      isOpen
      size="sm"
      onOpenChange={(open) => {
        if (!open && !save.pending) onClose()
      }}
    >
      <ModalHeader
        title={
          planned
            ? isKm
              ? "ប្តូរការកំណត់ពេល"
              : "Change the schedule"
            : isKm
              ? "កំណត់ពេលផុស"
              : "Schedule post"
        }
      />
      <ModalBody>
        <div className="flex flex-col gap-4">
          <Select
            label={isKm ? "ផុសលើ" : "Post on"}
            triggerClassName="w-full"
            popoverClassName="w-(--trigger-width)"
            selectedKey={network}
            isDisabled={save.pending}
            onSelectionChange={(key) => {
              const next = PLANNED_POST_NETWORKS.find((item) => item === key)
              if (next) setNetwork(next)
            }}
          >
            {PLANNED_POST_NETWORKS.map((item) => (
              <SelectItem key={item} id={item} textValue={NETWORK_LABELS[item]}>
                {NETWORK_LABELS[item]}
              </SelectItem>
            ))}
          </Select>
          <Input
            type="datetime-local"
            label={isKm ? "កាលបរិច្ឆេទ និងម៉ោង" : "Date and time"}
            value={time}
            isDisabled={save.pending}
            isInvalid={error !== null}
            errorMessage={error ?? undefined}
            validationBehavior="aria"
            onChange={(value) => {
              setTime(value)
              setError(null)
            }}
          />
          <p className={textClass}>
            {network === "telegram"
              ? isKm
                ? "HangBong នឹងផុសទៅឆានែលរបស់អ្នកដោយស្វ័យប្រវត្តិ ជាមួយតម្លៃ និងស្តុកនៅពេលនោះ។ បើផលិតផលអស់ស្តុក វានឹងមិនផុសទេ ហើយនឹងប្រាប់អ្នក។"
                : "HangBong posts it to your channel with the price and stock of that moment. If the product is sold out, it holds the post and tells you."
              : isKm
                ? `HangBong មិនទាន់អាចផុសទៅ ${name} បានទេ។ ដល់ម៉ោង អ្នកនឹងទទួលបានការរំលឹក ជាមួយអត្ថបទត្រៀមចម្លង។`
                : `HangBong can't post to ${name} yet. At this time you get a reminder with the text ready to copy.`}
          </p>
          {problem ? (
            <p className={cx(textClass, "text-text-error-primary")}>
              {problem.text}{" "}
              <TextNextLink href={problem.href}>{problem.link}</TextNextLink>
            </p>
          ) : null}
          {repeat ? (
            <p
              role="status"
              className={cx(
                "rounded-xl bg-status-yellow-background px-3 py-2.5 text-body-2-regular text-status-yellow-text",
                isKm && "leading-relaxed"
              )}
            >
              {isKm
                ? `ផលិតផលនេះមានការផុសលើ ${name} នៅ ${formatPostDateTime(repeat.at, true)} រួចហើយ។`
                : `This product already has a ${name} post on ${formatPostDateTime(repeat.at, false)}.`}
            </p>
          ) : null}
        </div>
      </ModalBody>
      <ModalFooter>
        <Button variant="secondary" disabled={save.pending} onClick={onClose}>
          {isKm ? "បោះបង់" : "Cancel"}
        </Button>
        <LoadingButton
          type="button"
          isLoading={save.pending}
          disabled={problem !== null}
          onClick={() => void handleSave()}
        >
          {planned ? (isKm ? "រក្សាទុក" : "Save") : isKm ? "កំណត់ពេល" : "Schedule"}
        </LoadingButton>
      </ModalFooter>
    </Modal>
  )
}
