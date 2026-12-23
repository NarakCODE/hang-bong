"use client"

import type { ReactNode } from "react"
import { RiAddLine, RiSubtractLine } from "@remixicon/react"

import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import { Radio, RadioGroup } from "@workspace/ui/components/base/radio/radio"
import { cx } from "@workspace/ui/utils/cx"
import { triggerHaptic } from "@/components/storefront/telegram-webapp"

const KHMER_SCRIPT_RE = /[\u1780-\u17FF]/

/** Extra line height for text a merchant may have written in Khmer. */
export function khmerLeading(text: string | null | undefined) {
  return text && KHMER_SCRIPT_RE.test(text) ? "leading-relaxed" : undefined
}

const CARD =
  "divide-y divide-separator-border overflow-hidden rounded-3xl border border-border-button-default bg-background-full"

/** A titled card. Its children are rows, split by dividers. */
export function ShopSection({
  title,
  children,
}: {
  title?: string
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-2">
      {title ? (
        <h2
          className={cx(
            "px-1 text-body-medium text-text-primary",
            khmerLeading(title)
          )}
        >
          {title}
        </h2>
      ) : null}
      <div className={CARD}>{children}</div>
    </section>
  )
}

/** A label on the left with its value on the right. */
export function ShopRow({
  label,
  hint,
  value,
  strong = false,
}: {
  label: ReactNode
  hint?: ReactNode
  value: ReactNode
  strong?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span
          className={cx(
            strong
              ? "text-body-medium text-text-primary"
              : "text-body-regular text-text-secondary"
          )}
        >
          {label}
        </span>
        {hint ? (
          <span className="text-body-2-regular text-text-tertiary tabular-nums">
            {hint}
          </span>
        ) : null}
      </div>
      <div
        className={cx(
          "shrink-0 text-end text-text-primary tabular-nums",
          strong ? "text-headline-semibold" : "text-body-medium"
        )}
      >
        {value}
      </div>
    </div>
  )
}

export interface ShopChoice {
  id: string
  title: string
  hint?: string
  before?: ReactNode
  /** Price, stock or count, next to the radio. */
  after?: ReactNode
}

/** One choice out of several, as rows of a card. */
export function ShopChoiceList({
  label,
  choices,
  value,
  onChange,
}: {
  label: string
  choices: readonly ShopChoice[]
  value: string
  onChange: (id: string) => void
}) {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      onChange={(id) => {
        triggerHaptic("selection")
        onChange(id)
      }}
      className="gap-0 divide-y divide-separator-border"
    >
      {choices.map((choice) => (
        <Radio
          key={choice.id}
          value={choice.id}
          className="flex w-full flex-row-reverse gap-3 px-4 py-3 active:bg-background-secondary-default [&>span:last-child]:min-w-0 [&>span:last-child]:flex-1"
        >
          <span className="flex items-center gap-3">
            {choice.before}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className={khmerLeading(choice.title)}>{choice.title}</span>
              {choice.hint ? (
                <span
                  className={cx(
                    "text-body-2-regular text-text-secondary tabular-nums",
                    khmerLeading(choice.hint)
                  )}
                >
                  {choice.hint}
                </span>
              ) : null}
            </span>
            {choice.after ? (
              <span className="shrink-0 tabular-nums">{choice.after}</span>
            ) : null}
          </span>
        </Radio>
      ))}
    </RadioGroup>
  )
}

/** Minus, count and plus. Going below one takes the item out of the cart. */
export function QuantityStepper({
  name,
  qty,
  max,
  size = "small",
  disabled = false,
  onStep,
  className,
}: {
  name: string
  qty: number
  max: number
  size?: "small" | "medium"
  disabled?: boolean
  onStep: (delta: 1 | -1) => void
  className?: string
}) {
  const step = (delta: 1 | -1) => {
    triggerHaptic("light")
    onStep(delta)
  }
  return (
    <div
      role="group"
      aria-label={`Quantity of ${name}`}
      className={cx(
        "flex shrink-0 items-center justify-between rounded-2lg border border-border-button-default",
        className
      )}
    >
      <IconButton
        size={size}
        icon={RiSubtractLine}
        disabled={disabled}
        aria-label={`Decrease quantity of ${name}`}
        onClick={() => step(-1)}
      />
      <span
        aria-live="polite"
        className="min-w-7 text-center text-body-medium text-text-primary tabular-nums"
      >
        {qty}
      </span>
      <IconButton
        size={size}
        icon={RiAddLine}
        disabled={disabled || qty >= max}
        aria-label={`Increase quantity of ${name}`}
        onClick={() => step(1)}
      />
    </div>
  )
}
