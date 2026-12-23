"use client"

import type { CustomerLabelDto } from "@hangbong/contracts"

import { LabeledField } from "@workspace/ui/components/base/input/labeled-field"
import { cx } from "@workspace/ui/utils/cx"
import { LabelDot } from "@/components/dashboard/customer-labels"

/** The API accepts up to 20 included and 20 excluded labels. */
const MAX_LABELS = 20

export function BroadcastLabelPicker({
  label,
  note,
  labels,
  selectedIds,
  onToggle,
  isKm = false,
}: {
  label: string
  note?: string
  labels: readonly CustomerLabelDto[]
  selectedIds: readonly string[]
  onToggle: (labelId: string) => void
  isKm?: boolean
}) {
  const isFull = selectedIds.length >= MAX_LABELS
  return (
    <LabeledField
      label={label}
      action={
        note ? (
          <span
            className={cx(
              "text-body-2-regular text-text-tertiary",
              isKm && "leading-relaxed"
            )}
          >
            {note}
          </span>
        ) : undefined
      }
    >
      {(labelId) => (
        <div
          role="group"
          aria-labelledby={labelId}
          className="flex flex-wrap gap-2 pt-1"
        >
          {labels.map((item) => {
            const active = selectedIds.includes(item.id)
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                disabled={isFull && !active}
                onClick={() => onToggle(item.id)}
                className={cx(
                  "inline-flex min-h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-body-2-medium leading-relaxed transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
                  active
                    ? "border-transparent bg-button-ghost-background text-button-ghost-foreground"
                    : "border-border-button-default bg-background-full text-text-secondary [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-tertiary-default/60 [@media(hover:hover)_and_(pointer:fine)]:hover:text-text-primary"
                )}
              >
                <LabelDot color={item.color} className="size-2 shrink-0" />
                <span className="truncate">{item.name}</span>
              </button>
            )
          })}
        </div>
      )}
    </LabeledField>
  )
}
