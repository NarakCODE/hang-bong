"use client"

import * as React from "react"
import {
  CalendarDate,
  getLocalTimeZone,
  Time,
  today,
} from "@internationalized/date"
import {
  PLANNED_POST_MAX_DAYS_AHEAD,
  PLANNED_POST_NETWORKS,
  type PlannedPostNetwork,
} from "@hangbong/contracts"
import {
  RiFileCopyLine,
  RiNotification3Line,
  RiSendPlane2Line,
} from "@remixicon/react"

import { DateField } from "@workspace/ui/components/base/date-picker/date-field"
import { LabeledField } from "@workspace/ui/components/base/input/labeled-field"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { TimeField } from "@workspace/ui/components/base/time-field/time-field"
import { cx } from "@workspace/ui/utils/cx"
import { NETWORK_ICONS } from "@/components/dashboard/posts/post-parts"
import {
  formatCalendarDate,
  formatPostDateTime,
  NETWORK_LABELS,
} from "@/lib/content-calendar"

export type PostTiming = "now" | "later"
export type PostSchedule = {
  network: PlannedPostNetwork
  timing: PostTiming
  date: CalendarDate | null
  time: Time | null
}

export function toSchedule(
  network: PlannedPostNetwork,
  timing: PostTiming,
  at: Date
): PostSchedule {
  return {
    network,
    timing,
    date: new CalendarDate(at.getFullYear(), at.getMonth() + 1, at.getDate()),
    time: new Time(at.getHours(), at.getMinutes()),
  }
}

/** The moment that was chosen, or null while a part of it is empty. */
export function scheduleTime({ date, time }: PostSchedule): Date | null {
  return date && time
    ? new Date(date.year, date.month - 1, date.day, time.hour, time.minute)
    : null
}

/** Why a post can't be planned for this moment, or null when it can. */
export function timeProblem(
  at: Date | null,
  now: Date,
  isKm: boolean
): string | null {
  if (!at) return isKm ? "សូមជ្រើសថ្ងៃ និងម៉ោង។" : "Choose a date and a time."
  if (at <= now) {
    return isKm ? "សូមជ្រើសម៉ោងនៅពេលខាងមុខ។" : "Choose a time in the future."
  }
  if (at.getTime() > now.getTime() + PLANNED_POST_MAX_DAYS_AHEAD * 86_400_000) {
    return isKm
      ? `សូមជ្រើសម៉ោងក្នុងរយៈពេល ${PLANNED_POST_MAX_DAYS_AHEAD} ថ្ងៃខាងមុខ។`
      : `Choose a time in the next ${PLANNED_POST_MAX_DAYS_AHEAD} days.`
  }
  return null
}

/** What will happen, in one line, and what it means for the seller. */
function describePlan(
  { network, timing }: PostSchedule,
  at: Date | null,
  isKm: boolean
): { Icon: typeof RiSendPlane2Line; title: string; detail: string } {
  const name = NETWORK_LABELS[network]
  const time = at
    ? `${formatCalendarDate(at, "weekday", isKm)}, ${formatPostDateTime(at, isKm)}`
    : isKm
      ? "ម៉ោងដែលអ្នកជ្រើស"
      : "the time you choose"
  if (network === "telegram") {
    return timing === "later"
      ? {
          Icon: RiSendPlane2Line,
          title: isKm
            ? `ផុសទៅឆានែលរបស់អ្នក៖ ${time}`
            : `Posts to your channel: ${time}`,
          detail: isKm
            ? "HangBong ផុសជំនួសអ្នក ជាមួយតម្លៃ និងស្តុកនៅពេលនោះ។ បើផលិតផលអស់ស្តុក វានឹងមិនផុសទេ ហើយនឹងប្រាប់អ្នក។"
            : "HangBong posts it for you, with the price and stock of that moment. If the product is sold out, it holds the post and tells you.",
        }
      : {
          Icon: RiSendPlane2Line,
          title: isKm
            ? "ផុសទៅឆានែលរបស់អ្នកភ្លាមៗ"
            : "Posts to your channel right away",
          detail: isKm
            ? "អ្នកទាំងអស់ក្នុងឆានែល Telegram របស់អ្នកនឹងឃើញវា។"
            : "Everyone in your Telegram channel sees it.",
        }
  }
  return timing === "later"
    ? {
        Icon: RiNotification3Line,
        title: isKm ? `រំលឹកអ្នក៖ ${time}` : `Reminds you: ${time}`,
        detail: isKm
          ? `HangBong មិនទាន់អាចផុសទៅ ${name} បានទេ។ អ្នកនឹងទទួលបានការរំលឹក ជាមួយអត្ថបទត្រៀមចម្លង។`
          : `HangBong can't post to ${name} yet. You get a reminder with the text ready to copy.`,
      }
    : {
        Icon: RiFileCopyLine,
        title: isKm
          ? `ចម្លងវា រួចបិទភ្ជាប់ក្នុង ${name}`
          : `Copy it, then paste it into ${name}`,
        detail: isKm
          ? `HangBong មិនទាន់អាចផុសទៅ ${name} បានទេ ដូច្នេះអ្នកផុសវាដោយខ្លួនឯង។`
          : `HangBong can't post to ${name} yet, so you post it yourself.`,
      }
}

/** Where a post goes and when: the fields, then what will happen. */
export function PostScheduleFields({
  value,
  onChange,
  timeError,
  isPlanned,
  isKm,
}: {
  value: PostSchedule
  onChange: (next: PostSchedule) => void
  timeError: string | null
  /** A post on the calendar always has a time. */
  isPlanned: boolean
  isKm: boolean
}) {
  const at = scheduleTime(value)
  const plan = describePlan(value, timeError ? null : at, isKm)
  const firstDay = today(getLocalTimeZone())
  return (
    <>
      <div className="grid grid-cols-1 gap-x-3 gap-y-4 sm:grid-cols-2">
        <Select
          label={isKm ? "ផុសលើ" : "Post on"}
          triggerClassName="w-full"
          popoverClassName="w-(--trigger-width)"
          selectedKey={value.network}
          onSelectionChange={(key) => {
            const network = PLANNED_POST_NETWORKS.find((item) => item === key)
            if (network) onChange({ ...value, network })
          }}
        >
          {PLANNED_POST_NETWORKS.map((network) => {
            const Icon = NETWORK_ICONS[network]
            return (
              <SelectItem
                key={network}
                id={network}
                textValue={NETWORK_LABELS[network]}
              >
                <span className="flex items-center gap-2">
                  <Icon
                    aria-hidden
                    className="size-4.5 shrink-0 text-foreground-icon-secondary"
                  />
                  {NETWORK_LABELS[network]}
                </span>
              </SelectItem>
            )
          })}
        </Select>
        {isPlanned ? null : (
          <LabeledField label={isKm ? "ពេលណា" : "When"}>
            {(labelId) => (
              <SegmentedControl
                aria-labelledby={labelId}
                className="flex w-full bg-background-secondary-default"
                selectedKeys={[value.timing]}
                onSelectionChange={(keys) =>
                  onChange({
                    ...value,
                    timing: keys.has("later") ? "later" : "now",
                  })
                }
              >
                <SegmentedControlItem id="now" className="flex-1">
                  {isKm ? "ឥឡូវនេះ" : "Now"}
                </SegmentedControlItem>
                <SegmentedControlItem id="later" className="flex-1">
                  {isKm ? "ពេលក្រោយ" : "Later"}
                </SegmentedControlItem>
              </SegmentedControl>
            )}
          </LabeledField>
        )}
        {value.timing === "later" ? (
          <div className="grid grid-cols-2 gap-x-3 sm:col-span-2">
            <DateField
              label={isKm ? "កាលបរិច្ឆេទ" : "Date"}
              isKm={isKm}
              value={value.date}
              onChange={(date) => onChange({ ...value, date })}
              minValue={firstDay}
              maxValue={firstDay.add({ days: PLANNED_POST_MAX_DAYS_AHEAD })}
            />
            <TimeField<Time>
              label={isKm ? "ម៉ោង" : "Time"}
              hourCycle={24}
              value={value.time}
              onChange={(time) => onChange({ ...value, time })}
              isInvalid={timeError !== null}
              validationBehavior="aria"
              hint={timeError ?? undefined}
            />
          </div>
        ) : null}
      </div>
      <div className="flex items-start gap-3 border-t border-separator-border pt-4">
        <plan.Icon
          aria-hidden
          className="mt-px size-5 shrink-0 text-foreground-icon-secondary"
        />
        <div
          className={cx(
            "flex min-w-0 flex-col gap-0.5",
            isKm && "*:leading-relaxed"
          )}
        >
          <p className="text-body-medium text-text-primary">{plan.title}</p>
          <p className="text-body-2-regular text-text-secondary">
            {plan.detail}
          </p>
        </div>
      </div>
    </>
  )
}
