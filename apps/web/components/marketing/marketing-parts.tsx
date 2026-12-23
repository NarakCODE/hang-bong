import * as React from "react"

import type { RemixiconComponentType } from "@remixicon/react"

import {
  Bubble,
  BubbleContent,
  BubbleGroup,
} from "@workspace/ui/components/base/chat/bubble"
import { cx } from "@workspace/ui/utils/cx"

/** Small rounded note above a heading, with a stronger first part. */
export function MarketingPill({
  lead,
  trail,
  isKm,
}: {
  lead: string
  trail: string
  isKm: boolean
}) {
  return (
    <span
      className={cx(
        "inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-full border border-border-button-default bg-background-full px-3 py-1 text-body-2-regular text-text-secondary",
        isKm && "leading-relaxed"
      )}
    >
      <span className="text-body-2-medium text-text-primary">{lead}</span>
      <span>{trail}</span>
    </span>
  )
}

/** Centered heading of a landing page section. The second line is quieter. */
export function SectionHeading({
  id,
  line1,
  line2,
  subtitle,
  pill,
  isKm,
}: {
  id: string
  line1: string
  line2?: string
  subtitle?: string
  pill?: { lead: string; trail: string }
  isKm: boolean
}) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center gap-4 text-center">
      {pill ? <MarketingPill {...pill} isKm={isKm} /> : null}
      <h2
        id={id}
        className={cx(
          "text-display-4-medium text-balance text-text-primary sm:text-display-2-medium",
          isKm && "leading-relaxed sm:leading-relaxed"
        )}
      >
        {line1}
        {line2 ? (
          <span className="block text-text-secondary">{line2}</span>
        ) : null}
      </h2>
      {subtitle ? (
        <p
          className={cx(
            "max-w-xl text-headline-regular text-pretty text-text-secondary",
            isKm && "leading-relaxed"
          )}
        >
          {subtitle}
        </p>
      ) : null}
    </div>
  )
}

/** One line of a short activity list: an icon and what happened. */
export function ActivityRow({
  icon: Icon,
  tone = "muted",
  children,
}: {
  icon: RemixiconComponentType
  tone?: "accent" | "success" | "muted"
  children: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-body-regular">
      <Icon
        aria-hidden
        className={cx(
          "size-4 shrink-0",
          tone === "accent" && "text-accent-600",
          tone === "success" && "text-status-lime-text",
          tone === "muted" && "text-text-tertiary"
        )}
      />
      <span
        className={cx(
          "min-w-0",
          tone === "muted" ? "text-text-tertiary" : "text-text-primary"
        )}
      >
        {children}
      </span>
    </div>
  )
}

/** A full-width choice in a short list. The chosen one is filled. */
export function PickRow({
  selected,
  onPress,
  children,
}: {
  selected: boolean
  onPress: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPress}
      className={cx(
        "flex w-full min-w-0 cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-start text-body-regular transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none",
        selected
          ? "bg-background-secondary-default text-text-primary"
          : "text-text-secondary hover:text-text-primary"
      )}
    >
      {children}
    </button>
  )
}

export interface ChatPreviewMessage {
  from: "customer" | "shop"
  text: React.ReactNode
  meta: React.ReactNode
}

/** A short chat drawn like the inbox. The viewer's own side is on the right. */
export function ChatPreview({
  messages,
  viewer = "shop",
}: {
  messages: readonly ChatPreviewMessage[]
  viewer?: ChatPreviewMessage["from"]
}) {
  return (
    <BubbleGroup className="gap-3">
      {messages.map((message, index) => {
        const own = message.from === viewer
        return (
          <Bubble
            key={index}
            variant={own ? "default" : "secondary"}
            align={own ? "end" : "start"}
          >
            <BubbleContent>{message.text}</BubbleContent>
            <span
              className={cx(
                "px-1 text-body-2-regular text-text-tertiary",
                own && "self-end"
              )}
            >
              {message.meta}
            </span>
          </Bubble>
        )
      })}
    </BubbleGroup>
  )
}
